import React, { useEffect, useMemo, useRef } from 'react';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { MapData, MapNode, Reservation, Robot } from '../../engine/types';
import type { LayerFlags } from '../../store/simStore';
import { floorYMeters } from './coords';

interface RouteAndOverlays3DProps {
  map: MapData;
  robots: Robot[];
  reservations: Reservation[];
  crowdPeopleByZone: Record<string, number>;
  crowdRhoByZone: Record<string, number>;
  selectedRobotId?: string;
  layers: LayerFlags;
  floorSpacingScale: number;
}

export const RouteAndOverlays3D: React.FC<RouteAndOverlays3DProps> = ({
  map,
  robots,
  reservations,
  crowdPeopleByZone,
  crowdRhoByZone,
  selectedRobotId,
  layers,
  floorSpacingScale,
}) => {
  const nodeMap = useMemo(() => {
    const m = new Map<string, MapNode>();
    for (const n of map.nodes) m.set(n.id, n);
    return m;
  }, [map.nodes]);

  const edgeByEndpoints = useMemo(() => {
    const m = new Map<string, (typeof map.edges)[0]>();
    for (const e of map.edges) {
      m.set(`${e.a}->${e.b}`, e);
      m.set(`${e.b}->${e.a}`, e);
    }
    return m;
  }, [map.edges]);

  // InstancedMesh for crowd people dots across all cameraZones (Spec Section 4 Performance)
  const crowdMeshRef = useRef<THREE.InstancedMesh>(null);
  const crowdDots = useMemo(() => {
    if (!layers.crowd) return [];
    const pts: [number, number, number][] = [];
    for (const z of map.cameraZones) {
      const count = Math.min(40, crowdPeopleByZone[z.id] ?? 0);
      if (count <= 0 || z.polygon.length === 0) continue;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [px, py] of z.polygon) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      const fy = floorYMeters(z.floor, map.floors, floorSpacingScale) + 0.35;
      for (let i = 0; i < count; i++) {
        // Deterministic golden-ratio scatter inside zone bounding box
        const fx = ((i * 0.61803398875) % 1);
        const fy2 = ((i * 0.38196601125 + 0.25) % 1);
        const xM = (minX + fx * (maxX - minX)) / 1000;
        const zM = (minY + fy2 * (maxY - minY)) / 1000;
        pts.push([xM, fy, zM]);
      }
    }
    return pts;
  }, [layers.crowd, map.cameraZones, map.floors, crowdPeopleByZone, floorSpacingScale]);

  useEffect(() => {
    const mesh = crowdMeshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < crowdDots.length; i++) {
      const [x, y, z] = crowdDots[i];
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.count = crowdDots.length;
    mesh.instanceMatrix.needsUpdate = true;
  }, [crowdDots]);

  // Selected robot's space-time reservations
  const selectedReservations = useMemo(() => {
    if (!layers.reservations || !selectedRobotId) return [];
    return reservations.filter((r) => r.robotId === selectedRobotId);
  }, [layers.reservations, reservations, selectedRobotId]);

  return (
    <group>
      {/* Remaining route lines per robot (50mm above floor) */}
      {layers.routes &&
        robots.map((r) => {
          if (!r.route || r.routeLegIndex >= r.route.legs.length) return null;
          const pts: [number, number, number][] = [];
          const curFloor = r.floor === 'IN_ELEVATOR' ? 'F1' : r.floor;
          pts.push([r.x / 1000, floorYMeters(curFloor, map.floors, floorSpacingScale) + 0.12, r.y / 1000]);
          for (let i = r.routeLegIndex; i < r.route.legs.length; i++) {
            const leg = r.route.legs[i];
            const toN = nodeMap.get(leg.to);
            if (toN) {
              pts.push([toN.x / 1000, floorYMeters(toN.floor, map.floors, floorSpacingScale) + 0.12, toN.y / 1000]);
            }
          }
          if (pts.length < 2) return null;
          const color =
            r.state === 'TRANSIT'
              ? '#10b981'
              : r.state === 'TO_PICKUP'
                ? '#38bdf8'
                : r.waitingReason
                  ? '#f59e0b'
                  : '#94a3b8';
          return (
            <Line
              key={`route-${r.id}`}
              points={pts}
              color={color}
              lineWidth={r.id === selectedRobotId ? 3.5 : 2}
              transparent
              opacity={r.id === selectedRobotId ? 0.95 : 0.65}
            />
          );
        })}

      {/* Space-Time Reservation Highlights for selected robot */}
      {selectedReservations.map((res, idx) => {
        const e = edgeByEndpoints.get(res.resource);
        if (!e) return null;
        const na = nodeMap.get(e.a);
        const nb = nodeMap.get(e.b);
        if (!na || !nb) return null;
        const dx = (nb.x - na.x) / 1000;
        const dz = (nb.y - na.y) / 1000;
        const len = Math.hypot(dx, dz);
        const ang = Math.atan2(dz, dx);
        const yM = floorYMeters(na.floor, map.floors, floorSpacingScale) + 0.16;
        return (
          <mesh
            key={`res-${idx}-${res.resource}`}
            position={[(na.x + nb.x) / 2000, yM, (na.y + nb.y) / 2000]}
            rotation={[0, -ang, 0]}
          >
            <boxGeometry args={[len, 0.08, 1.4]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.32} />
          </mesh>
        );
      })}

      {/* Congestion Heatmap along road segments */}
      {layers.heatmap &&
        map.edges.map((e) => {
          const rho = e.cameraZone ? (crowdRhoByZone[e.cameraZone] ?? 0) : 0;
          if (rho < 0.45 && !e.closed && !e.wetFloor) return null;
          const na = nodeMap.get(e.a);
          const nb = nodeMap.get(e.b);
          if (!na || !nb) return null;
          const dx = (nb.x - na.x) / 1000;
          const dz = (nb.y - na.y) / 1000;
          const len = Math.hypot(dx, dz);
          const ang = Math.atan2(dz, dx);
          const yM = floorYMeters(na.floor, map.floors, floorSpacingScale) + 0.04;
          const col = e.closed ? '#ef4444' : e.wetFloor ? '#06b6d4' : rho >= 0.75 ? '#ef4444' : '#f59e0b';
          return (
            <mesh key={`heat-${e.id}`} position={[(na.x + nb.x) / 2000, yM, (na.y + nb.y) / 2000]} rotation={[0, -ang, 0]}>
              <boxGeometry args={[len, 0.04, 1.2]} />
              <meshBasicMaterial color={col} transparent opacity={e.closed ? 0.75 : 0.25 + rho * 0.3} />
            </mesh>
          );
        })}

      {/* InstancedMesh Crowd Dots */}
      {layers.crowd && (
        <instancedMesh ref={crowdMeshRef} args={[undefined, undefined, 1500]} frustumCulled={false}>
          <sphereGeometry args={[0.28, 8, 8]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.4} />
        </instancedMesh>
      )}
    </group>
  );
};
