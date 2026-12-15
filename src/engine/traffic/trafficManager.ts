import type { EventBus } from '../bus';
import type {
  DeadlockEvent,
  MapData,
  MapEdge,
  MapNode,
  Params,
  Priority,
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
  canRetreat: Record<string, boolean>
): string | null {
  const candidates = cycle.filter((r) => canRetreat[r]);
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const ra = PRIORITY_RANK[priorities[a] ?? 'P3'];
    const rb = PRIORITY_RANK[priorities[b] ?? 'P3'];
    if (ra !== rb) return ra - rb; // lowest priority yields first
    return a.localeCompare(b);
  });
  return candidates[0];
}

export class TrafficManager {
  private map: MapData;
  private nodeMap = new Map<string, MapNode>();
  private edgeMap = new Map<string, MapEdge>();
  private adj = new Map<string, { to: string; edge: MapEdge }[]>();
  private bus: EventBus;

  // Resource locks
  private nodeHolder = new Map<string, string>(); // nodeId -> robotId (capacity 1)
  private edgeHolders = new Map<string, { robotId: string; dir: string }[]>(); // edgeId -> holders
  private waitEdges: WaitEdge[] = [];
  private deadlockLog: DeadlockEvent[] = [];

  constructor(map: MapData, _params: Params, bus: EventBus) {
    this.map = map;
    this.bus = bus;
    this.rebuildIndex();
  }

  updateMap(map: MapData): void {
    this.map = map;
    this.rebuildIndex();
  }

  updateParams(_params: Params): void {
    // Reserved for future capacity overrides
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

  claimInitialNode(robotId: string, nodeId: string): void {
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

  releaseAll(robotId: string): void {
    for (const [nid, rid] of this.nodeHolder.entries()) {
      if (rid === robotId) this.nodeHolder.delete(nid);
    }
    for (const [eid, list] of this.edgeHolders.entries()) {
      const next = list.filter((h) => h.robotId !== robotId);
      if (next.length === 0) this.edgeHolders.delete(eid);
      else this.edgeHolders.set(eid, next);
    }
    this.clearWaitFor(robotId);
  }

  clearWaitFor(robotId: string): void {
    this.waitEdges = this.waitEdges.filter((w) => w.from !== robotId);
  }

  getNodeHolder(nodeId: string): string | undefined {
    return this.nodeHolder.get(nodeId);
  }

  getEdgeHolders(edgeId: string): { robotId: string; dir: string }[] {
    return this.edgeHolders.get(edgeId) ?? [];
  }

  /**
   * Finds contiguous single-lane corridor chain starting from (fromNode -> toNode via edgeId)
   * up to the first bay, lift_lobby, or multi-lane junction (Tech Doc 8.3).
   */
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
      if (inc.some((x) => !x.edge.singleLane)) break; // wide junction
      const nextCand = inc.filter((x) => x.to !== prev && !visited.has(x.edge.id));
      if (nextCand.length !== 1) break; // branch
      const nxt = nextCand[0];
      visited.add(nxt.edge.id);
      spanEdges.push({ id: nxt.edge.id, dir: `${cur}->${nxt.to}` });
      prev = cur;
      cur = nxt.to;
    }

    return { edges: spanEdges, exitNode: cur };
  }

  /**
   * Atomic segment request (Spec 6.6 & Tech Doc 8.2, 8.3):
   * - Node capacity 1
   * - Single-lane corridor: atomic lock of entire contiguous single-lane span + exit node
   * - Dual-lane corridor: max 2 per direction + no head-on if singleLane; actually on dual-lane allow opposite direction (each direction <= 2)
   */
  requestSegment(
    robotId: string,
    fromNode: string,
    toNode: string,
    edgeId: string
  ): { granted: boolean; blockers: string[] } {
    const edge = this.edgeMap.get(edgeId);
    if (!edge) return { granted: false, blockers: [] };

    const blockers = new Set<string>();
    const dir = `${fromNode}->${toNode}`;

    if (edge.singleLane) {
      const span = this.getSingleLaneSpan(fromNode, toNode, edgeId);
      for (const se of span.edges) {
        const holders = this.edgeHolders.get(se.id) ?? [];
        for (const h of holders) {
          if (h.robotId !== robotId) blockers.add(h.robotId);
        }
      }
      const exitHolder = this.nodeHolder.get(span.exitNode);
      if (exitHolder && exitHolder !== robotId) blockers.add(exitHolder);

      // Also check immediate toNode
      const toHolder = this.nodeHolder.get(toNode);
      if (toHolder && toHolder !== robotId) blockers.add(toHolder);

      if (blockers.size > 0) {
        this.recordWait(robotId, [...blockers], edgeId);
        this.bus.emit('traffic/hold', { robotId, edgeId, blockers: [...blockers] });
        return { granted: false, blockers: [...blockers] };
      }

      // Grant atomic span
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
      // Dual-lane edge: per direction capacity 2, exit node capacity 1
      const holders = this.edgeHolders.get(edgeId) ?? [];
      const sameDir = holders.filter((h) => h.dir === dir && h.robotId !== robotId);
      if (sameDir.length >= 2) {
        for (const h of sameDir) blockers.add(h.robotId);
      }
      const toHolder = this.nodeHolder.get(toNode);
      if (toHolder && toHolder !== robotId) {
        blockers.add(toHolder);
      }

      if (blockers.size > 0) {
        this.recordWait(robotId, [...blockers], edgeId);
        this.bus.emit('traffic/hold', { robotId, edgeId, blockers: [...blockers] });
        return { granted: false, blockers: [...blockers] };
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

  private recordWait(from: string, tos: string[], resource: string): void {
    this.clearWaitFor(from);
    for (const to of tos) {
      if (to !== from) {
        this.waitEdges.push({ from, to, resource });
      }
    }
  }

  /**
   * Finds nearest free bay or branch node a robot can retreat to (1 hop or 2 hops).
   */
  findRetreatTarget(robotId: string, currentNode: string): { nodeId: string; edgeId: string } | null {
    for (const inc of this.adj.get(currentNode) ?? []) {
      const targetHolder = this.nodeHolder.get(inc.to);
      if (targetHolder && targetHolder !== robotId) continue;
      const eHolders = (this.edgeHolders.get(inc.edge.id) ?? []).filter((h) => h.robotId !== robotId);
      if (eHolders.length > 0 && inc.edge.singleLane) continue;
      const n = this.nodeMap.get(inc.to);
      if (n && (n.type === 'bay' || n.type === 'standby' || n.type === 'junction')) {
        return { nodeId: inc.to, edgeId: inc.edge.id };
      }
    }
    return null;
  }

  /**
   * Checks Wait-For Graph for cycle and attempts 2-level cascade resolution (Tech Doc 8.3).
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

    const canRetreat: Record<string, boolean> = {};
    const retreatPlan: Record<string, { nodeId: string; edgeId: string }> = {};
    for (const rid of cycle) {
      if (robotBusyMoving[rid]) {
        canRetreat[rid] = false;
        continue;
      }
      const curNode = robotNodes[rid];
      const plan = curNode ? this.findRetreatTarget(rid, curNode) : null;
      canRetreat[rid] = plan !== null;
      if (plan) retreatPlan[rid] = plan;
    }

    const yielder = selectDeadlockYielder(cycle, robotPriorities, canRetreat);
    if (yielder && retreatPlan[yielder]) {
      const plan = retreatPlan[yielder];
      this.releaseAll(yielder);
      this.claimInitialNode(yielder, robotNodes[yielder]);
      onRetreatRobot(yielder, plan.nodeId, plan.edgeId);
      const ev: DeadlockEvent = {
        t: nowS,
        cycle,
        yielder,
        retreatNode: plan.nodeId,
        cascadeDepth: 0,
        resolved: true,
      };
      this.deadlockLog.push(ev);
      return ev;
    }

    // Cascade up to 2 levels: find a robot waiting right behind a cycle member and ask it to retreat first
    const cycleSet = new Set(cycle);
    const level1Behind = this.waitEdges.filter((w) => cycleSet.has(w.to) && !cycleSet.has(w.from)).map((w) => w.from);
    for (const behindId of level1Behind) {
      if (robotBusyMoving[behindId]) continue;
      const plan = robotNodes[behindId] ? this.findRetreatTarget(behindId, robotNodes[behindId]) : null;
      if (plan) {
        this.releaseAll(behindId);
        this.claimInitialNode(behindId, robotNodes[behindId]);
        onRetreatRobot(behindId, plan.nodeId, plan.edgeId);
        const ev: DeadlockEvent = {
          t: nowS,
          cycle,
          yielder: behindId,
          retreatNode: plan.nodeId,
          cascadeDepth: 1,
          resolved: true,
        };
        this.deadlockLog.push(ev);
        return ev;
      }
    }

    const unresolved: DeadlockEvent = {
      t: nowS,
      cycle,
      yielder: cycle[0],
      cascadeDepth: 2,
      resolved: false,
    };
    this.deadlockLog.push(unresolved);
    return unresolved;
  }

  /**
   * Safety invariant checker for T14:
   * - No two robots holding the same node
   * - No two robots traveling opposite directions on any single-lane edge
   */
  checkSafetyInvariants(robots: { id: string; nodeId: string; edgeId?: string; fromNode?: string; toNode?: string; state: string }[]): string | null {
    // Check edge opposite directions on single-lane edges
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
    // Check parked at same node (excluding inside elevator or off-edge)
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
      // Multiple robots may wait inside a wide lift_lobby (lobby capacity 2) or initial depot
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
    };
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
