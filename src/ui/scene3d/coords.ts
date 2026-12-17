import type { FloorDef } from '../../engine/types';

export const HOSPITAL_CENTER: [number, number, number] = [88, 6, 56];

export function floorYMeters(floorId: string, floors: FloorDef[], spacingScale = 1): number {
  const f = floors.find((x) => x.id === floorId);
  if (!f) return 0;
  return (((f.z - 1) * f.heightMm) / 1000) * spacingScale;
}

export function worldMmTo3D(
  xMm: number,
  yMm: number,
  floorId: string,
  floors: FloorDef[],
  yOffsetM = 0,
  spacingScale = 1
): [number, number, number] {
  return [xMm / 1000, floorYMeters(floorId, floors, spacingScale) + yOffsetM, yMm / 1000];
}
