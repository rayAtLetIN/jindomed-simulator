import { describe, expect, it } from 'vitest';
import { validateMap } from '../graph/validator';
import type { MapData } from '../types';
import hospitalGraph from '../../data/hospital/graph.json';

describe('T16 - Map Pre-publish Validation', () => {
  it('flags a stop node placed directly on a main thoroughfare (degree > 1) and a one-way dead end', () => {
    const badMap: MapData = {
      version: 'test-bad',
      floors: [{ id: 'F1', name: '1F', z: 1, image: '', mmPerPx: 100, offset: [0, 0], rotationDeg: 0, heightMm: 6000 }],
      nodes: [
        { id: 'J1', floor: 'F1', x: 0, y: 0, type: 'junction' },
        { id: 'B1', floor: 'F1', x: 5000, y: 0, type: 'bed', ward: '1A', beds: ['1A-01'] }, // on thoroughfare!
        { id: 'J2', floor: 'F1', x: 10000, y: 0, type: 'junction' },
        { id: 'DEAD', floor: 'F1', x: 15000, y: 0, type: 'junction' }, // one-way dead end!
        { id: 'C1', floor: 'F1', x: 0, y: 3000, type: 'charge' },
      ],
      edges: [
        { id: 'E1', a: 'J1', b: 'B1', width: 2800, oneWay: false, singleLane: false, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
        { id: 'E2', a: 'B1', b: 'J2', width: 2800, oneWay: false, singleLane: false, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
        { id: 'E3', a: 'J1', b: 'C1', width: 2800, oneWay: false, singleLane: false, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
        { id: 'E4', a: 'J2', b: 'DEAD', width: 2800, oneWay: true, singleLane: false, speedLimit: 1.0, slopeDeg: 0, threshold: 0, comfort: 0 },
      ],
      elevators: [],
      cameraZones: [],
    };

    const issues = validateMap(badMap);
    const rules = new Set(issues.map((i) => i.rule));
    expect(rules.has('R4_SPUR_STOP')).toBe(true);
    expect(rules.has('R2_STRONGLY_CONNECTED')).toBe(true);
  });

  it('passes all 6 validation rules on the production 4-floor hospital graph.json', () => {
    const issues = validateMap(hospitalGraph as unknown as MapData);
    expect(issues).toEqual([]);
  });
});
