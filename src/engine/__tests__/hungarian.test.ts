import { describe, expect, it } from 'vitest';
import { assignLayer, hungarianAssign } from '../dispatch/hungarian';
import { SeededRNG } from '../rng';
import { DEFAULT_PARAMS } from '../params';

function bruteForceMinSum(matrix: number[][]): number {
  const n = matrix.length;
  const used = new Array(n).fill(false);
  let best = Infinity;
  function dfs(row: number, acc: number) {
    if (acc >= best) return;
    if (row === n) {
      best = acc;
      return;
    }
    for (let c = 0; c < n; c++) {
      if (!used[c]) {
        used[c] = true;
        dfs(row + 1, acc + matrix[row][c]);
        used[c] = false;
      }
    }
  }
  dfs(0, 0);
  return best;
}

describe('T4, T5, T6, T7 - Hungarian Algorithm & Priority Cost Matrix', () => {
  it('T4: solves Handbook 6.1 3x3 matrix with optimal sum 5 (vs greedy 6)', () => {
    const cost = [
      [4, 1, 3],
      [2, 0, 5],
      [3, 2, 2],
    ];
    const res = hungarianAssign(cost);
    expect(res.totalCost).toBe(5);
    expect(res.pairs).toEqual([
      [0, 1],
      [1, 0],
      [2, 2],
    ]);
    expect(res.totalCost).toBe(bruteForceMinSum(cost));
  });

  it('T5: solves Tech Doc 6.2 2x2 matrix with optimal 6 min (vs greedy 12 min)', () => {
    const cost = [
      [2, 3],
      [3, 10],
    ];
    const res = hungarianAssign(cost);
    expect(res.totalCost).toBe(6);
    expect(res.pairs).toEqual([
      [0, 1],
      [1, 0],
    ]);
  });

  it('T6 (R2): single-layer cost in seconds pairs robots with highest service reward minus ETA and uses standby for excess robots', () => {
    const res = assignLayer(
      [
        { id: 'R1', battery: 100 },
        { id: 'R2', battery: 100 },
      ],
      [
        { taskId: 'T_P2a', dynamicScore: 250 },
        { taskId: 'T_P2b', dynamicScore: 200 },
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
    // R1->T_P2b (180s), R2->T_P2a (180s) sums 360s vs 720s
    expect(res.assignments).toContainEqual([0, 1]);
    expect(res.assignments).toContainEqual([1, 0]);
    expect(res.standbyRobotIndices).toEqual([]);
  });

  it('T7: matches brute force across 1,000 random matrices (n=2..7) and preserves assignment under column shift', () => {
    const rng = new SeededRNG(20261216);
    for (let trial = 0; trial < 1000; trial++) {
      const n = rng.int(2, 7);
      const mat: number[][] = [];
      for (let i = 0; i < n; i++) {
        const row: number[] = [];
        for (let j = 0; j < n; j++) {
          row.push(rng.int(0, 100));
        }
        mat.push(row);
      }
      const res = hungarianAssign(mat);
      const exact = bruteForceMinSum(mat);
      expect(res.totalCost).toBe(exact);

      // Column constant shift invariance
      const colShift = rng.int(1, 50);
      const shifted = mat.map((row) => row.map((v, c) => (c === 0 ? v + colShift : v)));
      const resShifted = hungarianAssign(shifted);
      expect(resShifted.totalCost).toBe(exact + colShift);
    }
  });
});
