import type { KpiMetrics, Priority, Robot, Task } from '../types';

export function computeKpis(
  tasks: Task[],
  robots: Robot[],
  simTimeS: number,
  elevatorStats: { avgActualMin: number; maeMin: number },
  deadlockCounts: { resolved: number; unresolved: number },
  collisionCount: number
): KpiMetrics {
  const completed = tasks.filter((t) => t.status === 'DONE');
  const active = tasks.filter((t) => !['DONE', 'CANCELLED', 'REJECTED', 'FAILED', 'MANUAL'].includes(t.status));

  const completionMins = completed
    .filter((t) => t.completedAt !== undefined)
    .map((t) => ((t.completedAt! - t.requestedAt) / 60));

  const avgCompletionMin =
    completionMins.length > 0
      ? round2(completionMins.reduce((a, b) => a + b, 0) / completionMins.length)
      : 0;

  const avgCompletionByPriority: Partial<Record<Priority, number>> = {};
  for (const p of ['P0', 'P1', 'P2', 'P3', 'P4'] as Priority[]) {
    const vals = completed
      .filter((t) => t.priority === p && t.completedAt !== undefined)
      .map((t) => (t.completedAt! - t.requestedAt) / 60);
    if (vals.length > 0) {
      avgCompletionByPriority[p] = round2(vals.reduce((a, b) => a + b, 0) / vals.length);
    }
  }

  const pickupWaits = tasks
    .filter((t) => t.pickupStartedAt !== undefined)
    .map((t) => Math.max(0, (t.pickupStartedAt! - t.requestedAt) / 60));
  const avgPickupWaitMin =
    pickupWaits.length > 0 ? round2(pickupWaits.reduce((a, b) => a + b, 0) / pickupWaits.length) : 0;

  const p0p1Resp = tasks
    .filter((t) => (t.priority === 'P0' || t.priority === 'P1') && t.transitStartedAt !== undefined)
    .map((t) => (t.transitStartedAt! - t.requestedAt) / 60);
  const avgP0P1ResponseMin =
    p0p1Resp.length > 0 ? round2(p0p1Resp.reduce((a, b) => a + b, 0) / p0p1Resp.length) : 0;

  const p3Waits = tasks
    .filter((t) => t.priority === 'P3' && t.pickupStartedAt !== undefined)
    .map((t) => (t.pickupStartedAt! - t.requestedAt) / 60);
  const maxP3WaitMin = p3Waits.length > 0 ? round2(Math.max(...p3Waits)) : 0;

  const totalSegmentWaitS = round2(tasks.reduce((acc, t) => acc + t.waitSegmentS, 0));

  const avgTurnsLoaded =
    completed.length > 0
      ? round2(completed.reduce((a, t) => a + t.turnsWhileLoaded, 0) / completed.length)
      : 0;
  const avgThresholdsLoaded =
    completed.length > 0
      ? round2(completed.reduce((a, t) => a + t.thresholdsWhileLoaded, 0) / completed.length)
      : 0;

  const totalRobotTime = Math.max(1, robots.length * Math.max(1, simTimeS));
  const loadedSum = robots.reduce((a, r) => a + r.loadedTimeS, 0);
  const robotUtilizationPct = round2((loadedSum / totalRobotTime) * 100);
  const emptyDistanceKm = round2(robots.reduce((a, r) => a + r.emptyDistanceMm, 0) / 1_000_000);
  const loadedDistanceKm = round2(robots.reduce((a, r) => a + r.loadedDistanceMm, 0) / 1_000_000);

  return {
    totalTasks: tasks.length,
    completedTasks: completed.length,
    activeTasks: active.length,
    avgCompletionMin,
    avgCompletionByPriority,
    avgPickupWaitMin,
    avgP0P1ResponseMin,
    maxP3WaitMin,
    avgElevatorActualWaitMin: elevatorStats.avgActualMin,
    elevatorPredMaeMin: elevatorStats.maeMin,
    totalSegmentWaitS,
    deadlockResolvedCount: deadlockCounts.resolved,
    deadlockUnresolvedCount: deadlockCounts.unresolved,
    collisionCount,
    avgTurnsLoaded,
    avgThresholdsLoaded,
    robotUtilizationPct,
    emptyDistanceKm,
    loadedDistanceKm,
  };
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
