import type { EventBus } from '../bus';
import type { ElevatorCar, ElevatorDef, MapData, Params, Priority } from '../types';

export function predictElevatorWaitMin(
  qBeds: number,
  qPeople: number,
  capacityBeds: number,
  cycleMin: number,
  lambdaMinPerPerson: number
): number {
  const k = Math.max(1, capacityBeds);
  return (Math.floor(qBeds / k) + 0.5) * cycleMin + lambdaMinPerPerson * qPeople;
}

export class ElevatorManager {
  private cars = new Map<string, ElevatorCar>();
  private defs = new Map<string, ElevatorDef>();
  private floorZ = new Map<string, number>();
  private params: Params;
  private bus: EventBus;
  private faultyElevators = new Set<string>();
  private actualWaitSamplesMin: number[] = [];
  private waitAbsErrorsMin: number[] = [];
  private robotWaitRecords = new Map<string, { arrivedAt: number; predictedMin: number }>();

  constructor(map: MapData, params: Params, bus: EventBus) {
    this.params = params;
    this.bus = bus;
    for (const f of map.floors) this.floorZ.set(f.id, f.z);
    for (const def of map.elevators) {
      this.defs.set(def.id, def);
      const hallQueue: ElevatorCar['hallQueue'] = {};
      const predictedWaitByFloorMin: Record<string, number> = {};
      for (const f of def.floors) {
        hallQueue[f] = { beds: [], people: 0 };
        predictedWaitByFloorMin[f] = predictElevatorWaitMin(
          0,
          0,
          def.capacityBeds,
          params.defaultCycleMin,
          params.lambdaMinPerPerson
        );
      }
      this.cars.set(def.id, {
        id: def.id,
        group: def.group,
        floor: def.floors[0] ?? 'F1',
        door: 'closed',
        motionState: 'IDLE',
        stateTimerS: 0,
        load: { robots: [], people: 0 },
        hallQueue,
        estimatedCycleMin: params.defaultCycleMin,
        predictedWaitByFloorMin,
        isolationCapable: def.isolationCapable,
      });
    }
  }

  updateParams(params: Params): void {
    this.params = params;
  }

  setFault(elevatorId: string, fault: boolean): void {
    if (fault) this.faultyElevators.add(elevatorId);
    else this.faultyElevators.delete(elevatorId);
  }

  isFaulty(elevatorId: string): boolean {
    return this.faultyElevators.has(elevatorId);
  }

  setHallPeople(elevatorId: string, floor: string, people: number): void {
    const car = this.cars.get(elevatorId);
    if (!car || !car.hallQueue[floor]) return;
    car.hallQueue[floor].people = Math.max(0, Math.round(people));
    this.updatePredictions(car);
  }

  injectQueue(elevatorId: string, floor: string, extraBeds: number, extraPeople: number): void {
    const car = this.cars.get(elevatorId);
    if (!car || !car.hallQueue[floor]) return;
    for (let i = 0; i < extraBeds; i++) {
      car.hallQueue[floor].beds.push({
        robotId: `SIM-BED-${i + 1}`,
        priority: 'P3',
        arrivedAt: 0,
      });
    }
    car.hallQueue[floor].people = Math.max(0, car.hallQueue[floor].people + extraPeople);
    this.updatePredictions(car);
  }

  enqueueRobot(elevatorId: string, floor: string, robotId: string, priority: Priority, nowS: number): number {
    const car = this.cars.get(elevatorId);
    if (!car || !car.hallQueue[floor]) return 1.0;
    const q = car.hallQueue[floor];
    if (!q.beds.some((b) => b.robotId === robotId)) {
      const entry = { robotId, priority, arrivedAt: nowS };
      if (priority === 'P0') {
        // P0 jumps to front of queue (Spec 6.7, 6.10)
        const nonP0Idx = q.beds.findIndex((b) => b.priority !== 'P0');
        if (nonP0Idx === -1) q.beds.push(entry);
        else q.beds.splice(nonP0Idx, 0, entry);
      } else {
        q.beds.push(entry);
      }
      const predMin = this.getPredictedWaitMin(elevatorId, floor);
      this.robotWaitRecords.set(`${elevatorId}:${robotId}`, { arrivedAt: nowS, predictedMin: predMin });
    }
    this.updatePredictions(car);
    return this.getPredictedWaitMin(elevatorId, floor);
  }

  dequeueRobot(elevatorId: string, floor: string, robotId: string): void {
    const car = this.cars.get(elevatorId);
    if (!car || !car.hallQueue[floor]) return;
    car.hallQueue[floor].beds = car.hallQueue[floor].beds.filter((b) => b.robotId !== robotId);
    this.updatePredictions(car);
  }

  getPredictedWaitMin(elevatorId: string, floor: string): number {
    const car = this.cars.get(elevatorId);
    if (!car) return 1.0;
    if (this.faultyElevators.has(elevatorId)) return 99;
    return car.predictedWaitByFloorMin[floor] ?? this.params.defaultCycleMin * 0.5;
  }

  getAllPredictedWaits(): Record<string, Record<string, number>> {
    const out: Record<string, Record<string, number>> = {};
    for (const car of this.cars.values()) {
      out[car.id] = { ...car.predictedWaitByFloorMin };
      if (this.faultyElevators.has(car.id)) {
        for (const f of Object.keys(out[car.id])) out[car.id][f] = 99;
      }
    }
    return out;
  }

  /**
   * Advances elevator car state machines by dtS (0.1s).
   * Returns list of robots ready to board at current floor or exit at target floor.
   */
  step(
    dtS: number,
    nowS: number,
    robotTargetFloors: Map<string, string>
  ): {
    readyToBoard: { elevatorId: string; floor: string; robotId: string }[];
    arrivedAtTarget: { elevatorId: string; floor: string; robotId: string }[];
  } {
    const readyToBoard: { elevatorId: string; floor: string; robotId: string }[] = [];
    const arrivedAtTarget: { elevatorId: string; floor: string; robotId: string }[] = [];

    for (const car of this.cars.values()) {
      const def = this.defs.get(car.id)!;
      if (this.faultyElevators.has(car.id)) {
        this.updatePredictions(car);
        continue;
      }

      if (car.motionState === 'IDLE') {
        // Check if current floor has waiting bed/people or any floor calls
        const curQ = car.hallQueue[car.floor];
        if (car.load.robots.length > 0) {
          const rid = car.load.robots[0];
          const tgt = robotTargetFloors.get(rid);
          if (tgt && tgt !== car.floor) {
            car.target = tgt;
            car.motionState = 'MOVING';
            car.stateTimerS = this.travelTime(def, car.floor, tgt);
            car.lastCycleStartT = car.lastCycleStartT ?? nowS;
          } else {
            car.motionState = 'DOOR_OPENING';
            car.stateTimerS = def.doorTime;
          }
        } else if (curQ && curQ.beds.length > 0) {
          car.motionState = 'DOOR_OPENING';
          car.stateTimerS = def.doorTime;
          car.lastCycleStartT = nowS;
        } else {
          // Pick nearest floor with waiting bed (P0 priority first); only serve crowd if no beds waiting anywhere
          const anyBedsWaiting = def.floors.some((f) => (car.hallQueue[f]?.beds.length ?? 0) > 0);
          let bestFloor: string | undefined;
          let bestScore = Infinity;
          for (const f of def.floors) {
            const q = car.hallQueue[f];
            if (!q) continue;
            if (anyBedsWaiting ? q.beds.length > 0 : q.people >= 3) {
              const hasP0 = q.beds.some((b) => b.priority === 'P0');
              const dist = Math.abs((this.floorZ.get(f) ?? 1) - (this.floorZ.get(car.floor) ?? 1));
              const score = (hasP0 ? -1000 : 0) + dist - q.beds.length * 10;
              if (score < bestScore) {
                bestScore = score;
                bestFloor = f;
              }
            }
          }
          if (bestFloor) {
            if (bestFloor === car.floor) {
              car.motionState = 'DOOR_OPENING';
              car.stateTimerS = def.doorTime;
              car.lastCycleStartT = nowS;
            } else {
              car.target = bestFloor;
              car.motionState = 'MOVING';
              car.stateTimerS = this.travelTime(def, car.floor, bestFloor);
              car.lastCycleStartT = nowS;
            }
          }
        }
      } else if (car.motionState === 'MOVING') {
        car.stateTimerS -= dtS;
        if (car.stateTimerS <= 0) {
          if (car.target) car.floor = car.target;
          car.target = undefined;
          car.motionState = 'DOOR_OPENING';
          car.stateTimerS = def.doorTime;
        }
      } else if (car.motionState === 'DOOR_OPENING') {
        car.stateTimerS -= dtS;
        if (car.stateTimerS <= 0) {
          car.door = 'open';
          car.motionState = 'BOARDING';
          // Unload arrived robot(s)
          for (const rid of [...car.load.robots]) {
            const tgt = robotTargetFloors.get(rid);
            if (!tgt || tgt === car.floor) {
              car.load.robots = car.load.robots.filter((id) => id !== rid);
              arrivedAtTarget.push({ elevatorId: car.id, floor: car.floor, robotId: rid });
              if (car.lastCycleStartT !== undefined) {
                const cycleMin = Math.max(0.5, (nowS - car.lastCycleStartT) / 60);
                car.estimatedCycleMin =
                  (1 - this.params.cycleSmoothAlpha) * car.estimatedCycleMin +
                  this.params.cycleSmoothAlpha * cycleMin;
                car.lastCycleStartT = undefined;
              }
            }
          }
          // Board waiting bed(s) up to capacityBeds
          const q = car.hallQueue[car.floor];
          let boardTime = car.target === car.floor ? 12 : 4;
          if (q && car.load.robots.length < def.capacityBeds && q.beds.length > 0) {
            const nextBed = q.beds.shift()!;
            if (nextBed.robotId.startsWith('SIM-BED-')) {
              // Simulated background bed takes a ride & consumes a full cycle (board + ride + unload)
              boardTime += this.params.bedBoardTimeS * 2;
              const otherFloors = def.floors.filter((f) => f !== car.floor);
              car.target = otherFloors[0] ?? car.floor;
            } else {
              car.load.robots.push(nextBed.robotId);
              readyToBoard.push({ elevatorId: car.id, floor: car.floor, robotId: nextBed.robotId });
              boardTime += this.params.bedBoardTimeS;
              const rec = this.robotWaitRecords.get(`${car.id}:${nextBed.robotId}`);
              if (rec) {
                const actualMin = Math.max(0, (nowS - rec.arrivedAt) / 60);
                this.actualWaitSamplesMin.push(actualMin);
                this.waitAbsErrorsMin.push(Math.abs(actualMin - rec.predictedMin));
                this.robotWaitRecords.delete(`${car.id}:${nextBed.robotId}`);
              }
            }
          }
          if (q && q.people > 0) {
            const takePeople = Math.min(q.people, 4);
            q.people -= takePeople;
            car.load.people = takePeople;
            boardTime += takePeople * (this.params.personBoardTimeS * 0.5);
          }
          car.stateTimerS = boardTime;
          this.bus.emit(`elevator/${car.id}/status`, { ...car });
        }
      } else if (car.motionState === 'BOARDING') {
        car.stateTimerS -= dtS;
        if (car.stateTimerS <= 0) {
          car.motionState = 'DOOR_CLOSING';
          car.stateTimerS = def.doorTime;
        }
      } else if (car.motionState === 'DOOR_CLOSING') {
        car.stateTimerS -= dtS;
        if (car.stateTimerS <= 0) {
          car.door = 'closed';
          car.load.people = 0;
          if (car.load.robots.length > 0) {
            const tgt = robotTargetFloors.get(car.load.robots[0]);
            if (tgt && tgt !== car.floor) {
              car.target = tgt;
              car.motionState = 'MOVING';
              car.stateTimerS = this.travelTime(def, car.floor, tgt);
            } else {
              car.motionState = 'IDLE';
            }
          } else if (car.target && car.target !== car.floor) {
            // Simulated bed trip
            car.motionState = 'MOVING';
            car.stateTimerS = this.travelTime(def, car.floor, car.target);
          } else {
            car.motionState = 'IDLE';
          }
        }
      }

      this.updatePredictions(car);
    }

    return { readyToBoard, arrivedAtTarget };
  }

  private travelTime(def: ElevatorDef, fromFloor: string, toFloor: string): number {
    const z1 = this.floorZ.get(fromFloor) ?? 1;
    const z2 = this.floorZ.get(toFloor) ?? 1;
    return Math.max(1, Math.abs(z2 - z1)) * def.rideTimePerFloor;
  }

  private updatePredictions(car: ElevatorCar): void {
    const def = this.defs.get(car.id)!;
    for (const f of def.floors) {
      const q = car.hallQueue[f];
      const qBeds = q ? q.beds.length : 0;
      const qPeople = q ? q.people : 0;
      car.predictedWaitByFloorMin[f] =
        Math.round(
          predictElevatorWaitMin(
            qBeds,
            qPeople,
            def.capacityBeds,
            car.estimatedCycleMin,
            this.params.lambdaMinPerPerson
          ) * 100
        ) / 100;
    }
  }

  getCars(): ElevatorCar[] {
    return Array.from(this.cars.values()).map((c) => ({
      ...c,
      load: { robots: [...c.load.robots], people: c.load.people },
      hallQueue: Object.fromEntries(
        Object.entries(c.hallQueue).map(([f, q]) => [
          f,
          { beds: q.beds.map((b) => ({ ...b })), people: q.people },
        ])
      ),
      predictedWaitByFloorMin: { ...c.predictedWaitByFloorMin },
    }));
  }

  getWaitStats(): { avgActualMin: number; maeMin: number } {
    const n = this.actualWaitSamplesMin.length;
    if (n === 0) return { avgActualMin: 0, maeMin: 0 };
    const sumActual = this.actualWaitSamplesMin.reduce((a, b) => a + b, 0);
    const sumErr = this.waitAbsErrorsMin.reduce((a, b) => a + b, 0);
    return {
      avgActualMin: Math.round((sumActual / n) * 100) / 100,
      maeMin: Math.round((sumErr / n) * 100) / 100,
    };
  }
}
