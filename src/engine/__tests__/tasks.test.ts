import { describe, expect, it } from 'vitest';
import { TaskManager, computeDynamicScore, ALLOWED_TRANSITIONS } from '../tasks/taskManager';
import { DEFAULT_PARAMS } from '../params';
import { EventBus } from '../bus';
import type { MapData, TaskStatus } from '../types';

const minimalMap: MapData = {
  version: 't',
  floors: [{ id: 'F1', name: '1F', z: 1, image: '', mmPerPx: 100, offset: [0, 0], rotationDeg: 0, heightMm: 6000 }],
  nodes: [
    { id: 'J1', floor: 'F1', x: 0, y: 0, type: 'junction' },
    { id: 'B1', floor: 'F1', x: 0, y: 2000, type: 'bed', ward: '1A', beds: ['1A-01', '1A-02'] },
    { id: 'D1', floor: 'F1', x: 5000, y: 2000, type: 'dept', dept: 'CT-1' },
  ],
  edges: [],
  elevators: [],
  cameraZones: [],
};

describe('T11 - Dynamic Score & Aging (Handbook 2.2)', () => {
  it('scores P3 waiting 25 min above new P2, and breaks 20-min ties by earlier arrival', () => {
    const p3Score25 = computeDynamicScore('P3', 0, 25 * 60, undefined, DEFAULT_PARAMS);
    const p2ScoreNew = computeDynamicScore('P2', 25 * 60, 25 * 60, undefined, DEFAULT_PARAMS);
    expect(p3Score25).toBe(225);
    expect(p2ScoreNew).toBe(200);
    expect(p3Score25).toBeGreaterThan(p2ScoreNew);

    const bus = new EventBus();
    const tm = new TaskManager(minimalMap, DEFAULT_PARAMS, bus);
    const tP3 = tm.submit(
      {
        type: 'transfer',
        originNode: 'B1',
        destNode: 'D1',
        bedId: '1A-01',
        priority: 'P3',
        clinicalFlags: { escort: false, oxygen: false, isolation: false, infusionPump: false },
        createdBy: 'N-01',
      },
      0
    );
    expect(tP3.ok).toBe(true);

    const tP2 = tm.submit(
      {
        type: 'exam',
        originNode: 'B1',
        destNode: 'D1',
        bedId: '1A-02',
        priority: 'P2',
        clinicalFlags: { escort: false, oxygen: false, isolation: false, infusionPump: false },
        createdBy: 'N-02',
      },
      20 * 60
    );
    expect(tP2.ok).toBe(true);

    const ordered = tm.getQueuedOrdered(20 * 60);
    expect(ordered[0].taskId).toBe(tP3.taskId); // 200 == 200 tie -> earlier seq (P3) first
    expect(ordered[0].dynamicScore).toBe(200);
    expect(ordered[1].dynamicScore).toBe(200);
  });
});

describe('T13 - Task State Machine & Validation (Tech Doc 5.3, 5.5)', () => {
  it('throws on all illegal transitions and completes full legal lifecycle CREATED -> DONE', () => {
    const bus = new EventBus();
    const tm = new TaskManager(minimalMap, DEFAULT_PARAMS, bus);
    const res = tm.submit(
      {
        type: 'exam',
        originNode: 'B1',
        destNode: 'D1',
        bedId: '1A-01',
        priority: 'P2',
        clinicalFlags: { escort: false, oxygen: false, isolation: false, infusionPump: false },
        createdBy: 'N-01',
      },
      0
    );
    expect(res.ok).toBe(true);
    const taskId = res.taskId!;

    // Duplicate bed must fail validation
    const dup = tm.submit(
      {
        type: 'exam',
        originNode: 'B1',
        destNode: 'D1',
        bedId: '1A-01',
        priority: 'P2',
        clinicalFlags: { escort: false, oxygen: false, isolation: false, infusionPump: false },
        createdBy: 'N-01',
      },
      1
    );
    expect(dup.ok).toBe(false);

    // Legal path: QUEUED -> ASSIGNED -> TO_PICKUP -> DOCKING -> READY -> IN_TRANSIT -> ARRIVED -> UNDOCKING -> DONE
    const legalPath: TaskStatus[] = ['ASSIGNED', 'TO_PICKUP', 'DOCKING', 'READY', 'IN_TRANSIT', 'ARRIVED', 'UNDOCKING', 'DONE'];
    for (const nextState of legalPath) {
      const curTask = tm.getTask(taskId)!;
      const allStatuses = Object.keys(ALLOWED_TRANSITIONS) as TaskStatus[];
      const allowed = new Set(ALLOWED_TRANSITIONS[curTask.status]);
      for (const candidate of allStatuses) {
        if (!allowed.has(candidate)) {
          expect(() => tm.transition(taskId, candidate, 10)).toThrow();
        }
      }
      tm.transition(taskId, nextState, 10);
      expect(tm.getTask(taskId)!.status).toBe(nextState);
    }
  });
});
