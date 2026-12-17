import type { EventBus } from '../bus';
import { DEFAULT_PARAMS } from '../params';
import type {
  DeadlockEvent,
  MapData,
  MapEdge,
  MapNode,
  Params,
  PermitInfo,
  Priority,
  TrafficConflictKind,
  TrafficSnapshot,
} from '../types';

export interface WaitEdge {
  from: string;
  to: string;
  resource: string;
}

const PRIORITY_RANK: Record<Priority, number> = {
  P0: 5,
  P1: 4,
  P2: 3,
  P3: 2,
  P4: 1,
};

/**
 * 3-color DFS Wait-For Graph cycle detection (Handbook 8.3).
 * Returns array of robotIds forming a cycle, or null if acyclic.
 */
export function findWaitGraphCycle(waitEdges: WaitEdge[]): string[] | null {
  const adj = new Map<string, string[]>();
  const nodes = new Set<string>();
  for (const e of waitEdges) {
    nodes.add(e.from);
    nodes.add(e.to);
    if (!adj.has(e.from)) adj.set(e.from, []);
    adj.get(e.from)!.push(e.to);
  }

  // 0 = white, 1 = gray, 2 = black
  const color = new Map<string, number>();
  const stack: string[] = [];

  const dfs = (u: string): string[] | null => {
    color.set(u, 1);
    stack.push(u);
    for (const v of adj.get(u) ?? []) {
      const c = color.get(v) ?? 0;
      if (c === 1) {
        const idx = stack.indexOf(v);
        return stack.slice(idx);
      }
      if (c === 0) {
        const found = dfs(v);
        if (found) return found;
      }
    }
    stack.pop();
    color.set(u, 2);
    return null;
  };

  for (const n of nodes) {
    if ((color.get(n) ?? 0) === 0) {
      const cyc = dfs(n);
      if (cyc) return cyc;
    }
  }
  return null;
}

export function selectDeadlockYielder(
  cycle: string[],
  priorities: Record<string, Priority>,
  canRetreat: Record<string, boolean>,
  retreatLengths?: Record<string, number>
): string | null {
  const candidates = cycle.filter((r) => canRetreat[r]);
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const ra = PRIORITY_RANK[priorities[a] ?? 'P3'];
    const rb = PRIORITY_RANK[priorities[b] ?? 'P3'];
    if (ra !== rb) return ra - rb; // lowest priority yields first
    const la = retreatLengths?.[a] ?? Infinity;
    const lb = retreatLengths?.[b] ?? Infinity;
    if (la !== lb) return la - lb;
    return a.localeCompare(b);
  });
  return candidates[0];
}

export class TrafficManager {
  private map: MapData;
  private params: Params;
  private nodeMap = new Map<string, MapNode>();
  private edgeMap = new Map<string, MapEdge>();
  private adj = new Map<string, { to: string; edge: MapEdge }[]>();
  private bus: EventBus;

  // Resource locks
  private nodeHolder = new Map<string, string>(); // nodeId -> robotId (capacity 1)
  private edgeHolders = new Map<string, { robotId: string; dir: string }[]>(); // edgeId -> holders
  private waitEdges: WaitEdge[] = [];
  private deadlockLog: DeadlockEvent[] = [];

  // T4 / R5 Permit lifecycle state machine
  private permits = new Map<string, PermitInfo>();
  private permitSeq = 0;
  private pendingTailReleases = new Map<string, { robotId: string; resource: string; enteredAtDistMm: number }>();

  // T5 Conflict classification & manual counters
  private conflictLog: { t: number; kind: TrafficConflictKind; robots: string[]; resource?: string; detail?: string }[] = [];
  private manualVerifyRequiredCount = 0;
  private manualInterventionCount = 0;
  private temporaryBlockCount = 0;

  constructor(map: MapData, params: Params, bus: EventBus) {
    this.map = map;
    this.params = params ?? DEFAULT_PARAMS;
    this.bus = bus;
    this.rebuildIndex();
  }

  updateMap(map: MapData): void {
    this.map = map;
    this.rebuildIndex();
  }

  updateParams(params: Params): void {
    this.params = params;
  }

  private rebuildIndex(): void {
    this.nodeMap.clear();
    this.edgeMap.clear();
    this.adj.clear();
    for (const n of this.map.nodes) {
      this.nodeMap.set(n.id, n);
      this.adj.set(n.id, []);
    }
    for (const e of this.map.edges) {
      this.edgeMap.set(e.id, e);
      this.adj.get(e.a)?.push({ to: e.b, edge: e });
      if (!e.oneWay) {
        this.adj.get(e.b)?.push({ to: e.a, edge: e });
      }
    }
  }

  private hasPendingRevokeForOther(resource: string, robotId: string): boolean {
    for (const p of this.permits.values()) {
      if (p.resource === resource && p.status === 'REVOKE_PENDING' && p.robotId !== robotId) {
        return true;
      }
    }
    return false;
  }

  /**
   * T4 / R5: Issue lookahead permit (at most maxLookaheadSegments active GRANTED/OCCUPIED per robot).
   */
  issuePermit(robotId: string, resource: string, gen: number, nowS: number): { granted: boolean; permit?: PermitInfo; reason?: string } {
    const activeCount = Array.from(this.permits.values()).filter(
      (p) => p.robotId === robotId && (p.status === 'GRANTED' || p.status === 'OCCUPIED')
    ).length;
    if (activeCount >= this.params.maxLookaheadSegments) {
      return { granted: false, reason: 'max_lookahead_reached' };
    }
    // Check REVOKE_PENDING or active holder by another robot
    for (const p of this.permits.values()) {
      if (p.resource === resource && p.robotId !== robotId && p.status !== 'REVOKED') {
        return { granted: false, reason: `held_by_${p.status}` };
      }
    }
    const permit: PermitInfo = {
      id: `PRM-${++this.permitSeq}`,
      resource,
      robotId,
      gen,
      status: 'GRANTED',
      grantedAt: nowS,
    };
    this.permits.set(permit.id, permit);
    return { granted: true, permit };
  }

  /**
   * T4 / U12 / U13: Robot reports entering a segment. Rejects stale gen or REVOKED permit;
   * transitions REVOKE_PENDING -> OCCUPIED so resource stays locked!
   */
  reportRobotEntered(
    robotId: string,
    resource: string,
    gen: number,
    nowS: number
  ): { accepted: boolean; status?: PermitInfo['status']; reason?: string } {
    const candidates = Array.from(this.permits.values()).filter(
      (p) => p.robotId === robotId && p.resource === resource
    );
    const matchingGen = candidates.find((p) => p.gen === gen);
    if (!matchingGen) {
      return { accepted: false, reason: 'stale_or_unknown_gen' };
    }
    if (matchingGen.status === 'REVOKED') {
      return { accepted: false, status: 'REVOKED', reason: 'already_revoked' };
    }
    if (matchingGen.status === 'REVOKE_PENDING' || matchingGen.status === 'GRANTED') {
      matchingGen.status = 'OCCUPIED';
      matchingGen.enteredAt = nowS;
      matchingGen.revokeRequestedAt = undefined;
      matchingGen.ackDueAt = undefined;
      this.bus.emit('traffic/permit_occupied', { ...matchingGen });
    }
    return { accepted: true, status: matchingGen.status };
  }

  /**
   * T4 / R5: Revokes ONLY un-entered (GRANTED) permits for robotId.
   * Transitions GRANTED -> REVOKE_PENDING; while REVOKE_PENDING, resource stays locked.
   */
  revokeUnusedPermits(
    robotId: string,
    nowS: number,
    opts?: { dropAck?: boolean }
  ): PermitInfo[] {
    const affected: PermitInfo[] = [];
    for (const p of this.permits.values()) {
      if (p.robotId === robotId && p.status === 'GRANTED') {
        p.status = 'REVOKE_PENDING';
        p.revokeRequestedAt = nowS;
        p.ackDueAt = opts?.dropAck ? Infinity : nowS + this.params.revokeAckDelayS;
        affected.push({ ...p });
        this.bus.emit('traffic/revoke_pending', { ...p });
      }
    }
    return affected;
  }

  /**
   * T4 / U14: Advances REVOKE_PENDING timers. Acks release GRANTED->REVOKED;
   * timeouts keep resource locked and record "manual verification required".
   */
  stepPermitRevokes(nowS: number): { revoked: PermitInfo[]; timedOut: PermitInfo[] } {
    const revoked: PermitInfo[] = [];
    const timedOut: PermitInfo[] = [];
    for (const p of this.permits.values()) {
      if (p.status !== 'REVOKE_PENDING') continue;
      if (p.ackDueAt !== undefined && nowS >= p.ackDueAt - 1e-9) {
        p.status = 'REVOKED';
        this.releaseEdge(p.robotId, p.resource);
        this.releaseNode(p.robotId, p.resource);
        revoked.push({ ...p });
        this.bus.emit('traffic/revoked', { ...p });
      } else if (
        p.revokeRequestedAt !== undefined &&
        nowS - p.revokeRequestedAt >= this.params.revokeAckTimeoutS - 1e-9
      ) {
        // Keep resource LOCKED (status stays REVOKE_PENDING / locked), emit manual verify event
        this.manualVerifyRequiredCount++;
        p.ackDueAt = undefined;
        p.revokeRequestedAt = undefined;
        timedOut.push({ ...p });
        this.bus.emit('traffic/manual_verify_required', {
          t: nowS,
          permitId: p.id,
          robotId: p.robotId,
          resource: p.resource,
          reason: 'Revoke acknowledgment timed out; resource kept locked pending manual verification',
        });
      }
    }
    return { revoked, timedOut };
  }

  completePermit(robotId: string, resource: string): void {
    for (const p of this.permits.values()) {
      if (p.robotId === robotId && p.resource === resource && p.status === 'OCCUPIED') {
        p.status = 'REVOKED';
      }
    }
  }

  getPermits(): PermitInfo[] {
    return Array.from(this.permits.values()).map((p) => ({ ...p }));
  }

  getManualVerifyCount(): number {
    return this.manualVerifyRequiredCount;
  }

  claimInitialNode(robotId: string, nodeId: string): void {
    if (this.hasPendingRevokeForOther(nodeId, robotId)) return;
    const cur = this.nodeHolder.get(nodeId);
    if (!cur || cur === robotId) {
      this.nodeHolder.set(nodeId, robotId);
    }
  }

  releaseNode(robotId: string, nodeId: string): void {
    if (this.nodeHolder.get(nodeId) === robotId) {
      this.nodeHolder.delete(nodeId);
    }
  }

  releaseEdge(robotId: string, edgeId: string): void {
    const list = this.edgeHolders.get(edgeId);
    if (!list) return;
    const next = list.filter((h) => h.robotId !== robotId);
    if (next.length === 0) this.edgeHolders.delete(edgeId);
    else this.edgeHolders.set(edgeId, next);
  }

  /**
   * R5 / T4: Schedule tail-clear release for prevEdgeId once bed length has cleared.
   */
  markTailPending(robotId: string, resource: string): void {
    this.pendingTailReleases.set(`${robotId}::${resource}`, {
      robotId,
      resource,
      enteredAtDistMm: 0,
    });
  }

  advanceTailClear(robotId: string, movedMm: number): void {
    for (const [key, item] of this.pendingTailReleases.entries()) {
      if (item.robotId !== robotId) continue;
      item.enteredAtDistMm += movedMm;
      if (item.enteredAtDistMm >= this.params.bedLengthMm) {
        this.releaseEdge(robotId, item.resource);
        this.completePermit(robotId, item.resource);
        this.pendingTailReleases.delete(key);
      }
    }
  }

  releaseAll(robotId: string): void {
    for (const [nid, rid] of this.nodeHolder.entries()) {
      if (rid === robotId) this.nodeHolder.delete(nid);
    }
    for (const [eid, list] of this.edgeHolders.entries()) {
      const next = list.filter((h) => h.robotId !== robotId);
      if (next.length === 0) this.edgeHolders.delete(eid);
      else this.edgeHolders.set(eid, next);
    }
    for (const key of this.pendingTailReleases.keys()) {
      if (key.startsWith(`${robotId}::`)) this.pendingTailReleases.delete(key);
    }
    this.clearWaitFor(robotId);
  }

  clearWaitFor(robotId: string): void {
    this.waitEdges = this.waitEdges.filter((w) => w.from !== robotId);
  }

  /**
   * T5: Removes any wait edge whose target robot is no longer holding the blocked resource or either endpoint of a blocked edge.
   */
  pruneStaleWaits(): void {
    this.waitEdges = this.waitEdges.filter((w) => {
      if (this.nodeHolder.get(w.resource) === w.to) return true;
      const eHolders = this.edgeHolders.get(w.resource);
      if (eHolders && eHolders.some((h) => h.robotId === w.to)) return true;
      const edge = this.edgeMap.get(w.resource);
      if (edge) {
        if (this.nodeHolder.get(edge.a) === w.to || this.nodeHolder.get(edge.b) === w.to) return true;
      }
      return false;
    });
  }

  getNodeHolder(nodeId: string): string | undefined {
    return this.nodeHolder.get(nodeId);
  }

  getEdgeHolders(edgeId: string): { robotId: string; dir: string }[] {
    return this.edgeHolders.get(edgeId) ?? [];
  }

  private getSingleLaneSpan(
    fromNode: string,
    toNode: string,
    edgeId: string
  ): { edges: { id: string; dir: string }[]; exitNode: string } {
    const firstEdge = this.edgeMap.get(edgeId);
    if (!firstEdge || !firstEdge.singleLane) {
      return { edges: [{ id: edgeId, dir: `${fromNode}->${toNode}` }], exitNode: toNode };
    }

    const spanEdges: { id: string; dir: string }[] = [{ id: edgeId, dir: `${fromNode}->${toNode}` }];
    let cur = toNode;
    let prev = fromNode;
    const visited = new Set<string>([edgeId]);

    while (true) {
      const n = this.nodeMap.get(cur);
      if (!n || n.type === 'bay' || n.type === 'lift_lobby' || n.type === 'bed' || n.type === 'dept' || n.type === 'charge' || n.type === 'standby') {
        break;
      }
      const inc = this.adj.get(cur) ?? [];
      if (inc.some((x) => !x.edge.singleLane)) break;
      const nextCand = inc.filter((x) => x.to !== prev && !visited.has(x.edge.id));
      if (nextCand.length !== 1) break;
      const nxt = nextCand[0];
      visited.add(nxt.edge.id);
      spanEdges.push({ id: nxt.edge.id, dir: `${cur}->${nxt.to}` });
      prev = cur;
      cur = nxt.to;
    }

    return { edges: spanEdges, exitNode: cur };
  }

  requestSegment(
    robotId: string,
    fromNode: string,
    toNode: string,
    edgeId: string,
    nowS = 0
  ): { granted: boolean; blockers: string[]; conflictKind?: TrafficConflictKind } {
    const edge = this.edgeMap.get(edgeId);
    if (!edge) return { granted: false, blockers: [] };

    const blockers = new Set<string>();
    const dir = `${fromNode}->${toNode}`;
    let detectedKind: TrafficConflictKind = 'temporary_block';

    // Check REVOKE_PENDING locks first (T4)
    if (this.hasPendingRevokeForOther(edgeId, robotId) || this.hasPendingRevokeForOther(toNode, robotId)) {
      this.bus.emit('traffic/hold', { robotId, edgeId, blockers: ['REVOKE_PENDING'] });
      return { granted: false, blockers: [], conflictKind: 'temporary_block' };
    }

    if (edge.singleLane) {
      const span = this.getSingleLaneSpan(fromNode, toNode, edgeId);
      for (const se of span.edges) {
        if (this.hasPendingRevokeForOther(se.id, robotId)) {
          return { granted: false, blockers: [], conflictKind: 'temporary_block' };
        }
        const holders = this.edgeHolders.get(se.id) ?? [];
        for (const h of holders) {
          if (h.robotId !== robotId) {
            blockers.add(h.robotId);
            if (h.dir !== se.dir) detectedKind = 'opposite_conflict';
          }
        }
      }
      const exitHolder = this.nodeHolder.get(span.exitNode);
      if (exitHolder && exitHolder !== robotId) {
        blockers.add(exitHolder);
        if (detectedKind === 'temporary_block') detectedKind = 'point_conflict';
      }

      const toHolder = this.nodeHolder.get(toNode);
      if (toHolder && toHolder !== robotId) {
        blockers.add(toHolder);
        if (detectedKind === 'temporary_block') detectedKind = 'point_conflict';
      }

      if (blockers.size > 0) {
        const bList = [...blockers];
        this.recordWait(robotId, bList, edgeId);
        // If no cycle yet, classify temporary/point/opposite conflict cleanly (U15b)
        if (!findWaitGraphCycle(this.waitEdges)) {
          const finalKind: TrafficConflictKind =
            detectedKind === 'opposite_conflict'
              ? 'opposite_conflict'
              : detectedKind === 'point_conflict' && bList.length > 0
                ? 'point_conflict'
                : 'temporary_block';
          if (finalKind === 'temporary_block') this.temporaryBlockCount++;
          this.logConflict(nowS, finalKind, [robotId, ...bList], edgeId);
          this.bus.emit('traffic/hold', { robotId, edgeId, blockers: bList, conflictKind: finalKind });
          return { granted: false, blockers: bList, conflictKind: finalKind };
        }
        this.bus.emit('traffic/hold', { robotId, edgeId, blockers: bList, conflictKind: 'confirmed_deadlock' });
        return { granted: false, blockers: bList, conflictKind: 'confirmed_deadlock' };
      }

      for (const se of span.edges) {
        const list = this.edgeHolders.get(se.id) ?? [];
        if (!list.some((h) => h.robotId === robotId)) {
          list.push({ robotId, dir: se.dir });
          this.edgeHolders.set(se.id, list);
        }
      }
      this.nodeHolder.set(toNode, robotId);
      if (span.exitNode !== toNode) {
        this.nodeHolder.set(span.exitNode, robotId);
      }
      this.clearWaitFor(robotId);
      this.bus.emit('traffic/grant', { robotId, edges: span.edges.map((s) => s.id) });
      return { granted: true, blockers: [] };
    } else {
      const holders = this.edgeHolders.get(edgeId) ?? [];
      const sameDir = holders.filter((h) => h.dir === dir && h.robotId !== robotId);
      if (sameDir.length >= 2) {
        for (const h of sameDir) blockers.add(h.robotId);
        detectedKind = 'temporary_block';
      }
      const toHolder = this.nodeHolder.get(toNode);
      if (toHolder && toHolder !== robotId) {
        blockers.add(toHolder);
        detectedKind = 'point_conflict';
      }

      if (blockers.size > 0) {
        const bList = [...blockers];
        this.recordWait(robotId, bList, edgeId);
        const hasCycle = Boolean(findWaitGraphCycle(this.waitEdges));
        const finalKind: TrafficConflictKind = hasCycle ? 'confirmed_deadlock' : detectedKind;
        if (!hasCycle) {
          if (finalKind === 'temporary_block') this.temporaryBlockCount++;
          this.logConflict(nowS, finalKind, [robotId, ...bList], edgeId);
        }
        this.bus.emit('traffic/hold', { robotId, edgeId, blockers: bList, conflictKind: finalKind });
        return { granted: false, blockers: bList, conflictKind: finalKind };
      }

      if (!holders.some((h) => h.robotId === robotId)) {
        holders.push({ robotId, dir });
        this.edgeHolders.set(edgeId, holders);
      }
      this.nodeHolder.set(toNode, robotId);
      this.clearWaitFor(robotId);
      this.bus.emit('traffic/grant', { robotId, edges: [edgeId] });
      return { granted: true, blockers: [] };
    }
  }

  private logConflict(t: number, kind: TrafficConflictKind, robots: string[], resource?: string, detail?: string): void {
    const last = this.conflictLog[this.conflictLog.length - 1];
    if (last && last.kind === kind && last.resource === resource && Math.abs(last.t - t) < 1) {
      return;
    }
    this.conflictLog.push({ t, kind, robots, resource, detail });
    if (this.conflictLog.length > 200) this.conflictLog.shift();
  }

  private recordWait(from: string, tos: string[], resource: string): void {
    this.clearWaitFor(from);
    for (const to of tos) {
      if (to !== from) {
        this.waitEdges.push({ from, to, resource });
      }
    }
  }

  /**
   * T5 / R5: Record a verified wait condition directly (also usable by deterministic tests U15b).
   */
  recordBlockedRequest(fromRobot: string, blockerRobot: string, resource: string, nowS: number, isMovingBlocker = true): TrafficConflictKind {
    this.recordWait(fromRobot, [blockerRobot], resource);
    const cycle = findWaitGraphCycle(this.waitEdges);
    if (cycle) {
      this.logConflict(nowS, 'confirmed_deadlock', cycle, resource);
      return 'confirmed_deadlock';
    }
    if (isMovingBlocker) {
      this.temporaryBlockCount++;
      this.logConflict(nowS, 'temporary_block', [fromRobot, blockerRobot], resource);
      return 'temporary_block';
    }
    const edge = this.edgeMap.get(resource);
    const kind: TrafficConflictKind = edge?.singleLane ? 'opposite_conflict' : 'point_conflict';
    this.logConflict(nowS, kind, [fromRobot, blockerRobot], resource);
    return kind;
  }

  /**
   * Finds nearest free bay, standby, charge, or branch node and verifies no pending revoke / node lock blocks it (U15).
   */
  findRetreatTarget(robotId: string, currentNode: string): { nodeId: string; edgeId: string } | null {
    for (const inc of this.adj.get(currentNode) ?? []) {
      const targetHolder = this.nodeHolder.get(inc.to);
      if (targetHolder && targetHolder !== robotId) continue;
      if (this.hasPendingRevokeForOther(inc.to, robotId) || this.hasPendingRevokeForOther(inc.edge.id, robotId)) continue;
      const eHolders = (this.edgeHolders.get(inc.edge.id) ?? []).filter((h) => h.robotId !== robotId);
      if (eHolders.length > 0 && inc.edge.singleLane) continue;
      const n = this.nodeMap.get(inc.to);
      if (n && (n.type === 'bay' || n.type === 'standby' || n.type === 'charge' || n.type === 'junction')) {
        return { nodeId: inc.to, edgeId: inc.edge.id };
      }
    }
    return null;
  }

  /**
   * Checks Wait-For Graph for cycle and attempts up to 2-level cascade resolution (TD 8.3, R5, T5).
   */
  detectAndResolveDeadlock(
    nowS: number,
    robotNodes: Record<string, string>,
    robotPriorities: Record<string, Priority>,
    robotBusyMoving: Record<string, boolean>,
    onRetreatRobot: (robotId: string, retreatToNode: string, viaEdgeId: string) => void
  ): DeadlockEvent | null {
    const cycle = findWaitGraphCycle(this.waitEdges);
    if (!cycle) return null;

    this.logConflict(nowS, 'confirmed_deadlock', cycle);

    // Step 1: Lowest-priority retreatable robot on cycle (verifying retreat path & permit first!)
    const canRetreat: Record<string, boolean> = {};
    const retreatPlan: Record<string, { nodeId: string; edgeId: string }> = {};
    const retreatLengths: Record<string, number> = {};
    for (const rid of cycle) {
      if (robotBusyMoving[rid]) {
        canRetreat[rid] = false;
        continue;
      }
      const curNode = robotNodes[rid];
      const plan = curNode ? this.findRetreatTarget(rid, curNode) : null;
      canRetreat[rid] = plan !== null;
      if (plan && curNode) {
        retreatPlan[rid] = plan;
        const n1 = this.nodeMap.get(curNode);
        const n2 = this.nodeMap.get(plan.nodeId);
        retreatLengths[rid] = n1 && n2 ? Math.hypot(n2.x - n1.x, n2.y - n1.y) : 1;
      }
    }

    const yielder = selectDeadlockYielder(cycle, robotPriorities, canRetreat, retreatLengths);
    if (yielder && retreatPlan[yielder]) {
      const plan = retreatPlan[yielder];
      this.releaseAll(yielder);
      this.claimInitialNode(yielder, robotNodes[yielder]);
      // Pre-grant retreat node/edge permit before instructing retreat (U15)
      this.nodeHolder.set(plan.nodeId, yielder);
      this.edgeHolders.set(plan.edgeId, [{ robotId: yielder, dir: `${robotNodes[yielder]}->${plan.nodeId}` }]);
      onRetreatRobot(yielder, plan.nodeId, plan.edgeId);
      const ev: DeadlockEvent = {
        t: nowS,
        cycle,
        yielder,
        retreatNode: plan.nodeId,
        cascadeDepth: 0,
        resolved: true,
        conflictKind: 'confirmed_deadlock',
      };
      this.deadlockLog.push(ev);
      return ev;
    }

    // Step 2: Cascade up to maxDeadlockCascadeDepth (2) levels behind cycle members
    const maxDepth = this.params.maxDeadlockCascadeDepth;
    let frontier = new Set<string>(cycle);
    const seen = new Set<string>(cycle);
    for (let depth = 1; depth <= maxDepth; depth++) {
      const nextTier: string[] = [];
      for (const w of this.waitEdges) {
        if (frontier.has(w.to) && !seen.has(w.from)) {
          seen.add(w.from);
          nextTier.push(w.from);
        }
      }
      // Sort lowest priority first
      nextTier.sort((a, b) => (PRIORITY_RANK[robotPriorities[a] ?? 'P3']) - (PRIORITY_RANK[robotPriorities[b] ?? 'P3']));
      for (const behindId of nextTier) {
        if (robotBusyMoving[behindId]) continue;
        const plan = robotNodes[behindId] ? this.findRetreatTarget(behindId, robotNodes[behindId]) : null;
        if (plan) {
          this.releaseAll(behindId);
          this.claimInitialNode(behindId, robotNodes[behindId]);
          this.nodeHolder.set(plan.nodeId, behindId);
          this.edgeHolders.set(plan.edgeId, [{ robotId: behindId, dir: `${robotNodes[behindId]}->${plan.nodeId}` }]);
          onRetreatRobot(behindId, plan.nodeId, plan.edgeId);
          const ev: DeadlockEvent = {
            t: nowS,
            cycle,
            yielder: behindId,
            retreatNode: plan.nodeId,
            cascadeDepth: depth,
            resolved: true,
            conflictKind: 'confirmed_deadlock',
          };
          this.deadlockLog.push(ev);
          return ev;
        }
      }
      frontier = new Set(nextTier);
      if (frontier.size === 0) break;
    }

    // Step 3: Manual intervention
    this.manualInterventionCount++;
    this.logConflict(nowS, 'manual_intervention', cycle);
    const unresolved: DeadlockEvent = {
      t: nowS,
      cycle,
      yielder: cycle[0],
      cascadeDepth: maxDepth,
      resolved: false,
      conflictKind: 'manual_intervention',
    };
    this.deadlockLog.push(unresolved);
    return unresolved;
  }

  checkSafetyInvariants(robots: { id: string; nodeId: string; edgeId?: string; fromNode?: string; toNode?: string; state: string }[]): string | null {
    const byEdge = new Map<string, { id: string; dir: string }[]>();
    for (const r of robots) {
      if (r.edgeId && r.fromNode && r.toNode) {
        const list = byEdge.get(r.edgeId) ?? [];
        list.push({ id: r.id, dir: `${r.fromNode}->${r.toNode}` });
        byEdge.set(r.edgeId, list);
      }
    }
    for (const [eid, list] of byEdge.entries()) {
      const edge = this.edgeMap.get(eid);
      if (edge?.singleLane && list.length > 1) {
        const dirs = new Set(list.map((x) => x.dir));
        if (dirs.size > 1) {
          return `Head-on conflict on single-lane edge ${eid}: ${list.map((x) => `${x.id}(${x.dir})`).join(', ')}`;
        }
      }
    }
    const parkedAtNode = new Map<string, string[]>();
    for (const r of robots) {
      if (!r.edgeId && r.state !== 'OFFLINE' && (r as { floor?: string }).floor !== 'IN_ELEVATOR') {
        const list = parkedAtNode.get(r.nodeId) ?? [];
        list.push(r.id);
        parkedAtNode.set(r.nodeId, list);
      }
    }
    for (const [nid, rids] of parkedAtNode.entries()) {
      const node = this.nodeMap.get(nid);
      if (rids.length > 1 && node?.type !== 'lift_lobby' && node?.type !== 'standby' && node?.type !== 'charge') {
        return `Two robots at same node ${nid}: ${rids.join(', ')}`;
      }
    }
    return null;
  }

  getSnapshot(): TrafficSnapshot {
    return {
      nodeHolders: Object.fromEntries(this.nodeHolder.entries()),
      edgeHolders: Object.fromEntries(
        Array.from(this.edgeHolders.entries()).map(([k, v]) => [k, v.map((h) => `${h.robotId} (${h.dir})`)])
      ),
      waitEdges: this.waitEdges.map((w) => ({ ...w })),
      deadlockLog: this.deadlockLog.map((d) => ({ ...d })),
      permits: this.getPermits(),
      conflictLog: [...this.conflictLog],
    };
  }

  getConflictLog() {
    return [...this.conflictLog];
  }

  getTemporaryBlockCount(): number {
    return this.temporaryBlockCount;
  }

  getManualInterventionCount(): number {
    return this.manualInterventionCount;
  }

  getDeadlockCounts(): { resolved: number; unresolved: number } {
    let resolved = 0;
    let unresolved = 0;
    for (const d of this.deadlockLog) {
      if (d.resolved) resolved++;
      else unresolved++;
    }
    return { resolved, unresolved };
  }
}
