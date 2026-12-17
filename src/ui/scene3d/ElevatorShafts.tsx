import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { ElevatorCar, MapData } from '../../engine/types';
import { t, type Lang } from '../../i18n';
import { floorYMeters } from './coords';

interface ElevatorShaftsProps {
  map: MapData;
  elevators: ElevatorCar[];
  lang: Lang;
  floorSpacingScale: number;
}

interface ShaftItemProps {
  car: ElevatorCar;
  xM: number;
  zM: number;
  floors: MapData['floors'];
  lang: Lang;
  floorSpacingScale: number;
}

const SingleShaft: React.FC<ShaftItemProps> = ({ car, xM, zM, floors, lang, floorSpacingScale }) => {
  const carRef = useRef<THREE.Mesh>(null);
  const minY = floorYMeters(floors[0].id, floors, floorSpacingScale);
  const maxY = floorYMeters(floors[floors.length - 1].id, floors, floorSpacingScale) + 4;
  const shaftHeight = maxY - minY;
  const targetY = floorYMeters(car.floor, floors, floorSpacingScale) + 1.1;

  useFrame((_, delta) => {
    if (!carRef.current) return;
    carRef.current.position.y = THREE.MathUtils.lerp(
      carRef.current.position.y,
      targetY,
      Math.min(1, delta * 5)
    );
  });

  const isIso = car.isolationCapable;
  const carColor = car.door === 'open' ? '#34d399' : isIso ? '#f472b6' : '#38bdf8';

  return (
    <group>
      {/* Translucent vertical elevator shaft spanning all 4 floors */}
      <mesh position={[xM, minY + shaftHeight / 2, zM]}>
        <boxGeometry args={[2.8, shaftHeight, 2.8]} />
        <meshStandardMaterial
          color={isIso ? '#ec4899' : '#0ea5e9'}
          transparent
          opacity={0.14}
          roughness={0.2}
          depthWrite={false}
        />
      </mesh>
      {/* Shaft wireframe edges */}
      <mesh position={[xM, minY + shaftHeight / 2, zM]}>
        <boxGeometry args={[2.82, shaftHeight, 2.82]} />
        <meshBasicMaterial color={isIso ? '#f472b6' : '#38bdf8'} wireframe transparent opacity={0.3} />
      </mesh>

      {/* Moving elevator car */}
      <mesh ref={carRef} position={[xM, targetY, zM]}>
        <boxGeometry args={[2.3, 2.1, 2.3]} />
        <meshStandardMaterial
          color={carColor}
          emissive={carColor}
          emissiveIntensity={car.door === 'open' ? 0.65 : 0.25}
          transparent
          opacity={0.85}
        />
      </mesh>

      {/* Top Shaft Label */}
      <Html position={[xM, maxY + 1.2, zM]} distanceFactor={100} zIndexRange={[10, 0]}>
        <div className="px-2 py-0.5 rounded bg-slate-900/90 border border-sky-500/60 text-[10px] font-semibold text-white whitespace-nowrap shadow">
          {car.id} {isIso ? `(${t(lang, 'common.isoBadge')})` : ''} · {car.floor}{' '}
          {car.door === 'open' ? t(lang, 'elevator.doorOpenTag') : ''}
        </div>
      </Html>

      {/* Per-floor lobby queue indicators (only shown when beds are queued to prevent HUD clutter) */}
      {floors.map((f) => {
        const q = car.hallQueue[f.id];
        if (!q || q.beds.length === 0) return null;
        const fy = floorYMeters(f.id, floors, floorSpacingScale) + 2.2;
        return (
          <Html key={f.id} position={[xM + 2.4, fy, zM]} distanceFactor={90} zIndexRange={[10, 0]}>
            <div
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap border shadow ${
                q.beds.length >= 2
                  ? 'bg-red-950/90 border-red-400 text-red-100'
                  : 'bg-slate-900/90 border-sky-400 text-slate-100'
              }`}
            >
              🛏 {q.beds.length} · 👤 {q.people}
            </div>
          </Html>
        );
      })}
    </group>
  );
};

export const ElevatorShafts: React.FC<ElevatorShaftsProps> = ({ map, elevators, lang, floorSpacingScale }) => {
  const shaftCoords = useMemo(() => {
    const out: Record<string, { xM: number; zM: number }> = {};
    for (const def of map.elevators) {
      const lobbyId = Object.values(def.lobbies)[0];
      const node = map.nodes.find((n) => n.id === lobbyId);
      if (node) {
        out[def.id] = { xM: node.x / 1000, zM: node.y / 1000 };
      }
    }
    return out;
  }, [map]);

  return (
    <group>
      {elevators.map((car) => {
        const pos = shaftCoords[car.id];
        if (!pos) return null;
        return (
          <SingleShaft
            key={car.id}
            car={car}
            xM={pos.xM}
            zM={pos.zM}
            floors={map.floors}
            lang={lang}
            floorSpacingScale={floorSpacingScale}
          />
        );
      })}
    </group>
  );
};
