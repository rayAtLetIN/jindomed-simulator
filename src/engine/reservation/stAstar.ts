import { DEFAULT_PARAMS } from '../params';
import { getEdgeLengthMm } from '../graph/pathfinder';
import type { MapData, MapEdge, MapNode, Params, Priority, Reservation } from '../types';

export interface STPoint {
  node: string;
  t: number;
}

export function isApprovedWaitZone(node: MapNode): boolean {
  if (typeof node.approvedWaitZone === 'boolean') return node.approvedWaitZone;
  // R4 / TD 6.4: passing bays, standby & charge spots are approved mid-route waiting zones;
  // junctions, lift_lobby (elevator doors), and unrelated dept/bed rooms are NOT mid-route wait zones.
  return node.type === 'bay' || node.type === 'standby' || node.type === 'charge';
}

export class ReservationTable {
  // nodeId -> Map<t, { robotId, priority }>
  private nodeRes = new Map<string, Map<number, { robotId: string; priority: Priority }>>();
  // directed edge "u->v" -> Map<t, { robotId, priority }> (traversal occupancy slots)
  private edgeRes = new Map<string, Map<number, { robotId: string; priority: Priority }>>();
  // directed edge "u->v" -> Map<entryT, robotId> (for T1 minHeadwayS following check)
  private edgeEntries = new Map<string, Map<number, string>>();
  private robotEntries = new Map<
    string,
    { nodes: [string, number][]; edges: [string, number][]; entries: [string, number][] }
  >();

  private ensureRobotRec(robotId: string) {
    let rec = this.robotEntries.get(robotId);
    if (!rec) {
      rec = { nodes: [], edges: [], entries: [] };
      this.robotEntries.set(robotId, rec);
    }
    return rec;
  }

  hasNode(node: string, t: number, ignoreRobot?: string): boolean {
    const m = this.nodeRes.get(node);
    if (!m) return false;
    const hit = m.get(t);
    return hit !== undefined && hit.robotId !== ignoreRobot;
  }

  hasEdge(u: string, v: string, t: number, singleLane: boolean, ignoreRobot?: string): boolean {
    // Opposite direction (v -> u) is always forbidden (head-on swap / edge conflict)
    const rev = this.edgeRes.get(`${v}->${u}`)?.get(t);
    if (rev && rev.robotId !== ignoreRobot) return true;
    // Same direction (u -> v) at the exact slot
    const same = this.edgeRes.get(`${u}->${v}`)?.get(t);
    if (same && same.robotId !== ignoreRobot) {
      if (singleLane) return true;
      return true;
    }
    return false;
  }

  /**
   * T1 / R4: Same-direction headway check on directed edge (u -> v).
   * Rejects entry at tEntry if another robot entered within (-minHeadwayS, +minHeadwayS).
   */
  hasHeadwayConflict(u: string, v: string, tEntry: number, minHeadwayS: number, ignoreRobot?: string): boolean {
    if (minHeadwayS <= 0) return false;
    const entries = this.edgeEntries.get(`${u}->${v}`);
    if (!entries) return false;
    for (const [otherT, owner] of entries.entries()) {
      if (owner === ignoreRobot) continue;
      if (Math.abs(tEntry - otherT) < minHeadwayS) return true;
    }
    return false;
  }

  addNode(node: string, t: number, robotId: string, priority: Priority): void {
    let m = this.nodeRes.get(node);
    if (!m) {
      m = new Map();
      this.nodeRes.set(node, m);
    }
    m.set(t, { robotId, priority });
    this.ensureRobotRec(robotId).nodes.push([node, t]);
  }

  /**
   * Registers node occupation only if currently empty (does not overwrite another robot's slot).
   */
  ensureNodeAt(node: string, t: number, robotId: string, priority: Priority): void {
    const m = this.nodeRes.get(node);
    if (m?.has(t)) return;
    this.addNode(node, t, robotId, priority);
  }

  addEdge(u: string, v: string, t: number, robotId: string, priority: Priority): void {
    const key = `${u}->${v}`;
    let m = this.edgeRes.get(key);
    if (!m) {
      m = new Map();
      this.edgeRes.set(key, m);
    }
    m.set(t, { robotId, priority });
    this.ensureRobotRec(robotId).edges.push([key, t]);
  }

  addEdgeEntry(u: string, v: string, tEntry: number, robotId: string): void {
    const key = `${u}->${v}`;
    let m = this.edgeEntries.get(key);
    if (!m) {
      m = new Map();
      this.edgeEntries.set(key, m);
    }
    m.set(tEntry, robotId);
    this.ensureRobotRec(robotId).entries.push([key, tEntry]);
  }

  /**
   * T2 / R4: Register all stationary/current robot positions before planning.
   */
  registerStationaryPositions(
    positions: { robotId: string; nodeId: string; priority?: Priority }[],
    t0: number,
    holdSlots = 10
  ): void {
    const startT = Math.floor(t0);
    for (const pos of positions) {
      for (let tt = startT; tt < startT + holdSlots; tt++) {
        this.ensureNodeAt(pos.nodeId, tt, pos.robotId, pos.priority ?? 'P3');
      }
    }
  }

  clearRobot(robotId: string): void {
    const rec = this.robotEntries.get(robotId);
    if (!rec) return;
    for (const [n, t] of rec.nodes) {
      const m = this.nodeRes.get(n);
      if (m?.get(t)?.robotId === robotId) m.delete(t);
    }
    for (const [ek, t] of rec.edges) {
      const m = this.edgeRes.get(ek);
      if (m?.get(t)?.robotId === robotId) m.delete(t);
    }
    for (const [ek, t] of rec.entries) {
      const m = this.edgeEntries.get(ek);
      if (m?.get(t) === robotId) m.delete(t);
    }
    this.robotEntries.delete(robotId);
  }

  clearBefore(tMin: number): void {
    for (const m of this.nodeRes.values()) {
      for (const t of m.keys()) {
        if (t < tMin) m.delete(t);
      }
    }
    for (const m of this.edgeRes.values()) {
      for (const t of m.keys()) {
        if (t < tMin) m.delete(t);
      }
    }
    for (const m of this.edgeEntries.values()) {
      for (const t of m.keys()) {
        if (t < tMin) m.delete(t);
      }
    }
  }

  clearAll(): void {
    this.nodeRes.clear();
    this.edgeRes.clear();
    this.edgeEntries.clear();
    this.robotEntries.clear();
  }

  exportList(minT = 0, maxT = Infinity): Reservation[] {
    const out: Reservation[] = [];
    for (const [ek, m] of this.edgeRes.entries()) {
      const byRobot = new Map<string, { slots: number[]; priority: Priority }>();
      for (const [t, info] of m.entries()) {
        if (t < minT || t > maxT) continue;
        let rec = byRobot.get(info.robotId);
        if (!rec) {
          rec = { slots: [], priority: info.priority };
          byRobot.set(info.robotId, rec);
        }
        rec.slots.push(t);
      }
      for (const [robotId, rec] of byRobot.entries()) {
        rec.slots.sort((a, b) => a - b);
        if (rec.slots.length === 0) continue;
        let t0 = rec.slots[0];
        let prev = t0;
        for (let i = 1; i <= rec.slots.length; i++) {
          const cur = rec.slots[i];
          if (cur !== prev + 1) {
            out.push({ resource: ek, robotId, t0, t1: prev + 1, priority: rec.priority });
            t0 = cur;
          }
          prev = cur;
        }
      }
    }
    return out;
  }
}

export function reservePath(
  path: STPoint[],
  robotId: string,
  priority: Priority,
  table: ReservationTable,
  holdSlots = 10
): void {
  if (path.length === 0) return;
  for (let i = 0; i < path.length - 1; i++) {
    const { node: u, t: t1 } = path[i];
    const { node: v, t: t2 } = path[i + 1];
    table.addNode(u, t1, robotId, priority);
    if (u !== v) {
      table.addEdgeEntry(u, v, t1, robotId);
      for (let tt = t1; tt < t2; tt++) {
        table.addEdge(u, v, tt, robotId, priority);
      }
    }
  }
  const last = path[path.length - 1];
  for (let tt = last.t; tt < last.t + holdSlots; tt++) {
    table.addNode(last.node, tt, robotId, priority);
  }
}

export interface STSearchOptions {
  t0: number;
  horizonS?: number;
  holdSlots?: number;
  minHeadwayS?: number;
  loaded: boolean;
  params?: Params;
  crowdRhoByZone?: Record<string, number>;
  blockedEdges?: Set<string>;
  ignoreRobot?: string;
  /** T3 / R4: if goal exceeds horizon, allow partial path ONLY if endpoint is an approved waiting area. */
  allowPartialToApprovedWaitZone?: boolean;
  maxExpansions?: number;
}

export interface STSearchMetaResult {
  path: STPoint[] | null;
  isPartial: boolean;
  reason?: 'ok' | 'partial_approved_wait' | 'start_occupied' | 'no_safe_partial_stop' | 'unreachable';
}

interface STHeapItem {
  f: number;
  g: number;
  t: number;
  node: string;
}

class STMinHeap {
  private data: STHeapItem[] = [];
  get size(): number {
    return this.data.length;
  }
  push(item: STHeapItem): void {
    this.data.push(item);
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.data[p].f <= this.data[i].f) break;
      [this.data[p], this.data[i]] = [this.data[i], this.data[p]];
      i = p;
    }
  }
  pop(): STHeapItem | undefined {
    const n = this.data.length;
    if (n === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (n > 1) {
      this.data[0] = last;
      let i = 0;
      while (true) {
        let b = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < n - 1 && this.data[l].f < this.data[b].f) b = l;
        if (r < n - 1 && this.data[r].f < this.data[b].f) b = r;
        if (b === i) break;
        [this.data[i], this.data[b]] = [this.data[b], this.data[i]];
        i = b;
      }
    }
    return top;
  }
}

/**
 * Rolling-Window Prioritized Space-Time A* (TD 6.4, Spec 6.5 & v1.1 T1-T3):
 * - Checks node conflict, opposite-direction edge swap, and same-direction headway (minHeadwayS)
 * - Rejects departure if start node is occupied at t0 (T2)
 * - Enforces approved waiting-zone endpoints when goal exceeds rolling window (T3)
 */
export function spaceTimeAStarWithMeta(
  map: MapData,
  startId: string,
  goalId: string,
  table: ReservationTable,
  opts: STSearchOptions
): STSearchMetaResult {
  const params = opts.params ?? DEFAULT_PARAMS;
  const horizon = opts.horizonS ?? params.stHorizonS;
  const holdSlots = opts.holdSlots ?? params.goalHoldSlots;
  const minHeadwayS = opts.minHeadwayS ?? params.minHeadwayS;
  const t0 = Math.floor(opts.t0);

  const nodeMap = new Map<string, MapNode>();
  for (const n of map.nodes) nodeMap.set(n.id, n);
  const startNode = nodeMap.get(startId);
  const goalNode = nodeMap.get(goalId);
  if (!startNode || !goalNode) {
    return { path: null, isPartial: false, reason: 'unreachable' };
  }

  // T2 / R4: If start node is occupied by another robot at t0, return no path & do not depart
  if (table.hasNode(startId, t0, opts.ignoreRobot)) {
    return { path: null, isPartial: false, reason: 'start_occupied' };
  }

  const adj = new Map<string, { to: string; edge: MapEdge; slots: number; cost: number }[]>();
  for (const n of map.nodes) adj.set(n.id, []);

  for (const e of map.edges) {
    if (e.closed || opts.blockedEdges?.has(e.id)) continue;
    if (opts.loaded && (e.slopeDeg > params.maxLoadedSlopeDeg || e.emptyOnly)) continue;
    const lenM = getEdgeLengthMm(e, nodeMap) / 1000;
    const speed = opts.loaded
      ? Math.min(params.speedLoaded, e.speedLimit, e.singleLane ? params.speedSingleLaneLoaded : params.speedLoaded)
      : Math.min(params.speedEmpty, e.speedLimit);
    const rho = e.cameraZone ? (opts.crowdRhoByZone?.[e.cameraZone] ?? 0) : 0;
    const effRho = Math.min(1, rho + (e.wetFloor ? 0.35 : 0));
    const vEff = Math.max(0.1, speed) / (1 + params.alpha * effRho);
    const rawSec = lenM / vEff;
    const slots = Math.max(1, Math.ceil(rawSec));
    const cost = slots + params.stMoveBias;

    adj.get(e.a)?.push({ to: e.b, edge: e, slots, cost });
    if (!e.oneWay) {
      adj.get(e.b)?.push({ to: e.a, edge: e, slots, cost });
    }
  }

  const h = (nid: string): number => {
    const n = nodeMap.get(nid)!;
    if (n.floor !== goalNode.floor) return 0;
    const vmax = opts.loaded ? params.speedLoaded : params.speedEmpty;
    return Math.hypot((goalNode.x - n.x) / 1000, (goalNode.y - n.y) / 1000) / vmax;
  };

  const reconstruct = (endNode: string, endT: number): STPoint[] => {
    const path: STPoint[] = [{ node: endNode, t: endT }];
    let prev = came.get(key(endNode, endT)) ?? null;
    while (prev !== null) {
      path.push(prev);
      prev = came.get(key(prev.node, prev.t)) ?? null;
    }
    path.reverse();
    return path;
  };

  const canHoldAt = (nid: string, arriveT: number): boolean => {
    for (let tt = arriveT; tt < arriveT + holdSlots; tt++) {
      if (table.hasNode(nid, tt, opts.ignoreRobot)) return false;
    }
    return true;
  };

  const key = (u: string, t: number) => `${u}@${t}`;
  const bestG = new Map<string, number>();
  const came = new Map<string, { node: string; t: number } | null>();
  const heap = new STMinHeap();

  bestG.set(key(startId, t0), 0);
  came.set(key(startId, t0), null);
  heap.push({ f: h(startId), g: 0, t: t0, node: startId });

  // Track best intermediate approved waiting zone candidate for T3 rolling-window partial stop
  let bestPartial: { node: string; t: number; fScore: number; remH: number } | null = null;
  const startH = h(startId);

  const maxExpansions = opts.maxExpansions ?? 15000;
  let expansions = 0;

  while (heap.size > 0 && expansions < maxExpansions) {
    const cur = heap.pop()!;
    const curKey = key(cur.node, cur.t);
    if (cur.g > (bestG.get(curKey) ?? Infinity) + 1e-9) continue;
    expansions++;

    if (cur.node === goalId) {
      if (canHoldAt(goalId, cur.t)) {
        return { path: reconstruct(cur.node, cur.t), isPartial: false, reason: 'ok' };
      }
    }

    // T3: consider this state as a partial stop ONLY if it is an approved wait zone (never junction or lift_lobby)
    // and actually progresses along the route without dead-end side detours
    if (opts.allowPartialToApprovedWaitZone && cur.node !== startId) {
      const curNodeObj = nodeMap.get(cur.node);
      if (curNodeObj && isApprovedWaitZone(curNodeObj) && canHoldAt(cur.node, cur.t)) {
        const remH = h(cur.node);
        const fScore = cur.g + remH;
        if (
          remH < startH - 5 &&
          fScore <= startH * 1.4 + 25 &&
          (!bestPartial ||
            fScore < bestPartial.fScore - 1e-6 ||
            (Math.abs(fScore - bestPartial.fScore) <= 1e-6 && remH < bestPartial.remH))
        ) {
          bestPartial = { node: cur.node, t: cur.t, fScore, remH };
        }
      }
    }

    if (cur.t - t0 >= horizon) continue;

    // Option 1: Wait in place 1 slot
    const waitNt = cur.t + 1;
    if (waitNt - t0 <= horizon && !table.hasNode(cur.node, waitNt, opts.ignoreRobot)) {
      const nObj = nodeMap.get(cur.node);
      const waitCost = nObj && isApprovedWaitZone(nObj) ? 0.999 : 1.0;
      const ng = cur.g + waitCost;
      const nKey = key(cur.node, waitNt);
      if (ng < (bestG.get(nKey) ?? Infinity) - 1e-9) {
        bestG.set(nKey, ng);
        came.set(nKey, { node: cur.node, t: cur.t });
        heap.push({ f: ng + h(cur.node), g: ng, t: waitNt, node: cur.node });
      }
    }

    // Option 2: Traverse outgoing edges
    for (const next of adj.get(cur.node) ?? []) {
      const nt = cur.t + next.slots;
      if (nt - t0 > horizon) continue;
      if (table.hasNode(next.to, nt, opts.ignoreRobot)) continue;

      // T1: Check same-direction following headway minHeadwayS
      if (table.hasHeadwayConflict(cur.node, next.to, cur.t, minHeadwayS, opts.ignoreRobot)) {
        continue;
      }

      let edgeBlocked = false;
      for (let tt = cur.t; tt < nt; tt++) {
        if (table.hasEdge(cur.node, next.to, tt, next.edge.singleLane, opts.ignoreRobot)) {
          edgeBlocked = true;
          break;
        }
      }
      if (edgeBlocked) continue;

      const ng = cur.g + next.cost;
      const nKey = key(next.to, nt);
      if (ng < (bestG.get(nKey) ?? Infinity) - 1e-9) {
        bestG.set(nKey, ng);
        came.set(nKey, { node: cur.node, t: cur.t });
        heap.push({ f: ng + h(next.to), g: ng, t: nt, node: next.to });
      }
    }
  }

  if (opts.allowPartialToApprovedWaitZone) {
    if (bestPartial) {
      return {
        path: reconstruct(bestPartial.node, bestPartial.t),
        isPartial: true,
        reason: 'partial_approved_wait',
      };
    }
    return { path: null, isPartial: false, reason: 'no_safe_partial_stop' };
  }

  return { path: null, isPartial: false, reason: 'unreachable' };
}

export function spaceTimeAStar(
  map: MapData,
  startId: string,
  goalId: string,
  table: ReservationTable,
  opts: STSearchOptions
): STPoint[] | null {
  return spaceTimeAStarWithMeta(map, startId, goalId, table, opts).path;
}
