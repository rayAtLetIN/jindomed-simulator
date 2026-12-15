import type { Params } from '../types';

export interface HungarianResult {
  pairs: [number, number][]; // [rowIndex, colIndex]
  totalCost: number;
}

/**
 * Exact O(n^3) Kuhn-Munkres / Jonker-Volgenant shortest-augmenting-path solver
 * for rectangular (R x C) cost matrices, with zero external dependencies (Spec 6.3).
 */
export function hungarianAssign(costMatrix: number[][]): HungarianResult {
  const numRows = costMatrix.length;
  if (numRows === 0) return { pairs: [], totalCost: 0 };
  const numCols = costMatrix[0].length;
  if (numCols === 0) return { pairs: [], totalCost: 0 };

  // Handle rectangular matrices by transposing internally if numRows > numCols,
  // or zero-padding columns so numRows <= numCols.
  const transposed = numRows > numCols;
  const R = transposed ? numCols : numRows;
  const C = transposed ? numRows : numCols;

  const getCost = (r: number, c: number): number => (transposed ? costMatrix[c][r] : costMatrix[r][c]);

  // Classic 1-indexed O(R * C^2) Hungarian algorithm (u, v potentials + augmenting path)
  const u = new Float64Array(R + 1);
  const v = new Float64Array(C + 1);
  const p = new Int32Array(C + 1); // p[j] = matched row for column j
  const way = new Int32Array(C + 1);

  for (let i = 1; i <= R; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(C + 1).fill(Infinity);
    const used = new Uint8Array(C + 1);

    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= C; j++) {
        if (!used[j]) {
          const cur = getCost(i0 - 1, j - 1) - u[i0] - v[j];
          if (cur < minv[j]) {
            minv[j] = cur;
            way[j] = j0;
          }
          if (minv[j] < delta) {
            delta = minv[j];
            j1 = j;
          }
        }
      }
      for (let j = 0; j <= C; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const rowToCol = new Int32Array(R).fill(-1);
  for (let j = 1; j <= C; j++) {
    if (p[j] > 0) {
      rowToCol[p[j] - 1] = j - 1;
    }
  }

  const pairs: [number, number][] = [];
  let totalCost = 0;
  for (let r = 0; r < R; r++) {
    const c = rowToCol[r];
    if (c >= 0) {
      const origR = transposed ? c : r;
      const origC = transposed ? r : c;
      pairs.push([origR, origC]);
      totalCost += costMatrix[origR][origC];
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);

  return { pairs, totalCost };
}

/**
 * Builds the dispatch cost matrix C_ij per Tech Doc 6.2 & Spec 6.3:
 * C_ij = (1 + w_p * S~_j) * ETA_{i->j} + w_b * max(0, b_min - b_i) + w_s * s_ij
 */
export function buildAssignmentCostMatrix(
  etaMinMatrix: number[][],
  taskScores: number[],
  robotBatteries: number[],
  robotReassignFlags: boolean[],
  eligibilityMatrix: boolean[] | boolean[][],
  params: Params
): number[][] {
  const numRobots = etaMinMatrix.length;
  const numTasks = taskScores.length;
  const maxScore = Math.max(1, ...taskScores);

  const isEligible = (i: number, j: number): boolean => {
    if (Array.isArray(eligibilityMatrix[0])) {
      return (eligibilityMatrix as boolean[][])[i][j];
    }
    return (eligibilityMatrix as boolean[])[i];
  };

  const mat: number[][] = [];
  for (let i = 0; i < numRobots; i++) {
    const row: number[] = [];
    const battPenalty = params.wB * Math.max(0, params.bMin - robotBatteries[i]);
    const reassignPenalty = robotReassignFlags[i] ? params.wS : 0;

    for (let j = 0; j < numTasks; j++) {
      const eta = etaMinMatrix[i][j];
      if (!isEligible(i, j) || !Number.isFinite(eta) || robotBatteries[i] < params.minBatteryDispatch) {
        row.push(params.disqualifyCost);
        continue;
      }
      const normScore = taskScores[j] / maxScore;
      const cost = (1 + params.wP * normScore) * eta + battPenalty + reassignPenalty;
      row.push(Math.round(cost * 1000) / 1000);
    }
    mat.push(row);
  }
  return mat;
}
