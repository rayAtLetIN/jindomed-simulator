import type {
  EtaErrorStats,
  KpiMetrics,
  Priority,
  PriorityGroupStats,
  Robot,
  SafetyEpisode,
  Task,
} from '../types';

export function quantile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return round2(sorted[0]);
  const idx = p * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const frac = idx - lo;
  return round2(sorted[lo] * (1 - frac) + sorted[hi] * frac);
}

export function computeGroupStats(values: number[]): PriorityGroupStats {
  if (values.length === 0) {
    return { count: 0, median: null, p95: null, max: null };
  }
  const sorted = [...values].sort((a, b) => a - b);
  return {
    count: sorted.length,
    median: quantile(sorted, 0.5),
    p95: quantile(sorted, 0.95),
    max: round2(sorted[sorted.length - 1]),
  };
}

export function computeEtaErrorStats(absErrorsMin: number[]): EtaErrorStats {
  if (absErrorsMin.length === 0) {
    return { count: 0, maeMin: null, medianMin: null, p95Min: null };
  }
  const sorted = [...absErrorsMin].sort((a, b) => a - b);
  const mae = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  return {
    count: sorted.length,
    maeMin: round2(mae),
    medianMin: quantile(sorted, 0.5),
    p95Min: quantile(sorted, 0.95),
  };
}

export function getPickupResponseMin(t: Task): number | null {
  if (t.arrivedPickupAt === undefined) return null;
  const refT = t.priority === 'P0' && t.upgradedToP0At !== undefined ? t.upgradedToP0At : t.createdAt;
  return Math.max(0, (t.arrivedPickupAt - refT) / 60);
}

export function getDispatchDelayMin(t: Task): number | null {
  if (t.firstAssignedAt === undefined) return null;
  return Math.max(0, (t.firstAssignedAt - t.createdAt) / 60);
}

export function getCompletionMin(t: Task): number | null {
  const endT = t.handoverAt ?? t.completedAt;
  if (endT === undefined || (t.status !== 'DONE' && t.status !== 'MANUAL')) return null;
  return Math.max(0, (endT - t.createdAt) / 60);
}

function groupKey(p: Priority): 'P0' | 'P1' | 'P2_P4' {
  if (p === 'P0') return 'P0';
  if (p === 'P1') return 'P1';
  return 'P2_P4';
}

export class SafetyEpisodeTracker {
  private activeByPair = new Map<string, { robotA: string; robotB: string; startT: number; endT: number; minDistMm: number }>();
  private completed: SafetyEpisode[] = [];

  step(robots: Robot[], nowS: number, collisionDistMm = 800, nearMissDistMm = 1500): void {
    const active = robots.filter((r) => r.state !== 'OFFLINE' && r.floor !== 'IN_ELEVATOR');
    const seenPairs = new Set<string>();

    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i];
        const b = active[j];
        if (a.floor !== b.floor) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < nearMissDistMm) {
          const [ra, rb] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
          const key = `${ra}::${rb}`;
          seenPairs.add(key);
          const cur = this.activeByPair.get(key);
          if (cur) {
            cur.endT = nowS;
            if (d < cur.minDistMm) cur.minDistMm = d;
          } else {
            this.activeByPair.set(key, { robotA: ra, robotB: rb, startT: nowS, endT: nowS, minDistMm: d });
          }
        }
      }
    }

    // Close any pair that separated beyond nearMissDistMm
    for (const [key, ep] of this.activeByPair.entries()) {
      if (!seenPairs.has(key)) {
        this.completed.push({
          ...ep,
          minDistMm: round2(ep.minDistMm),
          kind: ep.minDistMm < collisionDistMm ? 'collision' : 'near_miss',
        });
        this.activeByPair.delete(key);
      }
    }
  }

  getEpisodes(collisionDistMm = 800): { collisions: SafetyEpisode[]; nearMisses: SafetyEpisode[] } {
    const all: SafetyEpisode[] = [
      ...this.completed,
      ...Array.from(this.activeByPair.values()).map((ep) => ({
        ...ep,
        minDistMm: round2(ep.minDistMm),
        kind: (ep.minDistMm < collisionDistMm ? 'collision' : 'near_miss') as 'collision' | 'near_miss',
      })),
    ];
    return {
      collisions: all.filter((e) => e.kind === 'collision'),
      nearMisses: all.filter((e) => e.kind === 'near_miss'),
    };
  }

  clear(): void {
    this.activeByPair.clear();
    this.completed = [];
  }
}

export interface ExtraKpiCounters {
  trackCapMin?: number;
  collisionEpisodes?: SafetyEpisode[];
  nearMissEpisodes?: SafetyEpisode[];
  manualInterventionCount?: number;
  temporaryBlockCount?: number;
  windowNoSafeStopCount?: number;
  manualVerifyRequiredCount?: number;
  p0PreemptionCount?: number;
  reassignTotalCount?: number;
}

export function computeKpis(
  tasks: Task[],
  robots: Robot[],
  simTimeS: number,
  elevatorStats: { avgActualMin: number; maeMin: number },
  deadlockCounts: { resolved: number; unresolved: number },
  collisionCountFallback: number,
  extra: ExtraKpiCounters = {}
): KpiMetrics {
  const trackCapMin = extra.trackCapMin ?? 60;
  const completed = tasks.filter((t) => t.status === 'DONE');
  const active = tasks.filter((t) => !['DONE', 'CANCELLED', 'REJECTED', 'FAILED', 'MANUAL'].includes(t.status));
  const trackedTasks = tasks.filter((t) => t.status !== 'CANCELLED' && t.status !== 'REJECTED');

  const completionMins = completed
    .map((t) => getCompletionMin(t))
    .filter((v): v is number => v !== null);

  const avgCompletionMin =
    completionMins.length > 0
      ? round2(completionMins.reduce((a, b) => a + b, 0) / completionMins.length)
      : 0;

  const avgCompletionByPriority: Partial<Record<Priority, number>> = {};
  for (const p of ['P0', 'P1', 'P2', 'P3', 'P4'] as Priority[]) {
    const vals = completed
      .filter((t) => t.priority === p)
      .map((t) => getCompletionMin(t))
      .filter((v): v is number => v !== null);
    if (vals.length > 0) {
      avgCompletionByPriority[p] = round2(vals.reduce((a, b) => a + b, 0) / vals.length);
    }
  }

  // K2/K3 grouped stats
  const compGroups: Record<'P0' | 'P1' | 'P2_P4', number[]> = { P0: [], P1: [], P2_P4: [] };
  const pickupGroups: Record<'P0' | 'P1' | 'P2_P4', number[]> = { P0: [], P1: [], P2_P4: [] };
  const dispatchGroups: Record<'P0' | 'P1' | 'P2_P4', number[]> = { P0: [], P1: [], P2_P4: [] };
  const truncGroups: Record<'P0' | 'P1' | 'P2_P4', number[]> = { P0: [], P1: [], P2_P4: [] };

  let incompleteCount = 0;
  for (const t of trackedTasks) {
    const gk = groupKey(t.priority);
    const cm = getCompletionMin(t);
    if (cm !== null) compGroups[gk].push(cm);
    const pr = getPickupResponseMin(t);
    if (pr !== null) pickupGroups[gk].push(pr);
    const dd = getDispatchDelayMin(t);
    if (dd !== null) dispatchGroups[gk].push(dd);

    // K4 truncation at trackCapMin
    if (cm !== null && cm <= trackCapMin) {
      truncGroups[gk].push(cm);
    } else {
      incompleteCount++;
      truncGroups[gk].push(trackCapMin);
    }
  }

  const incompleteRate = trackedTasks.length > 0 ? round2((incompleteCount / trackedTasks.length) * 100) / 100 : 0;

  // Legacy aggregate pickup wait using K2 arrivedPickupAt (falling back to pickupStartedAt if unavailable)
  const pickupWaits = tasks
    .map((t) => {
      const k2 = getPickupResponseMin(t);
      if (k2 !== null) return k2;
      if (t.pickupStartedAt !== undefined) return Math.max(0, (t.pickupStartedAt - t.createdAt) / 60);
      return null;
    })
    .filter((v): v is number => v !== null);
  const avgPickupWaitMin =
    pickupWaits.length > 0 ? round2(pickupWaits.reduce((a, b) => a + b, 0) / pickupWaits.length) : 0;

  const p0p1Resp = tasks
    .filter((t) => t.priority === 'P0' || t.priority === 'P1')
    .map((t) => getPickupResponseMin(t))
    .filter((v): v is number => v !== null);
  const avgP0P1ResponseMin =
    p0p1Resp.length > 0 ? round2(p0p1Resp.reduce((a, b) => a + b, 0) / p0p1Resp.length) : 0;

  const p3Waits = tasks
    .filter((t) => t.priority === 'P3')
    .map((t) => getPickupResponseMin(t))
    .filter((v): v is number => v !== null);
  const maxP3WaitMin = p3Waits.length > 0 ? round2(Math.max(...p3Waits)) : 0;

  const totalSegmentWaitS = round2(tasks.reduce((acc, t) => acc + t.waitSegmentS, 0));

  // K6 Smoothness Proxy
  const turnsWhileLoadedTotal = trackedTasks.reduce((a, t) => a + t.turnsWhileLoaded, 0);
  const thresholdsWhileLoadedTotal = trackedTasks.reduce((a, t) => a + t.thresholdsWhileLoaded, 0);
  const avgTurnsLoaded =
    completed.length > 0
      ? round2(completed.reduce((a, t) => a + t.turnsWhileLoaded, 0) / completed.length)
      : 0;
  const avgThresholdsLoaded =
    completed.length > 0
      ? round2(completed.reduce((a, t) => a + t.thresholdsWhileLoaded, 0) / completed.length)
      : 0;

  // K7 ETA Error
  const orderErrs: number[] = [];
  const dispatchErrs: number[] = [];
  const rerouteErrs: number[] = [];
  for (const t of trackedTasks) {
    if (t.arrivedDestAt === undefined) continue;
    if (t.etaAtOrderS !== undefined) {
      orderErrs.push(Math.abs((t.arrivedDestAt - t.createdAt) - t.etaAtOrderS) / 60);
    }
    if (t.etaAtDispatchS !== undefined && t.firstAssignedAt !== undefined) {
      dispatchErrs.push(Math.abs((t.arrivedDestAt - t.firstAssignedAt) - t.etaAtDispatchS) / 60);
    }
    if (t.etaAtRerouteS !== undefined && t.etaAtRerouteRefT !== undefined) {
      rerouteErrs.push(Math.abs((t.arrivedDestAt - t.etaAtRerouteRefT) - t.etaAtRerouteS) / 60);
    }
  }

  const totalRobotTime = Math.max(1, robots.length * Math.max(1, simTimeS));
  const loadedSum = robots.reduce((a, r) => a + r.loadedTimeS, 0);
  const robotUtilizationPct = round2((loadedSum / totalRobotTime) * 100);
  const emptyDistanceKm = round2(robots.reduce((a, r) => a + r.emptyDistanceMm, 0) / 1_000_000);
  const loadedDistanceKm = round2(robots.reduce((a, r) => a + r.loadedDistanceMm, 0) / 1_000_000);

  const collisionEpisodes = extra.collisionEpisodes ?? [];
  const nearMissEpisodes = extra.nearMissEpisodes ?? [];
  const collisionCount = extra.collisionEpisodes ? collisionEpisodes.length : collisionCountFallback;
  const nearMissCount = nearMissEpisodes.length;
  const reassignTotalCount =
    extra.reassignTotalCount ?? tasks.reduce((a, t) => a + t.reassignCount, 0);

  return {
    totalTasks: tasks.length,
    completedTasks: completed.length,
    activeTasks: active.length,
    incompleteCount,
    incompleteRate,
    trackCapMin,
    avgCompletionMin,
    avgCompletionByPriority,
    avgPickupWaitMin,
    avgP0P1ResponseMin,
    maxP3WaitMin,
    completionByGroup: {
      P0: computeGroupStats(compGroups.P0),
      P1: computeGroupStats(compGroups.P1),
      P2_P4: computeGroupStats(compGroups.P2_P4),
    },
    pickupResponseByGroup: {
      P0: computeGroupStats(pickupGroups.P0),
      P1: computeGroupStats(pickupGroups.P1),
      P2_P4: computeGroupStats(pickupGroups.P2_P4),
    },
    dispatchDelayByGroup: {
      P0: computeGroupStats(dispatchGroups.P0),
      P1: computeGroupStats(dispatchGroups.P1),
      P2_P4: computeGroupStats(dispatchGroups.P2_P4),
    },
    truncatedCompletionByGroup: {
      P0: computeGroupStats(truncGroups.P0),
      P1: computeGroupStats(truncGroups.P1),
      P2_P4: computeGroupStats(truncGroups.P2_P4),
    },
    avgElevatorActualWaitMin: elevatorStats.avgActualMin,
    elevatorPredMaeMin: elevatorStats.maeMin,
    totalSegmentWaitS,
    deadlockResolvedCount: deadlockCounts.resolved,
    deadlockUnresolvedCount: deadlockCounts.unresolved,
    manualInterventionCount: extra.manualInterventionCount ?? deadlockCounts.unresolved,
    temporaryBlockCount: extra.temporaryBlockCount ?? 0,
    windowNoSafeStopCount: extra.windowNoSafeStopCount ?? 0,
    manualVerifyRequiredCount: extra.manualVerifyRequiredCount ?? 0,
    p0PreemptionCount: extra.p0PreemptionCount ?? 0,
    reassignTotalCount,
    collisionCount,
    invariantViolationCount: collisionCountFallback,
    nearMissCount,
    collisionEpisodes,
    nearMissEpisodes,
    avgTurnsLoaded,
    avgThresholdsLoaded,
    turnsWhileLoadedTotal,
    thresholdsWhileLoadedTotal,
    etaErrorOrder: computeEtaErrorStats(orderErrs),
    etaErrorDispatch: computeEtaErrorStats(dispatchErrs),
    etaErrorReroute: computeEtaErrorStats(rerouteErrs),
    robotUtilizationPct,
    emptyDistanceKm,
    loadedDistanceKm,
  };
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
