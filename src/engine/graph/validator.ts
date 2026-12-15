import type { MapData, MapEdge, MapNode, ValidationIssue } from '../types';

export function edgeLengthMm(a: MapNode, b: MapNode): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Validates a hospital MapData against all 6 pre-publish rules (Spec Section 3, Tech Doc 10.2).
 */
export function validateMap(map: MapData): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const nodeMap = new Map<string, MapNode>();
  for (const n of map.nodes) {
    nodeMap.set(n.id, n);
  }

  // Undirected & directed adjacency
  const undirAdj = new Map<string, { to: string; edge: MapEdge }[]>();
  const dirAdj = new Map<string, string[]>();
  for (const n of map.nodes) {
    undirAdj.set(n.id, []);
    dirAdj.set(n.id, []);
  }

  for (const e of map.edges) {
    if (!nodeMap.has(e.a) || !nodeMap.has(e.b)) {
      issues.push({
        rule: 'R6_BROKEN_EDGE',
        severity: 'error',
        message: `Edge ${e.id} references missing node(s): ${e.a} -> ${e.b}`,
        nodeIds: [e.a, e.b].filter((id) => nodeMap.has(id)),
        edgeIds: [e.id],
      });
      continue;
    }
    undirAdj.get(e.a)!.push({ to: e.b, edge: e });
    undirAdj.get(e.b)!.push({ to: e.a, edge: e });
    dirAdj.get(e.a)!.push(e.b);
    if (!e.oneWay) {
      dirAdj.get(e.b)!.push(e.a);
    }
  }

  // Add elevator vertical edges to directed & undirected adjacency for connectivity
  for (const elev of map.elevators) {
    const lobbyIds: string[] = [];
    for (const f of elev.floors) {
      const lid = elev.lobbies[f];
      const lnode = lid ? nodeMap.get(lid) : undefined;
      if (!lid || !lnode || lnode.type !== 'lift_lobby') {
        issues.push({
          rule: 'R6_ELEVATOR_LOBBY',
          severity: 'error',
          message: `Elevator ${elev.id} missing valid lift_lobby on floor ${f}`,
          nodeIds: lid && lnode ? [lid] : [],
          edgeIds: [],
        });
      } else {
        lobbyIds.push(lid);
      }
    }
    for (let i = 0; i < lobbyIds.length; i++) {
      for (let j = i + 1; j < lobbyIds.length; j++) {
        dirAdj.get(lobbyIds[i])?.push(lobbyIds[j]);
        dirAdj.get(lobbyIds[j])?.push(lobbyIds[i]);
      }
    }
  }

  // Rule 6: No isolated nodes
  for (const n of map.nodes) {
    const deg = undirAdj.get(n.id)?.length ?? 0;
    if (deg === 0) {
      issues.push({
        rule: 'R6_ISOLATED_NODE',
        severity: 'error',
        message: `Node ${n.id} is isolated (degree 0)`,
        nodeIds: [n.id],
        edgeIds: [],
      });
    }
  }

  // Rule 1 & Rule 2: Directed reachability to charge nodes & no one-way dead ends (strong connectivity)
  const bfsReach = (start: string, adj: Map<string, string[]>): Set<string> => {
    const vis = new Set<string>([start]);
    const q = [start];
    let head = 0;
    while (head < q.length) {
      const u = q[head++];
      for (const v of adj.get(u) ?? []) {
        if (!vis.has(v)) {
          vis.add(v);
          q.push(v);
        }
      }
    }
    return vis;
  };

  const chargeNodes = map.nodes.filter((n) => n.type === 'charge');
  const stopOriginNodes = map.nodes.filter((n) => n.type === 'bed' || n.type === 'dept');
  for (const src of stopOriginNodes) {
    const reach = bfsReach(src.id, dirAdj);
    const missingCharge = chargeNodes.filter((c) => !reach.has(c.id));
    if (missingCharge.length > 0) {
      issues.push({
        rule: 'R1_CONNECTIVITY',
        severity: 'error',
        message: `Node ${src.id} cannot reach charge node(s): ${missingCharge.map((c) => c.id).join(', ')}`,
        nodeIds: [src.id, ...missingCharge.map((c) => c.id)],
        edgeIds: [],
      });
    }
  }

  // Rule 2: Strongly connected check on directed graph (any node that has edges must be able to return)
  if (map.nodes.length > 0) {
    const revAdj = new Map<string, string[]>();
    for (const n of map.nodes) revAdj.set(n.id, []);
    for (const [u, list] of dirAdj.entries()) {
      for (const v of list) revAdj.get(v)?.push(u);
    }
    // Check from first connected node
    const connected = map.nodes.filter((n) => (undirAdj.get(n.id)?.length ?? 0) > 0);
    if (connected.length > 0) {
      const seed = connected[0].id;
      const fwd = bfsReach(seed, dirAdj);
      const bwd = bfsReach(seed, revAdj);
      const trappedOut = connected.filter((n) => fwd.has(n.id) && !bwd.has(n.id));
      const trappedIn = connected.filter((n) => !fwd.has(n.id) && bwd.has(n.id));
      const unreachable = connected.filter((n) => !fwd.has(n.id) && !bwd.has(n.id));
      if (trappedOut.length > 0 || trappedIn.length > 0 || unreachable.length > 0) {
        const bad = [...new Set([...trappedOut, ...trappedIn, ...unreachable].map((n) => n.id))];
        issues.push({
          rule: 'R2_STRONGLY_CONNECTED',
          severity: 'error',
          message: `One-way dead end or disconnected component involving: ${bad.slice(0, 8).join(', ')}`,
          nodeIds: bad,
          edgeIds: [],
        });
      }
    }
  }

  // Rule 3: Single-lane corridor > 15 m (15000 mm) without a passing bay
  for (const e of map.edges) {
    if (!e.singleLane) continue;
    const na = nodeMap.get(e.a);
    const nb = nodeMap.get(e.b);
    if (!na || !nb) continue;
    const len = edgeLengthMm(na, nb);
    if (len > 15000) {
      issues.push({
        rule: 'R3_SINGLE_LANE_BAY',
        severity: 'error',
        message: `Single-lane edge ${e.id} (${(len / 1000).toFixed(1)}m) exceeds 15m without a passing bay`,
        nodeIds: [e.a, e.b],
        edgeIds: [e.id],
      });
    }
  }
  // Also check contiguous single-lane chains across non-bay junctions > 15m
  const visitedSingleEdges = new Set<string>();
  for (const e of map.edges) {
    if (!e.singleLane || visitedSingleEdges.has(e.id)) continue;
    // BFS over single-lane edges stopping at non-junction or bay nodes or nodes with >=1 non-single-lane edge
    const isBreakNode = (nid: string): boolean => {
      const n = nodeMap.get(nid);
      if (!n) return true;
      if (n.type === 'bay' || n.type === 'lift_lobby') return true;
      const inc = undirAdj.get(nid) ?? [];
      return inc.some((x) => !x.edge.singleLane);
    };
    const compEdges: MapEdge[] = [];
    const compNodes = new Set<string>();
    const q = [e];
    visitedSingleEdges.add(e.id);
    while (q.length > 0) {
      const cur = q.pop()!;
      compEdges.push(cur);
      compNodes.add(cur.a);
      compNodes.add(cur.b);
      for (const endId of [cur.a, cur.b]) {
        if (isBreakNode(endId)) continue;
        for (const inc of undirAdj.get(endId) ?? []) {
          if (inc.edge.singleLane && !visitedSingleEdges.has(inc.edge.id)) {
            visitedSingleEdges.add(inc.edge.id);
            q.push(inc.edge);
          }
        }
      }
    }
    const totalLen = compEdges.reduce((sum, ce) => {
      const na = nodeMap.get(ce.a);
      const nb = nodeMap.get(ce.b);
      return sum + (na && nb ? edgeLengthMm(na, nb) : 0);
    }, 0);
    if (totalLen > 15000 && compEdges.length > 1) {
      issues.push({
        rule: 'R3_SINGLE_LANE_BAY',
        severity: 'error',
        message: `Contiguous single-lane corridor (${(totalLen / 1000).toFixed(1)}m) exceeds 15m without a passing bay`,
        nodeIds: [...compNodes],
        edgeIds: compEdges.map((ce) => ce.id),
      });
    }
  }

  // Rule 4: Every stop node (bed, dept, charge, standby) must be a spur (degree 1, not on shortest path between other nodes)
  const stopTypes = new Set(['bed', 'dept', 'charge', 'standby']);
  for (const n of map.nodes) {
    if (!stopTypes.has(n.type)) continue;
    const inc = undirAdj.get(n.id) ?? [];
    if (inc.length !== 1) {
      issues.push({
        rule: 'R4_SPUR_STOP',
        severity: 'error',
        message: `Stop node ${n.id} (${n.type}) must be a spur of degree 1 off main corridor (current degree ${inc.length})`,
        nodeIds: [n.id],
        edgeIds: inc.map((x) => x.edge.id),
      });
    }
  }

  // Rule 5: Slope > 2 deg must be marked emptyOnly
  for (const e of map.edges) {
    if (e.slopeDeg > 2 && !e.emptyOnly) {
      issues.push({
        rule: 'R5_SLOPE_EMPTY_ONLY',
        severity: 'error',
        message: `Edge ${e.id} has slope ${e.slopeDeg}° (> 2°) and must be marked emptyOnly`,
        nodeIds: [e.a, e.b],
        edgeIds: [e.id],
      });
    }
  }

  return issues;
}
