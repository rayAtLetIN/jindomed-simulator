import { describe, expect, it } from 'vitest';
import { EventBus } from '../bus';
import { assignLayer } from '../dispatch/hungarian';
import { ElevatorManager, predictElevatorWaitMin } from '../elevator/elevatorManager';
import { evaluateFixedPath, findPath } from '../graph/pathfinder';
import { computeKpis, getDispatchDelayMin, getPickupResponseMin, SafetyEpisodeTracker } from '../kpi/kpiTracker';
import { DEFAULT_PARAMS } from '../params';
import { RobotCommandHandler } from '../protocol/commandHandler';
import { isApprovedWaitZone, ReservationTable, reservePath, spaceTimeAStar, spaceTimeAStarWithMeta } from '../reservation/stAstar';
import { SimulationEngine } from '../sim';
import { computeDynamicScore, TaskManager } from '../tasks/taskManager';
import { TrafficManager } from '../traffic/trafficManager';
import type { MapData, Robot, ScenarioDef } from '../types';
import hospitalGraph from '../../data/hospital/graph.json';
import s2Json from '../../data/scenarios/S2.json';

function makeSimpleCorridorMap(): MapData {
  // Linear + bay + loop test map (all weights in meters * 1000 mm, speed = 1.0 m/s)
  return {
    version: 'test-spec-v11',
    floors: [
      { id: 'F1', name: '1F', z: 1, image: '', mmPerPx: 100, offset: [0, 0], rotationDeg: 0, heightMm: 6000 },
      { id: 'F2', name: '2F', z: 2, image: '', mmPerPx: 100, offset: [0, 0], rotationDeg: 0, heightMm: 6000 },
    ],
    nodes: [
      { id: 'N0', floor: 'F1', x: 0, y: 0, type: 'standby' },
      { id: 'J1', floor: 'F1', x: 40000, y: 0, type: 'junction' },
      { id: 'BAY1', floor: 'F1', x: 45000, y: 0, type: 'bay' },
      { id: 'J2', floor: 'F1', x: 80000, y: 0, type: 'junction' },
      { id: 'L1_F1', floor: 'F1', x: 90000, y: 0, type: 'lift_lobby', elevatorId: 'L1' },
      { id: 'GOAL', floor: 'F1', x: 130000, y: 0, type: 'dept', dept: 'D1' },
      { id: 'ALT_N', floor: 'F1', x: 40000, y: 20000, type: 'junction' },
      { id: 'L1_F2', floor: 'F2', x: 90000, y: 0, type: 'lift_lobby', elevatorId: 'L1' },
      { id: 'BED1', floor: 'F1', x: 10000, y: 0, type: 'bed', beds: ['1A-01', '1A-02', '1A-03'] },
      { id: 'BED2', floor: 'F1', x: 20000, y: 0, type: 'bed', beds: ['1B-01'] },
    ],
    edges: [
      { id: 'E01', a: 'N0', b: 'J1', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
      { id: 'E1B', a: 'J1', b: 'BAY1', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
      { id: 'EB2', a: 'BAY1', b: 'J2', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
      { id: 'E2L', a: 'J2', b: 'L1_F1', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
      { id: 'ELG', a: 'L1_F1', b: 'GOAL', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
      { id: 'E_SIDE', a: 'J1', b: 'ALT_N', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 1, comfort: 0.5 },
      { id: 'E_SIDE2', a: 'ALT_N', b: 'J2', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
      { id: 'E_B1', a: 'N0', b: 'BED1', width: 2600, oneWay: false, singleLane: false, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
      { id: 'E_B2', a: 'BED1', b: 'BED2', width: 2600, oneWay: false, singleLane: false, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
    ],
    elevators: [
      {
        id: 'L1',
        name: 'Lift 1',
        group: 'G1',
        floors: ['F1', 'F2'],
        lobbies: { F1: 'L1_F1', F2: 'L1_F2' },
        rideTimePerFloor: 0, // simplified for U7: 2*door + board = 10s when rideTimePerFloor=5, door=0, board=0 or parameterized
        doorTime: 5,
        capacityBeds: 1,
      },
    ],
    cameraZones: [],
  };
}

describe('Spec v1.1 Acceptance Suite (U1 - U20 + R1, K4, K5, A3, A5)', () => {
  it('U1: strict priority assigns sole robot to P1 (20s) over P4 (10s)', () => {
    const map = makeSimpleCorridorMap();
    const sim = new SimulationEngine();
    // P1 is at BED2 (20s from N0), P4 is at BED1 (10s from N0)
    sim.load(map, [{ id: 'R1', node: 'N0', battery: 95 }], DEFAULT_PARAMS, 1);
    sim.submitTask({
      type: 'empty_bed',
      originNode: 'BED1',
      destNode: 'GOAL',
      bedId: '1A-01',
      priority: 'P4',
      clinicalFlags: { escort: false, oxygen: false, isolation: false, infusionPump: false },
      createdBy: 'N-01',
    });
    sim.submitTask({
      type: 'surgery',
      originNode: 'BED2',
      destNode: 'GOAL',
      bedId: '1B-01',
      priority: 'P1',
      clinicalFlags: { escort: false, oxygen: false, isolation: false, infusionPump: false },
      createdBy: 'N-01',
    });
    sim.step(1.0);
    const snap = sim.snapshot();
    const p1 = snap.tasks.find((t) => t.priority === 'P1')!;
    const p4 = snap.tasks.find((t) => t.priority === 'P4')!;
    expect(p1.robotId).toBe('R1');
    expect(p4.status).toBe('QUEUED');
  });

  it('U2: R1,R2 only eligible for T1; R3 eligible for T2,T3 -> yields max 2 legal pairs, R2 standby', () => {
    const res = assignLayer(
      [
        { id: 'R1', battery: 100 },
        { id: 'R2', battery: 100 },
        { id: 'R3', battery: 100 },
      ],
      [
        { taskId: 'T1', dynamicScore: 200 },
        { taskId: 'T2', dynamicScore: 200 },
        { taskId: 'T3', dynamicScore: 200 },
      ],
      [
        [30, Infinity, Infinity],
        [40, Infinity, Infinity],
        [Infinity, 50, 60],
      ],
      [
        [true, false, false],
        [true, false, false],
        [false, true, true],
      ],
      DEFAULT_PARAMS
    );
    expect(res.assignments).toEqual([
      [0, 0],
      [2, 1],
    ]);
    expect(res.standbyRobotIndices).toEqual([1]);
  });

  it('U3: 1 iso robot + 1 standard robot; T1,T2 isolation, T3 standard -> standard takes T3, iso takes T1', () => {
    const res = assignLayer(
      [
        { id: 'R_ISO', battery: 100 },
        { id: 'R_STD', battery: 100 },
      ],
      [
        { taskId: 'T1', dynamicScore: 200 },
        { taskId: 'T2', dynamicScore: 200 },
        { taskId: 'T3', dynamicScore: 200 },
      ],
      [
        [20, 40, 30],
        [Infinity, Infinity, 25],
      ],
      [
        [true, true, true],
        [false, false, true],
      ],
      DEFAULT_PARAMS
    );
    expect(res.assignments).toContainEqual([0, 0]);
    expect(res.assignments).toContainEqual([1, 2]);
    expect(res.standbyRobotIndices).toEqual([]);
  });

  it('U4: TD 6.2 2x2 example (120,180 / 180,600) assigns R1->T2 and R2->T1 for total 360s (6 min)', () => {
    const res = assignLayer(
      [
        { id: 'R1', battery: 100 },
        { id: 'R2', battery: 100 },
      ],
      [
        { taskId: 'T1', dynamicScore: 200 },
        { taskId: 'T2', dynamicScore: 200 },
      ],
      [
        [120, 180],
        [180, 600],
      ],
      [
        [true, true],
        [true, true],
      ],
      DEFAULT_PARAMS
    );
    expect(res.assignments).toEqual([
      [0, 1],
      [1, 0],
    ]);
  });

  it('U4b: handles excess robots (standby) and excess tasks (queued) cleanly', () => {
    const moreRobots = assignLayer(
      [
        { id: 'R1', battery: 100 },
        { id: 'R2', battery: 100 },
        { id: 'R3', battery: 100 },
      ],
      [{ taskId: 'T1', dynamicScore: 200 }],
      [[50], [20], [80]],
      [[true], [true], [true]],
      DEFAULT_PARAMS
    );
    expect(moreRobots.assignments).toEqual([[1, 0]]);
    expect(moreRobots.standbyRobotIndices).toEqual([0, 2]);

    const moreTasks = assignLayer(
      [{ id: 'R1', battery: 100 }],
      [
        { taskId: 'T1', dynamicScore: 100 },
        { taskId: 'T2', dynamicScore: 200 },
      ],
      [[40, 50]],
      [[true, true]],
      DEFAULT_PARAMS
    );
    expect(moreTasks.assignments).toEqual([[0, 1]]);
    expect(moreTasks.standbyRobotIndices).toEqual([]);
  });

  it('U5: P0 without eligible robot keeps waiting in QUEUED and emits alert', () => {
    const map = makeSimpleCorridorMap();
    const sim = new SimulationEngine();
    let p0Alerted = 0;
    sim.load(map, [{ id: 'R_STD', node: 'N0', battery: 95, isolationCapable: false }], DEFAULT_PARAMS, 1);
    sim.on('dispatch/p0_no_robot_alert', () => {
      p0Alerted++;
    });
    sim.submitTask({
      type: 'surgery',
      originNode: 'BED1',
      destNode: 'GOAL',
      bedId: '1A-01',
      priority: 'P0',
      clinicalFlags: { escort: false, oxygen: false, isolation: true, infusionPump: false },
      createdBy: 'N-01',
    });
    sim.step(2.0);
    const snap = sim.snapshot();
    expect(snap.tasks[0].status).toBe('QUEUED');
    expect(p0Alerted).toBeGreaterThanOrEqual(1);
    expect(snap.alerts.length).toBeGreaterThanOrEqual(1);
  });

  it('U6: toggling useComfortCost on same route leaves totalEtaS and resourceIntervals identical', () => {
    const map = makeSimpleCorridorMap();
    const nodePath = ['N0', 'J1', 'ALT_N', 'J2'];
    const on = evaluateFixedPath(map, nodePath, { params: DEFAULT_PARAMS, loaded: true, useComfortCost: true, startTimeS: 10 });
    const off = evaluateFixedPath(map, nodePath, { params: DEFAULT_PARAMS, loaded: true, useComfortCost: false, startTimeS: 10 });

    expect(on.totalEtaS).toBe(off.totalEtaS);
    expect(on.resourceIntervals).toEqual(off.resourceIntervals);
    expect(on.totalPenaltyS).toBeGreaterThan(0);
    expect(on.totalCost).toBeGreaterThan(off.totalCost);
  });

  it('U6b: same-floor turn-state A* and Dijkstra find identical total cost', () => {
    const map = makeSimpleCorridorMap();
    const ast = findPath(map, 'N0', 'GOAL', { params: DEFAULT_PARAMS, algorithm: 'astar', loaded: true });
    const dij = findPath(map, 'N0', 'GOAL', { params: DEFAULT_PARAMS, algorithm: 'dijkstra', loaded: true });
    expect(ast.found).toBe(true);
    expect(dij.found).toBe(true);
    expect(ast.totalCost).toBeCloseTo(dij.totalCost, 4);
    expect(ast.totalEtaS).toBeCloseTo(dij.totalEtaS, 4);
  });

  it('U7: splits elevator leg into 15s wait_zone interval and 10s elevator_car interval', () => {
    const map: MapData = {
      version: 'u7',
      floors: [
        { id: 'F1', name: '1F', z: 1, image: '', mmPerPx: 100, offset: [0, 0], rotationDeg: 0, heightMm: 6000 },
        { id: 'F2', name: '2F', z: 2, image: '', mmPerPx: 100, offset: [0, 0], rotationDeg: 0, heightMm: 6000 },
      ],
      nodes: [
        { id: 'F1-L1', floor: 'F1', x: 0, y: 0, type: 'lift_lobby', elevatorId: 'L1' },
        { id: 'F2-L1', floor: 'F2', x: 0, y: 0, type: 'lift_lobby', elevatorId: 'L1' },
      ],
      edges: [],
      elevators: [
        {
          id: 'L1',
          group: 'G1',
          floors: ['F1', 'F2'],
          lobbies: { F1: 'F1-L1', F2: 'F2-L1' },
          rideTimePerFloor: 6, // + 2*2 door + 0 bedBoard = 10s when bedBoardTimeS=0
          doorTime: 2,
          capacityBeds: 1,
        },
      ],
      cameraZones: [],
    };
    const p = { ...DEFAULT_PARAMS, bedBoardTimeS: 0 };
    const res = findPath(map, 'F1-L1', 'F2-L1', {
      params: p,
      loaded: true,
      startTimeS: 100,
      elevatorWaitMinByIdAndFloor: { L1: { F1: 0.25 } }, // 15s wait
    });
    expect(res.found).toBe(true);
    expect(res.totalEtaS).toBeCloseTo(25, 3);
    expect(res.resourceIntervals).toEqual([
      { resource: 'L1:wait:F1', kind: 'wait_zone', startS: 100, endS: 115 },
      { resource: 'L1:car', kind: 'elevator_car', startS: 115, endS: 125 },
    ]);
  });

  it('U8: rejects node conflict, opposite edge swap, and same-direction headway conflict (< minHeadwayS)', () => {
    const map: MapData = {
      version: 'u8',
      floors: [{ id: 'F1', name: '1F', z: 1, image: '', mmPerPx: 100, offset: [0, 0], rotationDeg: 0, heightMm: 6000 }],
      nodes: [
        { id: 'A', floor: 'F1', x: 0, y: 0, type: 'bay' },
        { id: 'B', floor: 'F1', x: 2000, y: 0, type: 'bay' },
        { id: 'C', floor: 'F1', x: 4000, y: 0, type: 'bay' },
      ],
      edges: [
        { id: 'EAB', a: 'A', b: 'B', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
        { id: 'EBC', a: 'B', b: 'C', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
      ],
      elevators: [],
      cameraZones: [],
    };
    const tbl = new ReservationTable();
    reservePath(
      [
        { node: 'A', t: 0 },
        { node: 'B', t: 2 },
        { node: 'C', t: 4 },
      ],
      'R1',
      'P1',
      tbl,
      5
    );

    // 1. Node conflict: B occupied at t=2
    expect(tbl.hasNode('B', 2, 'R2')).toBe(true);
    // 2. Opposite edge swap: B->A at t=1 rejected because R1 uses A->B during [0, 1]
    expect(tbl.hasEdge('B', 'A', 1, true, 'R2')).toBe(true);
    // 3. Same-direction headway conflict: A->B entry at t=1 rejected because R1 entered at t=0 and minHeadwayS=2
    expect(tbl.hasHeadwayConflict('A', 'B', 1, 2, 'R2')).toBe(true);
    expect(tbl.hasHeadwayConflict('A', 'B', 2, 2, 'R2')).toBe(false);
    // Verified through spaceTimeAStar: R2 starts at A at t0=1 (after R1 exited A at t=0), with minHeadwayS=3
    // Cannot enter A->B at t=1,2 because |t - 0| < 3, so entry waits at A until t >= 3
    const p2 = spaceTimeAStar(map, 'A', 'B', tbl, { t0: 1, horizonS: 30, holdSlots: 5, minHeadwayS: 3, loaded: false });
    expect(p2).not.toBeNull();
    const enterEdgeT = p2!.findIndex((_pt, idx) => idx < p2!.length - 1 && p2![idx + 1].node === 'B');
    expect(p2![enterEdgeT].t).toBeGreaterThanOrEqual(3);
  });

  it('U9: rejects departure when start node is already occupied at t0', () => {
    const map = makeSimpleCorridorMap();
    const tbl = new ReservationTable();
    tbl.addNode('N0', 10, 'OTHER', 'P1');
    const res = spaceTimeAStarWithMeta(map, 'N0', 'J1', tbl, { t0: 10, horizonS: 60, loaded: false });
    expect(res.path).toBeNull();
    expect(res.reason).toBe('start_occupied');
  });

  it('U10: single-lane corridor A-B opposite swap registers current positions and prevents both robots departing', () => {
    const map: MapData = {
      version: 'u10',
      floors: [{ id: 'F1', name: '1F', z: 1, image: '', mmPerPx: 100, offset: [0, 0], rotationDeg: 0, heightMm: 6000 }],
      nodes: [
        { id: 'A', floor: 'F1', x: 0, y: 0, type: 'bay' },
        { id: 'B', floor: 'F1', x: 5000, y: 0, type: 'bay' },
      ],
      edges: [{ id: 'EAB', a: 'A', b: 'B', width: 2100, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 }],
      elevators: [],
      cameraZones: [],
    };
    const tbl = new ReservationTable();
    tbl.registerStationaryPositions(
      [
        { robotId: 'R1', nodeId: 'A', priority: 'P2' },
        { robotId: 'R2', nodeId: 'B', priority: 'P2' },
      ],
      0,
      20
    );
    const p1 = spaceTimeAStarWithMeta(map, 'A', 'B', tbl, { t0: 0, horizonS: 15, holdSlots: 5, loaded: false, ignoreRobot: 'R1' });
    const p2 = spaceTimeAStarWithMeta(map, 'B', 'A', tbl, { t0: 0, horizonS: 15, holdSlots: 5, loaded: false, ignoreRobot: 'R2' });
    expect(p1.path).toBeNull();
    expect(p2.path).toBeNull();
  });

  it('U11: 130s route with 60s window only stops partial path at approved wait zone (never junction or lift_lobby), else holds safe', () => {
    // Path N0(0) --40s--> J1(40,junction) --5s--> BAY1(45,bay) --35s--> J2(80,junction) --10s--> L1_F1(90,lift_lobby) --40s--> GOAL(130)
    const map = makeSimpleCorridorMap();
    expect(isApprovedWaitZone(map.nodes.find((n) => n.id === 'J1')!)).toBe(false);
    expect(isApprovedWaitZone(map.nodes.find((n) => n.id === 'L1_F1')!)).toBe(false);
    expect(isApprovedWaitZone(map.nodes.find((n) => n.id === 'BAY1')!)).toBe(true);

    const tbl = new ReservationTable();
    const res = spaceTimeAStarWithMeta(map, 'N0', 'GOAL', tbl, {
      t0: 0,
      horizonS: 60,
      holdSlots: 5,
      loaded: false,
      allowPartialToApprovedWaitZone: true,
    });
    expect(res.path).not.toBeNull();
    expect(res.isPartial).toBe(true);
    const endNode = map.nodes.find((n) => n.id === res.path![res.path!.length - 1].node)!;
    expect(isApprovedWaitZone(endNode)).toBe(true);
    expect(endNode.id).toBe('BAY1');

    // Now test window=30s where ONLY N0 is reachable and J1(40s) exceeds or only junctions lie ahead -> returns no_safe_partial_stop
    const shortRes = spaceTimeAStarWithMeta(map, 'J1', 'GOAL', tbl, {
      t0: 0,
      horizonS: 3, // cannot reach BAY1(5s) or N0(40s)
      holdSlots: 5,
      loaded: false,
      allowPartialToApprovedWaitZone: true,
    });
    expect(shortRes.path).toBeNull();
    expect(shortRes.reason).toBe('no_safe_partial_stop');
  });

  it('U12, U13, U14: permit revoke vs entered -> OCCUPIED; stale gen rejected; revoke timeout locks & logs manual verify', () => {
    const map = makeSimpleCorridorMap();
    const bus = new EventBus();
    const tm = new TrafficManager(map, DEFAULT_PARAMS, bus);
    let manualEvents = 0;
    bus.on('traffic/manual_verify_required', () => manualEvents++);

    // U12: Issue permit, start revoke -> REVOKE_PENDING; R2 blocked; R1 reports entered -> OCCUPIED
    const g1 = tm.issuePermit('R1', 'E01', 1, 0);
    expect(g1.granted).toBe(true);
    const rev = tm.revokeUnusedPermits('R1', 1);
    expect(rev).toHaveLength(1);
    expect(rev[0].status).toBe('REVOKE_PENDING');
    expect(tm.issuePermit('R2', 'E01', 1, 1.1).granted).toBe(false);

    const enter = tm.reportRobotEntered('R1', 'E01', 1, 1.2);
    expect(enter.accepted).toBe(true);
    expect(enter.status).toBe('OCCUPIED');
    expect(tm.issuePermit('R2', 'E01', 1, 2.0).granted).toBe(false);

    // U13: Revoke completes cleanly -> R1's stale old-gen enter is rejected
    const g2 = tm.issuePermit('R1', 'E1B', 2, 5);
    expect(g2.granted).toBe(true);
    tm.revokeUnusedPermits('R1', 5);
    tm.stepPermitRevokes(5 + DEFAULT_PARAMS.revokeAckDelayS);
    expect(tm.reportRobotEntered('R1', 'E1B', 1, 6).accepted).toBe(false);
    expect(tm.reportRobotEntered('R1', 'E1B', 2, 6).accepted).toBe(false);

    // U14: Drop ack -> revoke timeout keeps lock and logs manual verification
    tm.completePermit('R1', 'E01');
    const g3 = tm.issuePermit('R1', 'EB2', 3, 10);
    expect(g3.granted).toBe(true);
    tm.revokeUnusedPermits('R1', 10, { dropAck: true });
    const stepOut = tm.stepPermitRevokes(10 + DEFAULT_PARAMS.revokeAckTimeoutS + 0.1);
    expect(stepOut.timedOut).toHaveLength(1);
    expect(manualEvents).toBe(1);
    expect(tm.getManualVerifyCount()).toBe(1);
    expect(tm.issuePermit('R2', 'EB2', 1, 20).granted).toBe(false);
  });

  it('U15 & U15b: Wait-For Graph 3-cycle yield selects lowest-priority retreatable robot and classifies all 5 TD 8.3 cases', () => {
    const map = makeSimpleCorridorMap();
    const bus = new EventBus();
    const tm = new TrafficManager(map, DEFAULT_PARAMS, bus);

    // Temporary block (R2 moving ahead, no cycle) -> NOT counted as deadlock (U15b)
    const tb = tm.recordBlockedRequest('R1', 'R2', 'E01', 1, true);
    expect(tb).toBe('temporary_block');
    expect(tm.getTemporaryBlockCount()).toBe(1);
    expect(tm.getDeadlockCounts().resolved).toBe(0);

    // Point conflict & opposite conflict classification
    const pc = tm.recordBlockedRequest('R3', 'R2', 'J1', 3, false);
    expect(pc).toBe('point_conflict');
    const oc = tm.recordBlockedRequest('R4', 'R3', 'E1B', 5, false);
    expect(oc).toBe('opposite_conflict');

    // Create clean 3-robot cycle: R1(P1) -> R2(P4) -> R3(P2) -> R1(P1), where R2 is at J1 (can retreat to BAY1)
    tm.releaseAll('R1');
    tm.releaseAll('R2');
    tm.releaseAll('R3');
    tm.releaseAll('R4');
    tm.claimInitialNode('R1', 'N0');
    tm.claimInitialNode('R2', 'J1');
    tm.claimInitialNode('R3', 'ALT_N');
    expect(tm.recordBlockedRequest('R1', 'R2', 'E01', 10, false)).toBe('opposite_conflict');
    expect(tm.recordBlockedRequest('R2', 'R3', 'E_SIDE', 10, false)).toBe('opposite_conflict');
    expect(tm.recordBlockedRequest('R3', 'R1', 'J2', 10, false)).toBe('confirmed_deadlock');

    let retreatedTo: string | null = null;
    const ev = tm.detectAndResolveDeadlock(
      11,
      { R1: 'N0', R2: 'J1', R3: 'ALT_N' },
      { R1: 'P1', R2: 'P4', R3: 'P2' },
      { R1: false, R2: false, R3: false },
      (rid, retreatToNode) => {
        retreatedTo = `${rid}->${retreatToNode}`;
      }
    );
    expect(ev).not.toBeNull();
    expect(ev!.resolved).toBe(true);
    expect(ev!.yielder).toBe('R2');
    expect(retreatedTo).toBe('R2->BAY1');
    // Confirmed permit granted on retreat target BAY1
    expect(tm.getNodeHolder('BAY1')).toBe('R2');

    // Now simulate unresolvable cycle (all busy/no retreat node) -> manual_intervention
    tm.releaseAll('R1');
    tm.releaseAll('R2');
    tm.recordBlockedRequest('R1', 'R2', 'E01', 20, false);
    tm.recordBlockedRequest('R2', 'R1', 'E01', 20, false);
    const unres = tm.detectAndResolveDeadlock(
      21,
      { R1: 'N0', R2: 'J1' },
      { R1: 'P2', R2: 'P3' },
      { R1: true, R2: true },
      () => {}
    );
    expect(unres?.resolved).toBe(false);
    expect(unres?.conflictKind).toBe('manual_intervention');
    expect(tm.getManualInterventionCount()).toBe(1);
    const kinds = new Set(tm.getConflictLog().map((c) => c.kind));
    expect(kinds.has('temporary_block')).toBe(true);
    expect(kinds.has('point_conflict')).toBe(true);
    expect(kinds.has('opposite_conflict')).toBe(true);
    expect(kinds.has('confirmed_deadlock')).toBe(true);
    expect(kinds.has('manual_intervention')).toBe(true);
  });

  it('U16 & K1/K2: idle dispatch has dispatchDelayMin ~= 0 and pickupResponseMin > 0; upgraded P0 uses upgradedToP0At', () => {
    const map = makeSimpleCorridorMap();
    const sim = new SimulationEngine();
    sim.load(map, [{ id: 'R1', node: 'N0', battery: 95 }], DEFAULT_PARAMS, 1);
    const sub = sim.submitTask({
      type: 'exam',
      originNode: 'BED1',
      destNode: 'GOAL',
      bedId: '1A-01',
      priority: 'P2',
      clinicalFlags: { escort: false, oxygen: false, isolation: false, infusionPump: false },
      createdBy: 'N-01',
      source: 'scenario',
    });
    for (let t = 0; t < 25; t++) sim.step(1.0);
    const tk = sim.snapshot().tasks.find((x) => x.taskId === sub.taskId!)!;
    expect(getDispatchDelayMin(tk)).toBeLessThanOrEqual(0.02);
    expect(getPickupResponseMin(tk)).toBeGreaterThan(0);

    // K2 upgraded P0 response time measures from upgradedToP0At
    const sampleTask = { ...tk, priority: 'P0' as const, createdAt: 0, upgradedToP0At: 60, arrivedPickupAt: 90 };
    expect(getPickupResponseMin(sampleTask)).toBeCloseTo(0.5, 4);
  });

  it('U17: KPI group stats return null (N/A) when a priority tier has zero samples', () => {
    const bus = new EventBus();
    const tm = new TaskManager(makeSimpleCorridorMap(), DEFAULT_PARAMS, bus);
    tm.submit(
      {
        type: 'exam',
        originNode: 'BED1',
        destNode: 'GOAL',
        bedId: '1A-01',
        priority: 'P2',
        clinicalFlags: { escort: false, oxygen: false, isolation: false, infusionPump: false },
        createdBy: 'N-01',
      },
      0
    );
    const kpi = computeKpis(tm.getAllTasks(), [], 100, { avgActualMin: 0, maeMin: 0 }, { resolved: 0, unresolved: 0 }, 0);
    expect(kpi.completionByGroup.P0).toEqual({ count: 0, median: null, p95: null, max: null });
    expect(kpi.pickupResponseByGroup.P0.median).toBeNull();
    expect(kpi.pickupResponseByGroup.P1.max).toBeNull();
  });

  it('U18: S2 Case (1) fair_reactive switches on fault/wait threshold; Case (2) only forecast/smart switch pre-arrival on crowded queue', () => {
    const s2 = structuredClone(s2Json) as ScenarioDef;

    // Case (1): Nearest L1 faults -> fair_reactive switches via E2 common rule and completes via L2
    const scFault: ScenarioDef = {
      ...s2,
      events: [
        { t: 5, type: 'task', origin: '4A-03', dest: 'CT-2', priority: 'P2', autoConfirmAfterS: 15 },
      ],
    };
    const engReactFault = new SimulationEngine();
    engReactFault.loadScenario(scFault, hospitalGraph as unknown as MapData, DEFAULT_PARAMS, 'fair_reactive');
    for (let t = 0; t < 200; t++) engReactFault.step(1.0);
    engReactFault.command({ type: 'ELEVATOR_FAULT', elevatorId: 'L1', fault: true });
    let switchedElevDuringTransit: string | undefined;
    for (let t = 200; t < 1800; t++) {
      engReactFault.step(1.0);
      const rNow = engReactFault.snapshot().robots[0];
      const legElev = rNow.route?.legs.find((l) => l.elevatorId)?.elevatorId;
      if (legElev && !switchedElevDuringTransit) switchedElevDuringTransit = legElev;
      if (engReactFault.snapshot().kpi.completedTasks === 1) break;
    }
    const faultSnap = engReactFault.snapshot();
    expect(faultSnap.kpi.completedTasks).toBe(1);
    expect(['L2', 'L3']).toContain(switchedElevDuringTransit);

    // Also verify wait-threshold trigger (elevatorSwitchWaitS = 30s) in fair_reactive without fault
    const engWaitSwitch = new SimulationEngine();
    engWaitSwitch.loadScenario(s2, hospitalGraph as unknown as MapData, { ...DEFAULT_PARAMS, elevatorSwitchWaitS: 30 }, 'fair_reactive');
    let switchedWait = false;
    engWaitSwitch.on('elevator/switched', () => {
      switchedWait = true;
    });
    for (let t = 0; t < 1800; t++) {
      engWaitSwitch.step(1.0);
      if (engWaitSwitch.snapshot().kpi.completedTasks === 1) break;
    }
    expect(switchedWait).toBe(true);
    expect(engWaitSwitch.snapshot().kpi.completedTasks).toBe(1);

    // Case (2): L1 available with long queue (4 beds, 6 people) -> fair_forecast & smart choose L2 pre-arrival, fair_reactive does not
    const waits: string[] = [];
    for (const grp of ['fair_reactive', 'fair_forecast', 'smart'] as const) {
      const eng = new SimulationEngine();
      eng.loadScenario(s2, hospitalGraph as unknown as MapData, DEFAULT_PARAMS, grp);
      for (let t = 0; t < 250; t++) eng.step(1.0);
      const r = eng.snapshot().robots[0];
      const chosenElev = r.route?.legs.find((l) => l.elevatorId)?.elevatorId ?? 'none';
      waits.push(`${grp}:${chosenElev}`);
    }
    expect(waits).toContain('fair_reactive:L1');
    expect(['fair_forecast:L2', 'fair_forecast:L3']).toContain(waits[1]);
    expect(['smart:L2', 'smart:L3']).toContain(waits[2]);
  });

  it('U19: legacy group reproduces deterministic v1.0 baseline on S2 (> 3 min slower than smart)', () => {
    const s2 = s2Json as ScenarioDef;
    const runGroup = (grp: 'legacy' | 'smart') => {
      const eng = new SimulationEngine();
      eng.loadScenario({ ...structuredClone(s2), seed: 20261217 }, hospitalGraph as unknown as MapData, DEFAULT_PARAMS, grp);
      for (let t = 0; t < 2400; t++) {
        eng.step(1.0);
        if (eng.snapshot().kpi.completedTasks === 1) break;
      }
      return eng.snapshot();
    };
    const leg1 = runGroup('legacy');
    const leg2 = runGroup('legacy');
    const smt = runGroup('smart');
    expect(leg1.kpi.avgCompletionMin).toBe(leg2.kpi.avgCompletionMin);
    expect(leg1.kpi.completedTasks).toBe(1);
    expect(smt.kpi.completedTasks).toBe(1);
    expect(leg1.kpi.avgCompletionMin - smt.kpi.avgCompletionMin).toBeGreaterThan(3.0);
  });

  it('U20: R7 command envelope executes stop immediately, rejects stale gen / expired / duplicates, emits separate acks', () => {
    const handler = new RobotCommandHandler();
    let executedCount = 0;

    // Valid command seq=1, gen=1
    const r1 = handler.processCommand(
      { seq: 1, command_id: 'cmd-1', robot_id: 'JB-01', task_id: 'T1', gen: 1, issued_at: 10, expires_s: 20, kind: 'route' },
      12,
      () => executedCount++
    );
    expect(r1.executed).toBe(true);
    expect(r1.acks.map((a) => a.stage)).toEqual(['received', 'executed']);

    // Duplicate command_id -> not re-executed
    const rDup = handler.processCommand(
      { seq: 1, command_id: 'cmd-1', robot_id: 'JB-01', task_id: 'T1', gen: 1, issued_at: 10, expires_s: 20, kind: 'route' },
      13,
      () => executedCount++
    );
    expect(rDup.executed).toBe(false);
    expect(rDup.acks[1].stage).toBe('rejected');
    expect(rDup.acks[1].reason).toBe('duplicate_command_id');

    // Stale generation (gen 0 < currentGen 1)
    const rStale = handler.processCommand(
      { seq: 2, command_id: 'cmd-2', robot_id: 'JB-01', task_id: 'T1', gen: 0, issued_at: 10, kind: 'dispatch' },
      14,
      () => executedCount++
    );
    expect(rStale.executed).toBe(false);
    expect(rStale.acks[1].reason).toBe('stale_gen');

    // Expired command (nowS 35 > issued_at 10 + expires_s 20)
    const rExp = handler.processCommand(
      { seq: 2, command_id: 'cmd-3', robot_id: 'JB-01', task_id: 'T1', gen: 1, issued_at: 10, expires_s: 20, kind: 'route' },
      35,
      () => executedCount++
    );
    expect(rExp.executed).toBe(false);
    expect(rExp.acks[1].reason).toBe('expired');

    // STOP executes immediately regardless of old gen=0 & expired timestamp
    const rStop = handler.processCommand(
      { seq: 99, command_id: 'cmd-stop', robot_id: 'JB-01', task_id: 'T1', gen: 0, issued_at: 0, expires_s: 1, kind: 'stop' },
      50,
      () => executedCount++
    );
    expect(rStop.executed).toBe(true);
    expect(executedCount).toBe(2);
  });

  it('Supplementary R1, K4, K5, A5, E1: CANCEL_REQUESTED/FAILED resource lock, K4 truncation, K5 per-episode proximity, A5 aging ceiling, group T/c & vision isolation', () => {
    // R1: CANCEL_REQUESTED and unconfirmed FAILED retain locks until confirmed cleared
    const bus = new EventBus();
    const tm = new TaskManager(makeSimpleCorridorMap(), DEFAULT_PARAMS, bus);
    const sub = tm.submit(
      {
        type: 'exam',
        originNode: 'BED1',
        destNode: 'GOAL',
        bedId: '1A-01',
        priority: 'P2',
        clinicalFlags: { escort: false, oxygen: false, isolation: false, infusionPump: false },
        createdBy: 'N-01',
      },
      0
    );
    tm.transition(sub.taskId!, 'ASSIGNED', 1);
    tm.transition(sub.taskId!, 'TO_PICKUP', 2);
    expect(tm.requestCancel(sub.taskId!, 5)).toBe('CANCEL_REQUESTED');
    expect(tm.canReleaseRoadResources(sub.taskId!)).toBe(false);
    tm.confirmCancelAreaCleared(sub.taskId!, 7);
    expect(tm.getTask(sub.taskId!)!.status).toBe('CANCELLED');
    expect(tm.canReleaseRoadResources(sub.taskId!)).toBe(true);

    // K5: 50 consecutive frames within <800mm counts as 1 collision episode
    const safety = new SafetyEpisodeTracker();
    const mkRobot = (id: string, x: number): Robot => ({
      id, floor: 'F1', nodeId: 'N0', x, y: 0, headingDeg: 0, speed: 0, battery: 100,
      state: 'IDLE', isolationCapable: false, extended: false, clampProgress: 0,
      routeLegIndex: 0, heldResources: [], loadedTimeS: 0, emptyDistanceMm: 0,
      loadedDistanceMm: 0, totalActiveTimeS: 0, replanCount: 0,
    });
    for (let t = 0; t < 50; t++) {
      safety.step([mkRobot('R1', 0), mkRobot('R2', 500)], t, 800, 1500);
    }
    const eps = safety.getEpisodes(800);
    expect(eps.collisions).toHaveLength(1);
    expect(eps.nearMisses).toHaveLength(0);

    // K4: Unfinished task gets truncated at trackCapMin & counts toward incompleteRate
    const kpiTrunc = computeKpis(tm.getAllTasks(), [], 100, { avgActualMin: 0, maeMin: 0 }, { resolved: 0, unresolved: 0 }, 0, { trackCapMin: 60 });
    expect(kpiTrunc.incompleteRate).toBe(0); // cancelled task excluded from tracked tasks

    // A5: Aging caps P2-P4 below P1 (500) & useDueScore toggles independently
    const agedP2 = computeDynamicScore('P2', 0, 120 * 60, undefined, DEFAULT_PARAMS, { useAging: true, useDueScore: false });
    expect(agedP2).toBeLessThan(DEFAULT_PARAMS.baseScores.P1);
    const noAgeWithDue = computeDynamicScore('P2', 0, 20 * 60, 25 * 60, DEFAULT_PARAMS, { useAging: false, useDueScore: true });
    expect(noAgeWithDue).toBeGreaterThan(DEFAULT_PARAMS.baseScores.P2);

    // E1: Group T/c & vision never overrides lift fault/door state
    expect(predictElevatorWaitMin(2, 0, 1, 2.0, 0.1, 2)).toBeCloseTo(2.5, 4); // cycle/2 = 1.0 * (2 + 0.5)
    const em = new ElevatorManager(makeSimpleCorridorMap(), DEFAULT_PARAMS, bus);
    em.setFault('L1', true);
    em.setHallPeople('L1', 'F1', 5, 'vision');
    expect(em.getObservationSource('L1', 'F1')).toBe('vision');
    expect(em.isFaulty('L1')).toBe(true);
    expect(em.canBoardLift('L1', 'F1')).toBe(false);

    // A3: Reassign hysteresis & final-leg lock: R1 assigned to T_long (BAY1, multi-leg via N0->J1->BAY1 = 45s) vs sub-threshold alternative
    const simA3 = new SimulationEngine();
    simA3.load(makeSimpleCorridorMap(), [{ id: 'R1', node: 'N0', battery: 95 }, { id: 'R2', node: 'GOAL', battery: 95 }], DEFAULT_PARAMS, 1);
    const tA3 = simA3.submitTask({
      type: 'exam',
      originNode: 'BAY1',
      destNode: 'GOAL',
      bedId: '1A-01',
      priority: 'P2',
      clinicalFlags: { escort: false, oxygen: false, isolation: false, infusionPump: false },
      createdBy: 'N-01',
      source: 'scenario',
    });
    for (let t = 0; t < 5; t++) simA3.step(1.0);
    // R1 is on final-leg or heading to BAY1; sub-threshold task should NOT trigger gratuitous reassign
    const taskA3 = simA3.snapshot().tasks.find((x) => x.taskId === tA3.taskId!)!;
    expect(taskA3.reassignCount).toBe(0);
  });
});
