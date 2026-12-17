import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateExogenousStream, type ExogenousStream } from '../src/engine/exogenous';
import {
  computeGroupStats,
  getCompletionMin,
  getDispatchDelayMin,
  getPickupResponseMin,
  quantile,
} from '../src/engine/kpi/kpiTracker';
import { DEFAULT_PARAMS, getDefaultSwitches } from '../src/engine/params';
import { SimulationEngine } from '../src/engine/sim';
import type {
  Alert,
  Decision,
  KpiMetrics,
  MapData,
  Params,
  PriorityGroupStats,
  ScenarioDef,
  SimGroup,
  SimSwitches,
  Snapshot,
  Task,
} from '../src/engine/types';

type PhaseName = 'exploration' | 'validation';

interface PhaseSpec {
  name: PhaseName;
  baseSeed: number;
  seedCount: number;
}

const PHASES: Record<PhaseName, PhaseSpec> = {
  exploration: { name: 'exploration', baseSeed: 20261216, seedCount: 30 },
  validation: { name: 'validation', baseSeed: 20270101, seedCount: 30 },
};

const GROUPS: SimGroup[] = ['legacy', 'fair_reactive', 'fair_forecast', 'smart'];
const SCENARIO_IDS = ['S1', 'S2', 'S3', 'S3b'] as const;

const S3_GRID: { key: string; label: string; allowReassign: boolean; useP0Preemption: boolean }[] = [
  { key: 'grid_off_off', label: 'allowReassign=F, useP0Preemption=F', allowReassign: false, useP0Preemption: false },
  { key: 'grid_reassign_only', label: 'allowReassign=T, useP0Preemption=F', allowReassign: true, useP0Preemption: false },
  { key: 'grid_preempt_only', label: 'allowReassign=F, useP0Preemption=T', allowReassign: false, useP0Preemption: true },
  { key: 'grid_both_on', label: 'allowReassign=T, useP0Preemption=T', allowReassign: true, useP0Preemption: true },
];

function repoRootDir(): string {
  const here = typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));
  // Handle both bundled (/tmp/...) and unbundled (scripts/) execution via process.cwd() fallback
  if (fs.existsSync(path.join(process.cwd(), 'package.json'))) {
    return process.cwd();
  }
  return path.resolve(here, '..');
}

function loadJson<T>(absPath: string): T {
  return JSON.parse(fs.readFileSync(absPath, 'utf8')) as T;
}

function csvEscape(v: unknown): string {
  if (v === null || v === undefined) return 'N/A';
  const s = String(v);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return 'N/A';
  return v.toFixed(digits);
}

function runSingleSimulation(
  scenario: ScenarioDef,
  map: MapData,
  params: Params,
  seed: number,
  group: SimGroup,
  exogenous: ExogenousStream,
  switchesPatch?: Partial<SimSwitches>,
  captureTrace = false
): {
  snap: Snapshot;
  horizonS: number;
  simTimeReachedS: number;
  eventLog: { t: number; topic: string; payload: unknown }[];
} {
  const sim = new SimulationEngine();
  const eventLog: { t: number; topic: string; payload: unknown }[] = [];

  sim.loadScenario({ ...structuredClone(scenario), seed }, map, params, group, undefined, exogenous);
  if (switchesPatch) {
    sim.setSwitches(switchesPatch);
  }
  if (captureTrace) {
    for (const topic of ['dispatch:decision', 'traffic:deadlock', 'alert:raised', 'task:state', 'traffic:permit', 'traffic/window_no_safe_wait']) {
      sim.on(topic, (payload) => {
        eventLog.push({ t: sim.snapshot().simTimeS, topic, payload });
      });
    }
  }

  const taskEvents = scenario.events.filter((e) => e.type === 'task');
  const lastTaskT = taskEvents.length > 0 ? Math.max(...taskEvents.map((e) => e.t)) : 0;
  const expectedTasks = taskEvents.length;
  const maxHorizonS = Math.ceil(lastTaskT + params.trackCapMin * 60);

  let reachedS = 0;
  for (let t = 0; t < maxHorizonS; t++) {
    sim.step(1.0);
    reachedS = t + 1;
    if (t > lastTaskT + 10) {
      const snap = sim.snapshot();
      if (snap.kpi.activeTasks === 0 && snap.kpi.completedTasks >= expectedTasks) {
        return { snap, horizonS: maxHorizonS, simTimeReachedS: reachedS, eventLog };
      }
    }
  }
  return { snap: sim.snapshot(), horizonS: maxHorizonS, simTimeReachedS: reachedS, eventLog };
}

interface TaskCsvRow {
  phase: PhaseName;
  scenario: string;
  group: string;
  seed: number;
  task_id: string;
  priority: string;
  created_at: number;
  upgraded_p0_at: string;
  first_assigned_at: string;
  reassign_count: number;
  preempted: number;
  arrived_pickup_at: string;
  clamped_at: string;
  arrived_dest_at: string;
  handover_at: string;
  completed: number;
  completion_capped_min: number;
  pickup_response_min: string;
  dispatch_delay_min: string;
  eta_err_order_min: string;
  eta_err_dispatch_min: string;
  turns_loaded: number;
  thresholds_loaded: number;
}

interface RunCsvRow {
  phase: PhaseName;
  scenario: string;
  group: string;
  seed: number;
  horizon_s: number;
  sim_end_s: number;
  total_tasks: number;
  completed_tasks: number;
  incomplete_count: number;
  incomplete_rate: number;
  avg_completion_min: number;
  avg_pickup_wait_min: number;
  avg_p0p1_response_min: number;
  max_p3_wait_min: number;
  dispatch_overdue_count: number;
  dispatch_overdue_rate: number;
  pickup_overdue_count: number;
  pickup_overdue_rate: number;
  p0_n: number;
  p0_comp_median: string;
  p0_comp_p95: string;
  p0_comp_max: string;
  p0_pickup_median: string;
  p0_pickup_p95: string;
  p0_pickup_max: string;
  p0_dispatch_median: string;
  p0_dispatch_p95: string;
  p0_dispatch_max: string;
  p0_trunc_median: string;
  p0_trunc_p95: string;
  p0_trunc_max: string;
  p1_n: number;
  p1_comp_median: string;
  p1_comp_p95: string;
  p1_comp_max: string;
  p1_pickup_median: string;
  p1_pickup_p95: string;
  p1_pickup_max: string;
  p1_dispatch_median: string;
  p1_dispatch_p95: string;
  p1_dispatch_max: string;
  p1_trunc_median: string;
  p1_trunc_p95: string;
  p1_trunc_max: string;
  p2_p4_n: number;
  p2_p4_comp_median: string;
  p2_p4_comp_p95: string;
  p2_p4_comp_max: string;
  p2_p4_pickup_median: string;
  p2_p4_pickup_p95: string;
  p2_p4_pickup_max: string;
  p2_p4_dispatch_median: string;
  p2_p4_dispatch_p95: string;
  p2_p4_dispatch_max: string;
  p2_p4_trunc_median: string;
  p2_p4_trunc_p95: string;
  p2_p4_trunc_max: string;
  reassign_total: number;
  p0_preemptions: number;
  p0_preempted_tasks: number;
  p0_preempted_robots: number;
  k5_collision_episodes: number;
  k5_near_miss_episodes: number;
  invariant_violation_count: number;
  deadlocks_resolved: number;
  deadlocks_unresolved: number;
  manual_intervention_count: number;
  temporary_block_count: number;
  window_no_safe_stop_count: number;
  manual_verify_required_count: number;
  total_segment_wait_s: number;
  avg_elev_wait_min: number;
  elev_pred_mae_min: number;
  avg_turns_loaded: number;
  avg_thresholds_loaded: number;
  eta_err_order_mae_min: string;
  eta_err_dispatch_mae_min: string;
  robot_utilization_pct: number;
  empty_distance_km: number;
  loaded_distance_km: number;
}

function buildTaskRows(
  phase: PhaseName,
  scenarioId: string,
  groupLabel: string,
  seed: number,
  tasks: Task[],
  trackCapMin: number
): TaskCsvRow[] {
  return tasks.map((t) => {
    const cm = getCompletionMin(t);
    const completedFlag = cm !== null && cm <= trackCapMin ? 1 : 0;
    const compCapped = cm !== null && cm <= trackCapMin ? Number(cm.toFixed(3)) : trackCapMin;
    const pr = getPickupResponseMin(t);
    const dd = getDispatchDelayMin(t);
    const errOrder =
      t.arrivedDestAt !== undefined && t.etaAtOrderS !== undefined
        ? Math.abs((t.arrivedDestAt - t.createdAt) - t.etaAtOrderS) / 60
        : null;
    const errDispatch =
      t.arrivedDestAt !== undefined && t.etaAtDispatchS !== undefined && t.firstAssignedAt !== undefined
        ? Math.abs((t.arrivedDestAt - t.firstAssignedAt) - t.etaAtDispatchS) / 60
        : null;
    const preempted = t.reassignedEvents.some((e) => e.reason === 'p0_preempt') ? 1 : 0;

    return {
      phase,
      scenario: scenarioId,
      group: groupLabel,
      seed,
      task_id: t.taskId,
      priority: t.priority,
      created_at: Number(t.createdAt.toFixed(2)),
      upgraded_p0_at: t.upgradedToP0At !== undefined ? t.upgradedToP0At.toFixed(2) : 'N/A',
      first_assigned_at: t.firstAssignedAt !== undefined ? t.firstAssignedAt.toFixed(2) : 'N/A',
      reassign_count: t.reassignCount,
      preempted,
      arrived_pickup_at: t.arrivedPickupAt !== undefined ? t.arrivedPickupAt.toFixed(2) : 'N/A',
      clamped_at: t.clampedAt !== undefined ? t.clampedAt.toFixed(2) : 'N/A',
      arrived_dest_at: t.arrivedDestAt !== undefined ? t.arrivedDestAt.toFixed(2) : 'N/A',
      handover_at: t.handoverAt !== undefined ? t.handoverAt.toFixed(2) : 'N/A',
      completed: completedFlag,
      completion_capped_min: compCapped,
      pickup_response_min: pr !== null ? pr.toFixed(3) : 'N/A',
      dispatch_delay_min: dd !== null ? dd.toFixed(3) : 'N/A',
      eta_err_order_min: errOrder !== null ? errOrder.toFixed(3) : 'N/A',
      eta_err_dispatch_min: errDispatch !== null ? errDispatch.toFixed(3) : 'N/A',
      turns_loaded: t.turnsWhileLoaded,
      thresholds_loaded: t.thresholdsWhileLoaded,
    };
  });
}

function statsCols(s: PriorityGroupStats): [string, string, string] {
  return [fmtNum(s.median, 3), fmtNum(s.p95, 3), fmtNum(s.max, 3)];
}

function buildRunRow(
  phase: PhaseName,
  scenarioId: string,
  groupLabel: string,
  seed: number,
  horizonS: number,
  simEndS: number,
  snap: Snapshot,
  params: Params
): RunCsvRow {
  const kpi: KpiMetrics = snap.kpi;
  const tasks = snap.tasks;
  const trackedTasks = tasks.filter((t) => t.status !== 'CANCELLED' && t.status !== 'FAILED');
  let dispatchOverdueCount = 0;
  let pickupOverdueCount = 0;
  let eligibleLimitCount = 0;
  for (const t of trackedTasks) {
    const limitS = params.waitLimitsMin[t.priority] * 60;
    if (limitS > 0) {
      eligibleLimitCount++;
      const dispatchWaitS = (t.firstAssignedAt ?? simEndS) - t.createdAt;
      if (dispatchWaitS > limitS) dispatchOverdueCount++;
      const pickupWaitS = (t.arrivedPickupAt ?? simEndS) - t.createdAt;
      if (pickupWaitS > limitS) pickupOverdueCount++;
    }
  }
  const denom = Math.max(1, eligibleLimitCount);
  const preemptedRobots = new Set<string>();
  let preemptedTasks = 0;
  for (const t of tasks) {
    const pEvents = t.reassignedEvents.filter((e) => e.reason === 'p0_preempt');
    if (pEvents.length > 0) {
      preemptedTasks++;
      for (const e of pEvents) {
        if (e.fromRobot) preemptedRobots.add(e.fromRobot);
      }
    }
  }

  const [p0cm, p0cp, p0cx] = statsCols(kpi.completionByGroup.P0);
  const [p0pm, p0pp, p0px] = statsCols(kpi.pickupResponseByGroup.P0);
  const [p0dm, p0dp, p0dx] = statsCols(kpi.dispatchDelayByGroup.P0);
  const [p0tm, p0tp, p0tx] = statsCols(kpi.truncatedCompletionByGroup.P0);

  const [p1cm, p1cp, p1cx] = statsCols(kpi.completionByGroup.P1);
  const [p1pm, p1pp, p1px] = statsCols(kpi.pickupResponseByGroup.P1);
  const [p1dm, p1dp, p1dx] = statsCols(kpi.dispatchDelayByGroup.P1);
  const [p1tm, p1tp, p1tx] = statsCols(kpi.truncatedCompletionByGroup.P1);

  const [p2cm, p2cp, p2cx] = statsCols(kpi.completionByGroup.P2_P4);
  const [p2pm, p2pp, p2px] = statsCols(kpi.pickupResponseByGroup.P2_P4);
  const [p2dm, p2dp, p2dx] = statsCols(kpi.dispatchDelayByGroup.P2_P4);
  const [p2tm, p2tp, p2tx] = statsCols(kpi.truncatedCompletionByGroup.P2_P4);

  return {
    phase,
    scenario: scenarioId,
    group: groupLabel,
    seed,
    horizon_s: horizonS,
    sim_end_s: simEndS,
    total_tasks: kpi.totalTasks,
    completed_tasks: kpi.completedTasks,
    incomplete_count: kpi.incompleteCount,
    incomplete_rate: Number(kpi.incompleteRate.toFixed(4)),
    avg_completion_min: Number(kpi.avgCompletionMin.toFixed(3)),
    avg_pickup_wait_min: Number(kpi.avgPickupWaitMin.toFixed(3)),
    avg_p0p1_response_min: Number(kpi.avgP0P1ResponseMin.toFixed(3)),
    max_p3_wait_min: Number(kpi.maxP3WaitMin.toFixed(3)),
    dispatch_overdue_count: dispatchOverdueCount,
    dispatch_overdue_rate: Number((dispatchOverdueCount / denom).toFixed(4)),
    pickup_overdue_count: pickupOverdueCount,
    pickup_overdue_rate: Number((pickupOverdueCount / denom).toFixed(4)),
    p0_n: kpi.truncatedCompletionByGroup.P0.count,
    p0_comp_median: p0cm,
    p0_comp_p95: p0cp,
    p0_comp_max: p0cx,
    p0_pickup_median: p0pm,
    p0_pickup_p95: p0pp,
    p0_pickup_max: p0px,
    p0_dispatch_median: p0dm,
    p0_dispatch_p95: p0dp,
    p0_dispatch_max: p0dx,
    p0_trunc_median: p0tm,
    p0_trunc_p95: p0tp,
    p0_trunc_max: p0tx,
    p1_n: kpi.truncatedCompletionByGroup.P1.count,
    p1_comp_median: p1cm,
    p1_comp_p95: p1cp,
    p1_comp_max: p1cx,
    p1_pickup_median: p1pm,
    p1_pickup_p95: p1pp,
    p1_pickup_max: p1px,
    p1_dispatch_median: p1dm,
    p1_dispatch_p95: p1dp,
    p1_dispatch_max: p1dx,
    p1_trunc_median: p1tm,
    p1_trunc_p95: p1tp,
    p1_trunc_max: p1tx,
    p2_p4_n: kpi.truncatedCompletionByGroup.P2_P4.count,
    p2_p4_comp_median: p2cm,
    p2_p4_comp_p95: p2cp,
    p2_p4_comp_max: p2cx,
    p2_p4_pickup_median: p2pm,
    p2_p4_pickup_p95: p2pp,
    p2_p4_pickup_max: p2px,
    p2_p4_dispatch_median: p2dm,
    p2_p4_dispatch_p95: p2dp,
    p2_p4_dispatch_max: p2dx,
    p2_p4_trunc_median: p2tm,
    p2_p4_trunc_p95: p2tp,
    p2_p4_trunc_max: p2tx,
    reassign_total: kpi.reassignTotalCount,
    p0_preemptions: kpi.p0PreemptionCount,
    p0_preempted_tasks: preemptedTasks,
    p0_preempted_robots: preemptedRobots.size,
    k5_collision_episodes: kpi.collisionCount,
    k5_near_miss_episodes: kpi.nearMissCount,
    invariant_violation_count: kpi.invariantViolationCount,
    deadlocks_resolved: kpi.deadlockResolvedCount,
    deadlocks_unresolved: kpi.deadlockUnresolvedCount,
    manual_intervention_count: kpi.manualInterventionCount,
    temporary_block_count: kpi.temporaryBlockCount,
    window_no_safe_stop_count: kpi.windowNoSafeStopCount,
    manual_verify_required_count: kpi.manualVerifyRequiredCount,
    total_segment_wait_s: kpi.totalSegmentWaitS,
    avg_elev_wait_min: kpi.avgElevatorActualWaitMin,
    elev_pred_mae_min: kpi.elevatorPredMaeMin,
    avg_turns_loaded: kpi.avgTurnsLoaded,
    avg_thresholds_loaded: kpi.avgThresholdsLoaded,
    eta_err_order_mae_min: fmtNum(kpi.etaErrorOrder.maeMin, 3),
    eta_err_dispatch_mae_min: fmtNum(kpi.etaErrorDispatch.maeMin, 3),
    robot_utilization_pct: kpi.robotUtilizationPct,
    empty_distance_km: kpi.emptyDistanceKm,
    loaded_distance_km: kpi.loadedDistanceKm,
  };
}

function writeCsv<T extends object>(outPath: string, rows: T[]): void {
  if (rows.length === 0) {
    fs.writeFileSync(outPath, '', 'utf8');
    return;
  }
  const headers = Object.keys(rows[0]) as (keyof T)[];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(headers.map((h) => csvEscape(r[h])).join(','));
  }
  fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
}

function binomCoeffBigInt(n: number, k: number): bigint {
  if (k < 0 || k > n) return 0n;
  const kk = Math.min(k, n - k);
  let res = 1n;
  for (let i = 1; i <= kk; i++) {
    res = (res * BigInt(n - kk + i)) / BigInt(i);
  }
  return res;
}

/**
 * Exact two-sided paired sign test p-value (TD 6.7 / Spec 4.6).
 * Excludes exact zero ties (|diff| < 1e-9). Lower metric = better, so nNeg = smart wins.
 */
function exactSignTest(smartVals: number[], baseVals: number[]) {
  let nPos = 0;
  let nNeg = 0;
  let nTie = 0;
  const diffs: number[] = [];
  for (let i = 0; i < smartVals.length; i++) {
    const a = smartVals[i];
    const b = baseVals[i];
    if (a === undefined || b === undefined || Number.isNaN(a) || Number.isNaN(b)) continue;
    const d = a - b;
    diffs.push(d);
    if (Math.abs(d) < 1e-9) nTie++;
    else if (d < 0) nNeg++;
    else nPos++;
  }
  const nNz = nPos + nNeg;
  let pValue = 1.0;
  if (nNz > 0) {
    const kMin = Math.min(nPos, nNeg);
    let tailSum = 0n;
    for (let k = 0; k <= kMin; k++) {
      tailSum += binomCoeffBigInt(nNz, k);
    }
    const denom = 2 ** nNz;
    pValue = Math.min(1.0, (2 * Number(tailSum)) / denom);
  }
  const meanDiff = diffs.length > 0 ? diffs.reduce((a, b) => a + b, 0) / diffs.length : null;
  const sortedDiff = [...diffs].sort((a, b) => a - b);
  const medianDiff = quantile(sortedDiff, 0.5);
  return {
    nTotal: diffs.length,
    nNeg, // smart lower (win for latency/error metrics)
    nPos, // baseline lower
    nTie,
    nNz,
    winRateAll: diffs.length > 0 ? nNeg / diffs.length : 0,
    winRateNonTie: nNz > 0 ? nNeg / nNz : 0,
    meanDiff,
    medianDiff,
    pValue,
  };
}

function summarizeRuns(rows: RunCsvRow[], field: (r: RunCsvRow) => number | null): {
  n: number;
  mean: number | null;
  median: number | null;
  p95: number | null;
} {
  const vals = rows.map(field).filter((v): v is number => v !== null && !Number.isNaN(v));
  if (vals.length === 0) return { n: 0, mean: null, median: null, p95: null };
  const sorted = [...vals].sort((a, b) => a - b);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  return { n: vals.length, mean, median: quantile(sorted, 0.5), p95: quantile(sorted, 0.95) };
}

function printPhaseSummary(phase: PhaseName, runRows: RunCsvRow[], taskRows: TaskCsvRow[]): void {
  console.log(`\n==================== ${phase.toUpperCase()} PHASE SUMMARY ====================`);
  for (const scen of SCENARIO_IDS) {
    console.log(`\n--- Scenario ${scen} ---`);
    for (const grp of GROUPS) {
      const grpRuns = runRows.filter((r) => r.scenario === scen && r.group === grp);
      const grpTasks = taskRows.filter((t) => t.scenario === scen && t.group === grp);
      const avgComp = summarizeRuns(grpRuns, (r) => r.avg_completion_min);
      const p0p1Resp = summarizeRuns(grpRuns, (r) => r.avg_p0p1_response_min);
      const p0Resp = summarizeRuns(grpRuns, (r) => (r.p0_pickup_median === 'N/A' ? null : Number(r.p0_pickup_median)));
      const p24Trunc = summarizeRuns(grpRuns, (r) => (r.p2_p4_trunc_median === 'N/A' ? null : Number(r.p2_p4_trunc_median)));
      const p24P95 = summarizeRuns(grpRuns, (r) => (r.p2_p4_trunc_p95 === 'N/A' ? null : Number(r.p2_p4_trunc_p95)));
      const incomp = summarizeRuns(grpRuns, (r) => r.incomplete_rate);
      const overdue = summarizeRuns(grpRuns, (r) => r.pickup_overdue_rate);
      const reassign = summarizeRuns(grpRuns, (r) => r.reassign_total);
      const preempt = summarizeRuns(grpRuns, (r) => r.p0_preemptions);
      const col = summarizeRuns(grpRuns, (r) => r.k5_collision_episodes);
      const inv = summarizeRuns(grpRuns, (r) => r.invariant_violation_count);
      const dl = summarizeRuns(grpRuns, (r) => r.deadlocks_resolved);
      const wns = summarizeRuns(grpRuns, (r) => r.window_no_safe_stop_count);
      const k6t = summarizeRuns(grpRuns, (r) => r.avg_turns_loaded);
      const etaOrd = summarizeRuns(grpRuns, (r) => (r.eta_err_order_mae_min === 'N/A' ? null : Number(r.eta_err_order_mae_min)));
      const etaDisp = summarizeRuns(grpRuns, (r) => (r.eta_err_dispatch_mae_min === 'N/A' ? null : Number(r.eta_err_dispatch_mae_min)));
      console.log(
        `  ${grp.padEnd(13)} | N_runs=${grpRuns.length} N_tasks=${grpTasks.length} | compMean=${fmtNum(avgComp.mean)}m (med=${fmtNum(avgComp.median)}m) | p0p1Resp=${fmtNum(p0p1Resp.mean)}m p0Med=${fmtNum(p0Resp.mean)}m | p24TruncMed=${fmtNum(p24Trunc.mean)}m p95=${fmtNum(p24P95.mean)}m | incomp=${fmtNum(incomp.mean, 3)} | pickOverdue=${fmtNum(overdue.mean, 3)} | reassign=${fmtNum(reassign.mean, 1)} preempt=${fmtNum(preempt.mean, 1)} | k5Col=${fmtNum(col.mean, 2)} invViol=${fmtNum(inv.mean, 0)} dl=${fmtNum(dl.mean, 2)} noSafe=${fmtNum(wns.mean, 2)} | k6Turns=${fmtNum(k6t.mean, 2)} etaOrd=${fmtNum(etaOrd.mean, 2)}m etaDisp=${fmtNum(etaDisp.mean, 2)}m`
      );
    }

    const smartRuns = runRows.filter((r) => r.scenario === scen && r.group === 'smart');
    for (const baseGrp of ['fair_reactive', 'fair_forecast'] as const) {
      const baseRuns = runRows.filter((r) => r.scenario === scen && r.group === baseGrp);
      const tComp = exactSignTest(
        smartRuns.map((r) => r.avg_completion_min),
        baseRuns.map((r) => r.avg_completion_min)
      );
      const tResp = exactSignTest(
        smartRuns.map((r) => r.avg_p0p1_response_min),
        baseRuns.map((r) => r.avg_p0p1_response_min)
      );
      const tOver = exactSignTest(
        smartRuns.map((r) => r.pickup_overdue_rate),
        baseRuns.map((r) => r.pickup_overdue_rate)
      );
      const tP24 = exactSignTest(
        smartRuns.map((r) => (r.p2_p4_trunc_median === 'N/A' ? NaN : Number(r.p2_p4_trunc_median))),
        baseRuns.map((r) => (r.p2_p4_trunc_median === 'N/A' ? NaN : Number(r.p2_p4_trunc_median)))
      );
      const tK6 = exactSignTest(
        smartRuns.map((r) => r.avg_turns_loaded),
        baseRuns.map((r) => r.avg_turns_loaded)
      );
      console.log(
        `  [SignTest smart vs ${baseGrp}] avgComp: diff=${fmtNum(tComp.meanDiff, 3)}m med=${fmtNum(tComp.medianDiff, 3)}m win=${tComp.nNeg}/${tComp.nPos}/${tComp.nTie} p=${tComp.pValue.toExponential(3)} | p0p1Resp: diff=${fmtNum(tResp.meanDiff, 3)}m win=${tResp.nNeg}/${tResp.nPos}/${tResp.nTie} p=${tResp.pValue.toExponential(3)} | p24TruncMed: diff=${fmtNum(tP24.meanDiff, 3)}m win=${tP24.nNeg}/${tP24.nPos}/${tP24.nTie} p=${tP24.pValue.toExponential(3)} | pickOverdue: win=${tOver.nNeg}/${tOver.nPos}/${tOver.nTie} p=${tOver.pValue.toExponential(3)} | k6Turns: diff=${fmtNum(tK6.meanDiff, 2)} win=${tK6.nNeg}/${tK6.nPos}/${tK6.nTie} p=${tK6.pValue.toExponential(3)}`
      );
    }

    if (scen === 'S3') {
      console.log('  [S3 2x2 Grid (smart base, allowReassign x useP0Preemption)]');
      for (const g of S3_GRID) {
        const rows = runRows.filter((r) => r.scenario === 'S3' && r.group === g.key);
        const avgComp = summarizeRuns(rows, (r) => r.avg_completion_min);
        const p0Resp = summarizeRuns(rows, (r) => (r.p0_pickup_median === 'N/A' ? null : Number(r.p0_pickup_median)));
        const p1Resp = summarizeRuns(rows, (r) => (r.p1_pickup_median === 'N/A' ? null : Number(r.p1_pickup_median)));
        const p24 = summarizeRuns(rows, (r) => (r.p2_p4_trunc_median === 'N/A' ? null : Number(r.p2_p4_trunc_median)));
        const reassign = summarizeRuns(rows, (r) => r.reassign_total);
        const preempt = summarizeRuns(rows, (r) => r.p0_preemptions);
        console.log(
          `    ${g.key.padEnd(18)} | compMean=${fmtNum(avgComp.mean)}m (med=${fmtNum(avgComp.median)}m) | p0Med=${fmtNum(p0Resp.mean)}m p1Med=${fmtNum(p1Resp.mean)}m p24Med=${fmtNum(p24.mean)}m | reassign=${fmtNum(reassign.mean, 1)} preempt=${fmtNum(preempt.mean, 1)}`
        );
      }

      // S3 Cross-seed P0 latency distribution (all S3 P0 tasks across 30 seeds)
      console.log('  [S3 Cross-Seed P0 Response Distribution]');
      for (const grp of GROUPS) {
        const p0Tasks = taskRows.filter(
          (t) => t.scenario === 'S3' && t.group === grp && t.priority === 'P0'
        );
        const p0Pickups = p0Tasks
          .map((t) => (t.pickup_response_min === 'N/A' ? null : Number(t.pickup_response_min)))
          .filter((v): v is number => v !== null);
        const p0Comps = p0Tasks.map((t) => t.completion_capped_min);
        const stPick = computeGroupStats(p0Pickups);
        const stComp = computeGroupStats(p0Comps);
        console.log(
          `    ${grp.padEnd(13)} | N=${p0Tasks.length} | P0 pickup: med=${fmtNum(stPick.median)}m p95=${fmtNum(stPick.p95)}m max=${fmtNum(stPick.max)}m | P0 comp: med=${fmtNum(stComp.median)}m p95=${fmtNum(stComp.p95)}m max=${fmtNum(stComp.max)}m`
        );
      }
    }
  }
}

function executePhase(
  phaseSpec: PhaseSpec,
  scenarios: Record<string, ScenarioDef>,
  map: MapData,
  params: Params
): {
  runRows: RunCsvRow[];
  taskRows: TaskCsvRow[];
  sampleS3Trace: Record<string, unknown> | null;
} {
  const runRows: RunCsvRow[] = [];
  const taskRows: TaskCsvRow[] = [];
  let sampleS3Trace: Record<string, unknown> | null = null;
  const sampleSeed = phaseSpec.baseSeed;

  for (const scenId of SCENARIO_IDS) {
    const scenario = scenarios[scenId];
    const taskEvents = scenario.events.filter((e) => e.type === 'task');
    const lastTaskT = taskEvents.length > 0 ? Math.max(...taskEvents.map((e) => e.t)) : 0;
    const horizonS = Math.ceil(lastTaskT + params.trackCapMin * 60);

    for (let i = 0; i < phaseSpec.seedCount; i++) {
      const seed = phaseSpec.baseSeed + i;
      const exogenous = generateExogenousStream(scenario, map, params, seed, horizonS);

      const s3SampleGroups: Record<string, unknown> = {};

      for (const grp of GROUPS) {
        const capture = scenId === 'S3' && seed === sampleSeed;
        const { snap, horizonS: hS, simTimeReachedS, eventLog } = runSingleSimulation(
          scenario,
          map,
          params,
          seed,
          grp,
          exogenous,
          undefined,
          capture
        );
        runRows.push(buildRunRow(phaseSpec.name, scenId, grp, seed, hS, simTimeReachedS, snap, params));
        taskRows.push(...buildTaskRows(phaseSpec.name, scenId, grp, seed, snap.tasks, params.trackCapMin));

        if (capture) {
          s3SampleGroups[grp] = {
            kpi: snap.kpi,
            switches: snap.switches,
            tasks: snap.tasks.map((t) => ({
              taskId: t.taskId,
              priority: t.priority,
              origin: t.origin,
              dest: t.dest,
              status: t.status,
              assignedRobot: t.assignedRobot,
              createdAt: t.createdAt,
              firstAssignedAt: t.firstAssignedAt,
              arrivedPickupAt: t.arrivedPickupAt,
              clampedAt: t.clampedAt,
              arrivedDestAt: t.arrivedDestAt,
              handoverAt: t.handoverAt,
              completionMin: getCompletionMin(t),
              pickupResponseMin: getPickupResponseMin(t),
              dispatchDelayMin: getDispatchDelayMin(t),
              reassignCount: t.reassignCount,
              reassignedEvents: t.reassignedEvents,
              waitSegmentS: t.waitSegmentS,
              waitElevatorS: t.waitElevatorS,
              turnsWhileLoaded: t.turnsWhileLoaded,
              thresholdsWhileLoaded: t.thresholdsWhileLoaded,
            })),
            decisions: snap.decisions.map((d: Decision) => ({
              t: d.t,
              taskId: d.taskId,
              robotId: d.robotId,
              isPreemption: d.isPreemption ?? false,
              chosenRoute: d.chosenRoute,
              reasons: d.reasons,
            })),
            deadlockLog: snap.traffic.deadlockLog,
            conflictLog: snap.traffic.conflictLog ?? [],
            alerts: snap.alerts.map((a: Alert) => ({
              t: a.t,
              level: a.level,
              code: a.code,
              robotId: a.robotId,
              taskId: a.taskId,
              text: a.text,
            })),
            capturedEventsSample: eventLog.slice(0, 120),
          };
        }
      }

      if (scenId === 'S3') {
        const baseSmart = getDefaultSwitches('smart');
        for (const g of S3_GRID) {
          const { snap, horizonS: hS, simTimeReachedS } = runSingleSimulation(
            scenario,
            map,
            params,
            seed,
            'smart',
            exogenous,
            {
              ...baseSmart,
              allowReassign: g.allowReassign,
              useP0Preemption: g.useP0Preemption,
            },
            false
          );
          runRows.push(buildRunRow(phaseSpec.name, 'S3', g.key, seed, hS, simTimeReachedS, snap, params));
          taskRows.push(...buildTaskRows(phaseSpec.name, 'S3', g.key, seed, snap.tasks, params.trackCapMin));
          if (seed === sampleSeed) {
            s3SampleGroups[g.key] = {
              kpi: snap.kpi,
              switches: snap.switches,
            };
          }
        }
      }

      if (scenId === 'S3' && seed === sampleSeed) {
        sampleS3Trace = {
          phase: phaseSpec.name,
          scenario: 'S3',
          seed,
          groups: s3SampleGroups,
        };
      }
    }
  }

  return { runRows, taskRows, sampleS3Trace };
}

function main(): void {
  const arg = process.argv.find((a) => a.startsWith('--phase='));
  const phaseArg = arg ? arg.split('=')[1] : 'both';
  if (phaseArg !== 'exploration' && phaseArg !== 'validation' && phaseArg !== 'both') {
    throw new Error(`Invalid --phase=${phaseArg}. Use exploration, validation, or both.`);
  }

  const root = repoRootDir();
  const outDir = path.join(root, 'reports', 'sim-v1.1');
  fs.mkdirSync(outDir, { recursive: true });

  const map = loadJson<MapData>(path.join(root, 'src', 'data', 'hospital', 'graph.json'));
  const scenarios: Record<string, ScenarioDef> = {};
  for (const id of SCENARIO_IDS) {
    scenarios[id] = loadJson<ScenarioDef>(path.join(root, 'src', 'data', 'scenarios', `${id}.json`));
  }
  const pkg = loadJson<{ name: string; version: string }>(path.join(root, 'package.json'));
  let gitCommit = 'unknown';
  try {
    gitCommit = execSync('git rev-parse HEAD', { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    // ignore
  }

  const params = DEFAULT_PARAMS;
  const startMs = Date.now();

  const allRunRows: RunCsvRow[] = [];
  const allTaskRows: TaskCsvRow[] = [];
  let sampleTrace: Record<string, unknown> | null = null;

  const phasesToRun: PhaseName[] =
    phaseArg === 'both' ? ['exploration', 'validation'] : [phaseArg as PhaseName];

  for (const ph of phasesToRun) {
    const t0 = Date.now();
    const res = executePhase(PHASES[ph], scenarios, map, params);
    const dt = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`[${ph}] Completed ${res.runRows.length} simulation runs and ${res.taskRows.length} task rows in ${dt}s`);
    printPhaseSummary(ph, res.runRows, res.taskRows);

    writeCsv(path.join(outDir, `${ph}_runs.csv`), res.runRows);
    writeCsv(path.join(outDir, `${ph}_tasks.csv`), res.taskRows);

    allRunRows.push(...res.runRows);
    allTaskRows.push(...res.taskRows);
    if (res.sampleS3Trace && (ph === 'validation' || !sampleTrace)) {
      sampleTrace = res.sampleS3Trace;
    }
  }

  // Write canonical combined outputs when running both OR when validation completes after exploration
  if (phaseArg === 'both') {
    writeCsv(path.join(outDir, 'runs.csv'), allRunRows);
    writeCsv(path.join(outDir, 'tasks.csv'), allTaskRows);
  } else if (phaseArg === 'validation') {
    const expRunsCsv = path.join(outDir, 'exploration_runs.csv');
    const expTasksCsv = path.join(outDir, 'exploration_tasks.csv');
    const valRunsCsv = path.join(outDir, 'validation_runs.csv');
    const valTasksCsv = path.join(outDir, 'validation_tasks.csv');
    if (fs.existsSync(expRunsCsv) && fs.existsSync(valRunsCsv)) {
      const expR = fs.readFileSync(expRunsCsv, 'utf8').trimEnd();
      const valR = fs.readFileSync(valRunsCsv, 'utf8').split('\n').slice(1).join('\n').trimEnd();
      fs.writeFileSync(path.join(outDir, 'runs.csv'), `${expR}\n${valR}\n`, 'utf8');

      const expT = fs.readFileSync(expTasksCsv, 'utf8').trimEnd();
      const valT = fs.readFileSync(valTasksCsv, 'utf8').split('\n').slice(1).join('\n').trimEnd();
      fs.writeFileSync(path.join(outDir, 'tasks.csv'), `${expT}\n${valT}\n`, 'utf8');
    } else {
      writeCsv(path.join(outDir, 'runs.csv'), allRunRows);
      writeCsv(path.join(outDir, 'tasks.csv'), allTaskRows);
    }
  }

  if (sampleTrace) {
    fs.writeFileSync(path.join(outDir, 'events_sample.json'), JSON.stringify(sampleTrace, null, 2), 'utf8');
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    package: pkg,
    gitCommit,
    phaseRun: phaseArg,
    phases: {
      exploration: { seeds: '20261216..20261245', count: 30 },
      validation: { seeds: '20270101..20270130', count: 30 },
    },
    scenarios: SCENARIO_IDS,
    groups: GROUPS,
    s3Grid2x2: S3_GRID,
    groupSwitches: {
      legacy: getDefaultSwitches('legacy'),
      fair_reactive: getDefaultSwitches('fair_reactive'),
      fair_forecast: getDefaultSwitches('fair_forecast'),
      smart: getDefaultSwitches('smart'),
    },
    params,
    overdueDefinitions: {
      dispatch_overdue: 'QUEUED/dispatch wait exceeding waitLimitsMin[priority] (for P1-P4 where waitLimit > 0; P0=0 excluded)',
      pickup_overdue: 'Wait until robot arrivedPickupAt (or horizon end) exceeding waitLimitsMin[priority] (for P1-P4 where waitLimit > 0; P0=0 excluded)',
    },
    primaryMetrics: [
      'avg_completion_min',
      'avg_p0p1_response_min',
      'p0_pickup_median',
      'p2_p4_trunc_median',
      'p2_p4_trunc_p95',
      'incomplete_rate',
      'pickup_overdue_rate',
      'invariant_violation_count',
      'k5_collision_episodes',
    ],
    elapsedSeconds: Number(((Date.now() - startMs) / 1000).toFixed(2)),
  };
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`\nArtifacts written under ${outDir} (total ${(Date.now() - startMs) / 1000}s).`);
}

main();
