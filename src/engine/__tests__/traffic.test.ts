import { describe, expect, it } from 'vitest';
import { findWaitGraphCycle, selectDeadlockYielder } from '../traffic/trafficManager';
import type { Priority } from '../types';

describe('T12 - Wait-For Graph Cycle Detection & Deadlock Yielder (Handbook 8.3)', () => {
  it('finds cycle R1 -> R2 -> R3 -> R1, excludes R4, and selects lowest-priority retreatable robot', () => {
    const waitEdges = [
      { from: 'R1', to: 'R2', resource: 'E1' },
      { from: 'R2', to: 'R3', resource: 'E2' },
      { from: 'R3', to: 'R1', resource: 'E3' },
      { from: 'R4', to: 'R1', resource: 'E4' },
    ];

    const cycle = findWaitGraphCycle(waitEdges);
    expect(cycle).not.toBeNull();
    expect(cycle).toHaveLength(3);
    expect(cycle).toContain('R1');
    expect(cycle).toContain('R2');
    expect(cycle).toContain('R3');
    expect(cycle).not.toContain('R4');

    const priorities: Record<string, Priority> = {
      R1: 'P1',
      R2: 'P2',
      R3: 'P4',
      R4: 'P3',
    };
    const canRetreat: Record<string, boolean> = {
      R1: true,
      R2: true,
      R3: true,
      R4: true,
    };
    const yielder = selectDeadlockYielder(cycle!, priorities, canRetreat);
    expect(yielder).toBe('R3');

    // If R3 cannot retreat, should pick next lowest-priority retreatable in cycle (R2)
    const yielderFallback = selectDeadlockYielder(cycle!, priorities, { R1: true, R2: true, R3: false });
    expect(yielderFallback).toBe('R2');
  });
});
