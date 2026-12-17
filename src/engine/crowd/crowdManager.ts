import type { EventBus } from '../bus';
import type { ExogenousStream } from '../exogenous';
import type { SeededRNG } from '../rng';
import type { MapData, Params } from '../types';

export class CrowdManager {
  private map: MapData;
  private params: Params;
  private rng: SeededRNG;
  private bus: EventBus;
  private rhoByZone: Record<string, number> = {};
  private peopleByZone: Record<string, number> = {};
  private surges = new Map<string, { rho: number; untilT: number }>();
  private profileOverride?: 'morning_peak' | 'afternoon_peak' | 'off_peak';
  private lastUpdateT = -999;
  private exogenousStream?: ExogenousStream;
  private streamCursor = 0;

  constructor(map: MapData, params: Params, rng: SeededRNG, bus: EventBus) {
    this.map = map;
    this.params = params;
    this.rng = rng;
    this.bus = bus;
    for (const z of map.cameraZones) {
      this.rhoByZone[z.id] = 0.25;
      this.peopleByZone[z.id] = Math.round(z.capacityPeople * 0.25);
    }
  }

  setProfile(profile?: 'morning_peak' | 'afternoon_peak' | 'off_peak'): void {
    this.profileOverride = profile;
  }

  setExogenousStream(stream?: ExogenousStream): void {
    this.exogenousStream = stream;
    this.streamCursor = 0;
  }

  injectSurge(zoneId: string, rho: number, durationS: number, nowS: number): void {
    this.surges.set(zoneId, { rho: Math.max(0, Math.min(1, rho)), untilT: nowS + durationS });
    this.rhoByZone[zoneId] = Math.max(0, Math.min(1, rho));
    const zone = this.map.cameraZones.find((z) => z.id === zoneId);
    if (zone) {
      this.peopleByZone[zoneId] = Math.round(zone.capacityPeople * this.rhoByZone[zoneId]);
    }
  }

  step(
    nowS: number,
    hourOfDay: number,
    onElevatorLobbyArrivals: (elevatorId: string, floor: string, addedPeople: number) => void
  ): void {
    if (nowS - this.lastUpdateT < this.params.crowdUpdateIntervalS - 1e-6 && this.lastUpdateT >= 0) {
      return;
    }
    this.lastUpdateT = nowS;

    // Replay pre-generated exogenous tick if within stream coverage (B3)
    if (this.exogenousStream && this.streamCursor < this.exogenousStream.crowdTicks.length) {
      while (
        this.streamCursor + 1 < this.exogenousStream.crowdTicks.length &&
        this.exogenousStream.crowdTicks[this.streamCursor + 1].t <= nowS + 1e-6
      ) {
        this.streamCursor++;
      }
      const tick = this.exogenousStream.crowdTicks[this.streamCursor];
      if (tick && tick.t <= nowS + this.params.crowdUpdateIntervalS) {
        this.streamCursor++;
        for (const z of this.map.cameraZones) {
          const surge = this.surges.get(z.id);
          if (surge && nowS <= surge.untilT) {
            this.rhoByZone[z.id] = Math.round(surge.rho * 100) / 100;
            this.peopleByZone[z.id] = Math.round(z.capacityPeople * surge.rho);
          } else {
            if (surge) this.surges.delete(z.id);
            this.rhoByZone[z.id] = tick.rhoByZone[z.id] ?? 0.25;
            this.peopleByZone[z.id] = tick.peopleByZone[z.id] ?? Math.round(z.capacityPeople * 0.25);
          }
        }
        for (const arr of tick.lobbyArrivals) {
          onElevatorLobbyArrivals(arr.elevatorId, arr.floor, arr.addedPeople);
        }
        this.bus.emit('crowd/update', {
          t: nowS,
          rhoByZone: { ...this.rhoByZone },
          peopleByZone: { ...this.peopleByZone },
        });
        return;
      }
    }

    const isPeak =
      this.profileOverride === 'morning_peak' ||
      this.profileOverride === 'afternoon_peak' ||
      (!this.profileOverride && ((hourOfDay >= 8 && hourOfDay < 10) || (hourOfDay >= 14 && hourOfDay < 16)));

    for (const z of this.map.cameraZones) {
      const surge = this.surges.get(z.id);
      let rho: number;
      if (surge && nowS <= surge.untilT) {
        rho = surge.rho;
      } else {
        if (surge) this.surges.delete(z.id);
        const base = isPeak ? this.rng.range(0.55, 0.78) : this.rng.range(0.2, 0.4);
        const fluct = this.rng.range(0.8, 1.2);
        rho = Math.max(0, Math.min(1, base * fluct));
      }
      this.rhoByZone[z.id] = Math.round(rho * 100) / 100;
      this.peopleByZone[z.id] = Math.round(z.capacityPeople * rho);
    }

    // Poisson arrivals at elevator halls (Spec 6.8: peak 6-10 people/min -> 0.5-0.83 per 5s)
    const lambdaPerInterval = isPeak ? 0.65 : 0.25;
    for (const elev of this.map.elevators) {
      for (const floor of elev.floors) {
        const added = this.rng.poisson(lambdaPerInterval);
        if (added > 0) {
          onElevatorLobbyArrivals(elev.id, floor, added);
        }
      }
    }

    this.bus.emit('crowd/update', {
      t: nowS,
      rhoByZone: { ...this.rhoByZone },
      peopleByZone: { ...this.peopleByZone },
    });
  }

  getRhoByZone(): Record<string, number> {
    return { ...this.rhoByZone };
  }

  getPeopleByZone(): Record<string, number> {
    return { ...this.peopleByZone };
  }
}
