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

// Strict State Machine (Tech Doc 5.3)
export const ALLOWED_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  CREATED: ['VALIDATED', 'REJECTED'],
  VALIDATED: ['QUEUED'],
  QUEUED: ['ASSIGNED', 'CANCELLED'],
  ASSIGNED: ['TO_PICKUP', 'QUEUED', 'CANCELLED'],
  TO_PICKUP: ['DOCKING', 'QUEUED', 'CANCELLED'],
  DOCKING: ['READY', 'FAILED', 'CANCELLED'],
  READY: ['IN_TRANSIT', 'CANCELLED'],
  IN_TRANSIT: ['ARRIVED', 'PAUSED', 'FAILED', 'MANUAL'],
  PAUSED: ['IN_TRANSIT', 'MANUAL'],
  ARRIVED: ['UNDOCKING'],
  UNDOCKING: ['DONE'],
  DONE: [],
  MANUAL: ['DONE'],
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
]);

export function computeDynamicScore(
  priority: Priority,
  requestedAt: number,
  nowS: number,
  dueAt: number | undefined,
  params: Params
): number {
  const base = params.baseScores[priority];
  const waitMin = Math.max(0, (nowS - requestedAt) / 60);
  const agePart = params.kAgePerMin * waitMin;
  let duePart = 0;
  if (dueAt !== undefined && params.tReserveMin > 0) {
    const tToDueMin = (dueAt - nowS) / 60;
    const ratio = 1 - tToDueMin / params.tReserveMin;
    duePart = params.kDue * Math.max(0, ratio);
  }
  return base + agePart + duePart;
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

  constructor(map: MapData, params: Params, bus: EventBus) {
    this.params = params;
    this.bus = bus;
    for (const n of map.nodes) {
      this.nodeMap.set(n.id, n);
    }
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
      dueAt: input.dueAt,
      clinicalFlags: { ...input.clinicalFlags },
      escortArrived: !input.clinicalFlags.escort,
      brakeReleased: false,
      status: 'CREATED',
      createdBy: input.createdBy,
      timeline: [{ t: nowS, event: 'CREATED', detail: `${originLabel} -> ${destLabel} (${priority})` }],
      source: input.source ?? 'nurse',
      waitSegmentS: 0,
      waitElevatorS: 0,
      turnsWhileLoaded: 0,
      thresholdsWhileLoaded: 0,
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
    if (nextStatus === 'TO_PICKUP' && task.pickupStartedAt === undefined) {
      task.pickupStartedAt = nowS;
    } else if (nextStatus === 'IN_TRANSIT' && task.transitStartedAt === undefined) {
      task.transitStartedAt = nowS;
    } else if (nextStatus === 'ARRIVED') {
      task.arrivedAt = nowS;
    } else if (nextStatus === 'DONE' || nextStatus === 'MANUAL') {
      task.completedAt = nowS;
    }
    task.timeline.push({ t: nowS, event: nextStatus, detail });
    this.bus.emit('task/updated', { ...task });
  }

  recomputeScores(nowS: number): void {
    for (const task of this.tasks.values()) {
      if (task.status === 'QUEUED' || task.status === 'ASSIGNED' || task.status === 'TO_PICKUP') {
        const base = this.params.baseScores[task.priority];
        const waitMin = Math.max(0, (nowS - task.requestedAt) / 60);
        const age = this.params.kAgePerMin * waitMin;
        let due = 0;
        if (task.dueAt !== undefined && this.params.tReserveMin > 0) {
          const tToDueMin = (task.dueAt - nowS) / 60;
          due = this.params.kDue * Math.max(0, 1 - tToDueMin / this.params.tReserveMin);
        }
        const total = base + age + due;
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
