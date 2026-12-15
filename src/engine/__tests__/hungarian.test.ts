import { describe, expect, it } from 'vitest';
import { hungarianAssign, buildAssignmentCostMatrix } from '../dispatch/hungarian';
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

  it('T6: priority multiplier routes fastest R1 to urgent task when w_p=3', () => {
    // ETA: [[2, 1], [4, 4]], normalized scores S~ = [1.0, 0.2], w_p = 3
    const etaMin = [
      [2, 1],
      [4, 4],
    ];
    const scores = [1000, 200];
    const mat = buildAssignmentCostMatrix(
      etaMin,
      scores,
      [100, 100],
      [false, false],
      [true, true],
      DEFAULT_PARAMS
    );
    const res = hungarianAssign(mat);
    // R1 (row 0) should be assigned to Urgent (col 0)
    expect(res.pairs).toContainEqual([0, 0]);
    expect(res.pairs).toContainEqual([1, 1]);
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
