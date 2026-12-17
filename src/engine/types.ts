// Pure TypeScript domain types for JindoCloud Engine (no React or Three.js dependencies)
// Aligned with Spec Section 5 & Tech Doc 5.2, 7.5, 10.1

export type Priority = 'P0' | 'P1' | 'P2' | 'P3' | 'P4';

export type TaskType = 'exam' | 'surgery' | 'transfer' | 'discharge' | 'empty_bed';

export type TaskStatus =
  | 'CREATED'
  | 'VALIDATED'
  | 'QUEUED'
  | 'ASSIGNED'
  | 'TO_PICKUP'
  | 'DOCKING'
  | 'READY'
  | 'IN_TRANSIT'
  | 'PAUSED'
  | 'ARRIVED'
  | 'UNDOCKING'
  | 'DONE'
  | 'MANUAL'
  | 'CANCEL_REQUESTED'
  | 'CANCELLED'
  | 'REJECTED'
  | 'FAILED';

export type TaskSubStatus = 'moving' | 'waitSegment' | 'waitElevator' | 'inElevator';

export interface ClinicalFlags {
  escort: boolean;
  oxygen: boolean;
  isolation: boolean;
  infusionPump: boolean;
}

export interface ReassignEvent {
  t: number;
  reason: 'reassign' | 'p0_preempt';
  fromRobot?: string;
  toRobot?: string;
  savedS?: number;
}

export interface TaskTimelineEntry {
  t: number;
  event: string;
  detail?: string;
}

export interface Task {
  taskId: string; // e.g., T20261216-0001
  seq: number; // monotonic arrival counter for deterministic tie-breaking
  type: TaskType;
  originNode: string;
  originLabel: string; // e.g., "2A / 2A-01"
  destNode: string;
  destLabel: string; // e.g., "Radiology CT-1"
  bedId: string;
  priority: Priority;
  requestedAt: number; // simulation seconds (alias of createdAt)
  createdAt: number; // simulation seconds (K1)
  upgradedToP0At?: number; // simulation seconds when upgraded to P0 (K1/K2)
  dueAt?: number; // scheduled / latest depart simulation seconds
  clinicalFlags: ClinicalFlags;
  escortArrived?: boolean;
  brakeReleased?: boolean;
  status: TaskStatus;
  subStatus?: TaskSubStatus;
  robotId?: string;
  routeId?: string;
  createdBy: string; // staff ID only, no patient names
  timeline: TaskTimelineEntry[];
  source: 'nurse' | 'scenario' | 'random';
  dockingStep?: number; // 0..6 (7 steps)
  dockingProgressS?: number;
  undockingProgressS?: number;
  firstAssignedAt?: number; // K1
  reassignedEvents: ReassignEvent[]; // K1
  reassignCount: number; // A3
  pickupStartedAt?: number;
  arrivedPickupAt?: number; // K1
  clampedAt?: number; // K1
  transitStartedAt?: number;
  arrivedAt?: number;
  arrivedDestAt?: number; // K1
  handoverAt?: number; // K1
  completedAt?: number;
  predictedEtaS?: number;
  etaAtOrderS?: number; // K1/K7
  etaAtDispatchS?: number; // K1/K7
  etaAtRerouteS?: number; // K1/K7
  etaAtRerouteRefT?: number; // K7 reference timestamp for reroute ETA
  waitSegmentS: number;
  waitElevatorS: number;
  turnsWhileLoaded: number; // K6
  thresholdsWhileLoaded: number; // K6
  bedHandedOver: boolean; // R1
  areaCleared: boolean; // R1
  autoConfirmAfterS?: number;
  escalateReason?: string;
  dynamicScore?: number;
  scoreBreakdown?: {
    base: number;
    age: number;
    due: number;
    total: number;
  };
}

export type RobotState =
  | 'IDLE'
  | 'TO_PICKUP'
  | 'DOCKING'
  | 'READY'
  | 'TRANSIT'
  | 'UNDOCKING'
  | 'RETURNING'
  | 'CHARGING'
  | 'DISINFECTING'
  | 'ESTOP'
  | 'OFFLINE';

export interface RobotInit {
  id: string;
  node: string;
  battery: number;
  isolationCapable?: boolean;
}

export interface Robot {
  id: string; // JB-01 ...
  floor: string;
  nodeId: string; // last or current node
  x: number; // mm
  y: number; // mm
  headingDeg: number;
  edgeId?: string;
  fromNode?: string;
  toNode?: string;
  distOnEdge?: number; // mm traveled on current edge
  edgeLengthMm?: number;
  speed: number; // m/s
  battery: number; // 0-100
  state: RobotState;
  isolationCapable: boolean;
  extended: boolean; // telescoping arms extended / clamping
  clampProgress: number; // 0..1 for 3s extension animation
  taskId?: string;
  route?: Route;
  routeLegIndex: number;
  heldResources: string[];
  estopUntil?: number;
  stuckSimulated?: boolean;
  disinfectUntil?: number;
  waitingReason?: 'segment' | 'elevator' | 'yield';
  waitingForRobots?: string[];
  elevatorId?: string;
  elevatorTargetFloor?: string;
  elevatorWaitStartT?: number;
  elevatorPredictedWaitMin?: number;
  loadedTimeS: number;
  emptyDistanceMm: number;
  loadedDistanceMm: number;
  totalActiveTimeS: number;
  replanCount: number;
  routeGen?: number; // T4/R7 generation counter
  routeVer?: number; // R7 route version
  elevatorWaitStartedAt?: number; // E2 tracking start of wait at lobby
  excludedElevatorIds?: string[]; // E2 switched-away elevators
  isPreemptedOrSwitched?: boolean;
}

export type RouteAction =
  | 'straight'
  | 'turn_left'
  | 'turn_right'
  | 'stop'
  | `elevator_${string}`
  | 'exit_elevator'
  | 'dock'
  | 'undock';

export interface ResourceInterval {
  resource: string;
  kind: 'node' | 'edge' | 'wait_zone' | 'elevator_car';
  startS: number;
  endS: number;
}

export interface RouteLeg {
  from: string;
  to: string;
  edgeId?: string;
  elevatorId?: string;
  actionAtEnd: RouteAction;
  etaS: number; // cumulative physical seconds from route start
  durationS?: number; // physical leg duration in seconds (P1)
  penaltyS?: number; // comfort/turn sorting penalty in equivalent seconds (P1)
  resourceIntervals?: ResourceInterval[]; // P1/P3
  tStart?: number; // ST-A* absolute simulation time
  tEnd?: number;
  costBreakdown?: {
    baseTimeS: number;
    crowdPenaltyS: number;
    turnPenaltyS: number;
    comfortPenaltyS: number;
    elevatorWaitS: number;
  };
}

export interface Route {
  routeId: string;
  taskId: string;
  robot: string;
  legs: RouteLeg[];
  totalEtaS: number; // physical ETA sum only (sum of durationS, NEVER penaltyS)
  totalPenaltyS?: number; // comfort/turn sorting penalty sum
  resourceIntervals?: ResourceInterval[];
  explain: string;
  explainKey?: string;
  explainParams?: Record<string, string | number>;
  alternatives: { via: string; etaS: number }[];
  usedSpaceTime?: boolean;
}

export interface Reservation {
  resource: string;
  robotId: string;
  t0: number;
  t1: number;
  priority: Priority;
}

export type ElevatorDoorState = 'open' | 'closed';
export type ElevatorMotionState = 'IDLE' | 'MOVING' | 'DOOR_OPENING' | 'BOARDING' | 'DOOR_CLOSING';

export interface ElevatorCar {
  id: string;
  group: string;
  floor: string;
  target?: string;
  door: ElevatorDoorState;
  motionState: ElevatorMotionState;
  stateTimerS: number;
  load: { robots: string[]; people: number };
  hallQueue: Record<string, { beds: { robotId: string; priority: Priority; arrivedAt: number }[]; people: number }>;
  estimatedCycleMin: number;
  lastCycleStartT?: number;
  predictedWaitByFloorMin: Record<string, number>;
  isolationCapable?: boolean;
}

export interface I18nEntry {
  key: string;
  params?: Record<string, string | number>;
}

export interface Decision {
  t: number;
  taskId: string;
  robotId: string;
  costTable?: {
    robots: string[];
    tasks: string[];
    matrix: number[][];
    etaMatrixMin: number[][];
    chosenPairs: [number, number][];
  };
  chosenRoute: string;
  reasons: string[];
  reasonEntries?: I18nEntry[];
  isPreemption?: boolean;
}

export type AlertLevel = 'info' | 'warn' | 'critical';
export type AlertCode =
  | 'STUCK'
  | 'ESTOP'
  | 'OFFLINE'
  | 'ELEVATOR'
  | 'LOW_BATTERY'
  | 'QUEUE_TIMEOUT'
  | 'DEADLOCK'
  | 'OXYGEN_LIMIT';

export interface Alert {
  id: string;
  t: number;
  level: AlertLevel;
  code: AlertCode;
  robotId?: string;
  taskId?: string;
  floor?: string;
  x?: number;
  y?: number;
  text: string;
  acknowledged?: boolean;
}

export type NodeType =
  | 'junction'
  | 'bed'
  | 'dept'
  | 'lift_lobby'
  | 'bay'
  | 'charge'
  | 'standby';

export interface FloorDef {
  id: string;
  name: string;
  nameZhTw?: string;
  nameZhCn?: string;
  z: number;
  image: string;
  imageWidthPx?: number;
  imageHeightPx?: number;
  mmPerPx: number;
  offset: [number, number];
  rotationDeg: number;
  heightMm: number;
}

export interface MapNode {
  id: string;
  floor: string;
  x: number; // world mm
  y: number; // world mm
  type: NodeType;
  ward?: string;
  beds?: string[];
  dept?: string;
  deptCategory?: string;
  elevatorId?: string;
  spinOk?: boolean;
  label?: string;
  labelZhTw?: string;
  labelZhCn?: string;
  closed?: boolean;
  approvedWaitZone?: boolean;
}

export interface MapEdge {
  id: string;
  a: string;
  b: string;
  width: number; // mm
  oneWay: boolean;
  singleLane: boolean;
  speedLimit: number; // m/s
  slopeDeg: number;
  threshold: number; // count or mm
  comfort: number; // 0..1
  cameraZone?: string;
  closed?: boolean;
  wetFloor?: boolean;
  emptyOnly?: boolean;
  isolationOnly?: boolean;
}

export interface ElevatorDef {
  id: string;
  name?: string;
  group: string;
  floors: string[];
  lobbies: Record<string, string>; // floorId -> nodeId
  rideTimePerFloor: number; // seconds
  doorTime: number; // seconds
  capacityBeds: number;
  isolationCapable?: boolean;
}

export interface CameraZone {
  id: string;
  floor: string;
  name?: string;
  polygon: [number, number][]; // world mm
  capacityPeople: number;
}

export interface MapData {
  version: string;
  floors: FloorDef[];
  nodes: MapNode[];
  edges: MapEdge[];
  elevators: ElevatorDef[];
  cameraZones: CameraZone[];
}

export interface ValidationIssue {
  rule: string;
  severity: 'error' | 'warn';
  message: string;
  nodeIds: string[];
  edgeIds: string[];
}

export interface Params {
  // Task dynamic score (Tech Doc 5.4, Handbook 2.2)
  baseScores: Record<Priority, number>;
  waitLimitsMin: Record<Priority, number>;
  kAgePerMin: number;
  kDue: number;
  tReserveMin: number;
  // Hungarian assignment (Tech Doc 6.2, Spec 6.3, v1.1 A1-A5)
  wP: number;
  bMin: number;
  wB: number;
  wS: number;
  serviceRewardS: number;
  batteryPenaltyS: number;
  reassignPenaltyS: number;
  reassignMinGainS: number;
  minBatteryDispatch: number;
  disqualifyCost: number;
  dispatchIntervalS: number;
  // Path planning (Tech Doc 6.3, 7.2, Spec 6.4)
  speedEmpty: number;
  speedLoaded: number;
  speedTurnEmpty: number;
  speedTurnLoaded: number;
  speedSingleLaneLoaded: number;
  alpha: number;
  beta: number;
  turnAngleDeg: number;
  thresholdPenaltyS: number;
  slopePenaltyPerDegS: number;
  comfortWeightS: number;
  loadedComfortMultiplier: number;
  maxLoadedSlopeDeg: number;
  // Space-Time A* (Handbook 7.4, Spec 6.5)
  timeSlotS: number;
  stHorizonS: number;
  goalHoldSlots: number;
  stMoveBias: number;
  junctionWaitExtraCost: number;
  replanLagThresholdS: number;
  elevatorChangeReplanS: number;
  stNoPathAlertS: number;
  // Elevator (Tech Doc 9.4, Spec 6.7)
  rideTimePerFloorS: number;
  doorTimeS: number;
  bedBoardTimeS: number;
  personBoardTimeS: number;
  lambdaMinPerPerson: number;
  cycleSmoothAlpha: number;
  defaultCycleMin: number;
  // Robot motion & docking (Tech Doc 2.2, 2.3, Spec 6.9)
  dockingStepDurationsS: number[]; // [20, 3, 8, 5, 6, 4, 10] = 56s
  undockingDurationS: number; // 30s
  disinfectionDurationS: number; // 300s
  batteryDrainEmptyPerMin: number; // 0.3
  batteryDrainLoadedPerMin: number; // 0.5
  batteryChargePerMin: number; // 2.0
  dualLaneHeadwayMm: number; // 3000
  lobbyCapacityBeds: number; // 2
  oxygenSafeLimitMin: number; // 30
  crowdUpdateIntervalS: number; // 5
  // v1.1 / TD v3.1 control & evaluation parameters
  trackCapMin: number; // 60 (K4)
  collisionDistMm: number; // 800 (K5)
  nearMissDistMm: number; // 1500 (K5)
  minHeadwayS: number; // 2 (T1)
  maxLookaheadSegments: number; // 2 (T4)
  bedLengthMm: number; // 2200 (T4)
  revokeAckDelayS: number; // 0.5 (T4)
  revokeAckTimeoutS: number; // 5.0 (T4)
  elevatorSwitchWaitS: number; // 180 (E2)
  maxDeadlockCascadeDepth: number; // 2 (T5)
}

export interface NewTaskInput {
  type: TaskType;
  originNode: string;
  destNode: string;
  bedId: string;
  priority?: Priority;
  dueAt?: number;
  clinicalFlags: ClinicalFlags;
  createdBy: string;
  source?: 'nurse' | 'scenario' | 'random';
  autoConfirmAfterS?: number;
  escalateReason?: string;
}

export type NurseCommand =
  | { type: 'RELEASE_BRAKE'; taskId: string }
  | { type: 'CONFIRM_ESCORT'; taskId: string }
  | { type: 'CONFIRM_DEPART'; taskId: string }
  | { type: 'PAUSE_TASK'; taskId: string }
  | { type: 'RESUME_TASK'; taskId: string }
  | { type: 'CANCEL_TASK'; taskId: string }
  | { type: 'REROUTE_TASK'; taskId: string; destNode: string }
  | { type: 'SWITCH_MANUAL'; taskId: string }
  | { type: 'OPERATIONAL_STOP'; taskId: string; by: string }
  | { type: 'CONFIRM_HANDOVER'; taskId: string };

export type ConsoleCommand =
  | { type: 'OVERRIDE_PRIORITY'; taskId: string; priority: Priority; reason: string }
  | { type: 'REASSIGN_TASK'; taskId: string; robotId: string; reason: string }
  | { type: 'ROBOT_ESTOP'; robotId: string; durationS?: number }
  | { type: 'ROBOT_CLEAR_ESTOP'; robotId: string }
  | { type: 'ROBOT_OFFLINE'; robotId: string; offline: boolean }
  | { type: 'ROBOT_STUCK'; robotId: string; stuck: boolean }
  | { type: 'ROBOT_SEND_HOME'; robotId: string }
  | { type: 'CLOSE_EDGE'; edgeId: string; closed: boolean }
  | { type: 'WET_EDGE'; edgeId: string; wet: boolean }
  | { type: 'CROWD_SURGE'; zoneId: string; rho: number; durationS: number }
  | { type: 'ELEVATOR_QUEUE_OVERRIDE'; elevatorId: string; floor: string; extraBeds: number; extraPeople: number }
  | { type: 'ELEVATOR_FAULT'; elevatorId: string; fault: boolean }
  | { type: 'UPDATE_PARAMS'; patch: Partial<Params> }
  | { type: 'ACKNOWLEDGE_ALERT'; alertId: string };

export type SimCommand = NurseCommand | ConsoleCommand;

export interface ScenarioEvent {
  t: number;
  type: 'task' | 'crowd_surge' | 'elevator_queue' | 'close_edge' | 'robot_estop' | 'camera';
  origin?: string;
  dest?: string;
  bedId?: string;
  taskType?: TaskType;
  priority?: Priority;
  clinicalFlags?: Partial<ClinicalFlags>;
  autoConfirmAfterS?: number;
  zone?: string;
  rho?: number;
  durationS?: number;
  elevatorId?: string;
  floor?: string;
  extraBeds?: number;
  extraPeople?: number;
  edgeId?: string;
  closed?: boolean;
  robotId?: string;
  preset?: string;
}

export interface ScenarioDef {
  id: string;
  title: string;
  titleZhTw?: string;
  titleZhCn?: string;
  description?: string;
  seed: number;
  startClock: string; // "08:30"
  robots: RobotInit[];
  crowdProfile: 'morning_peak' | 'afternoon_peak' | 'off_peak';
  events: ScenarioEvent[];
  endWhen: 'all_done' | 'duration';
  durationS?: number;
}

export type SimGroup = 'legacy' | 'fair_reactive' | 'fair_forecast' | 'smart';
export type SimMode = SimGroup | 'baseline';

export interface SimSwitches {
  useLayeredAssignment: boolean;
  useAging: boolean;
  useDueScore: boolean;
  useElevatorForecast: boolean;
  useSpaceTimeReservation: boolean;
  useP0Preemption: boolean;
  allowReassign: boolean;
  useComfortCost: boolean;
}

export type PermitStatus = 'GRANTED' | 'OCCUPIED' | 'REVOKE_PENDING' | 'REVOKED';

export type TrafficConflictKind =
  | 'point_conflict'
  | 'opposite_conflict'
  | 'confirmed_deadlock'
  | 'temporary_block'
  | 'manual_intervention';

export interface SafetyEpisode {
  robotA: string;
  robotB: string;
  startT: number;
  endT: number;
  minDistMm: number;
  kind: 'collision' | 'near_miss';
}

export interface PriorityGroupStats {
  count: number;
  median: number | null;
  p95: number | null;
  max: number | null;
}

export interface EtaErrorStats {
  count: number;
  maeMin: number | null;
  medianMin: number | null;
  p95Min: number | null;
}

export interface KpiMetrics {
  totalTasks: number;
  completedTasks: number;
  activeTasks: number;
  incompleteCount: number; // K4
  incompleteRate: number; // K4
  trackCapMin: number; // K4
  avgCompletionMin: number;
  avgCompletionByPriority: Partial<Record<Priority, number>>;
  avgPickupWaitMin: number;
  avgP0P1ResponseMin: number;
  maxP3WaitMin: number;
  // K2 & K3 grouped metrics (median / p95 / max, null when count === 0)
  completionByGroup: { P0: PriorityGroupStats; P1: PriorityGroupStats; P2_P4: PriorityGroupStats };
  pickupResponseByGroup: { P0: PriorityGroupStats; P1: PriorityGroupStats; P2_P4: PriorityGroupStats };
  dispatchDelayByGroup: { P0: PriorityGroupStats; P1: PriorityGroupStats; P2_P4: PriorityGroupStats };
  truncatedCompletionByGroup: { P0: PriorityGroupStats; P1: PriorityGroupStats; P2_P4: PriorityGroupStats };
  avgElevatorActualWaitMin: number;
  elevatorPredMaeMin: number;
  totalSegmentWaitS: number;
  deadlockResolvedCount: number;
  deadlockUnresolvedCount: number;
  manualInterventionCount: number;
  temporaryBlockCount: number;
  windowNoSafeStopCount: number;
  manualVerifyRequiredCount: number;
  p0PreemptionCount: number;
  reassignTotalCount: number;
  collisionCount: number; // K5 per-event episodes
  invariantViolationCount: number; // traffic-lock / graph safety invariant count
  nearMissCount: number; // K5 per-event episodes
  collisionEpisodes: SafetyEpisode[];
  nearMissEpisodes: SafetyEpisode[];
  avgTurnsLoaded: number; // K6 proxy
  avgThresholdsLoaded: number; // K6 proxy
  turnsWhileLoadedTotal: number; // K6 proxy total
  thresholdsWhileLoadedTotal: number; // K6 proxy total
  etaErrorOrder: EtaErrorStats; // K7
  etaErrorDispatch: EtaErrorStats; // K7
  etaErrorReroute: EtaErrorStats; // K7
  robotUtilizationPct: number;
  emptyDistanceKm: number;
  loadedDistanceKm: number;
}

export interface DeadlockEvent {
  t: number;
  cycle: string[];
  yielder: string;
  retreatNode?: string;
  cascadeDepth: number;
  resolved: boolean;
  conflictKind?: TrafficConflictKind;
}

export interface PermitInfo {
  id: string;
  resource: string;
  robotId: string;
  gen: number;
  status: PermitStatus;
  grantedAt: number;
  enteredAt?: number;
  revokeRequestedAt?: number;
  ackDueAt?: number;
}

export interface TrafficSnapshot {
  nodeHolders: Record<string, string>;
  edgeHolders: Record<string, string[]>;
  waitEdges: { from: string; to: string; resource: string }[];
  deadlockLog: DeadlockEvent[];
  permits?: PermitInfo[];
  conflictLog?: { t: number; kind: TrafficConflictKind; robots: string[]; resource?: string; detail?: string }[];
}

export interface Snapshot {
  simTimeS: number;
  clockStr: string;
  mode: 'smart' | 'baseline';
  group: SimGroup;
  switches: SimSwitches;
  seed: number;
  scenarioId: string;
  tasks: Task[];
  robots: Robot[];
  elevators: ElevatorCar[];
  reservations: Reservation[];
  crowdRhoByZone: Record<string, number>;
  crowdPeopleByZone: Record<string, number>;
  decisions: Decision[];
  alerts: Alert[];
  traffic: TrafficSnapshot;
  kpi: KpiMetrics;
  params: Params;
  map: MapData;
  automatedUiCue?: {
    target: string;
    label: string;
    key?: string;
    params?: Record<string, string | number>;
    untilT: number;
  };
}

export interface Simulation {
  load(map: MapData, robots: RobotInit[], params: Params, seed: number, startClock?: string): void;
  step(dtS: number): void;
  snapshot(): Snapshot;
  submitTask(input: NewTaskInput): { ok: boolean; taskId?: string; error?: string };
  command(cmd: SimCommand): { ok: boolean; error?: string };
  setMode(mode: SimMode): void;
  setSwitches?(switches: Partial<SimSwitches>): void;
  on(topic: string, fn: (msg: unknown) => void): () => void;
}
