import { SimulationEngine } from '../engine/sim';
import { DEFAULT_PARAMS } from '../engine/params';
import type { KpiMetrics, MapData, Params, ScenarioDef } from '../engine/types';

export interface BatchRequest {
  scenario: ScenarioDef;
  map: MapData;
  params?: Params;
  seedCount: number;
  baseSeed: number;
}

export interface BatchSeedResult {
  seed: number;
  smart: KpiMetrics;
  baseline: KpiMetrics;
}

export interface BatchResponse {
  results: BatchSeedResult[];
}

function runHeadless(scenario: ScenarioDef, map: MapData, params: Params, seed: number, mode: 'smart' | 'baseline'): KpiMetrics {
  const sim = new SimulationEngine();
  sim.loadScenario({ ...structuredClone(scenario), seed }, map, params, mode);
  const lastEv = Math.max(0, ...scenario.events.map((e) => e.t));
  const expectedTasks = scenario.events.filter((e) => e.type === 'task').length;

  for (let t = 0; t < 3600; t++) {
    sim.step(1.0);
    if (t > lastEv + 10) {
      const snap = sim.snapshot();
      if (snap.kpi.activeTasks === 0 && snap.kpi.completedTasks >= expectedTasks) {
        return snap.kpi;
      }
    }
  }
  return sim.snapshot().kpi;
}

self.onmessage = (ev: MessageEvent<BatchRequest>) => {
  const { scenario, map, params = DEFAULT_PARAMS, seedCount, baseSeed } = ev.data;
  const results: BatchSeedResult[] = [];
  for (let i = 0; i < seedCount; i++) {
    const seed = baseSeed + i;
    const smart = runHeadless(scenario, map, params, seed, 'smart');
    const baseline = runHeadless(scenario, map, params, seed, 'baseline');
    results.push({ seed, smart, baseline });
    (self as unknown as { postMessage: (m: unknown) => void }).postMessage({
      progress: (i + 1) / seedCount,
      partial: { seed, smart, baseline },
    });
  }
  (self as unknown as { postMessage: (m: unknown) => void }).postMessage({ done: true, results });
};
