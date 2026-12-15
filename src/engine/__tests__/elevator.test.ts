import { describe, expect, it } from 'vitest';
import { predictElevatorWaitMin } from '../elevator/elevatorManager';
import { DEFAULT_PARAMS } from '../params';

describe('T10 - Elevator Wait Prediction Model (Handbook 5.4, Tech Doc 9.4)', () => {
  it('computes 7.35 min for Elevator A (4 beds, 6 people) vs 0.95 min + 1 min walk for Elevator B', () => {
    const waitA = predictElevatorWaitMin(4, 6, 1, 1.5, DEFAULT_PARAMS.lambdaMinPerPerson);
    const waitB = predictElevatorWaitMin(0, 2, 1, 1.5, DEFAULT_PARAMS.lambdaMinPerPerson);

    expect(waitA).toBeCloseTo(7.35, 4);
    expect(waitB).toBeCloseTo(0.95, 4);
    expect(waitB + 1.0).toBeCloseTo(1.95, 4);
    expect(waitB + 1.0).toBeLessThan(waitA);
  });
});
