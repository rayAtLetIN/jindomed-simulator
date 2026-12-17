import { EventBus } from './bus';
import type { ExogenousStream } from './exogenous';
import { SimClock } from './clock';
import { CrowdManager } from './crowd/crowdManager';
import { assignLayer } from './dispatch/hungarian';
import { ElevatorManager } from './elevator/elevatorManager';
import { buildRouteWithAlternatives, classifyTurnAction, findPath, getEdgeLengthMm } from './graph/pathfinder';
import { computeKpis, SafetyEpisodeTracker } from './kpi/kpiTracker';
import { cloneParams, DEFAULT_PARAMS, getDefaultSwitches } from './params';
import { RobotCommandHandler } from './protocol/commandHandler';
import { ReservationTable, reservePath, spaceTimeAStarWithMeta } from './reservation/stAstar';
import { SeededRNG } from './rng';
import { TaskManager } from './tasks/taskManager';
import { TrafficManager } from './traffic/trafficManager';
import type {
  Alert,
  Decision,
  I18nEntry,
  MapData,
  MapEdge,
  MapNode,
  NewTaskInput,
  Params,
  Priority,
  Robot,
  RobotInit,
  Route,
  RouteLeg,
  ScenarioDef,
  ScenarioEvent,
  SimCommand,
  SimGroup,
  SimMode,
  SimSwitches,
  Simulation,
  Snapshot,
  Task,
} from './types';

export class SimulationEngine implements Simulation {
  private map!: MapData;
  private nodeMap = new Map<string, MapNode>();
  private edgeMap = new Map<string, MapEdge>();
  private floorZ = new Map<string, number>();
  private params: Params = cloneParams(DEFAULT_PARAMS);
  private seed = 20261216;
  private mode: 'smart' | 'baseline' = 'smart';
  private group: SimGroup = 'smart';
  private switches: SimSwitches = getDefaultSwitches('smart');
  private scenarioId = 'free';

  private clock = new SimClock();
  private bus = new EventBus();
  private rng = new SeededRNG(20261216);
  private tasks!: TaskManager;
  private elevators!: ElevatorManager;
  private traffic!: TrafficManager;
  private crowd!: CrowdManager;
  private reservations = new ReservationTable();

  private robots = new Map<string, Robot>();
  private decisions: Decision[] = [];
  private alerts: Alert[] = [];
  private alertSeq = 0;
  private routeSeq = 0;
  private arrivalTracker = new SafetyEpisodeTracker();
  private commandHandler = new RobotCommandHandler();
  private collisionCount = 0;
  private p0PreemptionCount = 0;
  private windowNoSafeStopCount = 0;
  private p0AlertedTasks = new Set<string>();
  private lastDispatchT = -999;
  private lastStateBroadcastT = -999;
  private blockedEdges = new Set<string>();
  private pendingDisinfect = new Set<string>();
  private waitTimerByRobot = new Map<string, number>();
  private retreatModeRobots = new Set<string>();
  private arrivedAutoHandoverAt = new Map<string, number>();

  // Scenario playback
  private pendingScenarioEvents: ScenarioEvent[] = [];
  private automatedUiCue?: {
    target: string;
    label: string;
    key?: string;
    params?: Record<string, string | number>;
    untilT: number;
  };
  private onCameraPreset?: (preset: string) => void;

  // Background random task generator (Free Mode)
  private bgTasksPerHour = 0;
  private nextBgTaskT = Infinity;

  load(map: MapData, robotsInit: RobotInit[], params: Params = DEFAULT_PARAMS, seed = 20261216, startClock = '08:30'): void {
    this.map = structuredClone(map);
    this.params = cloneParams(params);
    this.seed = seed;
    this.rng = new SeededRNG(seed);
    this.clock.reset(startClock);
    this.bus.clear();
    this.reservations.clearAll();

    this.nodeMap.clear();
    this.edgeMap.clear();
    this.floorZ.clear();
    for (const f of this.map.floors) this.floorZ.set(f.id, f.z);
    for (const n of this.map.nodes) this.nodeMap.set(n.id, n);
    for (const e of this.map.edges) this.edgeMap.set(e.id, e);

    this.tasks = new TaskManager(this.map, this.params, this.bus);
    this.elevators = new ElevatorManager(this.map, this.params, this.bus);
    this.traffic = new TrafficManager(this.map, this.params, this.bus);
    this.crowd = new CrowdManager(this.map, this.params, this.rng, this.bus);

    this.robots.clear();
    this.decisions = [];
    this.alerts = [];
    this.alertSeq = 0;
    this.routeSeq = 0;
    this.collisionCount = 0;
    this.p0PreemptionCount = 0;
    this.windowNoSafeStopCount = 0;
    this.p0AlertedTasks.clear();
    this.arrivalTracker.clear();
    this.commandHandler.clear();
    this.lastDispatchT = -999;
    this.lastStateBroadcastT = -999;
    this.blockedEdges.clear();
    this.pendingDisinfect.clear();
    this.waitTimerByRobot.clear();
    this.retreatModeRobots.clear();
    this.arrivedAutoHandoverAt.clear();
    this.pendingScenarioEvents = [];
    this.automatedUiCue = undefined;

    for (const ri of robotsInit) {
      const node = this.nodeMap.get(ri.node) ?? this.map.nodes[0];
      const robot: Robot = {
        id: ri.id,
        floor: node.floor,
        nodeId: node.id,
        x: node.x,
        y: node.y,
        headingDeg: 0,
        speed: 0,
        battery: ri.battery,
        state: 'IDLE',
        isolationCapable: ri.isolationCapable ?? false,
        extended: false,
        clampProgress: 0,
        routeLegIndex: 0,
        heldResources: [node.id],
        loadedTimeS: 0,
        emptyDistanceMm: 0,
        loadedDistanceMm: 0,
        totalActiveTimeS: 0,
        replanCount: 0,
      };
      this.robots.set(robot.id, robot);
      this.traffic.claimInitialNode(robot.id, node.id);
    }

    if (this.bgTasksPerHour > 0) {
      this.scheduleNextBgTask();
    } else {
      this.nextBgTaskT = Infinity;
    }
  }

  loadScenario(
    scenario: ScenarioDef,
    map: MapData,
    params: Params = DEFAULT_PARAMS,
    mode?: SimMode,
    onCameraPreset?: (p: string) => void,
    exogenousStream?: ExogenousStream
  ): void {
    if (mode) this.setMode(mode);
    this.scenarioId = scenario.id;
    this.onCameraPreset = onCameraPreset;
    this.load(map, scenario.robots, params, scenario.seed, scenario.startClock);
    this.scenarioId = scenario.id;
    this.crowd.setProfile(scenario.crowdProfile);
    if (exogenousStream) {
      this.crowd.setExogenousStream(exogenousStream);
      this.pendingScenarioEvents = [...exogenousStream.scenarioEvents].sort((a, b) => a.t - b.t);
    } else {
      this.crowd.setExogenousStream(undefined);
      this.pendingScenarioEvents = [...scenario.events].sort((a, b) => a.t - b.t);
    }
  }

  setBackgroundRate(tasksPerHour: number): void {
    this.bgTasksPerHour = Math.max(0, tasksPerHour);
    if (this.bgTasksPerHour > 0 && this.nextBgTaskT === Infinity) {
      this.scheduleNextBgTask();
    } else if (this.bgTasksPerHour === 0) {
      this.nextBgTaskT = Infinity;
    }
  }

  private scheduleNextBgTask(): void {
    if (this.bgTasksPerHour <= 0) {
      this.nextBgTaskT = Infinity;
      return;
    }
    const meanIntervalS = 3600 / this.bgTasksPerHour;
    const u = Math.max(0.05, this.rng.next());
    this.nextBgTaskT = this.clock.simTimeS + Math.max(5, Math.round(-Math.log(u) * meanIntervalS));
  }

  setMode(mode: SimMode): void {
    const resolved: SimGroup = mode === 'baseline' ? 'legacy' : mode;
    this.group = resolved;
    this.mode = resolved === 'smart' ? 'smart' : 'baseline';
    this.switches = getDefaultSwitches(resolved);
    this.tasks?.setScoreOptions({
      useAging: this.switches.useAging,
      useDueScore: this.switches.useDueScore,
    });
  }

  getGroup(): SimGroup {
    return this.group;
  }

  getSwitches(): SimSwitches {
    return { ...this.switches };
  }

  setSwitches(patch: Partial<SimSwitches>): void {
    this.switches = { ...this.switches, ...patch };
    this.tasks?.setScoreOptions({
      useAging: this.switches.useAging,
      useDueScore: this.switches.useDueScore,
    });
  }

  getMode(): 'smart' | 'baseline' {
    return this.mode;
  }

  on(topic: string, fn: (msg: unknown) => void): () => void {
    return this.bus.on(topic, (msg) => fn(msg));
  }

  submitTask(input: NewTaskInput): { ok: boolean; taskId?: string; error?: string } {
    const res = this.tasks.submit(input, this.clock.simTimeS);
    if (!res.ok) return res;
    const task = this.tasks.getTask(res.taskId!)!;
    // K1/K7: Record order-time physical ETA estimate
    const orderEta = findPath(this.map, task.originNode, task.destNode, {
      params: this.params,
      algorithm: this.group === 'legacy' ? 'dijkstra' : 'astar',
      loaded: true,
      isolation: task.clinicalFlags.isolation,
      crowdRhoByZone: this.group === 'legacy' ? undefined : this.crowd.getRhoByZone(),
      elevatorWaitMinByIdAndFloor: this.switches.useElevatorForecast ? this.elevators.getAllPredictedWaits() : undefined,
      ignoreCrowd: this.group === 'legacy',
      ignoreTurns: true,
      ignoreComfort: true,
      blockedEdges: this.blockedEdges,
    });
    if (orderEta.found) {
      task.etaAtOrderS = Math.round(orderEta.totalEtaS * 10) / 10;
    }

    // Trigger immediate dispatch/preemption only for P0 (P1-P4 wait for next 1s batch cycle so simultaneous orders batch together)
    if (task.priority === 'P0') {
      this.dispatchP0Tasks();
    }
    return res;
  }

  command(cmd: SimCommand): { ok: boolean; error?: string } {
    const nowS = this.clock.simTimeS;
    switch (cmd.type) {
      case 'RELEASE_BRAKE': {
        const t = this.tasks.getTask(cmd.taskId);
        if (!t) return { ok: false, error: 'Task not found' };
        t.brakeReleased = true;
        t.timeline.push({ t: nowS, event: 'BRAKE_RELEASED', detail: 'Bed brake released' });
        return { ok: true };
      }
      case 'CONFIRM_ESCORT': {
        const t = this.tasks.getTask(cmd.taskId);
        if (!t) return { ok: false, error: 'Task not found' };
        t.escortArrived = true;
        t.timeline.push({ t: nowS, event: 'ESCORT_ARRIVED', detail: 'Clinical escort present' });
        return { ok: true };
      }
      case 'CONFIRM_DEPART': {
        const t = this.tasks.getTask(cmd.taskId);
        if (!t) return { ok: false, error: 'Task not found' };
        if (t.status !== 'READY') return { ok: false, error: `Cannot depart in status ${t.status}` };
        if (t.clinicalFlags.escort && !t.escortArrived) {
          return { ok: false, error: 'Clinical escort has not confirmed arrival' };
        }
        const robot = t.robotId ? this.robots.get(t.robotId) : undefined;
        if (!robot) return { ok: false, error: 'Assigned robot missing' };

        this.tasks.transition(t.taskId, 'IN_TRANSIT', nowS, 'Nurse confirmed departure');
        robot.state = 'TRANSIT';
        this.planRobotLegToGoal(robot, t.destNode, true, t);
        return { ok: true };
      }
      case 'PAUSE_TASK': {
        const t = this.tasks.getTask(cmd.taskId);
        if (!t) return { ok: false, error: 'Task not found' };
        if (t.status !== 'IN_TRANSIT') return { ok: false, error: `Cannot pause in ${t.status}` };
        this.tasks.transition(t.taskId, 'PAUSED', nowS, 'Paused by operator');
        const r = t.robotId ? this.robots.get(t.robotId) : undefined;
        if (r) r.speed = 0;
        return { ok: true };
      }
      case 'RESUME_TASK': {
        const t = this.tasks.getTask(cmd.taskId);
        if (!t) return { ok: false, error: 'Task not found' };
        if (t.status !== 'PAUSED') return { ok: false, error: `Cannot resume in ${t.status}` };
        this.tasks.transition(t.taskId, 'IN_TRANSIT', nowS, 'Resumed by operator');
        return { ok: true };
      }
      case 'OPERATIONAL_STOP': {
        const t = this.tasks.getTask(cmd.taskId);
        if (!t) return { ok: false, error: 'Task not found' };
        if (t.status === 'IN_TRANSIT') {
          this.tasks.transition(t.taskId, 'PAUSED', nowS, `Controlled operational stop by ${cmd.by} (Not E-Stop)`);
          const r = t.robotId ? this.robots.get(t.robotId) : undefined;
          if (r) r.speed = 0;
          return { ok: true };
        }
        return { ok: false, error: `Operational stop only applies during transit (current: ${t.status})` };
      }
      case 'CANCEL_TASK': {
        const t = this.tasks.getTask(cmd.taskId);
        if (!t) return { ok: false, error: 'Task not found' };
        // Tech Doc 5.7 & v1.1 R1: cannot cancel IN_TRANSIT
        if (!['QUEUED', 'ASSIGNED', 'TO_PICKUP', 'DOCKING', 'READY'].includes(t.status)) {
          return { ok: false, error: `Cannot cancel task in status ${t.status}` };
        }
        const nextSt = this.tasks.requestCancel(t.taskId, nowS, 'Cancelled by user');
        if (nextSt === 'CANCEL_REQUESTED' && t.robotId) {
          const r = this.robots.get(t.robotId);
          if (r) {
            r.speed = 0;
            r.routeGen = (r.routeGen ?? 0) + 1;
            this.commandHandler.setRobotGen(r.id, r.routeGen);
            this.traffic.revokeUnusedPermits(r.id, nowS);
            this.releaseRobotFromTask(r);
          }
          this.tasks.confirmCancelAreaCleared(t.taskId, nowS, 'Robot stopped and area cleared');
        } else if (t.robotId) {
          const r = this.robots.get(t.robotId);
          if (r) this.releaseRobotFromTask(r);
        }
        return { ok: true };
      }
      case 'REROUTE_TASK': {
        const t = this.tasks.getTask(cmd.taskId);
        if (!t) return { ok: false, error: 'Task not found' };
        const dest = this.nodeMap.get(cmd.destNode);
        if (!dest || dest.closed) return { ok: false, error: 'Invalid destination' };
        t.destNode = dest.id;
        t.destLabel = dest.dept ? `${dest.dept} (${dest.floor})` : (dest.label ?? dest.id);
        t.timeline.push({ t: nowS, event: 'REROUTED', detail: `New destination: ${t.destLabel}` });
        const r = t.robotId ? this.robots.get(t.robotId) : undefined;
        if (r && (t.status === 'IN_TRANSIT' || t.status === 'PAUSED')) {
          if (t.status === 'PAUSED') this.tasks.transition(t.taskId, 'IN_TRANSIT', nowS, 'Resumed after reroute');
          const route = this.planRobotLegToGoal(r, t.destNode, true, t);
          if (route) {
            t.etaAtRerouteS = route.totalEtaS;
            t.etaAtRerouteRefT = nowS;
          }
        }
        return { ok: true };
      }
      case 'SWITCH_MANUAL': {
        const t = this.tasks.getTask(cmd.taskId);
        if (!t) return { ok: false, error: 'Task not found' };
        if (!['IN_TRANSIT', 'PAUSED'].includes(t.status)) {
          return { ok: false, error: `Cannot switch to manual in ${t.status}` };
        }
        this.tasks.transition(t.taskId, 'MANUAL', nowS, 'Handed over to manual push mode');
        if (t.robotId) {
          const r = this.robots.get(t.robotId);
          if (r) this.releaseRobotFromTask(r);
        }
        return { ok: true };
      }
      case 'CONFIRM_HANDOVER': {
        const t = this.tasks.getTask(cmd.taskId);
        if (!t) return { ok: false, error: 'Task not found' };
        if (t.status !== 'ARRIVED') return { ok: false, error: `Task is not ARRIVED (${t.status})` };
        this.tasks.transition(t.taskId, 'UNDOCKING', nowS, 'Receiving department confirmed handover');
        t.undockingProgressS = 0;
        const r = t.robotId ? this.robots.get(t.robotId) : undefined;
        if (r) r.state = 'UNDOCKING';
        return { ok: true };
      }
      case 'OVERRIDE_PRIORITY': {
        const t = this.tasks.getTask(cmd.taskId);
        if (!t) return { ok: false, error: 'Task not found' };
        if (cmd.priority === 'P0') {
          this.tasks.upgradeToP0(t.taskId, nowS, cmd.reason);
        } else {
          t.priority = cmd.priority;
          t.timeline.push({ t: nowS, event: 'PRIORITY_OVERRIDE', detail: `${cmd.priority}: ${cmd.reason}` });
          this.tasks.recomputeScores(nowS);
        }
        if (cmd.priority === 'P0' && ['QUEUED', 'ASSIGNED', 'TO_PICKUP'].includes(t.status)) {
          this.dispatchP0Tasks();
        }
        return { ok: true };
      }
      case 'REASSIGN_TASK': {
        const t = this.tasks.getTask(cmd.taskId);
        const r = this.robots.get(cmd.robotId);
        if (!t || !r) return { ok: false, error: 'Task or robot not found' };
        if (!['QUEUED', 'ASSIGNED', 'TO_PICKUP'].includes(t.status)) {
          return { ok: false, error: 'Cannot reassign once docked or in transit' };
        }
        if (t.robotId && t.robotId !== r.id) {
          const oldR = this.robots.get(t.robotId);
          if (oldR) this.releaseRobotFromTask(oldR);
        }
        if (r.taskId && r.taskId !== t.taskId) {
          const oldT = this.tasks.getTask(r.taskId);
          if (oldT && oldT.status === 'TO_PICKUP') {
            this.tasks.transition(oldT.taskId, 'QUEUED', nowS, `Reassigned ${r.id} manually`);
            oldT.robotId = undefined;
          }
          this.releaseRobotFromTask(r);
        }
        this.assignTaskToRobot(t, r, [`Manual assignment: ${cmd.reason}`], false);
        return { ok: true };
      }
      case 'ROBOT_ESTOP': {
        const r = this.robots.get(cmd.robotId);
        if (!r) return { ok: false, error: 'Robot not found' };
        r.state = 'ESTOP';
        r.speed = 0;
        r.estopUntil = nowS + (cmd.durationS ?? 120);
        this.emitAlert({
          t: nowS,
          level: 'critical',
          code: 'ESTOP',
          robotId: r.id,
          taskId: r.taskId,
          floor: r.floor,
          x: r.x,
          y: r.y,
          text: `Robot ${r.id} triggered Emergency Stop (E-STOP)`,
        });
        // Trigger replanning for other moving robots
        this.replanOtherRobots(r.id);
        return { ok: true };
      }
      case 'ROBOT_CLEAR_ESTOP': {
        const r = this.robots.get(cmd.robotId);
        if (!r) return { ok: false, error: 'Robot not found' };
        r.estopUntil = undefined;
        r.stuckSimulated = false;
        r.state = r.taskId ? (this.tasks.getTask(r.taskId)?.status === 'IN_TRANSIT' ? 'TRANSIT' : 'TO_PICKUP') : 'IDLE';
        return { ok: true };
      }
      case 'ROBOT_OFFLINE': {
        const r = this.robots.get(cmd.robotId);
        if (!r) return { ok: false, error: 'Robot not found' };
        if (cmd.offline) {
          r.state = 'OFFLINE';
          r.speed = 0;
          this.emitAlert({
            t: nowS,
            level: 'critical',
            code: 'OFFLINE',
            robotId: r.id,
            floor: r.floor,
            x: r.x,
            y: r.y,
            text: `Robot ${r.id} went OFFLINE`,
          });
        } else {
          r.state = r.taskId ? 'TO_PICKUP' : 'IDLE';
        }
        return { ok: true };
      }
      case 'ROBOT_STUCK': {
        const r = this.robots.get(cmd.robotId);
        if (!r) return { ok: false, error: 'Robot not found' };
        r.stuckSimulated = cmd.stuck;
        if (cmd.stuck) {
          r.speed = 0;
          this.emitAlert({
            t: nowS,
            level: 'warn',
            code: 'STUCK',
            robotId: r.id,
            floor: r.floor,
            x: r.x,
            y: r.y,
            text: `Robot ${r.id} reported stuck / zero velocity`,
          });
        }
        return { ok: true };
      }
      case 'ROBOT_SEND_HOME': {
        const r = this.robots.get(cmd.robotId);
        if (!r || r.taskId) return { ok: false, error: 'Robot busy or not found' };
        this.sendRobotToNearestType(r, r.battery < this.params.minBatteryDispatch ? 'charge' : 'standby');
        return { ok: true };
      }
      case 'CLOSE_EDGE': {
        const e = this.edgeMap.get(cmd.edgeId);
        if (!e) return { ok: false, error: 'Edge not found' };
        e.closed = cmd.closed;
        if (cmd.closed) this.blockedEdges.add(e.id);
        else this.blockedEdges.delete(e.id);
        this.replanOtherRobots('');
        return { ok: true };
      }
      case 'WET_EDGE': {
        const e = this.edgeMap.get(cmd.edgeId);
        if (!e) return { ok: false, error: 'Edge not found' };
        e.wetFloor = cmd.wet;
        this.replanOtherRobots('');
        return { ok: true };
      }
      case 'CROWD_SURGE': {
        this.crowd.injectSurge(cmd.zoneId, cmd.rho, cmd.durationS, nowS);
        return { ok: true };
      }
      case 'ELEVATOR_QUEUE_OVERRIDE': {
        this.elevators.injectQueue(cmd.elevatorId, cmd.floor, cmd.extraBeds, cmd.extraPeople);
        this.replanOtherRobots('');
        return { ok: true };
      }
      case 'ELEVATOR_FAULT': {
        this.elevators.setFault(cmd.elevatorId, cmd.fault);
        if (cmd.fault) {
          this.emitAlert({
            t: nowS,
            level: 'critical',
            code: 'ELEVATOR',
            text: `Elevator ${cmd.elevatorId} fault injected — rerouting fleet`,
          });
        }
        this.replanOtherRobots('');
        return { ok: true };
      }
      case 'UPDATE_PARAMS': {
        this.params = { ...this.params, ...cmd.patch };
        this.tasks.updateParams(this.params);
        this.elevators.updateParams(this.params);
        this.traffic.updateParams(this.params);
        return { ok: true };
      }
      case 'ACKNOWLEDGE_ALERT': {
        const a = this.alerts.find((x) => x.id === cmd.alertId);
        if (a) a.acknowledged = true;
        return { ok: true };
      }
    }
  }

  /**
   * Advances simulation by dtS (standard 0.1s fixed step, Spec Section 2 & 6).
   */
  step(dtS: number): void {
    const subSteps = Math.max(1, Math.round(dtS / 0.1));
    const stepSize = dtS / subSteps;
    for (let i = 0; i < subSteps; i++) {
      this.stepOnce(stepSize);
    }
  }

  private stepOnce(dtS: number): void {
    this.clock.advance(dtS);
    const nowS = this.clock.simTimeS;

    // 1. Process Scenario Events
    while (this.pendingScenarioEvents.length > 0 && this.pendingScenarioEvents[0].t <= nowS + 1e-6) {
      const ev = this.pendingScenarioEvents.shift()!;
      this.executeScenarioEvent(ev, nowS);
    }

    // 2. Background task generator (Free Mode)
    if (nowS >= this.nextBgTaskT) {
      this.spawnBackgroundTask();
      this.scheduleNextBgTask();
    }

    // 3. Crowd update every 5s
    this.crowd.step(nowS, this.clock.hourOfDay, (elevId, floor, people) => {
      const car = this.elevators.getCars().find((c) => c.id === elevId);
      const curPeople = car?.hallQueue[floor]?.people ?? 0;
      const next = Math.min(18, Math.max(0, curPeople + people));
      this.elevators.setHallPeople(elevId, floor, next);
    });

    // 4. Advance Elevators
    const robotTargetFloors = new Map<string, string>();
    for (const r of this.robots.values()) {
      if (r.elevatorTargetFloor) robotTargetFloors.set(r.id, r.elevatorTargetFloor);
    }
    const elevEvents = this.elevators.step(dtS, nowS, robotTargetFloors);
    for (const ev of elevEvents.readyToBoard) {
      const r = this.robots.get(ev.robotId);
      if (!r) continue;
      this.traffic.releaseAll(r.id);
      r.floor = 'IN_ELEVATOR';
      r.waitingReason = undefined;
      r.elevatorWaitStartedAt = undefined;
      const task = r.taskId ? this.tasks.getTask(r.taskId) : undefined;
      if (task) task.subStatus = 'inElevator';
    }
    for (const ev of elevEvents.arrivedAtTarget) {
      const r = this.robots.get(ev.robotId);
      if (!r) continue;
      const leg = r.route?.legs[r.routeLegIndex];
      const exitNodeId = leg?.to ?? this.map.elevators.find((e) => e.id === ev.elevatorId)?.lobbies[ev.floor];
      if (exitNodeId) {
        const exitNode = this.nodeMap.get(exitNodeId)!;
        r.floor = exitNode.floor;
        r.nodeId = exitNode.id;
        r.x = exitNode.x;
        r.y = exitNode.y;
        this.traffic.claimInitialNode(r.id, exitNode.id);
      }
      r.elevatorId = undefined;
      r.elevatorTargetFloor = undefined;
      r.waitingReason = undefined;
      r.routeLegIndex++;

      const task = r.taskId ? this.tasks.getTask(r.taskId) : undefined;
      if (task) task.subStatus = 'moving';

      // Re-reserve remaining route via Rolling-Window Prioritized ST-A* on destination floor
      if (this.switches.useSpaceTimeReservation && r.route && r.routeLegIndex < r.route.legs.length) {
        this.applySpaceTimeForCurrentFloor(r, task);
      }
    }

    // 5. Periodic Permit Revokes, 1s Dispatch & Deadlock Check (Spec 6.1, T4, T5)
    this.traffic.stepPermitRevokes(nowS);
    if (nowS - this.lastDispatchT >= this.params.dispatchIntervalS - 1e-6) {
      this.lastDispatchT = nowS;
      this.reservations.clearBefore(Math.floor(nowS) - 2);
      this.tasks.checkTimeouts(nowS, (a) => this.emitAlert(a));
      this.runDispatchCycle();
      // Retry held robots & returning/off-standby idle robots at 1 Hz (matching dispatchIntervalS)
      for (const r of this.robots.values()) {
        if (r.edgeId || r.floor === 'IN_ELEVATOR' || r.waitingReason === 'elevator') continue;
        if (r.route && r.routeLegIndex < r.route.legs.length) continue;
        if ((r.state === 'TO_PICKUP' || r.state === 'TRANSIT') && r.taskId) {
          const tk = this.tasks.getTask(r.taskId);
          if (tk) {
            const tgt = r.state === 'TRANSIT' ? tk.destNode : tk.originNode;
            this.planRobotLegToGoal(r, tgt, r.state === 'TRANSIT', tk);
          }
        } else if (r.state === 'RETURNING') {
          const curN = this.nodeMap.get(r.nodeId);
          if (!this.pendingDisinfect.has(r.id) && curN?.type !== 'standby' && curN?.type !== 'charge') {
            this.sendRobotToNearestType(r, r.battery < this.params.minBatteryDispatch ? 'charge' : 'standby');
          }
        } else if (r.state === 'IDLE') {
          const curN = this.nodeMap.get(r.nodeId);
          if (curN && curN.type !== 'standby' && curN.type !== 'charge') {
            this.sendRobotToNearestType(r, r.battery < this.params.minBatteryDispatch ? 'charge' : 'standby');
          }
        }
      }
      this.traffic.pruneStaleWaits();
      this.runDeadlockResolution(nowS);
    }

    // 6. Advance Robots (0.1s kinematics, docking, undocking, battery)
    this.stepRobots(dtS, nowS);

    // 7. Safety Invariant & K5 Episode Tracking
    const robotsArr = Array.from(this.robots.values());
    this.arrivalTracker.step(robotsArr, nowS, this.params.collisionDistMm, this.params.nearMissDistMm);
    const violation = this.traffic.checkSafetyInvariants(robotsArr);
    if (violation) {
      this.collisionCount++;
      this.emitAlert({
        t: nowS,
        level: 'critical',
        code: 'DEADLOCK',
        text: `Safety invariant violation: ${violation}`,
      });
    }

    // 8. Emit robot telemetry at 2 Hz (every 0.5s, Spec Section 2)
    if (nowS - this.lastStateBroadcastT >= 0.5 - 1e-6) {
      this.lastStateBroadcastT = nowS;
      for (const r of this.robots.values()) {
        this.bus.emit(`robot/${r.id}/state`, { ...r });
      }
    }
  }

  private executeScenarioEvent(ev: ScenarioEvent, nowS: number): void {
    switch (ev.type) {
      case 'task': {
        if (!ev.origin || !ev.dest) return;
        const originNode = this.resolveLocationToNode(ev.origin, 'bed') ?? ev.origin;
        const destNode = this.resolveLocationToNode(ev.dest, 'dept') ?? ev.dest;
        const bedId = ev.bedId ?? (this.nodeMap.get(originNode)?.beds?.[0] ?? ev.origin);
        const res = this.submitTask({
          type: ev.taskType ?? (ev.priority === 'P0' ? 'surgery' : 'exam'),
          originNode,
          destNode,
          bedId,
          priority: ev.priority ?? 'P2',
          clinicalFlags: {
            escort: ev.clinicalFlags?.escort ?? false,
            oxygen: ev.clinicalFlags?.oxygen ?? false,
            isolation: ev.clinicalFlags?.isolation ?? false,
            infusionPump: ev.clinicalFlags?.infusionPump ?? false,
          },
          createdBy: 'NURSE-AUTO',
          source: 'scenario',
          autoConfirmAfterS: ev.autoConfirmAfterS ?? 25,
        });
        if (res.ok) {
          this.automatedUiCue = {
            target: 'new_order',
            label: `Auto-order ${res.taskId} (${ev.priority ?? 'P2'})`,
            key: 'cue.autoOrder',
            params: { taskId: res.taskId ?? '', priority: ev.priority ?? 'P2' },
            untilT: nowS + 3,
          };
        }
        break;
      }
      case 'crowd_surge': {
        if (ev.zone) {
          this.crowd.injectSurge(ev.zone, ev.rho ?? 0.9, ev.durationS ?? 300, nowS);
        }
        break;
      }
      case 'elevator_queue': {
        if (ev.elevatorId && ev.floor) {
          this.elevators.injectQueue(ev.elevatorId, ev.floor, ev.extraBeds ?? 0, ev.extraPeople ?? 0);
        }
        break;
      }
      case 'close_edge': {
        if (ev.edgeId) {
          this.command({ type: 'CLOSE_EDGE', edgeId: ev.edgeId, closed: ev.closed ?? true });
        }
        break;
      }
      case 'robot_estop': {
        if (ev.robotId) {
          this.command({ type: 'ROBOT_ESTOP', robotId: ev.robotId, durationS: ev.durationS ?? 60 });
        }
        break;
      }
      case 'camera': {
        if (ev.preset && this.onCameraPreset) {
          this.onCameraPreset(ev.preset);
        }
        break;
      }
    }
  }

  private resolveLocationToNode(nameOrId: string, preferredType?: 'bed' | 'dept'): string | undefined {
    if (this.nodeMap.has(nameOrId)) return nameOrId;
    for (const n of this.map.nodes) {
      if (n.beds?.includes(nameOrId)) return n.id;
      if (n.dept === nameOrId) return n.id;
    }
    if (preferredType) {
      const n = this.map.nodes.find((x) => x.type === preferredType && x.label?.includes(nameOrId));
      if (n) return n.id;
    }
    return undefined;
  }

  private spawnBackgroundTask(): void {
    const bedNodes = this.map.nodes.filter((n) => n.type === 'bed' && !n.closed);
    const deptNodes = this.map.nodes.filter((n) => n.type === 'dept' && !n.closed);
    if (bedNodes.length === 0 || deptNodes.length === 0) return;
    const activeBeds = new Set(
      this.tasks
        .getAllTasks()
        .filter((t) => !['DONE', 'CANCELLED', 'REJECTED', 'FAILED', 'MANUAL'].includes(t.status))
        .map((t) => t.bedId)
    );
    const candidates: { nodeId: string; bedId: string }[] = [];
    for (const bn of bedNodes) {
      for (const bid of bn.beds ?? [bn.id]) {
        if (!activeBeds.has(bid)) candidates.push({ nodeId: bn.id, bedId: bid });
      }
    }
    if (candidates.length === 0) return;
    const picked = this.rng.pick(candidates);
    const dest = this.rng.pick(deptNodes);
    const priority = this.rng.pick(['P1', 'P2', 'P2', 'P3', 'P3', 'P3'] as Priority[]);
    this.submitTask({
      type: priority === 'P1' ? 'surgery' : priority === 'P2' ? 'exam' : 'transfer',
      originNode: picked.nodeId,
      destNode: dest.id,
      bedId: picked.bedId,
      priority,
      clinicalFlags: {
        escort: this.rng.next() < 0.25,
        oxygen: this.rng.next() < 0.2,
        isolation: this.rng.next() < 0.1,
        infusionPump: this.rng.next() < 0.15,
      },
      createdBy: 'WARD-AUTO',
      source: 'random',
      autoConfirmAfterS: this.rng.int(15, 35),
    });
  }

  private isRobotReassignLocked(r: Robot): boolean {
    if (r.state !== 'TO_PICKUP') return true;
    if (r.floor === 'IN_ELEVATOR' || r.waitingReason === 'elevator') return true;
    // A3: lock on final leg before pickup (<= 1 legs remaining)
    if (r.route && r.route.legs.length - r.routeLegIndex <= 1) return true;
    return false;
  }

  private getRemainingRouteEtaS(r: Robot): number {
    if (!r.route || r.routeLegIndex >= r.route.legs.length) return 0;
    const total = r.route.totalEtaS;
    const done = r.routeLegIndex > 0 ? r.route.legs[r.routeLegIndex - 1].etaS : 0;
    return Math.max(0, total - done);
  }

  private runDispatchCycle(): void {
    const nowS = this.clock.simTimeS;
    this.dispatchP0Tasks();

    const queued = this.tasks.getQueuedOrdered(nowS).filter((t) => t.priority !== 'P0');
    if (queued.length === 0) return;

    if (this.group === 'legacy') {
      const candidates = Array.from(this.robots.values()).filter((r) => {
        if (r.state === 'OFFLINE' || r.state === 'ESTOP') return false;
        if (r.battery < this.params.minBatteryDispatch) return false;
        if (r.floor === 'IN_ELEVATOR' || r.waitingReason === 'elevator') return false;
        return r.state === 'IDLE' || r.state === 'RETURNING';
      });
      if (candidates.length > 0) this.runBaselineDispatch(queued, candidates);
      return;
    }

    if (!this.switches.useLayeredAssignment) {
      this.runPriorityGreedyDispatch(queued);
      return;
    }

    // R2 / A1-A3: Strict-Priority Two-Layer Hungarian Assignment (Layer 1: P1, Layer 2: P2-P4)
    const eligiblePool = Array.from(this.robots.values()).filter((r) => {
      if (r.state === 'OFFLINE' || r.state === 'ESTOP') return false;
      if (r.battery < this.params.minBatteryDispatch) return false;
      if (r.floor === 'IN_ELEVATOR' || r.waitingReason === 'elevator') return false;
      if (r.state === 'IDLE' || r.state === 'RETURNING') return true;
      if (this.switches.allowReassign && !this.isRobotReassignLocked(r) && r.taskId) {
        const curT = this.tasks.getTask(r.taskId);
        if (curT && curT.priority !== 'P0') return true;
      }
      return false;
    });
    if (eligiblePool.length === 0) return;

    const p1Queued = queued.filter((t) => t.priority === 'P1');
    const p24Queued = queued.filter((t) => t.priority !== 'P1');

    // Include currently held reassignable P1 tasks in Layer 1 so staying assigned is competing in the matrix
    const p1ActiveHeld: Task[] = [];
    if (this.switches.allowReassign) {
      for (const r of eligiblePool) {
        if (r.state === 'TO_PICKUP' && r.taskId) {
          const curT = this.tasks.getTask(r.taskId);
          if (curT && curT.priority === 'P1' && !p1ActiveHeld.some((x) => x.taskId === curT.taskId)) {
            p1ActiveHeld.push(curT);
          }
        }
      }
    }

    const layer1Tasks = [...p1Queued, ...p1ActiveHeld];
    const usedRobots = this.runSingleLayerHungarian(eligiblePool, layer1Tasks, nowS, true);

    // Layer 2: remaining robots vs ALL P2-P4 tasks (plus held P2-P4 tasks if reassign allowed)
    const remPool = eligiblePool.filter((r) => !usedRobots.has(r.id));
    if (remPool.length === 0 || (p24Queued.length === 0)) return;

    const p24Held: Task[] = [];
    if (this.switches.allowReassign) {
      for (const r of remPool) {
        if (r.state === 'TO_PICKUP' && r.taskId) {
          const curT = this.tasks.getTask(r.taskId);
          if (curT && curT.priority !== 'P0' && curT.priority !== 'P1' && !p24Held.some((x) => x.taskId === curT.taskId)) {
            p24Held.push(curT);
          }
        }
      }
    }
    this.runSingleLayerHungarian(remPool, [...p24Queued, ...p24Held], nowS, false);
  }

  private runSingleLayerHungarian(
    pool: Robot[],
    tasks: Task[],
    nowS: number,
    isP1Layer: boolean
  ): Set<string> {
    const usedRobotIds = new Set<string>();
    if (pool.length === 0 || tasks.length === 0) return usedRobotIds;

    const crowdRho = this.crowd.getRhoByZone();
    const elevWaits = this.switches.useElevatorForecast ? this.elevators.getAllPredictedWaits() : undefined;
    const etaSMatrix: number[][] = [];
    const eligibilityMatrix: boolean[][] = [];

    for (const r of pool) {
      const rowEta: number[] = [];
      const rowElig: boolean[] = [];
      const startN = r.edgeId && r.toNode ? r.toNode : r.nodeId;
      for (const t of tasks) {
        const isoOk = !t.clinicalFlags.isolation || r.isolationCapable;
        if (!isoOk || r.battery < this.params.minBatteryDispatch) {
          rowEta.push(Infinity);
          rowElig.push(false);
          continue;
        }
        const pathRes = findPath(this.map, startN, t.originNode, {
          params: this.params,
          algorithm: 'astar',
          loaded: false,
          isolation: t.clinicalFlags.isolation,
          crowdRhoByZone: crowdRho,
          elevatorWaitMinByIdAndFloor: elevWaits,
          useComfortCost: this.switches.useComfortCost,
          blockedEdges: this.blockedEdges,
        });
        const physicalS = pathRes.found ? pathRes.totalEtaS : Infinity;
        rowEta.push(physicalS);
        rowElig.push(pathRes.found);
      }
      etaSMatrix.push(rowEta);
      eligibilityMatrix.push(rowElig);
    }

    const res = assignLayer(
      pool.map((r) => ({ id: r.id, battery: r.battery, currentTaskId: r.taskId })),
      tasks.map((t) => ({ taskId: t.taskId, dynamicScore: t.dynamicScore ?? this.params.baseScores[t.priority] })),
      etaSMatrix,
      eligibilityMatrix,
      this.params
    );

    const decisionCostTable: Decision['costTable'] = {
      robots: pool.map((r) => r.id),
      tasks: tasks.map((t) => t.taskId),
      matrix: res.costMatrix.map((row) => row.slice(0, tasks.length)),
      etaMatrixMin: etaSMatrix.map((row) => row.map((v) => (Number.isFinite(v) ? Math.round((v / 60) * 100) / 100 : 999))),
      chosenPairs: res.assignments,
    };

    // Execute matches in score descending order so higher-score tasks reserve paths first
    const sortedMatches = [...res.assignments].sort(
      (a, b) => (tasks[b[1]].dynamicScore ?? 0) - (tasks[a[1]].dynamicScore ?? 0)
    );

    for (const [ri, ti] of sortedMatches) {
      const r = pool[ri];
      const t = tasks[ti];
      const newEtaS = etaSMatrix[ri][ti];

      // Already heading to this exact task -> stay assigned
      if (r.taskId === t.taskId && r.state === 'TO_PICKUP') {
        usedRobotIds.add(r.id);
        continue;
      }

      // Check A3 gain if t was already assigned to another robot prevR
      if (t.robotId && t.robotId !== r.id) {
        const prevR = this.robots.get(t.robotId);
        if (prevR && prevR.taskId === t.taskId) {
          const prevRemEtaS = this.getRemainingRouteEtaS(prevR);
          const gainOverPrevS = prevRemEtaS - newEtaS;
          if (gainOverPrevS <= this.params.reassignMinGainS) {
            // Keep prevR on t; skip reassigning r to t for sub-threshold gain
            continue;
          }
          t.reassignCount++;
          t.reassignedEvents.push({
            t: nowS,
            reason: 'reassign',
            fromRobot: prevR.id,
            toRobot: r.id,
            savedS: Math.round(gainOverPrevS),
          });
          this.releaseRobotFromTask(prevR);
        }
      }

      // Check A3 reassign gain hysteresis if robot was already on a task
      if (r.state === 'TO_PICKUP' && r.taskId) {
        const oldT = this.tasks.getTask(r.taskId);
        if (oldT) {
          const sameTier = (isP1Layer && oldT.priority === 'P1') || (!isP1Layer && oldT.priority !== 'P1');
          const oldRemEtaS = this.getRemainingRouteEtaS(r);
          const gainS = oldRemEtaS - newEtaS;
          if (sameTier && gainS <= this.params.reassignMinGainS) {
            usedRobotIds.add(r.id);
            continue;
          }
          // Confirmed reassign: return oldT to QUEUED, bump routeGen, track stats
          oldT.reassignCount++;
          oldT.reassignedEvents.push({
            t: nowS,
            reason: 'reassign',
            fromRobot: r.id,
            savedS: Math.round(gainS),
          });
          r.routeGen = (r.routeGen ?? 0) + 1;
          this.commandHandler.setRobotGen(r.id, r.routeGen);
          this.traffic.revokeUnusedPermits(r.id, nowS);
          this.reservations.clearRobot(r.id);
          this.tasks.transition(oldT.taskId, 'QUEUED', nowS, `Reassigned ${r.id} to ${t.taskId} (gain ${Math.round(gainS)}s)`);
          oldT.robotId = undefined;
          oldT.routeId = undefined;
        }
      }

      const etaMin = Math.round((newEtaS / 60) * 10) / 10;
      const reasons = [`${r.id} assigned via Hungarian C_ij (${etaMin} min to ${t.originLabel})`];
      const reasonEntries: I18nEntry[] = [
        { key: 'decision.hungarianOptimal', params: { robot: r.id, etaMin, origin: t.originLabel } },
      ];
      this.assignTaskToRobot(t, r, reasons, false, decisionCostTable, reasonEntries);
      usedRobotIds.add(r.id);
    }

    return usedRobotIds;
  }

  private runPriorityGreedyDispatch(queued: Task[]): void {
    const priorityRank: Record<Priority, number> = { P0: 0, P1: 1, P2: 2, P3: 3, P4: 4 };
    const ordered = [...queued].sort((a, b) => {
      const rp = priorityRank[a.priority] - priorityRank[b.priority];
      if (rp !== 0) return rp;
      const sa = a.dynamicScore ?? 0;
      const sb = b.dynamicScore ?? 0;
      if (Math.abs(sb - sa) > 1e-6) return sb - sa;
      return a.seq - b.seq;
    });
    const avail = Array.from(this.robots.values()).filter(
      (r) =>
        r.state !== 'OFFLINE' &&
        r.state !== 'ESTOP' &&
        r.battery >= this.params.minBatteryDispatch &&
        r.floor !== 'IN_ELEVATOR' &&
        r.waitingReason !== 'elevator' &&
        (r.state === 'IDLE' || r.state === 'RETURNING')
    );
    const availSet = new Set(avail);
    const crowdRho = this.crowd.getRhoByZone();
    const elevWaits = this.switches.useElevatorForecast ? this.elevators.getAllPredictedWaits() : undefined;

    for (const t of ordered) {
      if (availSet.size === 0) break;
      let bestR: Robot | undefined;
      let bestCost = Infinity;
      for (const r of availSet) {
        if (t.clinicalFlags.isolation && !r.isolationCapable) continue;
        const p = findPath(this.map, r.nodeId, t.originNode, {
          params: this.params,
          algorithm: 'astar',
          loaded: false,
          isolation: t.clinicalFlags.isolation,
          crowdRhoByZone: crowdRho,
          elevatorWaitMinByIdAndFloor: elevWaits,
          useComfortCost: this.switches.useComfortCost,
          blockedEdges: this.blockedEdges,
        });
        if (p.found && p.totalEtaS < bestCost) {
          bestCost = p.totalEtaS;
          bestR = r;
        }
      }
      if (bestR) {
        availSet.delete(bestR);
        const sec = Math.round(bestCost);
        this.assignTaskToRobot(
          t,
          bestR,
          [`${bestR.id} greedy nearest (${sec}s)`],
          false,
          undefined,
          [{ key: 'decision.baselineGreedy', params: { robot: bestR.id, sec } }]
        );
      }
    }
  }

  private runBaselineDispatch(queued: Task[], candidates: Robot[]): void {
    // Baseline (legacy): FIFO, greedy nearest idle robot, Dijkstra distance only
    const ordered = [...queued].sort((a, b) => a.seq - b.seq);
    const avail = new Set(candidates.filter((r) => r.state === 'IDLE' || r.state === 'RETURNING'));

    for (const t of ordered) {
      if (avail.size === 0) break;
      let bestRobot: Robot | undefined;
      let bestCost = Infinity;
      for (const r of avail) {
        if (t.clinicalFlags.isolation && !r.isolationCapable) continue;
        const p = findPath(this.map, r.nodeId, t.originNode, {
          params: this.params,
          algorithm: 'dijkstra',
          loaded: false,
          ignoreCrowd: true,
          ignoreTurns: true,
          ignoreComfort: true,
          blockedEdges: this.blockedEdges,
        });
        if (p.found && p.totalCost < bestCost) {
          bestCost = p.totalCost;
          bestRobot = r;
        }
      }
      if (bestRobot) {
        avail.delete(bestRobot);
        const sec = Math.round(bestCost);
        this.assignTaskToRobot(
          t,
          bestRobot,
          [`Baseline greedy nearest ${bestRobot.id} (${sec}s)`],
          false,
          undefined,
          [{ key: 'decision.baselineGreedy', params: { robot: bestRobot.id, sec } }]
        );
      }
    }
  }

  private dispatchP0Tasks(): void {
    const nowS = this.clock.simTimeS;
    const p0Queued = this.tasks
      .getAllTasks()
      .filter((t) => t.status === 'QUEUED' && t.priority === 'P0')
      .sort((a, b) => {
        const ta = a.upgradedToP0At ?? a.createdAt;
        const tb = b.upgradedToP0At ?? b.createdAt;
        if (Math.abs(ta - tb) > 1e-6) return ta - tb;
        return a.seq - b.seq;
      });
    if (p0Queued.length === 0) return;

    const crowdRho = this.crowd.getRhoByZone();
    const elevWaits = this.switches.useElevatorForecast ? this.elevators.getAllPredictedWaits() : undefined;

    for (const p0Task of p0Queued) {
      const candidates = Array.from(this.robots.values()).filter((r) => {
        if (r.state === 'OFFLINE' || r.state === 'ESTOP') return false;
        if (r.battery < 15 || r.floor === 'IN_ELEVATOR') return false;
        if (p0Task.clinicalFlags.isolation && !r.isolationCapable) return false;
        if (r.state === 'IDLE' || r.state === 'RETURNING') return true;
        if (this.switches.useP0Preemption && r.state === 'TO_PICKUP' && r.taskId) {
          const curT = this.tasks.getTask(r.taskId);
          return Boolean(curT && curT.priority !== 'P0');
        }
        return false;
      });

      let bestR: Robot | undefined;
      let bestEta = Infinity;
      const useAstar = this.group !== 'legacy';

      for (const r of candidates) {
        const p = findPath(this.map, r.nodeId, p0Task.originNode, {
          params: this.params,
          algorithm: useAstar ? 'astar' : 'dijkstra',
          loaded: false,
          isolation: p0Task.clinicalFlags.isolation,
          crowdRhoByZone: this.group === 'legacy' ? undefined : crowdRho,
          elevatorWaitMinByIdAndFloor: elevWaits,
          ignoreCrowd: this.group === 'legacy',
          useComfortCost: this.group === 'legacy' ? false : this.switches.useComfortCost,
          blockedEdges: this.blockedEdges,
        });
        if (p.found && p.totalEtaS < bestEta) {
          bestEta = p.totalEtaS;
          bestR = r;
        }
      }

      if (!bestR) {
        // R2 / A4 / U5: P0 keeps waiting, raises immediate alert, retries next cycle
        this.bus.emit('dispatch/p0_no_robot_alert', { t: nowS, taskId: p0Task.taskId });
        if (!this.p0AlertedTasks.has(p0Task.taskId)) {
          this.p0AlertedTasks.add(p0Task.taskId);
          this.emitAlert({
            t: nowS,
            level: 'critical',
            code: 'QUEUE_TIMEOUT',
            taskId: p0Task.taskId,
            text: `P0 urgent task ${p0Task.taskId} has no eligible robot; retrying every cycle`,
          });
        }
        continue;
      }

      this.p0AlertedTasks.delete(p0Task.taskId);
      const p0Sec = Math.round(bestEta);
      const reasons: string[] = [
        `P0 Emergency Dispatch: ${bestR.id} (${p0Sec}s ETA)`,
      ];
      const reasonEntries: I18nEntry[] = [
        { key: 'decision.p0Preempt', params: { robot: bestR.id, sec: p0Sec } },
      ];

      if (bestR.taskId) {
        const oldTask = this.tasks.getTask(bestR.taskId);
        if (oldTask && oldTask.status === 'TO_PICKUP') {
          this.p0PreemptionCount++;
          oldTask.reassignCount++;
          oldTask.reassignedEvents.push({ t: nowS, reason: 'p0_preempt', fromRobot: bestR.id });
          bestR.routeGen = (bestR.routeGen ?? 0) + 1;
          this.commandHandler.setRobotGen(bestR.id, bestR.routeGen);
          this.traffic.revokeUnusedPermits(bestR.id, nowS);
          this.tasks.transition(oldTask.taskId, 'QUEUED', nowS, `Preempted by P0 ${p0Task.taskId}`);
          oldTask.robotId = undefined;
          oldTask.routeId = undefined;
          reasons.push(`Returned ${oldTask.taskId} (${oldTask.priority}) to queue preserving score`);
          reasonEntries.push({
            key: 'decision.p0Returned',
            params: { taskId: oldTask.taskId, priority: oldTask.priority },
          });
        }
      }

      this.reservations.clearRobot(bestR.id);
      this.assignTaskToRobot(p0Task, bestR, reasons, true, undefined, reasonEntries);

      // Revoke/replan conflicting lower-priority reservations on same floor if ST-A* active
      if (this.switches.useSpaceTimeReservation) {
        const p0Floor = bestR.floor;
        for (const other of this.robots.values()) {
          if (other.id === bestR.id || !other.route || !other.taskId) continue;
          const ot = this.tasks.getTask(other.taskId);
          if (!ot || ot.priority === 'P0') continue;
          if (other.floor === p0Floor && !other.edgeId) {
            this.reservations.clearRobot(other.id);
            this.applySpaceTimeForCurrentFloor(other, ot);
          }
        }
      }
    }
  }

  private assignTaskToRobot(
    task: Task,
    robot: Robot,
    reasons: string[],
    isPreemption: boolean,
    costTable?: Decision['costTable'],
    reasonEntries: I18nEntry[] = []
  ): void {
    const nowS = this.clock.simTimeS;
    this.retreatModeRobots.delete(robot.id);
    if (task.robotId && task.robotId !== robot.id) {
      const prevOwner = this.robots.get(task.robotId);
      if (prevOwner && prevOwner.taskId === task.taskId) {
        this.releaseRobotFromTask(prevOwner);
      }
    }
    task.robotId = robot.id;
    if (task.status === 'QUEUED') {
      this.tasks.transition(task.taskId, 'ASSIGNED', nowS, `Assigned to ${robot.id}`);
    }
    if (task.status === 'ASSIGNED') {
      this.tasks.transition(task.taskId, 'TO_PICKUP', nowS, `${robot.id} heading to ${task.originLabel}`);
    }
    robot.taskId = task.taskId;
    robot.state = 'TO_PICKUP';

    const route = this.planRobotLegToGoal(robot, task.originNode, false, task);
    if (route) {
      reasons.push(route.explain);
      if (route.explainKey) {
        reasonEntries.push({ key: route.explainKey, params: route.explainParams });
      }
      if (task.etaAtDispatchS === undefined) {
        const dockDur = this.params.dockingStepDurationsS.reduce((a, b) => a + b, 0);
        const transitEst = findPath(this.map, task.originNode, task.destNode, {
          params: this.params,
          algorithm: this.group === 'legacy' ? 'dijkstra' : 'astar',
          loaded: true,
          isolation: task.clinicalFlags.isolation,
          crowdRhoByZone: this.group === 'legacy' ? undefined : this.crowd.getRhoByZone(),
          elevatorWaitMinByIdAndFloor: this.switches.useElevatorForecast ? this.elevators.getAllPredictedWaits() : undefined,
          ignoreCrowd: this.group === 'legacy',
          useComfortCost: this.group === 'legacy' ? false : this.switches.useComfortCost,
          blockedEdges: this.blockedEdges,
        });
        task.etaAtDispatchS = Math.round((route.totalEtaS + dockDur + (transitEst.found ? transitEst.totalEtaS : 0)) * 10) / 10;
      }
    }

    const decision: Decision = {
      t: nowS,
      taskId: task.taskId,
      robotId: robot.id,
      costTable,
      chosenRoute: route?.legs.map((l) => l.to).join(' -> ') ?? task.originNode,
      reasons,
      reasonEntries,
      isPreemption,
    };
    this.decisions.unshift(decision);
    if (this.decisions.length > 80) this.decisions.pop();
    this.bus.emit('dispatch/decision', decision);
  }

  private planRobotLegToGoal(
    robot: Robot,
    goalNodeId: string,
    loaded: boolean,
    task?: Task,
    extraBlockedEdges?: Set<string>
  ): Route | undefined {
    if (!robot.edgeId && robot.floor !== 'IN_ELEVATOR') {
      this.traffic.releaseAll(robot.id);
      this.traffic.claimInitialNode(robot.id, robot.nodeId);
    }
    const startNodeId = robot.edgeId && robot.toNode ? robot.toNode : robot.nodeId;
    const routeId = `R-${String(++this.routeSeq).padStart(4, '0')}`;
    const isLegacy = this.group === 'legacy';
    const isolation = task?.clinicalFlags.isolation ?? false;
    const excludedElevators = new Set(robot.excludedElevatorIds ?? []);
    if (!isLegacy) {
      for (const el of this.map.elevators) {
        if (this.elevators.isFaulty(el.id)) excludedElevators.add(el.id);
      }
    }
    const effectiveBlocked =
      extraBlockedEdges && extraBlockedEdges.size > 0
        ? new Set([...this.blockedEdges, ...extraBlockedEdges])
        : this.blockedEdges;

    const { primary, route } = buildRouteWithAlternatives(
      this.map,
      routeId,
      task?.taskId ?? 'IDLE',
      robot.id,
      startNodeId,
      goalNodeId,
      {
        params: this.params,
        algorithm: isLegacy ? 'dijkstra' : 'astar',
        loaded,
        isolation,
        crowdRhoByZone: this.crowd.getRhoByZone(),
        elevatorWaitMinByIdAndFloor: this.switches.useElevatorForecast ? this.elevators.getAllPredictedWaits() : undefined,
        ignoreCrowd: isLegacy,
        ignoreTurns: isLegacy,
        ignoreComfort: isLegacy,
        useComfortCost: isLegacy ? false : this.switches.useComfortCost,
        startTimeS: this.clock.simTimeS,
        excludedElevatorIds: excludedElevators.size > 0 ? excludedElevators : undefined,
        blockedEdges: effectiveBlocked,
      }
    );

    if (!primary.found || !route) return undefined;

    if (robot.edgeId && robot.fromNode && robot.toNode) {
      // Preserve in-progress edge as legs[0] so arriving at toNode increments routeLegIndex to 1
      route.legs.unshift({
        from: robot.fromNode,
        to: robot.toNode,
        edgeId: robot.edgeId,
        actionAtEnd: 'straight',
        etaS: 2,
      });
    }

    robot.route = route;
    robot.routeLegIndex = 0;
    if (task) {
      task.routeId = route.routeId;
      if (loaded) task.predictedEtaS = route.totalEtaS;
    }

    if (this.switches.useSpaceTimeReservation) {
      this.applySpaceTimeForCurrentFloor(robot, task, true, extraBlockedEdges);
    }

    this.bus.emit(`robot/${robot.id}/route`, route);
    return route;
  }

  private searchSpaceTimeWithFallback(
    floorStart: string,
    floorGoal: string,
    nowSlot: number,
    loaded: boolean,
    robotId: string,
    effectiveBlocked: Set<string>
  ) {
    let stRes = spaceTimeAStarWithMeta(this.map, floorStart, floorGoal, this.reservations, {
      t0: nowSlot,
      horizonS: this.params.stHorizonS,
      holdSlots: this.params.goalHoldSlots,
      minHeadwayS: this.params.minHeadwayS,
      loaded,
      params: this.params,
      crowdRhoByZone: this.crowd.getRhoByZone(),
      blockedEdges: effectiveBlocked,
      ignoreRobot: robotId,
      allowPartialToApprovedWaitZone: true,
    });

    // Fallback extension for sparse approved waiting zones on congested long hospital spines
    if (!stRes.path && stRes.reason === 'no_safe_partial_stop') {
      const extHorizon = Math.max(this.params.stHorizonS, 600);
      if (extHorizon > this.params.stHorizonS) {
        stRes = spaceTimeAStarWithMeta(this.map, floorStart, floorGoal, this.reservations, {
          t0: nowSlot,
          horizonS: extHorizon,
          holdSlots: this.params.goalHoldSlots,
          minHeadwayS: this.params.minHeadwayS,
          loaded,
          params: this.params,
          crowdRhoByZone: this.crowd.getRhoByZone(),
          blockedEdges: effectiveBlocked,
          ignoreRobot: robotId,
          allowPartialToApprovedWaitZone: true,
        });
      }
    }
    return stRes;
  }

  private applySpaceTimeForCurrentFloor(
    robot: Robot,
    task?: Task,
    allowFloorReplan = true,
    extraBlockedEdges?: Set<string>
  ): void {
    if (!robot.route) return;
    const legs = robot.route.legs;
    const idx = robot.edgeId ? robot.routeLegIndex + 1 : robot.routeLegIndex;
    if (idx >= legs.length) return;

    // Find contiguous floor segment up to next elevator leg or final goal
    let endIdx = idx;
    while (endIdx < legs.length && !legs[endIdx].elevatorId) {
      endIdx++;
    }
    if (endIdx === idx) return;

    const floorStart = legs[idx].from;
    const floorGoal = legs[endIdx - 1].to;
    const loaded = robot.state === 'TRANSIT';
    const nowSlot = Math.floor(this.clock.simTimeS);
    const effectiveBlocked =
      extraBlockedEdges && extraBlockedEdges.size > 0
        ? new Set([...this.blockedEdges, ...extraBlockedEdges])
        : this.blockedEdges;

    this.reservations.clearRobot(robot.id);

    // T2 / R4: Register all other robots' current stationary/active node positions before searching
    const activeOthers = Array.from(this.robots.values()).filter(
      (o) => o.id !== robot.id && o.state !== 'OFFLINE' && o.floor !== 'IN_ELEVATOR'
    );
    const stationaryPositions = activeOthers.map((o) => ({
      robotId: o.id,
      nodeId: o.nodeId,
      priority: (o.taskId ? this.tasks.getTask(o.taskId)?.priority : undefined) ?? ('P3' as Priority),
    }));
    this.reservations.registerStationaryPositions(stationaryPositions, nowSlot, 2);

    // Reserve parked standby/charge nodes across horizon so moving robots do not plan T3 partial stops onto occupied bays
    const parkedBayPositions = activeOthers
      .filter((o) => {
        if (o.edgeId || (o.route && o.routeLegIndex < o.route.legs.length)) return false;
        if (o.state !== 'IDLE' && o.state !== 'CHARGING' && o.state !== 'DISINFECTING' && o.state !== 'ESTOP') return false;
        const n = this.nodeMap.get(o.nodeId);
        return Boolean(n && (n.type === 'standby' || n.type === 'charge') && o.nodeId !== floorGoal);
      })
      .map((o) => ({ robotId: o.id, nodeId: o.nodeId, priority: 'P3' as Priority }));
    if (parkedBayPositions.length > 0) {
      this.reservations.registerStationaryPositions(parkedBayPositions, nowSlot, this.params.stHorizonS);
    }

    let stRes = this.searchSpaceTimeWithFallback(floorStart, floorGoal, nowSlot, loaded, robot.id, effectiveBlocked);

    // If trapped at floorStart by existing reservations of robots not physically at floorStart, replan same-floor reservations around this robot
    let clearedOthers: Robot[] = [];
    if (!stRes.path && allowFloorReplan && !robot.edgeId && (stRes.reason === 'no_safe_partial_stop' || stRes.reason === 'start_occupied')) {
      clearedOthers = Array.from(this.robots.values()).filter((o) => {
        if (o.id === robot.id || o.floor !== robot.floor || o.state === 'OFFLINE' || o.floor === 'IN_ELEVATOR') return false;
        if (o.nodeId === floorStart || o.toNode === floorStart) return false;
        if (!o.route) return false;
        const oIdx = o.edgeId ? o.routeLegIndex + 1 : o.routeLegIndex;
        return oIdx < o.route.legs.length;
      });
      if (clearedOthers.length > 0) {
        for (const o of clearedOthers) {
          this.reservations.clearRobot(o.id);
        }
        stRes = this.searchSpaceTimeWithFallback(floorStart, floorGoal, nowSlot, loaded, robot.id, effectiveBlocked);
      }
    }

    const stPath = stRes.path;

    const replanClearedOthers = () => {
      if (clearedOthers.length === 0) return;
      const prioRank: Record<Priority, number> = { P0: 0, P1: 1, P2: 2, P3: 3, P4: 4 };
      clearedOthers.sort((a, b) => {
        const pa = a.taskId ? prioRank[this.tasks.getTask(a.taskId)?.priority ?? 'P4'] : 5;
        const pb = b.taskId ? prioRank[this.tasks.getTask(b.taskId)?.priority ?? 'P4'] : 5;
        return pa - pb;
      });
      for (const o of clearedOthers) {
        const ot = o.taskId ? this.tasks.getTask(o.taskId) : undefined;
        this.applySpaceTimeForCurrentFloor(o, ot, false);
      }
    };

    if (!stPath) {
      if (stRes.reason === 'no_safe_partial_stop') {
        this.windowNoSafeStopCount++;
        this.bus.emit('traffic/window_no_safe_wait', {
          t: this.clock.simTimeS,
          robotId: robot.id,
          floorStart,
          floorGoal,
        });
      }
      if (!robot.edgeId && (stRes.reason === 'start_occupied' || stRes.reason === 'no_safe_partial_stop')) {
        // Keep robot safely held at current node (will replan on next dispatch/traffic cycle)
        robot.route = {
          ...robot.route,
          legs: legs.slice(0, idx),
          usedSpaceTime: true,
        };
      }
      replanClearedOthers();
      return;
    }

    if (stPath && stPath.length >= 2) {
      reservePath(stPath, robot.id, task?.priority ?? 'P3', this.reservations, this.params.goalHoldSlots);
      // Rebuild floor legs from ST-A* path (splitting consecutive non-wait hops)
      const newFloorLegs: RouteLeg[] = [];
      let cumBase = idx > 0 ? legs[idx - 1].etaS : 0;
      for (let i = 0; i < stPath.length - 1; i++) {
        const a = stPath[i];
        const b = stPath[i + 1];
        if (a.node === b.node) continue; // wait slot handled via tStart on next moving leg
        const edge = this.findEdgeBetween(a.node, b.node);
        if (!edge) continue;
        const dur = Math.max(1, b.t - a.t);
        cumBase += dur;
        newFloorLegs.push({
          from: a.node,
          to: b.node,
          edgeId: edge.id,
          actionAtEnd: 'straight',
          etaS: cumBase,
          tStart: a.t,
          tEnd: b.t,
        });
      }
      if (newFloorLegs.length > 0) {
        // Preserve turn classification on ST-A* legs for K6 loaded smoothness tracking
        for (let k = 0; k < newFloorLegs.length - 1; k++) {
          const nFrom = this.nodeMap.get(newFloorLegs[k].from);
          const nMid = this.nodeMap.get(newFloorLegs[k].to);
          const nNext = this.nodeMap.get(newFloorLegs[k + 1].to);
          if (nFrom && nMid && nNext) {
            newFloorLegs[k].actionAtEnd = classifyTurnAction(nFrom, nMid, nNext);
          }
        }
        if (stRes.isPartial) {
          newFloorLegs[newFloorLegs.length - 1].actionAtEnd = 'stop';
          robot.route.legs = [...legs.slice(0, idx), ...newFloorLegs];
        } else {
          const tail = legs.slice(endIdx);
          if (tail.length > 0 && tail[0].elevatorId) {
            newFloorLegs[newFloorLegs.length - 1].actionAtEnd = `elevator_${tail[0].elevatorId}`;
          } else {
            newFloorLegs[newFloorLegs.length - 1].actionAtEnd = 'stop';
          }
          robot.route.legs = [...legs.slice(0, idx), ...newFloorLegs, ...tail];
        }
        robot.route.usedSpaceTime = true;
      }
    }
    replanClearedOthers();
  }

  private findEdgeBetween(a: string, b: string): MapEdge | undefined {
    for (const e of this.map.edges) {
      if ((e.a === a && e.b === b) || (!e.oneWay && e.a === b && e.b === a)) {
        return e;
      }
    }
    return undefined;
  }

  private runDeadlockResolution(nowS: number): void {
    const robotNodes: Record<string, string> = {};
    const robotPriorities: Record<string, Priority> = {};
    const robotBusyMoving: Record<string, boolean> = {};
    for (const r of this.robots.values()) {
      robotNodes[r.id] = r.nodeId;
      robotPriorities[r.id] = (r.taskId ? this.tasks.getTask(r.taskId)?.priority : undefined) ?? 'P4';
      robotBusyMoving[r.id] = Boolean(r.edgeId) || r.state === 'DOCKING' || r.state === 'UNDOCKING';
    }

    const ev = this.traffic.detectAndResolveDeadlock(
      nowS,
      robotNodes,
      robotPriorities,
      robotBusyMoving,
      (yielderId, retreatToNode, viaEdgeId) => {
        const yr = this.robots.get(yielderId);
        if (!yr) return;
        // Prepend a temporary retreat leg + replan after reaching retreatToNode
        const retreatLeg: RouteLeg = {
          from: yr.nodeId,
          to: retreatToNode,
          edgeId: viaEdgeId,
          actionAtEnd: 'stop',
          etaS: 5,
        };
        yr.route = {
          routeId: `YIELD-${++this.routeSeq}`,
          taskId: yr.taskId ?? 'YIELD',
          robot: yr.id,
          legs: [retreatLeg],
          totalEtaS: 5,
          explain: `Yielded to ${retreatToNode} to resolve Wait-For cycle`,
          explainKey: 'route.explain.yieldCycle',
          explainParams: { node: retreatToNode },
          alternatives: [],
        };
        yr.routeLegIndex = 0;
        this.retreatModeRobots.add(yr.id);
        this.bus.emit(`robot/${yr.id}/event`, { t: nowS, event: 'YIELD', node: retreatToNode });
      }
    );

    if (ev && !ev.resolved) {
      this.emitAlert({
        t: nowS,
        level: 'critical',
        code: 'DEADLOCK',
        text: `Deadlock cycle [${ev.cycle.join(' -> ')}] could not auto-resolve; operator intervention needed`,
      });
    }
  }

  private stepRobots(dtS: number, nowS: number): void {
    const crowdRho = this.crowd.getRhoByZone();

    for (const r of this.robots.values()) {
      if (r.state === 'OFFLINE') continue;

      if (r.state === 'ESTOP') {
        if (r.estopUntil !== undefined && nowS >= r.estopUntil) {
          r.estopUntil = undefined;
          r.state = r.taskId ? (this.tasks.getTask(r.taskId)?.status === 'IN_TRANSIT' ? 'TRANSIT' : 'TO_PICKUP') : 'IDLE';
        }
        continue;
      }

      if (r.stuckSimulated) {
        r.speed = 0;
        continue;
      }

      // Disinfection stay (Spec 6.2)
      if (r.state === 'DISINFECTING') {
        if (r.disinfectUntil !== undefined && nowS >= r.disinfectUntil) {
          r.disinfectUntil = undefined;
          this.pendingDisinfect.delete(r.id);
          r.state = 'IDLE';
        }
        continue;
      }

      // Charging
      if (r.state === 'CHARGING') {
        r.battery = Math.min(100, r.battery + (this.params.batteryChargePerMin / 60) * dtS);
        if (r.battery >= 95) {
          r.state = 'IDLE';
        }
        continue;
      }

      const task = r.taskId ? this.tasks.getTask(r.taskId) : undefined;
      if (task?.status === 'PAUSED') {
        r.speed = 0;
        continue;
      }

      // DOCKING 7-step progress (56s total, Spec 6.9)
      if (r.state === 'DOCKING' && task) {
        task.dockingProgressS = (task.dockingProgressS ?? 0) + dtS;
        let acc = 0;
        let stepIdx = 6;
        for (let s = 0; s < this.params.dockingStepDurationsS.length; s++) {
          acc += this.params.dockingStepDurationsS[s];
          if (task.dockingProgressS < acc) {
            stepIdx = s;
            break;
          }
        }
        task.dockingStep = stepIdx;
        if (stepIdx >= 2) {
          r.extended = true;
          r.clampProgress = Math.min(1, r.clampProgress + dtS / 3);
        }
        if (task.dockingProgressS >= acc) {
          r.extended = true;
          r.clampProgress = 1;
          r.state = 'READY';
          this.tasks.transition(task.taskId, 'READY', nowS, 'Docking self-check passed');
          this.bus.emit(`robot/${r.id}/event`, { t: nowS, event: 'DOCKED', taskId: task.taskId });
        }
        continue;
      }

      // READY: waiting nurse confirmation (or autoConfirm for scenario/random)
      if (r.state === 'READY' && task) {
        if (task.source !== 'nurse') {
          const autoWait = task.autoConfirmAfterS ?? 20;
          const readyEntry = task.timeline.find((tl) => tl.event === 'READY');
          if (readyEntry && nowS - readyEntry.t >= autoWait) {
            task.brakeReleased = true;
            task.escortArrived = true;
            this.automatedUiCue = {
              target: 'confirm_depart',
              label: `Auto-confirm departure: ${task.taskId}`,
              key: 'cue.autoConfirmDepart',
              params: { taskId: task.taskId },
              untilT: nowS + 2.5,
            };
            this.command({ type: 'CONFIRM_DEPART', taskId: task.taskId });
          }
        }
        continue;
      }

      // ARRIVED: waiting receiver confirmation (auto-confirm for scenario/random after 8s)
      if (task?.status === 'ARRIVED') {
        if (task.source !== 'nurse') {
          const arrivedAt = this.arrivedAutoHandoverAt.get(task.taskId) ?? nowS;
          if (!this.arrivedAutoHandoverAt.has(task.taskId)) {
            this.arrivedAutoHandoverAt.set(task.taskId, nowS);
          }
          if (nowS - arrivedAt >= 8) {
            this.automatedUiCue = {
              target: 'confirm_handover',
              label: `Auto-handover: ${task.taskId}`,
              key: 'cue.autoHandover',
              params: { taskId: task.taskId },
              untilT: nowS + 2.5,
            };
            this.command({ type: 'CONFIRM_HANDOVER', taskId: task.taskId });
          }
        }
        continue;
      }

      // UNDOCKING 30s
      if (r.state === 'UNDOCKING' && task) {
        task.undockingProgressS = (task.undockingProgressS ?? 0) + dtS;
        r.clampProgress = Math.max(0, 1 - task.undockingProgressS / 3);
        if (task.undockingProgressS >= this.params.undockingDurationS) {
          r.extended = false;
          r.clampProgress = 0;
          this.tasks.transition(task.taskId, 'DONE', nowS, 'Undocked and archived');
          const wasIso = task.clinicalFlags.isolation;
          r.taskId = undefined;
          r.route = undefined;
          r.routeLegIndex = 0;
          r.excludedElevatorIds = undefined;
          r.elevatorWaitStartedAt = undefined;
          if (wasIso) {
            this.pendingDisinfect.add(r.id);
            const disNode = this.map.nodes.find((n) => n.id.includes('DISINFECT')) ?? this.map.nodes.find((n) => n.type === 'standby');
            if (disNode) {
              r.state = 'RETURNING';
              this.planRobotLegToGoal(r, disNode.id, false);
            } else {
              r.state = 'IDLE';
            }
          } else if (r.battery < this.params.minBatteryDispatch) {
            this.sendRobotToNearestType(r, 'charge');
          } else {
            this.sendRobotToNearestType(r, 'standby');
          }
        }
        continue;
      }

      // Movement along route
      if (r.floor === 'IN_ELEVATOR') {
        if (task) task.waitElevatorS += dtS;
        continue;
      }
      if (r.waitingReason === 'elevator') {
        if (task) task.waitElevatorS += dtS;
        // E2 Common Rule (fair_reactive, fair_forecast, smart): switch elevator if faulty or wait >= elevatorSwitchWaitS
        if (this.group !== 'legacy' && r.elevatorId && r.state !== 'IDLE') {
          const waitedS = nowS - (r.elevatorWaitStartedAt ?? nowS);
          if (this.elevators.isFaulty(r.elevatorId) || waitedS >= this.params.elevatorSwitchWaitS) {
            const targetGoal = task
              ? r.state === 'TRANSIT'
                ? task.destNode
                : task.originNode
              : r.route?.legs[r.route.legs.length - 1]?.to;
            if (targetGoal) {
              const excluded = new Set(r.excludedElevatorIds ?? []);
              excluded.add(r.elevatorId);
              for (const el of this.map.elevators) {
                if (this.elevators.isFaulty(el.id)) excluded.add(el.id);
              }
              const altCheck = findPath(this.map, r.nodeId, targetGoal, {
                params: this.params,
                algorithm: 'astar',
                loaded: r.state === 'TRANSIT',
                isolation: task?.clinicalFlags.isolation ?? false,
                crowdRhoByZone: this.crowd.getRhoByZone(),
                elevatorWaitMinByIdAndFloor: this.switches.useElevatorForecast
                  ? this.elevators.getAllPredictedWaits()
                  : undefined,
                useComfortCost: this.switches.useComfortCost,
                excludedElevatorIds: excluded,
                blockedEdges: this.blockedEdges,
              });
              if (altCheck.found) {
                this.elevators.dequeueRobot(r.elevatorId, r.floor, r.id);
                r.excludedElevatorIds = [...excluded];
                r.elevatorId = undefined;
                r.elevatorTargetFloor = undefined;
                r.waitingReason = undefined;
                r.elevatorWaitStartedAt = undefined;
                const switchedRoute = this.planRobotLegToGoal(r, targetGoal, r.state === 'TRANSIT', task);
                if (task && switchedRoute) {
                  task.etaAtRerouteS = switchedRoute.totalEtaS;
                  task.etaAtRerouteRefT = nowS;
                }
                this.bus.emit('elevator/switched', {
                  t: nowS,
                  robotId: r.id,
                  taskId: task?.taskId,
                  excluded: r.excludedElevatorIds,
                });
                continue;
              }
            }
          }
        }
        continue;
      }

      const loaded = r.state === 'TRANSIT';
      if (loaded) r.loadedTimeS += dtS;
      if (r.state !== 'IDLE') r.totalActiveTimeS += dtS;

      // Battery drain
      const drainPerS = (loaded ? this.params.batteryDrainLoadedPerMin : this.params.batteryDrainEmptyPerMin) / 60;
      if (r.edgeId) r.battery = Math.max(0, r.battery - drainPerS * dtS);

      if (!r.route || r.routeLegIndex >= r.route.legs.length) {
        if (this.retreatModeRobots.has(r.id)) {
          this.retreatModeRobots.delete(r.id);
          if (task) {
            const tgt = task.status === 'IN_TRANSIT' ? task.destNode : task.originNode;
            this.planRobotLegToGoal(r, tgt, task.status === 'IN_TRANSIT', task);
          } else {
            this.sendRobotToNearestType(r, r.battery < this.params.minBatteryDispatch ? 'charge' : 'standby');
          }
        } else if (r.state === 'RETURNING') {
          const curN = this.nodeMap.get(r.nodeId);
          if (this.pendingDisinfect.has(r.id)) {
            r.state = 'DISINFECTING';
            r.disinfectUntil = nowS + this.params.disinfectionDurationS;
          } else if (curN?.type === 'charge' && r.battery < 90) {
            r.state = 'CHARGING';
          } else if (curN?.type === 'standby' || curN?.type === 'charge') {
            r.state = 'IDLE';
          }
        } else if (r.state === 'IDLE') {
          // Off-standby/charge IDLE rerouting handled at 1 Hz in step dispatch cycle
        }
        continue;
      }

      const leg = r.route.legs[r.routeLegIndex];

      // Traverse currently held edge
      if (r.edgeId && r.fromNode && r.toNode && r.edgeLengthMm !== undefined) {
        const edge = this.edgeMap.get(r.edgeId)!;
        const fromN = this.nodeMap.get(r.fromNode)!;
        const toN = this.nodeMap.get(r.toNode)!;
        const rho = edge.cameraZone ? (crowdRho[edge.cameraZone] ?? 0) : 0;

        let targetSpeed = loaded
          ? Math.min(this.params.speedLoaded, edge.speedLimit, edge.singleLane ? this.params.speedSingleLaneLoaded : this.params.speedLoaded)
          : Math.min(this.params.speedEmpty, edge.speedLimit);
        // P2: Single congestion speed reduction v(rho) = v / (1 + alpha * effRho) matching pathfinder
        const effRho = Math.min(1, rho + (edge.wetFloor ? 0.35 : 0));
        targetSpeed = targetSpeed / (1 + this.params.alpha * effRho);

        // Dual-lane headway (Spec 6.6: 3m headway)
        let headwayHold = false;
        if (!edge.singleLane) {
          for (const other of this.robots.values()) {
            if (other.id === r.id) continue;
            if (other.edgeId === r.edgeId && other.fromNode === r.fromNode && (other.distOnEdge ?? 0) > (r.distOnEdge ?? 0)) {
              const gap = (other.distOnEdge ?? 0) - (r.distOnEdge ?? 0);
              if (gap < this.params.dualLaneHeadwayMm) {
                headwayHold = true;
                break;
              }
            }
          }
        }

        if (headwayHold) {
          r.speed = 0;
        } else {
          r.speed = Math.round(targetSpeed * 100) / 100;
          const deltaMm = targetSpeed * 1000 * dtS;
          const prevDist = r.distOnEdge ?? 0;
          const nextDist = Math.min(r.edgeLengthMm, prevDist + deltaMm);
          r.distOnEdge = nextDist;

          if (prevDist === 0 && nextDist > 0) {
            this.traffic.releaseNode(r.id, r.fromNode);
          }
          // T4: Advance tail-clear distance along current edge
          this.traffic.advanceTailClear(r.id, nextDist - prevDist);

          if (loaded) r.loadedDistanceMm += nextDist - prevDist;
          else r.emptyDistanceMm += nextDist - prevDist;

          const frac = r.edgeLengthMm > 0 ? nextDist / r.edgeLengthMm : 1;
          const dxE = toN.x - fromN.x;
          const dyE = toN.y - fromN.y;
          const lenE = Math.hypot(dxE, dyE);
          let laneOffsetX = 0;
          let laneOffsetY = 0;
          if (!edge.singleLane && lenE > 1) {
            // Right-hand lateral lane offset in dual-lane corridors (2600-3200mm width -> +-650..700mm)
            const maxLaneOffset = Math.min(700, edge.width * 0.25);
            const taper = Math.min(1, frac / 0.08, (1 - frac) / 0.08);
            const mag = maxLaneOffset * taper;
            // Unit vector to the right of travel direction (dxE, dyE)
            laneOffsetX = (-dyE / lenE) * mag;
            laneOffsetY = (dxE / lenE) * mag;
          }
          r.x = fromN.x + dxE * frac + laneOffsetX;
          r.y = fromN.y + dyE * frac + laneOffsetY;
          r.headingDeg = (Math.atan2(dyE, dxE) * 180) / Math.PI;

          if (nextDist >= r.edgeLengthMm - 1e-3) {
            // Arrived at toNode
            r.nodeId = toN.id;
            r.x = toN.x;
            r.y = toN.y;
            r.speed = 0;
            this.traffic.releaseEdge(r.id, r.edgeId);
            r.edgeId = undefined;
            r.fromNode = undefined;
            r.toNode = undefined;
            r.distOnEdge = undefined;
            r.edgeLengthMm = undefined;

            if (loaded && task) {
              if (leg.actionAtEnd === 'turn_left' || leg.actionAtEnd === 'turn_right') {
                task.turnsWhileLoaded++;
              }
              if (edge.threshold > 0) {
                task.thresholdsWhileLoaded += edge.threshold;
              }
            }
            this.waitTimerByRobot.delete(r.id);
            r.routeLegIndex++;

            // Reached end of route?
            if (r.routeLegIndex >= r.route.legs.length) {
              this.onRouteCompleted(r, task, nowS);
            }
          }
        }
      } else {
        // At node r.nodeId: prepare next leg
        if (leg.elevatorId) {
          const toN = this.nodeMap.get(leg.to)!;
          r.waitingReason = 'elevator';
          r.elevatorId = leg.elevatorId;
          r.elevatorTargetFloor = toN.floor;
          if (r.elevatorWaitStartedAt === undefined) r.elevatorWaitStartedAt = nowS;
          const pred = this.elevators.enqueueRobot(leg.elevatorId, r.floor, r.id, task?.priority ?? 'P3', nowS);
          r.elevatorPredictedWaitMin = pred;
          if (task) task.subStatus = 'waitElevator';
        } else if (leg.edgeId) {
          // Request TrafficManager segment permit
          const req = this.traffic.requestSegment(r.id, leg.from, leg.to, leg.edgeId);
          if (req.granted) {
            const edge = this.edgeMap.get(leg.edgeId)!;
            r.edgeId = leg.edgeId;
            r.fromNode = leg.from;
            r.toNode = leg.to;
            r.distOnEdge = 0;
            r.edgeLengthMm = getEdgeLengthMm(edge, this.nodeMap);
            r.waitingReason = undefined;
            r.waitingForRobots = undefined;
            this.waitTimerByRobot.delete(r.id);
            if (task) task.subStatus = 'moving';
          } else {
            r.speed = 0;
            r.waitingReason = 'segment';
            r.waitingForRobots = req.blockers;
            if (task) {
              task.subStatus = 'waitSegment';
              task.waitSegmentS += dtS;
            }
            const waited = (this.waitTimerByRobot.get(r.id) ?? 0) + dtS;
            this.waitTimerByRobot.set(r.id, waited);

            // Replan if lag exceeds threshold in smart mode (Spec 6.1, 6.6)
            if (waited >= this.params.replanLagThresholdS && r.replanCount < 20) {
              this.waitTimerByRobot.set(r.id, 0);
              r.replanCount++;
              // If stuck waiting on a blocker at next node, temporarily block that edge or yield to retreat bay
              if (this.mode === 'smart') {
                const targetGoal = task ? (task.status === 'IN_TRANSIT' ? task.destNode : task.originNode) : r.route.legs[r.route.legs.length - 1].to;
                const tempBlocked = new Set(this.blockedEdges);
                if (leg.edgeId) tempBlocked.add(leg.edgeId);
                const alt = findPath(this.map, r.nodeId, targetGoal, {
                  params: this.params,
                  algorithm: 'astar',
                  loaded,
                  isolation: task?.clinicalFlags.isolation,
                  crowdRhoByZone: this.crowd.getRhoByZone(),
                  elevatorWaitMinByIdAndFloor: this.elevators.getAllPredictedWaits(),
                  blockedEdges: tempBlocked,
                });
                if (alt.found) {
                  this.planRobotLegToGoal(r, targetGoal, loaded, task, tempBlocked);
                  continue;
                }
              }
              const retreat = this.traffic.findRetreatTarget(r.id, r.nodeId);
              if (retreat && req.blockers.length > 0) {
                this.traffic.releaseAll(r.id);
                this.traffic.claimInitialNode(r.id, r.nodeId);
                r.route = {
                  routeId: `YIELD-${++this.routeSeq}`,
                  taskId: r.taskId ?? 'YIELD',
                  robot: r.id,
                  legs: [{ from: r.nodeId, to: retreat.nodeId, edgeId: retreat.edgeId, actionAtEnd: 'stop', etaS: 5 }],
                  totalEtaS: 5,
                  explain: `Temporarily yielding to ${retreat.nodeId}`,
                  explainKey: 'route.explain.yieldTemp',
                  explainParams: { node: retreat.nodeId },
                  alternatives: [],
                };
                r.routeLegIndex = 0;
                this.retreatModeRobots.add(r.id);
              }
            }
          }
        }
      }
    }
  }

  private onRouteCompleted(r: Robot, task: Task | undefined, nowS: number): void {
    if (this.retreatModeRobots.has(r.id)) {
      this.retreatModeRobots.delete(r.id);
      if (task) {
        const tgt = task.status === 'IN_TRANSIT' ? task.destNode : task.originNode;
        this.planRobotLegToGoal(r, tgt, task.status === 'IN_TRANSIT', task);
      } else {
        this.sendRobotToNearestType(r, r.battery < this.params.minBatteryDispatch ? 'charge' : 'standby');
      }
      return;
    }

    if (r.state === 'TO_PICKUP' && task) {
      if (r.nodeId !== task.originNode) {
        this.planRobotLegToGoal(r, task.originNode, false, task);
        return;
      }
      r.state = 'DOCKING';
      task.dockingStep = 0;
      task.dockingProgressS = 0;
      this.tasks.transition(task.taskId, 'DOCKING', nowS, `${robotLabel(r)} arrived at bed & started docking`);
      this.bus.emit(`robot/${r.id}/event`, { t: nowS, event: 'ARRIVED_BED', taskId: task.taskId });
    } else if (r.state === 'TRANSIT' && task) {
      if (r.nodeId !== task.destNode) {
        this.planRobotLegToGoal(r, task.destNode, true, task);
        return;
      }
      this.tasks.transition(task.taskId, 'ARRIVED', nowS, `Arrived at ${task.destLabel}, awaiting handover`);
      this.arrivedAutoHandoverAt.set(task.taskId, nowS);
      this.bus.emit(`robot/${r.id}/event`, { t: nowS, event: 'ARRIVED_DEST', taskId: task.taskId });
    } else if (r.state === 'RETURNING') {
      const curN = this.nodeMap.get(r.nodeId);
      if (this.pendingDisinfect.has(r.id)) {
        r.state = 'DISINFECTING';
        r.disinfectUntil = nowS + this.params.disinfectionDurationS;
      } else if (curN?.type === 'charge' && r.battery < 90) {
        r.state = 'CHARGING';
      } else if (curN?.type === 'standby' || curN?.type === 'charge') {
        this.traffic.releaseAll(r.id);
        this.traffic.claimInitialNode(r.id, r.nodeId);
        r.state = 'IDLE';
      } else {
        this.sendRobotToNearestType(r, r.battery < this.params.minBatteryDispatch ? 'charge' : 'standby');
      }
    }
  }

  private sendRobotToNearestType(r: Robot, nodeType: 'standby' | 'charge'): void {
    const targets = this.map.nodes.filter((n) => n.type === nodeType && !n.closed && !n.id.includes('DISINFECT'));
    if (targets.length === 0) {
      r.state = 'IDLE';
      return;
    }
    // Exclude nodes currently occupied OR already targeted by another returning/active robot
    const occupied = new Set<string>();
    for (const o of this.robots.values()) {
      if (o.id === r.id) continue;
      occupied.add(o.nodeId);
      const dest = o.route?.legs[o.route.legs.length - 1]?.to;
      if (dest) occupied.add(dest);
    }
    const free = targets.filter((t) => !occupied.has(t.id));
    const pool = free.length > 0 ? free : targets;
    let bestTarget = pool[0];
    let bestDist = Infinity;
    for (const t of pool) {
      const d = Math.hypot(t.x - r.x, t.y - r.y) + (t.floor === r.floor ? 0 : 50000);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = t;
      }
    }
    if (bestTarget.id === r.nodeId) {
      r.state = nodeType === 'charge' ? 'CHARGING' : 'IDLE';
      return;
    }
    r.state = 'RETURNING';
    this.planRobotLegToGoal(r, bestTarget.id, false);
  }

  private releaseRobotFromTask(r: Robot): void {
    this.reservations.clearRobot(r.id);
    if (!r.edgeId && r.floor !== 'IN_ELEVATOR') {
      this.traffic.releaseAll(r.id);
      this.traffic.claimInitialNode(r.id, r.nodeId);
    }
    if (r.elevatorId) {
      this.elevators.dequeueRobot(r.elevatorId, r.floor, r.id);
      r.elevatorId = undefined;
      r.elevatorTargetFloor = undefined;
    }
    r.elevatorWaitStartedAt = undefined;
    r.excludedElevatorIds = undefined;
    r.taskId = undefined;
    r.route = undefined;
    r.routeLegIndex = 0;
    r.extended = false;
    r.clampProgress = 0;
    this.sendRobotToNearestType(r, r.battery < this.params.minBatteryDispatch ? 'charge' : 'standby');
  }

  private replanOtherRobots(excludeId: string): void {
    for (const r of this.robots.values()) {
      if (r.id === excludeId || !r.taskId) continue;
      const t = this.tasks.getTask(r.taskId);
      if (!t || (r.state !== 'TO_PICKUP' && r.state !== 'TRANSIT')) continue;
      if (r.floor === 'IN_ELEVATOR') continue;
      const goal = r.state === 'TRANSIT' ? t.destNode : t.originNode;
      this.planRobotLegToGoal(r, goal, r.state === 'TRANSIT', t);
    }
  }

  private emitAlert(input: Omit<Alert, 'id'>): void {
    const alert: Alert = { id: `AL-${++this.alertSeq}`, ...input };
    this.alerts.unshift(alert);
    if (this.alerts.length > 60) this.alerts.pop();
    this.bus.emit('alert', alert);
  }

  snapshot(): Snapshot {
    const nowS = this.clock.simTimeS;
    const allTasks = this.tasks.getAllTasks();
    const allRobots = Array.from(this.robots.values()).map((r) => ({ ...r }));
    const trafficSnap = this.traffic.getSnapshot();
    const ep = this.arrivalTracker.getEpisodes(this.params.collisionDistMm);
    const kpi = computeKpis(
      allTasks,
      allRobots,
      nowS,
      this.elevators.getWaitStats(),
      this.traffic.getDeadlockCounts(),
      this.collisionCount,
      {
        trackCapMin: this.params.trackCapMin,
        collisionEpisodes: ep.collisions,
        nearMissEpisodes: ep.nearMisses,
        manualInterventionCount: this.traffic.getManualInterventionCount(),
        temporaryBlockCount: this.traffic.getTemporaryBlockCount(),
        windowNoSafeStopCount: this.windowNoSafeStopCount,
        manualVerifyRequiredCount: this.traffic.getManualVerifyCount(),
        p0PreemptionCount: this.p0PreemptionCount,
      }
    );

    return {
      simTimeS: nowS,
      clockStr: this.clock.formatClock(true),
      mode: this.mode,
      group: this.group,
      switches: { ...this.switches },
      seed: this.seed,
      scenarioId: this.scenarioId,
      tasks: allTasks.map((t) => ({ ...t, timeline: [...t.timeline] })),
      robots: allRobots,
      elevators: this.elevators.getCars(),
      reservations: this.reservations.exportList(Math.floor(nowS), Math.floor(nowS) + 60),
      crowdRhoByZone: this.crowd.getRhoByZone(),
      crowdPeopleByZone: this.crowd.getPeopleByZone(),
      decisions: this.decisions.slice(0, 30),
      alerts: this.alerts.slice(0, 30),
      traffic: trafficSnap,
      kpi,
      params: cloneParams(this.params),
      map: this.map,
      automatedUiCue: this.automatedUiCue && nowS <= this.automatedUiCue.untilT ? this.automatedUiCue : undefined,
    };
  }
}

function robotLabel(r: Robot): string {
  return r.id;
}
