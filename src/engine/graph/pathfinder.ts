import type {
  ElevatorDef,
  MapData,
  MapEdge,
  MapNode,
  Params,
  ResourceInterval,
  Route,
  RouteAction,
  RouteLeg,
} from '../types';

export interface PathfindOptions {
  params: Params;
  algorithm?: 'astar' | 'dijkstra';
  loaded: boolean;
  isolation?: boolean;
  crowdRhoByZone?: Record<string, number>;
  elevatorWaitMinByIdAndFloor?: Record<string, Record<string, number>>;
  ignoreCrowd?: boolean;
  ignoreTurns?: boolean;
  ignoreComfort?: boolean;
  /** R3 / P1: whether penaltyS contributes to route comparison/sorting cost (never added to durationS/ETA). Default true. */
  useComfortCost?: boolean;
  /** Start simulation timestamp in seconds for resourceIntervals. Default 0. */
  startTimeS?: number;
  forcedElevatorId?: string;
  excludedElevatorIds?: Set<string>;
  blockedEdges?: Set<string>;
}

export interface PathfindResult {
  found: boolean;
  nodePath: string[];
  edgeIds: (string | undefined)[]; // length = nodePath.length - 1
  totalCost: number; // comparison cost (durationS + (useComfortCost ? penaltyS : 0))
  totalEtaS: number; // R3/P1: physical durationS sum ONLY
  totalPenaltyS: number; // R3/P1: comfort/turn penalty sum in equivalent seconds
  resourceIntervals: ResourceInterval[]; // R3/P3
  poppedCount: number;
  legs: RouteLeg[];
  chosenElevatorId?: string;
}

type MapEdgeWithOverride = MapEdge & { lengthMmOverride?: number };

export function getEdgeLengthMm(edge: MapEdge, nodeMap: Map<string, MapNode>): number {
  const ov = (edge as MapEdgeWithOverride).lengthMmOverride;
  if (typeof ov === 'number') return ov;
  const a = nodeMap.get(edge.a);
  const b = nodeMap.get(edge.b);
  if (!a || !b) return 0;
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function turnAngleBetween(a: MapNode, b: MapNode, c: MapNode): number {
  const v1x = b.x - a.x;
  const v1y = b.y - a.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 < 1e-6 || m2 < 1e-6) return 0;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function classifyTurnAction(a: MapNode | undefined, b: MapNode, c: MapNode): RouteAction {
  if (!a) return 'straight';
  const ang = turnAngleBetween(a, b, c);
  if (ang <= 30) return 'straight';
  const v1x = b.x - a.x;
  const v1y = b.y - a.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  // Note: map y points down, so cross > 0 is clockwise (right turn), cross < 0 is left turn
  const cross = v1x * v2y - v1y * v2x;
  return cross >= 0 ? 'turn_right' : 'turn_left';
}

interface HeapItem {
  f: number;
  g: number;
  node: string;
  prev: string | null;
}

class MinHeap {
  private data: HeapItem[] = [];
  get size(): number {
    return this.data.length;
  }
  push(item: HeapItem): void {
    this.data.push(item);
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.data[p].f <= this.data[i].f) break;
      [this.data[p], this.data[i]] = [this.data[i], this.data[p]];
      i = p;
    }
  }
  pop(): HeapItem | undefined {
    const n = this.data.length;
    if (n === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (n > 1) {
      this.data[0] = last;
      let i = 0;
      while (true) {
        let best = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < n - 1 && this.data[l].f < this.data[best].f) best = l;
        if (r < n - 1 && this.data[r].f < this.data[best].f) best = r;
        if (best === i) break;
        [this.data[i], this.data[best]] = [this.data[best], this.data[i]];
        i = best;
      }
    }
    return top;
  }
}

interface AdjEntry {
  to: string;
  edge?: MapEdge;
  elevator?: ElevatorDef;
}

interface CameMeta {
  prevKey: string | null;
  edgeId?: string;
  elevId?: string;
  durationS: number;
  penaltyS: number;
  breakdown?: RouteLeg['costBreakdown'];
}

export function findPath(
  map: MapData,
  startId: string,
  goalId: string,
  opts: PathfindOptions
): PathfindResult {
  const { params } = opts;
  const algorithm = opts.algorithm ?? 'astar';
  const useComfortCost = opts.useComfortCost ?? true;
  const startTimeS = opts.startTimeS ?? 0;

  const nodeMap = new Map<string, MapNode>();
  const floorZMap = new Map<string, number>();
  for (const f of map.floors) floorZMap.set(f.id, f.z);
  for (const n of map.nodes) nodeMap.set(n.id, n);

  const startNode = nodeMap.get(startId);
  const goalNode = nodeMap.get(goalId);
  if (!startNode || !goalNode) {
    return {
      found: false,
      nodePath: [],
      edgeIds: [],
      totalCost: Infinity,
      totalEtaS: Infinity,
      totalPenaltyS: 0,
      resourceIntervals: [],
      poppedCount: 0,
      legs: [],
    };
  }
  if (startId === goalId) {
    return {
      found: true,
      nodePath: [startId],
      edgeIds: [],
      totalCost: 0,
      totalEtaS: 0,
      totalPenaltyS: 0,
      resourceIntervals: [],
      poppedCount: 1,
      legs: [],
    };
  }

  const adj = new Map<string, AdjEntry[]>();
  for (const n of map.nodes) adj.set(n.id, []);

  for (const e of map.edges) {
    if (e.closed || opts.blockedEdges?.has(e.id)) continue;
    if (opts.loaded && (e.slopeDeg > params.maxLoadedSlopeDeg || e.emptyOnly)) continue;
    adj.get(e.a)?.push({ to: e.b, edge: e });
    if (!e.oneWay) {
      adj.get(e.b)?.push({ to: e.a, edge: e });
    }
  }

  for (const elev of map.elevators) {
    if (opts.forcedElevatorId && elev.id !== opts.forcedElevatorId) continue;
    if (opts.excludedElevatorIds?.has(elev.id)) continue;
    if (opts.isolation && !elev.isolationCapable) continue;
    for (const f1 of elev.floors) {
      const l1 = elev.lobbies[f1];
      if (!l1) continue;
      for (const f2 of elev.floors) {
        if (f1 === f2) continue;
        const l2 = elev.lobbies[f2];
        if (!l2) continue;
        adj.get(l1)?.push({ to: l2, elevator: elev });
      }
    }
  }

  // TD 7.2: Same-floor allows admissible Euclidean A*; cross-floor uses Dijkstra (h=0)
  const crossFloor = startNode.floor !== goalNode.floor;
  const heuristic = (nid: string): number => {
    if (algorithm === 'dijkstra' || crossFloor) return 0;
    const n = nodeMap.get(nid)!;
    const dx = (goalNode.x - n.x) / 1000;
    const dy = (goalNode.y - n.y) / 1000;
    const vmax = opts.loaded ? params.speedLoaded : params.speedEmpty;
    return Math.hypot(dx, dy) / vmax;
  };

  const stateKey = (n: string, p: string | null) => `${n}::${p ?? ''}`;
  const best = new Map<string, number>();
  const came = new Map<string, CameMeta>();
  const heap = new MinHeap();

  const startKey = stateKey(startId, null);
  best.set(startKey, 0);
  came.set(startKey, { prevKey: null, durationS: 0, penaltyS: 0 });
  heap.push({ f: heuristic(startId), g: 0, node: startId, prev: null });

  let poppedCount = 0;
  let goalKey: string | null = null;
  let goalG = Infinity;

  while (heap.size > 0) {
    const cur = heap.pop()!;
    const curKey = stateKey(cur.node, cur.prev);
    if (cur.g > (best.get(curKey) ?? Infinity) + 1e-9) continue;
    poppedCount++;

    if (cur.node === goalId) {
      goalKey = curKey;
      goalG = cur.g;
      break;
    }

    const curNode = nodeMap.get(cur.node)!;
    const prevNode = cur.prev ? nodeMap.get(cur.prev) : undefined;

    for (const next of adj.get(cur.node) ?? []) {
      const nextNode = nodeMap.get(next.to)!;
      let durationS = 0;
      let penaltyS = 0;
      let breakdown: RouteLeg['costBreakdown'] = {
        baseTimeS: 0,
        crowdPenaltyS: 0,
        turnPenaltyS: 0,
        comfortPenaltyS: 0,
        elevatorWaitS: 0,
      };

      if (next.edge) {
        const e = next.edge;
        const lenM = getEdgeLengthMm(e, nodeMap) / 1000;
        const baseSpeed = opts.loaded
          ? Math.min(params.speedLoaded, e.speedLimit, e.singleLane ? params.speedSingleLaneLoaded : params.speedLoaded)
          : Math.min(params.speedEmpty, e.speedLimit);
        const rho = opts.ignoreCrowd ? 0 : (e.cameraZone ? (opts.crowdRhoByZone?.[e.cameraZone] ?? 0) : 0);
        const effRho = Math.min(1, rho + (e.wetFloor ? 0.35 : 0));

        // P2 / R3: Congestion applied ONCE inside physical durationS via v(rho) = v / (1 + alpha * rho)
        const vSafe = Math.max(0.1, baseSpeed);
        const vEff = vSafe / (1 + params.alpha * effRho);
        durationS = lenM / vEff;
        const baseTimeS = lenM / vSafe;
        const crowdPenaltyS = durationS - baseTimeS;

        let turnPenaltyS = 0;
        if (!opts.ignoreTurns && prevNode && !next.elevator) {
          const ang = turnAngleBetween(prevNode, curNode, nextNode);
          if (ang > params.turnAngleDeg) {
            turnPenaltyS = params.beta;
          }
        }

        let comfortPenaltyS = 0;
        if (!opts.ignoreComfort) {
          const rawComfort =
            e.threshold * params.thresholdPenaltyS +
            e.slopeDeg * params.slopePenaltyPerDegS +
            e.comfort * params.comfortWeightS;
          comfortPenaltyS = rawComfort * (opts.loaded ? params.loadedComfortMultiplier : 1);
        }

        penaltyS = turnPenaltyS + comfortPenaltyS;
        breakdown = { baseTimeS, crowdPenaltyS, turnPenaltyS, comfortPenaltyS, elevatorWaitS: 0 };
      } else if (next.elevator) {
        const elev = next.elevator;
        const z1 = floorZMap.get(curNode.floor) ?? 1;
        const z2 = floorZMap.get(nextNode.floor) ?? 1;
        const rideS = Math.abs(z2 - z1) * elev.rideTimePerFloor + 2 * elev.doorTime + params.bedBoardTimeS;
        const waitMin = opts.elevatorWaitMinByIdAndFloor?.[elev.id]?.[curNode.floor] ?? 0.75;
        const waitS = waitMin * 60;
        durationS = rideS + waitS;
        penaltyS = 0;
        breakdown = {
          baseTimeS: rideS,
          crowdPenaltyS: 0,
          turnPenaltyS: 0,
          comfortPenaltyS: 0,
          elevatorWaitS: waitS,
        };
      }

      const stepCost = durationS + (useComfortCost ? penaltyS : 0);
      const ng = cur.g + stepCost;
      const nextKey = stateKey(next.to, cur.node);
      if (ng < (best.get(nextKey) ?? Infinity) - 1e-9) {
        best.set(nextKey, ng);
        came.set(nextKey, {
          prevKey: curKey,
          edgeId: next.edge?.id,
          elevId: next.elevator?.id,
          durationS,
          penaltyS,
          breakdown,
        });
        heap.push({ f: ng + heuristic(next.to), g: ng, node: next.to, prev: cur.node });
      }
    }
  }

  if (!goalKey) {
    return {
      found: false,
      nodePath: [],
      edgeIds: [],
      totalCost: Infinity,
      totalEtaS: Infinity,
      totalPenaltyS: 0,
      resourceIntervals: [],
      poppedCount,
      legs: [],
    };
  }

  const keys: string[] = [];
  let k: string | null = goalKey;
  while (k !== null) {
    keys.push(k);
    k = came.get(k)?.prevKey ?? null;
  }
  keys.reverse();

  const nodePath = keys.map((sk) => sk.split('::')[0]);
  const edgeIds: (string | undefined)[] = [];
  const legs: RouteLeg[] = [];
  const allIntervals: ResourceInterval[] = [];
  let cumEtaS = 0;
  let totalPenaltyS = 0;
  let tCursor = startTimeS;
  let chosenElevatorId: string | undefined;

  for (let i = 0; i < nodePath.length - 1; i++) {
    const fromId = nodePath[i];
    const toId = nodePath[i + 1];
    const meta = came.get(keys[i + 1])!;
    edgeIds.push(meta.edgeId);
    const b = meta.breakdown!;
    const durationS = meta.durationS;
    const penaltyS = meta.penaltyS;
    const legIntervals: ResourceInterval[] = [];

    if (meta.elevId) {
      // P3 / R3: Split elevator leg into wait_zone [t, t+waitS] and elevator_car [t+waitS, t+waitS+rideS]
      const fromFloor = nodeMap.get(fromId)?.floor ?? '';
      const waitS = b.elevatorWaitS;
      const rideS = b.baseTimeS;
      if (waitS > 0) {
        legIntervals.push({
          resource: `${meta.elevId}:wait:${fromFloor}`,
          kind: 'wait_zone',
          startS: round3(tCursor),
          endS: round3(tCursor + waitS),
        });
      }
      legIntervals.push({
        resource: `${meta.elevId}:car`,
        kind: 'elevator_car',
        startS: round3(tCursor + waitS),
        endS: round3(tCursor + waitS + rideS),
      });
    } else {
      legIntervals.push({
        resource: fromId,
        kind: 'node',
        startS: round3(tCursor),
        endS: round3(tCursor + durationS),
      });
      if (meta.edgeId) {
        legIntervals.push({
          resource: meta.edgeId,
          kind: 'edge',
          startS: round3(tCursor),
          endS: round3(tCursor + durationS),
        });
      }
    }

    tCursor += durationS;
    cumEtaS += durationS;
    totalPenaltyS += penaltyS;
    allIntervals.push(...legIntervals);

    let actionAtEnd: RouteAction = 'stop';
    if (meta.elevId) {
      chosenElevatorId = meta.elevId;
      actionAtEnd = 'exit_elevator';
    } else if (i + 2 < nodePath.length) {
      const nextMeta = came.get(keys[i + 2])!;
      if (nextMeta.elevId) {
        actionAtEnd = `elevator_${nextMeta.elevId}`;
      } else {
        actionAtEnd = classifyTurnAction(
          nodeMap.get(fromId),
          nodeMap.get(toId)!,
          nodeMap.get(nodePath[i + 2])!
        );
      }
    }

    legs.push({
      from: fromId,
      to: toId,
      edgeId: meta.edgeId,
      elevatorId: meta.elevId,
      actionAtEnd,
      etaS: Math.round(cumEtaS * 10) / 10,
      durationS: round3(durationS),
      penaltyS: round3(penaltyS),
      resourceIntervals: legIntervals,
      costBreakdown: b,
    });
  }

  return {
    found: true,
    nodePath,
    edgeIds,
    totalCost: round3(goalG),
    totalEtaS: round3(cumEtaS),
    totalPenaltyS: round3(totalPenaltyS),
    resourceIntervals: allIntervals,
    poppedCount,
    legs,
    chosenElevatorId,
  };
}

/**
 * Evaluates a fixed node sequence under the given options so totalEtaS and resourceIntervals
 * can be compared independently of useComfortCost (U6).
 */
export function evaluateFixedPath(
  map: MapData,
  nodePath: string[],
  opts: PathfindOptions
): { totalCost: number; totalEtaS: number; totalPenaltyS: number; resourceIntervals: ResourceInterval[] } {
  const { params } = opts;
  const useComfortCost = opts.useComfortCost ?? true;
  const nodeMap = new Map<string, MapNode>();
  const floorZMap = new Map<string, number>();
  for (const n of map.nodes) nodeMap.set(n.id, n);
  for (const f of map.floors) floorZMap.set(f.id, f.z);

  let tCursor = opts.startTimeS ?? 0;
  let totalEtaS = 0;
  let totalPenaltyS = 0;
  const resourceIntervals: ResourceInterval[] = [];

  for (let i = 0; i < nodePath.length - 1; i++) {
    const fromId = nodePath[i];
    const toId = nodePath[i + 1];
    const fromN = nodeMap.get(fromId)!;
    const toN = nodeMap.get(toId)!;
    const prevN = i > 0 ? nodeMap.get(nodePath[i - 1]) : undefined;
    const edge = map.edges.find(
      (e) => !e.closed && !opts.blockedEdges?.has(e.id) && ((e.a === fromId && e.b === toId) || (!e.oneWay && e.a === toId && e.b === fromId))
    );
    if (edge) {
      const lenM = getEdgeLengthMm(edge, nodeMap) / 1000;
      const baseSpeed = opts.loaded
        ? Math.min(params.speedLoaded, edge.speedLimit, edge.singleLane ? params.speedSingleLaneLoaded : params.speedLoaded)
        : Math.min(params.speedEmpty, edge.speedLimit);
      const rho = opts.ignoreCrowd ? 0 : (edge.cameraZone ? (opts.crowdRhoByZone?.[edge.cameraZone] ?? 0) : 0);
      const effRho = Math.min(1, rho + (edge.wetFloor ? 0.35 : 0));
      const vEff = Math.max(0.1, baseSpeed) / (1 + params.alpha * effRho);
      const dur = lenM / vEff;

      let turnPen = 0;
      if (!opts.ignoreTurns && prevN) {
        if (turnAngleBetween(prevN, fromN, toN) > params.turnAngleDeg) turnPen = params.beta;
      }
      let comfPen = 0;
      if (!opts.ignoreComfort) {
        comfPen =
          (edge.threshold * params.thresholdPenaltyS +
            edge.slopeDeg * params.slopePenaltyPerDegS +
            edge.comfort * params.comfortWeightS) *
          (opts.loaded ? params.loadedComfortMultiplier : 1);
      }

      resourceIntervals.push(
        { resource: fromId, kind: 'node', startS: round3(tCursor), endS: round3(tCursor + dur) },
        { resource: edge.id, kind: 'edge', startS: round3(tCursor), endS: round3(tCursor + dur) }
      );
      tCursor += dur;
      totalEtaS += dur;
      totalPenaltyS += turnPen + comfPen;
    } else if (fromN.elevatorId && toN.elevatorId && fromN.elevatorId === toN.elevatorId) {
      const elev = map.elevators.find((el) => el.id === fromN.elevatorId)!;
      const z1 = floorZMap.get(fromN.floor) ?? 1;
      const z2 = floorZMap.get(toN.floor) ?? 1;
      const rideS = Math.abs(z2 - z1) * elev.rideTimePerFloor + 2 * elev.doorTime + params.bedBoardTimeS;
      const waitMin = opts.elevatorWaitMinByIdAndFloor?.[elev.id]?.[fromN.floor] ?? 0.75;
      const waitS = waitMin * 60;
      if (waitS > 0) {
        resourceIntervals.push({
          resource: `${elev.id}:wait:${fromN.floor}`,
          kind: 'wait_zone',
          startS: round3(tCursor),
          endS: round3(tCursor + waitS),
        });
      }
      resourceIntervals.push({
        resource: `${elev.id}:car`,
        kind: 'elevator_car',
        startS: round3(tCursor + waitS),
        endS: round3(tCursor + waitS + rideS),
      });
      tCursor += waitS + rideS;
      totalEtaS += waitS + rideS;
    }
  }

  return {
    totalCost: round3(totalEtaS + (useComfortCost ? totalPenaltyS : 0)),
    totalEtaS: round3(totalEtaS),
    totalPenaltyS: round3(totalPenaltyS),
    resourceIntervals,
  };
}

export function buildRouteWithAlternatives(
  map: MapData,
  routeId: string,
  taskId: string,
  robotId: string,
  startId: string,
  goalId: string,
  opts: PathfindOptions
): { primary: PathfindResult; route?: Route } {
  const primary = findPath(map, startId, goalId, opts);
  if (!primary.found) return { primary };

  const alternatives: { via: string; etaS: number }[] = [];
  const startNode = map.nodes.find((n) => n.id === startId);
  const goalNode = map.nodes.find((n) => n.id === goalId);
  if (startNode && goalNode && startNode.floor !== goalNode.floor && primary.chosenElevatorId) {
    for (const elev of map.elevators) {
      if (elev.id === primary.chosenElevatorId) continue;
      if (opts.excludedElevatorIds?.has(elev.id)) continue;
      if (opts.isolation && !elev.isolationCapable) continue;
      const alt = findPath(map, startId, goalId, { ...opts, forcedElevatorId: elev.id });
      if (alt.found) {
        alternatives.push({
          via: elev.name ?? elev.id,
          etaS: Math.round(alt.totalEtaS),
        });
      }
    }
    alternatives.sort((a, b) => a.etaS - b.etaS);
  }

  let explain = `Route via ${primary.nodePath.length - 1} segments, ETA ${Math.round(primary.totalEtaS)}s`;
  let explainKey = 'route.explain.direct';
  let explainParams: Record<string, string | number> = {
    segments: primary.nodePath.length - 1,
    eta: Math.round(primary.totalEtaS),
  };

  if (primary.chosenElevatorId && alternatives.length > 0) {
    const bestAlt = alternatives[0];
    const savedMin = Math.max(0, Math.round((bestAlt.etaS - primary.totalEtaS) / 60));
    explain = `Selected ${primary.chosenElevatorId} (est. ~${savedMin} min shorter vs ${bestAlt.via})`;
    explainKey = 'route.explain.elevatorSaved';
    explainParams = {
      chosen: primary.chosenElevatorId,
      alt: bestAlt.via,
      savedMin,
    };
  }

  return {
    primary,
    route: {
      routeId,
      taskId,
      robot: robotId,
      legs: primary.legs,
      totalEtaS: Math.round(primary.totalEtaS * 10) / 10,
      totalPenaltyS: Math.round(primary.totalPenaltyS * 10) / 10,
      resourceIntervals: primary.resourceIntervals,
      explain,
      explainKey,
      explainParams,
      alternatives,
    },
  };
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}
