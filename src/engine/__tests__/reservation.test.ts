import { describe, expect, it } from 'vitest';
import { spaceTimeAStar, reservePath, ReservationTable } from '../reservation/stAstar';
import type { MapData } from '../types';

function makeIntersectionMap(): MapData {
  // W-J-E and N-J-S, 1m each at 1m/s = 1 time slot per edge
  return {
    version: 'st-cross',
    floors: [{ id: 'F1', name: '1F', z: 1, image: '', mmPerPx: 100, offset: [0, 0], rotationDeg: 0, heightMm: 6000 }],
    nodes: [
      { id: 'W', floor: 'F1', x: -1000, y: 0, type: 'junction' },
      { id: 'J', floor: 'F1', x: 0, y: 0, type: 'junction' },
      { id: 'E', floor: 'F1', x: 1000, y: 0, type: 'junction' },
      { id: 'N', floor: 'F1', x: 0, y: -1000, type: 'junction' },
      { id: 'S', floor: 'F1', x: 0, y: 1000, type: 'junction' },
    ],
    edges: [
      { id: 'E_WJ', a: 'W', b: 'J', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
      { id: 'E_JE', a: 'J', b: 'E', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
      { id: 'E_NJ', a: 'N', b: 'J', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
      { id: 'E_JS', a: 'J', b: 'S', width: 2200, oneWay: false, singleLane: true, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
    ],
    elevators: [],
    cameraZones: [],
  };
}

function makeCh1WeightedMap(): MapData {
  const coords: Record<string, [number, number]> = {
    S: [0, 0],
    B: [2000, 0],
    A: [2000, 1000],
    C: [7000, 1000],
    D: [9000, 1000],
    T: [10000, 3000],
    X: [-3000, 0],
    Y: [-5000, 0],
  };
  const edgesRaw: [string, string, number][] = [
    ['S', 'A', 4],
    ['S', 'B', 2],
    ['B', 'A', 1],
    ['A', 'C', 5],
    ['B', 'C', 8],
    ['B', 'D', 9],
    ['C', 'D', 2],
    ['C', 'T', 6],
    ['D', 'T', 3],
    ['S', 'X', 3],
    ['X', 'Y', 2],
  ];
  return {
    version: 'ch1-st',
    floors: [{ id: 'F1', name: '1F', z: 1, image: '', mmPerPx: 100, offset: [0, 0], rotationDeg: 0, heightMm: 6000 }],
    nodes: Object.entries(coords).map(([id, [x, y]]) => ({ id, floor: 'F1', x, y, type: 'junction' })),
    edges: edgesRaw.map(([a, b, w], idx) => ({
      id: `E${idx}`,
      a,
      b,
      width: 2200,
      oneWay: false,
      singleLane: true,
      speedLimit: 1.0,
      slopeDeg: 0,
      threshold: 0,
      comfort: 0,
      lengthMmOverride: w * 1000,
    })) as unknown as MapData['edges'],
    elevators: [],
    cameraZones: [],
  };
}

describe('T8 & T9 - Production Space-Time A* (Handbook 7.4)', () => {
  it('T8: W-J-E / N-J-S intersection reserves R1 [(W,0),(J,1),(E,2)] and R2 waits 1 slot at N', () => {
    const map = makeIntersectionMap();
    const table = new ReservationTable();

    const p1 = spaceTimeAStar(map, 'W', 'E', table, { t0: 0, horizonS: 50, holdSlots: 10, loaded: false });
    expect(p1).toEqual([
      { node: 'W', t: 0 },
      { node: 'J', t: 1 },
      { node: 'E', t: 2 },
    ]);
    reservePath(p1!, 'R1', 'P1', table, 10);

    const p2 = spaceTimeAStar(map, 'N', 'S', table, { t0: 0, horizonS: 50, holdSlots: 10, loaded: false });
    expect(p2).toEqual([
      { node: 'N', t: 0 },
      { node: 'N', t: 1 },
      { node: 'J', t: 2 },
      { node: 'S', t: 3 },
    ]);
  });

  it('T9a: Ch1 graph S -> T arrives at t = 13 via S(0)->B(2)->A(3)->C(8)->D(10)->T(13)', () => {
    const map = makeCh1WeightedMap();
    const table = new ReservationTable();
    const p = spaceTimeAStar(map, 'S', 'T', table, { t0: 0, horizonS: 120, holdSlots: 10, loaded: false });
    expect(p).toEqual([
      { node: 'S', t: 0 },
      { node: 'B', t: 2 },
      { node: 'A', t: 3 },
      { node: 'C', t: 8 },
      { node: 'D', t: 10 },
      { node: 'T', t: 13 },
    ]);
  });

  it('T9b: low-priority robot ending at J yields until high-priority clears J at t=3, settling at t=4', () => {
    const map = makeIntersectionMap();
    const table = new ReservationTable();
    // High-priority R1 crosses J at t=3 (e.g., W(2)->J(3)->E(4))
    const pHigh = [
      { node: 'W', t: 2 },
      { node: 'J', t: 3 },
      { node: 'E', t: 4 },
    ];
    reservePath(pHigh, 'R1', 'P0', table, 10);

    const pLow = spaceTimeAStar(map, 'N', 'J', table, { t0: 0, horizonS: 50, holdSlots: 10, loaded: false });
    expect(pLow).not.toBeNull();
    const last = pLow![pLow!.length - 1];
    expect(last.node).toBe('J');
    expect(last.t).toBeGreaterThanOrEqual(4);
  });

  it('T9c: with +0.01 move bias, second robot B->T waits at C and arrives at t=23 instead of pointless D-C detour', () => {
    const map = makeCh1WeightedMap();
    const table = new ReservationTable();
    const p1 = spaceTimeAStar(map, 'S', 'T', table, { t0: 0, horizonS: 120, holdSlots: 10, loaded: false })!;
    reservePath(p1, 'R1', 'P1', table, 10); // T occupied t=13..22

    const p2 = spaceTimeAStar(map, 'B', 'T', table, { t0: 0, horizonS: 120, holdSlots: 10, loaded: false });
    expect(p2).not.toBeNull();
    const last = p2![p2!.length - 1];
    expect(last.node).toBe('T');
    expect(last.t).toBe(23);
    // Should wait at C (not bounce C->D->C)
    const nodesVisited = p2!.map((s) => s.node);
    expect(nodesVisited.filter((n) => n === 'D').length).toBeLessThanOrEqual(1);
  });
});
