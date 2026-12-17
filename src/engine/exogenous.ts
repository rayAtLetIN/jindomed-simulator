import { SeededRNG } from './rng';
import type { MapData, Params, ScenarioDef, ScenarioEvent } from './types';

export interface ExogenousCrowdTick {
  t: number;
  rhoByZone: Record<string, number>;
  peopleByZone: Record<string, number>;
  lobbyArrivals: { elevatorId: string; floor: string; addedPeople: number }[];
}

export interface ExogenousStream {
  seed: number;
  scenarioId: string;
  horizonS: number;
  crowdTicks: ExogenousCrowdTick[];
  scenarioEvents: ScenarioEvent[];
}

function parseHourOfDay(startClock: string, simTimeS: number): number {
  const [hStr, mStr] = startClock.split(':');
  const baseSec = ((Number(hStr) || 8) * 60 + (Number(mStr) || 30)) * 60;
  return Math.floor(((baseSec + simTimeS) / 3600) % 24);
}

/**
 * B3 / Spec Section 4.3:
 * Pre-generates deterministic exogenous events (orders, crowd surges, elevator faults/queues,
 * obstacles, and background corridor density + elevator hall person arrivals) per (scenario, seed)
 * so all comparison groups (legacy, fair_reactive, fair_forecast, smart) and switch configs share
 * the exact same exogenous stream.
 */
export function generateExogenousStream(
  scenario: ScenarioDef,
  map: MapData,
  params: Params,
  seed: number,
  horizonS: number
): ExogenousStream {
  const rng = new SeededRNG(seed);
  const crowdTicks: ExogenousCrowdTick[] = [];
  const stepS = Math.max(1, params.crowdUpdateIntervalS);

  for (let t = 0; t <= horizonS; t += stepS) {
    const hourOfDay = parseHourOfDay(scenario.startClock, t);
    const isPeak =
      scenario.crowdProfile === 'morning_peak' ||
      scenario.crowdProfile === 'afternoon_peak' ||
      (!scenario.crowdProfile && ((hourOfDay >= 8 && hourOfDay < 10) || (hourOfDay >= 14 && hourOfDay < 16)));

    const rhoByZone: Record<string, number> = {};
    const peopleByZone: Record<string, number> = {};
    for (const z of map.cameraZones) {
      const base = isPeak ? rng.range(0.55, 0.78) : rng.range(0.2, 0.4);
      const fluct = rng.range(0.8, 1.2);
      const rho = Math.max(0, Math.min(1, base * fluct));
      rhoByZone[z.id] = Math.round(rho * 100) / 100;
      peopleByZone[z.id] = Math.round(z.capacityPeople * rho);
    }

    const lambdaPerInterval = isPeak ? 0.65 : 0.25;
    const lobbyArrivals: { elevatorId: string; floor: string; addedPeople: number }[] = [];
    for (const elev of map.elevators) {
      for (const floor of elev.floors) {
        const addedPeople = rng.poisson(lambdaPerInterval);
        if (addedPeople > 0) {
          lobbyArrivals.push({ elevatorId: elev.id, floor, addedPeople });
        }
      }
    }

    crowdTicks.push({ t, rhoByZone, peopleByZone, lobbyArrivals });
  }

  return {
    seed,
    scenarioId: scenario.id,
    horizonS,
    crowdTicks,
    scenarioEvents: [...scenario.events].sort((a, b) => a.t - b.t),
  };
}
