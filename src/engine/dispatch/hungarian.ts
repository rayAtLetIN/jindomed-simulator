import type { Params } from '../types';

export interface HungarianResult {
  pairs: [number, number][]; // [rowIndex, colIndex]
  totalCost: number;
}

/**
 * Exact O(n^3) Kuhn-Munkres / Jonker-Volgenant shortest-augmenting-path solver
 * for rectangular (R x C) cost matrices, with zero external dependencies (Spec 6.3, TD 6.2).
 * Safely handles Infinity / non-finite infeasible cells without NaN.
 */
export function hungarianAssign(costMatrix: number[][]): HungarianResult {
  const numRows = costMatrix.length;
  if (numRows === 0) return { pairs: [], totalCost: 0 };
  const numCols = costMatrix[0].length;
  if (numCols === 0) return { pairs: [], totalCost: 0 };

  // Compute safe finite BIG substitute for non-finite entries so (BIG - u - v) never produces NaN
  let maxAbs = 1;
  for (let r = 0; r < numRows; r++) {
    for (let c = 0; c < numCols; c++) {
      const val = costMatrix[r][c];
      if (Number.isFinite(val)) {
        const a = Math.abs(val);
        if (a > maxAbs) maxAbs = a;
      }
    }
  }
  const BIG = maxAbs * (Math.max(numRows, numCols) + 2) * 100 + 1e9;

  const transposed = numRows > numCols;
  const R = transposed ? numCols : numRows;
  const C = transposed ? numRows : numCols;

  const getCost = (r: number, c: number): number => {
    const raw = transposed ? costMatrix[c][r] : costMatrix[r][c];
    return Number.isFinite(raw) ? raw : BIG;
  };

  const u = new Float64Array(R + 1);
  const v = new Float64Array(C + 1);
  const p = new Int32Array(C + 1);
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
      const raw = costMatrix[origR][origC];
      if (Number.isFinite(raw)) {
        pairs.push([origR, origC]);
        totalCost += raw;
      }
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);

  return { pairs, totalCost };
}

export interface LayerRobotInput {
  id: string;
  battery: number;
  currentTaskId?: string;
}

export interface LayerTaskInput {
  taskId: string;
  dynamicScore: number;
}

export interface LayerAssignResult {
  assignments: [number, number][]; // [robotIdx, taskIdx] into input arrays
  standbyRobotIndices: number[];
  costMatrix: number[][]; // n_r x (n_t + n_r) with Infinity for ineligible, 0 for standby
  normScores: number[];
}

/**
 * R2 & TD 6.2 Single-Layer Strict-Priority Hungarian Assignment (all units in seconds).
 * For n_r robots and n_t tasks in this layer:
 *   C_ij = etaS_ij + batteryPenaltyS_i + reassignPenaltyS_ij - M * (1 + S~_j)   for j < n_t (if eligible)
 *        = Infinity                                                            if ineligible
 *   C_{i, n_t + i} = 0  (standby column for robot i)
 *   C_{i, n_t + k} = Infinity (k != i)
 */
export function assignLayer(
  robots: LayerRobotInput[],
  tasks: LayerTaskInput[],
  etaSMatrix: number[][],
  eligibilityMatrix: boolean[][],
  params: Params
): LayerAssignResult {
  const nr = robots.length;
  const nt = tasks.length;
  if (nr === 0 || nt === 0) {
    return {
      assignments: [],
      standbyRobotIndices: robots.map((_, i) => i),
      costMatrix: [],
      normScores: [],
    };
  }

  const maxScore = Math.max(0, ...tasks.map((t) => t.dynamicScore));
  const normScores = tasks.map((t) =>
    maxScore > 0 ? Math.max(0, Math.min(1, t.dynamicScore / maxScore)) : 0
  );
  const M = params.serviceRewardS;
  const battRange = Math.max(1, params.bMin - params.minBatteryDispatch);

  const costMatrix: number[][] = [];
  for (let i = 0; i < nr; i++) {
    const r = robots[i];
    const row = new Array<number>(nt + nr).fill(Infinity);
    const lowBattFrac = r.battery < params.bMin ? Math.min(1, (params.bMin - r.battery) / battRange) : 0;
    const battPenaltyS = lowBattFrac * params.batteryPenaltyS;

    for (let j = 0; j < nt; j++) {
      const etaS = etaSMatrix[i]?.[j] ?? Infinity;
      const elig = eligibilityMatrix[i]?.[j] ?? false;
      if (!elig || !Number.isFinite(etaS) || r.battery < params.minBatteryDispatch) {
        row[j] = Infinity;
        continue;
      }
      const isSwitchingTask = Boolean(r.currentTaskId && r.currentTaskId !== tasks[j].taskId);
      const reassignPenaltyS = isSwitchingTask ? params.reassignPenaltyS : 0;
      const cost = etaS + battPenaltyS + reassignPenaltyS - M * (1 + normScores[j]);
      row[j] = Math.round(cost * 1000) / 1000;
    }

    // Standby column for robot i
    row[nt + i] = 0;
    costMatrix.push(row);
  }

  const { pairs } = hungarianAssign(costMatrix);
  const assignments: [number, number][] = [];
  const assignedRobots = new Set<number>();

  for (const [ri, ci] of pairs) {
    if (ci < nt && Number.isFinite(costMatrix[ri][ci])) {
      assignments.push([ri, ci]);
      assignedRobots.add(ri);
    }
  }

  const standbyRobotIndices: number[] = [];
  for (let i = 0; i < nr; i++) {
    if (!assignedRobots.has(i)) standbyRobotIndices.push(i);
  }

  return {
    assignments,
    standbyRobotIndices,
    costMatrix,
    normScores,
  };
}
