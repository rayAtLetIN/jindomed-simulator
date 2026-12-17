import { generateExogenousStream, type ExogenousStream } from '../engine/exogenous';
import { DEFAULT_PARAMS, getDefaultSwitches } from '../engine/params';
import { SimulationEngine } from '../engine/sim';
import type { KpiMetrics, MapData, Params, ScenarioDef, SimGroup, SimSwitches, Task } from '../engine/types';

export interface BatchRequest {
  scenario: ScenarioDef;
  map: MapData;
  params?: Params;
  seedCount: number;
  baseSeed: number;
  switchesOverride?: Partial<SimSwitches>;
  runS3Grid?: boolean;
}

export interface BatchSeedResult {
  seed: number;
  resultsByGroup: Record<SimGroup, KpiMetrics>;
  smart: KpiMetrics;
  baseline: KpiMetrics;
  tasksByGroup: Record<SimGroup, Task[]>;
  grid2x2?: Record<string, KpiMetrics>;
}

export interface BatchResponse {
  results: BatchSeedResult[];
}

function runHeadless(
  scenario: ScenarioDef,
  map: MapData,
  params: Params,
  seed: number,
  group: SimGroup,
  exogenous: ExogenousStream,
  switchesPatch?: Partial<SimSwitches>
): { kpi: KpiMetrics; tasks: Task[] } {
  const sim = new SimulationEngine();
  sim.loadScenario({ ...structuredClone(scenario), seed }, map, params, group, undefined, exogenous);
  if (switchesPatch) sim.setSwitches(switchesPatch);

  const taskEvents = scenario.events.filter((e) => e.type === 'task');
  const lastTaskT = taskEvents.length > 0 ? Math.max(...taskEvents.map((e) => e.t)) : 0;
  const expectedTasks = taskEvents.length;
  const maxHorizonS = Math.ceil(lastTaskT + params.trackCapMin * 60);

  for (let t = 0; t < maxHorizonS; t++) {
    sim.step(1.0);
    if (t > lastTaskT + 10) {
      const snap = sim.snapshot();
      if (snap.kpi.activeTasks === 0 && snap.kpi.completedTasks >= expectedTasks) {
        return { kpi: snap.kpi, tasks: snap.tasks };
      }
    }
  }
  const finalSnap = sim.snapshot();
  return { kpi: finalSnap.kpi, tasks: finalSnap.tasks };
}

self.onmessage = (ev: MessageEvent<BatchRequest>) => {
  const { scenario, map, params = DEFAULT_PARAMS, seedCount, baseSeed, switchesOverride, runS3Grid } = ev.data;
  const groups: SimGroup[] = ['legacy', 'fair_reactive', 'fair_forecast', 'smart'];
  const taskEvents = scenario.events.filter((e) => e.type === 'task');
  const lastTaskT = taskEvents.length > 0 ? Math.max(...taskEvents.map((e) => e.t)) : 0;
  const horizonS = Math.ceil(lastTaskT + params.trackCapMin * 60);

  const results: BatchSeedResult[] = [];
  for (let i = 0; i < seedCount; i++) {
    const seed = baseSeed + i;
    const exogenous = generateExogenousStream(scenario, map, params, seed, horizonS);
    const resultsByGroup = {} as Record<SimGroup, KpiMetrics>;
    const tasksByGroup = {} as Record<SimGroup, Task[]>;

    for (const grp of groups) {
      const patch = grp === 'smart' && switchesOverride ? switchesOverride : undefined;
      const res = runHeadless(scenario, map, params, seed, grp, exogenous, patch);
      resultsByGroup[grp] = res.kpi;
      tasksByGroup[grp] = res.tasks;
    }

    let grid2x2: Record<string, KpiMetrics> | undefined;
    if (runS3Grid) {
      const baseSmart = getDefaultSwitches('smart');
      const combos: [string, boolean, boolean][] = [
        ['off_off', false, false],
        ['reassign_only', true, false],
        ['preempt_only', false, true],
        ['both_on', true, true],
      ];
      grid2x2 = {};
      for (const [key, allowReassign, useP0Preemption] of combos) {
        grid2x2[key] = runHeadless(scenario, map, params, seed, 'smart', exogenous, {
          ...baseSmart,
          allowReassign,
          useP0Preemption,
        }).kpi;
      }
    }

    const seedRes: BatchSeedResult = {
      seed,
      resultsByGroup,
      smart: resultsByGroup.smart,
      baseline: resultsByGroup.fair_reactive,
      tasksByGroup,
      grid2x2,
    };
    results.push(seedRes);
    (self as unknown as { postMessage: (m: unknown) => void }).postMessage({
      progress: (i + 1) / seedCount,
      partial: seedRes,
    });
  }
  (self as unknown as { postMessage: (m: unknown) => void }).postMessage({ done: true, results });
};
