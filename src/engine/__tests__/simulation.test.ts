import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../sim';
import { DEFAULT_PARAMS } from '../params';
import type { MapData, ScenarioDef } from '../types';
import hospitalGraph from '../../data/hospital/graph.json';
import s1Json from '../../data/scenarios/S1.json';
import s2Json from '../../data/scenarios/S2.json';
import s3Json from '../../data/scenarios/S3.json';

function runToCompletion(scenario: ScenarioDef, seedOverride: number, mode: 'smart' | 'baseline', maxSimS = 3600) {
  const sim = new SimulationEngine();
  const sCopy: ScenarioDef = { ...structuredClone(scenario), seed: seedOverride };
  sim.loadScenario(sCopy, hospitalGraph as unknown as MapData, DEFAULT_PARAMS, mode);
  const lastEventT = Math.max(0, ...sCopy.events.map((e) => e.t));
  for (let t = 0; t < maxSimS; t++) {
    sim.step(1.0);
    const snap = sim.snapshot();
    if (snap.simTimeS > lastEventT + 5 && snap.kpi.activeTasks === 0 && snap.kpi.completedTasks >= sCopy.events.filter((e) => e.type === 'task').length) {
      return snap;
    }
  }
  return sim.snapshot();
}

describe('T14 & T15 - Multi-Seed Safety Invariants, Determinism & Scenario Criteria', () => {
  it('T14: runs S1 across 30 seeds with 0 collisions and all tasks DONE', () => {
    const s1 = s1Json as ScenarioDef;
    const expectedTasks = s1.events.filter((e) => e.type === 'task').length;

    for (let i = 0; i < 30; i++) {
      const snap = runToCompletion(s1, 1000 + i, 'smart', 3600);
      expect(snap.kpi.invariantViolationCount).toBe(0);
      expect(snap.kpi.completedTasks).toBe(expectedTasks);
      expect(snap.kpi.deadlockUnresolvedCount).toBe(0);
    }
  });

  it('T14b: runs S3 (P0 preemption) across 30 seeds with 0 collisions and all tasks DONE', () => {
    const s3 = s3Json as ScenarioDef;
    const expectedTasks = s3.events.filter((e) => e.type === 'task').length;

    for (let i = 0; i < 30; i++) {
      const snap = runToCompletion(s3, 2000 + i, 'smart', 3600);
      expect(snap.kpi.invariantViolationCount).toBe(0);
      expect(snap.kpi.completedTasks).toBe(expectedTasks);
      expect(snap.kpi.deadlockUnresolvedCount).toBe(0);
    }
  });

  it('T15: produces identical KPIs for two runs with the exact same seed', () => {
    const s1 = s1Json as ScenarioDef;
    const snap1 = runToCompletion(s1, 20261216, 'smart', 3600);
    const snap2 = runToCompletion(s1, 20261216, 'smart', 3600);
    expect(snap1.kpi).toEqual(snap2.kpi);
  });

  it('S2 Elevator Reroute: Smart Dispatch picks L2 (B) over congested L1 (A) and beats Baseline by > 3 min', () => {
    const s2 = s2Json as ScenarioDef;
    const smartSnap = runToCompletion(s2, s2.seed, 'smart', 3600);
    const baseSnap = runToCompletion(s2, s2.seed, 'baseline', 3600);

    expect(smartSnap.kpi.completedTasks).toBe(1);
    expect(baseSnap.kpi.completedTasks).toBe(1);
    const diffMin = baseSnap.kpi.avgCompletionMin - smartSnap.kpi.avgCompletionMin;
    expect(diffMin).toBeGreaterThan(3.0);
  });
});
