import { describe, expect, it } from 'vitest';
import { findPath } from '../graph/pathfinder';
import { DEFAULT_PARAMS } from '../params';
import type { MapData } from '../types';

// Handbook Chapter 1 & Chapter 5 example graph (coordinates scaled to meters*1000 mm, v=1 m/s)
function makeHandbookCh1Map(): MapData {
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
  // Use edge lengths in mm matching Handbook weights (in seconds at 1.0 m/s):
  // (S,A,4), (S,B,2), (B,A,1), (A,C,5), (B,C,8), (B,D,9), (C,D,2), (C,T,6), (D,T,3), (S,X,3), (X,Y,2)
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
    version: 'ch1',
    floors: [{ id: 'F1', name: '1F', z: 1, image: '', mmPerPx: 100, offset: [0, 0], rotationDeg: 0, heightMm: 6000 }],
    nodes: Object.entries(coords).map(([id, [x, y]]) => ({
      id,
      floor: 'F1',
      x,
      y,
      type: 'junction',
    })),
    edges: edgesRaw.map(([a, b, w], idx) => ({
      id: `E${idx}`,
      a,
      b,
      width: 3000,
      oneWay: false,
      singleLane: false,
      speedLimit: 1.0,
      slopeDeg: 0,
      threshold: 0,
      comfort: 0,
      // Store explicit length override via custom helper or exact Euclidean? In Ch1, weights are given explicitly (e.g. B->D=9 while coords dist=7.07).
      // So let's support optional explicit lengthMm in pathfinder for synthetic unit tests, defaulting to Euclidean!
      lengthMmOverride: w * 1000,
    })) as unknown as MapData['edges'],
    elevators: [],
    cameraZones: [],
  };
}

describe('T1, T2, T3 - Dijkstra, A*, Congestion & Turn Penalty (Handbook Ch 3, 4, 5)', () => {
  it('T1: matches Handbook Ch 1 shortest path S-B-A-C-D-T cost 13, and A* pops fewer nodes than Dijkstra', () => {
    const map = makeHandbookCh1Map();
    const pNoTurn = { ...DEFAULT_PARAMS, beta: 0 };

    const dij = findPath(map, 'S', 'T', { params: pNoTurn, algorithm: 'dijkstra', loaded: false });
    const ast = findPath(map, 'S', 'T', { params: pNoTurn, algorithm: 'astar', loaded: false });

    expect(dij.nodePath).toEqual(['S', 'B', 'A', 'C', 'D', 'T']);
    expect(dij.totalCost).toBeCloseTo(13, 5);
    expect(ast.nodePath).toEqual(['S', 'B', 'A', 'C', 'D', 'T']);
    expect(ast.totalCost).toBeCloseTo(13, 5);
    expect(ast.poppedCount).toBeLessThan(dij.poppedCount);
  });

  it('T2: reroutes around congested A-C (rho=0.8, alpha=1.5) to S-B-D-T (cost 14)', () => {
    const map = makeHandbookCh1Map();
    const p = { ...DEFAULT_PARAMS, beta: 0, alpha: 1.5 };
    const acEdge = map.edges.find((e) => (e.a === 'A' && e.b === 'C') || (e.a === 'C' && e.b === 'A'))!;
    acEdge.cameraZone = 'Z_AC';

    const res = findPath(map, 'S', 'T', {
      params: p,
      algorithm: 'astar',
      loaded: false,
      crowdRhoByZone: { Z_AC: 0.8 },
    });

    expect(res.nodePath).toEqual(['S', 'B', 'D', 'T']);
    expect(res.totalCost).toBeCloseTo(14, 5);
  });

  it('T3: Handbook 5.6 turn penalty graph switches from S-P-Q-G (11.0) at beta=0 to S-R-G (13.2) at beta=2', () => {
    const coords: Record<string, [number, number]> = {
      S: [0, 0],
      P: [4000, 0],
      Q: [4000, 3000],
      G: [8000, 3000],
      R: [0, 3000],
    };
    const edgesRaw: [string, string, number][] = [
      ['S', 'P', 4],
      ['P', 'Q', 3],
      ['Q', 'G', 4],
      ['S', 'R', 3],
      ['R', 'G', 8.2],
    ];
    const map: MapData = {
      version: 't3',
      floors: [{ id: 'F1', name: '1F', z: 1, image: '', mmPerPx: 100, offset: [0, 0], rotationDeg: 0, heightMm: 6000 }],
      nodes: Object.entries(coords).map(([id, [x, y]]) => ({ id, floor: 'F1', x, y, type: 'junction' })),
      edges: edgesRaw.map(([a, b, w], i) => ({
        id: `E${i}`,
        a,
        b,
        width: 3000,
        oneWay: false,
        singleLane: false,
        speedLimit: 1.0,
        slopeDeg: 0,
        threshold: 0,
        comfort: 0,
        lengthMmOverride: w * 1000,
      })) as unknown as MapData['edges'],
      elevators: [],
      cameraZones: [],
    };

    const r0 = findPath(map, 'S', 'G', { params: { ...DEFAULT_PARAMS, beta: 0 }, algorithm: 'dijkstra', loaded: false });
    expect(r0.nodePath).toEqual(['S', 'P', 'Q', 'G']);
    expect(r0.totalCost).toBeCloseTo(11.0, 2);

    const r2 = findPath(map, 'S', 'G', { params: { ...DEFAULT_PARAMS, beta: 2 }, algorithm: 'dijkstra', loaded: false });
    expect(r2.nodePath).toEqual(['S', 'R', 'G']);
    expect(r2.totalCost).toBeCloseTo(13.2, 2);
  });
});
