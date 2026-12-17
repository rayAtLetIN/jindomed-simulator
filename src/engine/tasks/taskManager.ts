import type { EventBus } from '../bus';
import type {
  Alert,
  MapData,
  MapNode,
  NewTaskInput,
  Params,
  Priority,
  Task,
  TaskStatus,
} from '../types';

// Strict State Machine (Tech Doc 5.3 & v1.1 R1)
export const ALLOWED_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  CREATED: ['VALIDATED', 'REJECTED'],
  VALIDATED: ['QUEUED'],
  QUEUED: ['ASSIGNED', 'CANCELLED'],
  ASSIGNED: ['TO_PICKUP', 'QUEUED', 'CANCEL_REQUESTED'],
  TO_PICKUP: ['DOCKING', 'QUEUED', 'CANCEL_REQUESTED'],
  DOCKING: ['READY', 'FAILED', 'CANCEL_REQUESTED'],
  READY: ['IN_TRANSIT', 'CANCEL_REQUESTED'],
  IN_TRANSIT: ['ARRIVED', 'PAUSED', 'FAILED', 'MANUAL'],
  PAUSED: ['IN_TRANSIT', 'MANUAL', 'FAILED'],
  ARRIVED: ['UNDOCKING'],
  UNDOCKING: ['DONE'],
  DONE: [],
  MANUAL: ['DONE'],
  CANCEL_REQUESTED: ['CANCELLED', 'FAILED'],
  CANCELLED: [],
  REJECTED: [],
  FAILED: [],
};

const ACTIVE_BED_STATUSES = new Set<TaskStatus>([
  'CREATED',
  'VALIDATED',
  'QUEUED',
  'ASSIGNED',
  'TO_PICKUP',
  'DOCKING',
  'READY',
  'IN_TRANSIT',
  'PAUSED',
  'ARRIVED',
  'UNDOCKING',
  'CANCEL_REQUESTED',
]);

export interface ScoreOptions {
  useAging?: boolean;
  useDueScore?: boolean;
}

export function computeDynamicScore(
  priority: Priority,
  createdAt: number,
  nowS: number,
  dueAt: number | undefined,
  params: Params,
  opts: ScoreOptions = {}
): number {
  const useAging = opts.useAging ?? true;
  const useDueScore = opts.useDueScore ?? true;
  const base = params.baseScores[priority];
  const waitMin = Math.max(0, (nowS - createdAt) / 60);
  const agePart = useAging ? params.kAgePerMin * waitMin : 0;
  let duePart = 0;
  if (useDueScore && dueAt !== undefined && params.tReserveMin > 0) {
    const tToDueMin = (dueAt - nowS) / 60;
    const ratio = 1 - tToDueMin / params.tReserveMin;
    duePart = params.kDue * Math.max(0, ratio);
  }
  const raw = base + agePart + duePart;
  // A5: Aging & due boost within P2-P4 must never cross into P1 (>= baseScores.P1) or P0
  if (priority === 'P2' || priority === 'P3' || priority === 'P4') {
    return Math.min(params.baseScores.P1 - 1, raw);
  }
  if (priority === 'P1') {
    return Math.min(params.baseScores.P0 - 1, raw);
  }
  return raw;
}

export function defaultPriorityForType(type: NewTaskInput['type']): Priority {
  switch (type) {
    case 'surgery':
      return 'P1';
    case 'exam':
      return 'P2';
    case 'transfer':
    case 'discharge':
      return 'P3';
    case 'empty_bed':
      return 'P4';
  }
}

export class TaskManager {
  private tasks = new Map<string, Task>();
  private seqCounter = 0;
  private idCounter = 0;
  private nodeMap = new Map<string, MapNode>();
  private params: Params;
  private bus: EventBus;
  private alertedTimeouts = new Set<string>();
  private scoreOpts: ScoreOptions = { useAging: true, useDueScore: true };

  constructor(map: MapData, params: Params, bus: EventBus) {
    this.params = params;
    this.bus = bus;
    for (const n of map.nodes) {
      this.nodeMap.set(n.id, n);
    }
  }

  setScoreOptions(opts: ScoreOptions): void {
    this.scoreOpts = { ...this.scoreOpts, ...opts };
  }

  updateParams(params: Params): void {
    this.params = params;
  }

  updateMap(map: MapData): void {
    this.nodeMap.clear();
    for (const n of map.nodes) this.nodeMap.set(n.id, n);
  }

  submit(input: NewTaskInput, nowS: number): { ok: boolean; taskId?: string; error?: string } {
    // Validation rules (Tech Doc 5.5, Spec 6.2)
    const origin = this.nodeMap.get(input.originNode);
    const dest = this.nodeMap.get(input.destNode);
    if (!origin || origin.closed) {
      return { ok: false, error: `Invalid or closed origin node: ${input.originNode}` };
    }
    if (!dest || dest.closed) {
      return { ok: false, error: `Invalid or closed destination node: ${input.destNode}` };
    }
    if (origin.id === dest.id) {
      return { ok: false, error: 'Origin and destination cannot be the same' };
    }
    // Check duplicate active task on same bed
    for (const t of this.tasks.values()) {
      if (t.bedId === input.bedId && ACTIVE_BED_STATUSES.has(t.status)) {
        return { ok: false, error: `Bed ${input.bedId} already has active task ${t.taskId}` };
      }
    }

    const priority = input.priority ?? defaultPriorityForType(input.type);
    const seq = ++this.seqCounter;
    const num = String(++this.idCounter).padStart(4, '0');
    const taskId = `T20261216-${num}`;
    const originLabel = origin.ward ? `${origin.ward} / ${input.bedId}` : (origin.label ?? origin.id);
    const destLabel = dest.dept ? `${dest.dept} (${dest.floor})` : (dest.label ?? dest.id);

    const task: Task = {
      taskId,
      seq,
      type: input.type,
      originNode: origin.id,
      originLabel,
      destNode: dest.id,
      destLabel,
      bedId: input.bedId,
      priority,
      requestedAt: nowS,
      createdAt: nowS,
      dueAt: input.dueAt,
      clinicalFlags: { ...input.clinicalFlags },
      escortArrived: !input.clinicalFlags.escort,
      brakeReleased: false,
      status: 'CREATED',
      createdBy: input.createdBy,
      timeline: [{ t: nowS, event: 'CREATED', detail: `${originLabel} -> ${destLabel} (${priority})` }],
      source: input.source ?? 'nurse',
      reassignedEvents: [],
      reassignCount: 0,
      waitSegmentS: 0,
      waitElevatorS: 0,
      turnsWhileLoaded: 0,
      thresholdsWhileLoaded: 0,
      bedHandedOver: false,
      areaCleared: false,
      autoConfirmAfterS: input.autoConfirmAfterS,
      escalateReason: input.escalateReason,
    };

    this.tasks.set(taskId, task);
    this.bus.emit('task/created', { ...task });

    // CREATED -> VALIDATED -> QUEUED
    this.transition(taskId, 'VALIDATED', nowS, 'Validated bed & destination rules');
    this.transition(taskId, 'QUEUED', nowS, 'Entered priority queue');
    this.recomputeScores(nowS);

    return { ok: true, taskId };
  }

  transition(taskId: string, nextStatus: TaskStatus, nowS: number, detail?: string): void {
    const task = this.tasks.get(taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    const allowed = ALLOWED_TRANSITIONS[task.status];
    if (!allowed.includes(nextStatus)) {
      throw new Error(`Illegal task transition for ${taskId}: ${task.status} -> ${nextStatus}`);
    }
    task.status = nextStatus;
    if (nextStatus === 'ASSIGNED') {
      if (task.firstAssignedAt === undefined) task.firstAssignedAt = nowS;
    } else if (nextStatus === 'TO_PICKUP') {
      if (task.pickupStartedAt === undefined) task.pickupStartedAt = nowS;
    } else if (nextStatus === 'DOCKING') {
      if (task.arrivedPickupAt === undefined) task.arrivedPickupAt = nowS;
    } else if (nextStatus === 'READY') {
      if (task.clampedAt === undefined) task.clampedAt = nowS;
    } else if (nextStatus === 'IN_TRANSIT') {
      if (task.transitStartedAt === undefined) task.transitStartedAt = nowS;
    } else if (nextStatus === 'ARRIVED') {
      task.arrivedAt = nowS;
      if (task.arrivedDestAt === undefined) task.arrivedDestAt = nowS;
    } else if (nextStatus === 'DONE') {
      task.completedAt = nowS;
      if (task.handoverAt === undefined) task.handoverAt = nowS;
      task.bedHandedOver = true;
      task.areaCleared = true;
    } else if (nextStatus === 'MANUAL') {
      task.completedAt = nowS;
      task.bedHandedOver = true;
      task.areaCleared = true;
    } else if (nextStatus === 'REJECTED') {
      task.areaCleared = true;
    } else if (nextStatus === 'FAILED') {
      // Unconfirmed FAILED retains road resource lock until areaCleared is explicitly confirmed (R1)
      task.areaCleared = false;
    } else if (nextStatus === 'CANCEL_REQUESTED') {
      task.areaCleared = false;
    }
    task.timeline.push({ t: nowS, event: nextStatus, detail });
    this.bus.emit('task/updated', { ...task });
  }

  /**
   * R1: Requests cancellation. QUEUED cancels immediately; assigned/docking/ready enters CANCEL_REQUESTED
   * holding road locks until confirmCancelAreaCleared() is called.
   */
  requestCancel(taskId: string, nowS: number, detail = 'Cancel requested'): TaskStatus {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error(`Task not found: ${taskId}`);
    if (task.status === 'QUEUED') {
      this.transition(taskId, 'CANCELLED', nowS, detail);
      task.areaCleared = true;
      return 'CANCELLED';
    }
    this.transition(taskId, 'CANCEL_REQUESTED', nowS, detail);
    task.areaCleared = false;
    return 'CANCEL_REQUESTED';
  }

  confirmCancelAreaCleared(taskId: string, nowS: number, detail = 'Robot released resources and confirmed area cleared'): void {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error(`Task not found: ${taskId}`);
    task.areaCleared = true;
    if (task.status === 'CANCEL_REQUESTED') {
      this.transition(taskId, 'CANCELLED', nowS, detail);
    } else {
      task.timeline.push({ t: nowS, event: 'AREA_CLEARED', detail });
      this.bus.emit('task/updated', { ...task });
    }
  }

  confirmFailureAreaCleared(taskId: string, nowS: number, detail = 'Failure site cleared and verified'): void {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error(`Task not found: ${taskId}`);
    task.areaCleared = true;
    task.timeline.push({ t: nowS, event: 'AREA_CLEARED', detail });
    this.bus.emit('task/updated', { ...task });
  }

  canReleaseRoadResources(taskId: string): boolean {
    const task = this.tasks.get(taskId);
    if (!task) return true;
    if (task.status === 'CANCEL_REQUESTED') return false;
    if (task.status === 'FAILED') return task.areaCleared;
    return true;
  }

  upgradeToP0(taskId: string, nowS: number, reason: string): void {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error(`Task not found: ${taskId}`);
    if (task.priority !== 'P0') {
      task.priority = 'P0';
      task.upgradedToP0At = nowS;
    }
    task.timeline.push({ t: nowS, event: 'PRIORITY_OVERRIDE', detail: `P0: ${reason}` });
    this.recomputeScores(nowS);
    this.bus.emit('task/updated', { ...task });
  }

  recomputeScores(nowS: number, opts?: ScoreOptions): void {
    const merged = { ...this.scoreOpts, ...opts };
    for (const task of this.tasks.values()) {
      if (task.status === 'QUEUED' || task.status === 'ASSIGNED' || task.status === 'TO_PICKUP') {
        const base = this.params.baseScores[task.priority];
        const waitMin = Math.max(0, (nowS - task.createdAt) / 60);
        const age = merged.useAging ? this.params.kAgePerMin * waitMin : 0;
        let due = 0;
        if (merged.useDueScore && task.dueAt !== undefined && this.params.tReserveMin > 0) {
          const tToDueMin = (task.dueAt - nowS) / 60;
          due = this.params.kDue * Math.max(0, 1 - tToDueMin / this.params.tReserveMin);
        }
        const total = computeDynamicScore(task.priority, task.createdAt, nowS, task.dueAt, this.params, merged);
        task.dynamicScore = Math.round(total * 100) / 100;
        task.scoreBreakdown = {
          base,
          age: Math.round(age * 100) / 100,
          due: Math.round(due * 100) / 100,
          total: task.dynamicScore,
        };
      }
    }
  }

  getQueuedOrdered(nowS: number): Task[] {
    this.recomputeScores(nowS);
    return Array.from(this.tasks.values())
      .filter((t) => t.status === 'QUEUED')
      .sort((a, b) => {
        const sa = a.dynamicScore ?? 0;
        const sb = b.dynamicScore ?? 0;
        if (Math.abs(sb - sa) > 1e-6) return sb - sa;
        return a.seq - b.seq; // tie-break: earlier arrival first
      });
  }

  checkTimeouts(nowS: number, emitAlert: (a: Omit<Alert, 'id'>) => void): void {
    for (const task of this.tasks.values()) {
      if (task.status === 'QUEUED') {
        const limitS = this.params.waitLimitsMin[task.priority] * 60;
        if (limitS > 0 && nowS - task.requestedAt > limitS) {
          const key = `Q_${task.taskId}`;
          if (!this.alertedTimeouts.has(key)) {
            this.alertedTimeouts.add(key);
            emitAlert({
              t: nowS,
              level: 'warn',
              code: 'QUEUE_TIMEOUT',
              taskId: task.taskId,
              text: `Task ${task.taskId} (${task.priority}) exceeded queue wait limit (${this.params.waitLimitsMin[task.priority]} min)`,
            });
          }
        }
      } else if (task.status === 'DOCKING' && (task.dockingProgressS ?? 0) > 180) {
        const key = `D_${task.taskId}`;
        if (!this.alertedTimeouts.has(key)) {
          this.alertedTimeouts.add(key);
          emitAlert({
            t: nowS,
            level: 'warn',
            code: 'STUCK',
            taskId: task.taskId,
            robotId: task.robotId,
            text: `Task ${task.taskId} docking exceeded 3 minutes`,
          });
        }
      } else if (
        task.status === 'IN_TRANSIT' &&
        task.transitStartedAt !== undefined &&
        task.predictedEtaS !== undefined &&
        nowS - task.transitStartedAt > task.predictedEtaS * 1.5 + 30
      ) {
        const key = `T_${task.taskId}`;
        if (!this.alertedTimeouts.has(key)) {
          this.alertedTimeouts.add(key);
          emitAlert({
            t: nowS,
            level: 'warn',
            code: 'STUCK',
            taskId: task.taskId,
            robotId: task.robotId,
            text: `Task ${task.taskId} transit exceeded 1.5x predicted ETA`,
          });
        }
      }
    }
  }

  getTask(taskId: string): Task | undefined {
    return this.tasks.get(taskId);
  }

  getAllTasks(): Task[] {
    return Array.from(this.tasks.values());
  }

  clear(): void {
    this.tasks.clear();
    this.seqCounter = 0;
    this.idCounter = 0;
    this.alertedTimeouts.clear();
  }
}
