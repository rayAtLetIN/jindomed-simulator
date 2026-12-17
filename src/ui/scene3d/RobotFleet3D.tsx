import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import type { ElevatorCar, MapData, Priority, Robot, Task } from '../../engine/types';
import { tRobotState, type Lang } from '../../i18n';
import { floorYMeters } from './coords';

interface RobotFleet3DProps {
  robots: Robot[];
  tasks: Task[];
  elevators: ElevatorCar[];
  map: MapData;
  lang: Lang;
  floorSpacingScale: number;
  selectedRobotId?: string;
  onSelectRobot: (id: string) => void;
}

const PRIORITY_COLORS: Record<Priority, string> = {
  P0: '#ef4444', // Red
  P1: '#f97316', // Orange
  P2: '#3b82f6', // Blue
  P3: '#94a3b8', // Gray
  P4: '#64748b',
};

function getRobotStatusColor(robot: Robot): string {
  if (robot.state === 'ESTOP' || robot.state === 'OFFLINE' || robot.stuckSimulated) return '#ef4444'; // Red
  if (robot.waitingReason) return '#f59e0b'; // Amber wait
  if (robot.state === 'TRANSIT' || robot.state === 'DOCKING' || robot.state === 'READY' || robot.state === 'UNDOCKING') {
    return '#10b981'; // Green
  }
  if (robot.state === 'TO_PICKUP') return '#38bdf8'; // Blue
  if (robot.state === 'CHARGING') return '#06b6d4';
  if (robot.state === 'DISINFECTING') return '#ec4899';
  return '#94a3b8'; // Idle Gray
}

interface SingleRobotMeshProps {
  robot: Robot;
  task?: Task;
  lang: Lang;
  targetPos: [number, number, number];
  isSelected: boolean;
  onSelect: () => void;
}

/**
 * Procedural JindoBase v1 model (Tech Doc 2.3/2.4 & Spec Section 4):
 * - Contracted: 1,300 x 280 x 130 mm (800mm body + 500mm end module)
 * - Extended clamping: twin parallel square telescoping tubes extend up to ~1,700 mm
 * - Loaded transfer bed: 1,930 x 640 mm, deck height ~850 mm, 4 casters
 * Scaled visually 1.6x on horizontal footprint for crisp 4-floor architectural readability while keeping exact proportions.
 */
const SingleRobotMesh: React.FC<SingleRobotMeshProps> = ({
  robot,
  task,
  lang,
  targetPos,
  isSelected,
  onSelect,
}) => {
  const outerRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const statusColor = getRobotStatusColor(robot);
  const showBed =
    robot.state === 'DOCKING' ||
    robot.state === 'READY' ||
    robot.state === 'TRANSIT' ||
    robot.state === 'UNDOCKING';

  // Visual scale factor (1.6x physical mm -> crisp visibility across 120m hospital)
  const S = 1.6;
  const extOffset = (robot.extended ? 0.55 * (0.3 + 0.7 * robot.clampProgress) : 0) * S;
  const yawRad = (-robot.headingDeg * Math.PI) / 180;

  useFrame((_, delta) => {
    if (outerRef.current) {
      outerRef.current.position.x = THREE.MathUtils.lerp(outerRef.current.position.x, targetPos[0], Math.min(1, delta * 12));
      outerRef.current.position.y = THREE.MathUtils.lerp(outerRef.current.position.y, targetPos[1], Math.min(1, delta * 8));
      outerRef.current.position.z = THREE.MathUtils.lerp(outerRef.current.position.z, targetPos[2], Math.min(1, delta * 12));
    }
    if (bodyRef.current) {
      const curY = bodyRef.current.rotation.y;
      let diff = yawRad - curY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      bodyRef.current.rotation.y = curY + diff * Math.min(1, delta * 10);
    }
  });

  const bedColor = task ? PRIORITY_COLORS[task.priority] : '#94a3b8';
  const calloutColor = isSelected ? '#38bdf8' : statusColor;
  const anchorY = (showBed ? 1.1 : 0.36) * S;
  const anchorPt: [number, number, number] = [0, anchorY, 0];
  const elbowPt: [number, number, number] = [2.2, anchorY + 2.5, -1.8];
  const tipPt: [number, number, number] = [3.3, anchorY + 2.5, -2.7];

  return (
    <group ref={outerRef} position={targetPos}>
      {/* Yaw-rotating robot chassis + bed */}
      <group
        ref={bodyRef}
        rotation={[0, yawRad, 0]}
        onClick={(ev) => {
          ev.stopPropagation();
          onSelect();
        }}
      >
        {/* Always-visible Ground Status Ring for instant floor visibility */}
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.35, 1.65, 28]} />
          <meshBasicMaterial
            color={statusColor}
            transparent
            opacity={isSelected ? 0.95 : 0.6}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Selection Outer Halo */}
        {isSelected && (
          <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[1.85, 2.2, 32]} />
            <meshBasicMaterial color="#38bdf8" side={THREE.DoubleSide} />
          </mesh>
        )}

        {/* Main Chassis (800 x 280 x 130 mm) */}
        <mesh position={[-0.25 * S, 0.14 * S, 0]} castShadow>
          <boxGeometry args={[0.8 * S, 0.13 * S, 0.28 * S]} />
          <meshStandardMaterial color="#DCDFDE" roughness={0.4} metalness={0.25} />
        </mesh>
        {/* Medical-red kick strip (#D3262B) */}
        <mesh position={[-0.25 * S, 0.06 * S, 0]}>
          <boxGeometry args={[0.82 * S, 0.04 * S, 0.29 * S]} />
          <meshStandardMaterial color="#D3262B" />
        </mesh>

        {/* Twin Parallel Telescoping Square Arms (Tech Doc 2.4) */}
        {extOffset > 0.02 && (
          <>
            <mesh position={[0.2 * S + extOffset * 0.5, 0.15 * S, 0.09 * S]}>
              <boxGeometry args={[extOffset + 0.3 * S, 0.045 * S, 0.045 * S]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.2} />
            </mesh>
            <mesh position={[0.2 * S + extOffset * 0.5, 0.15 * S, -0.09 * S]}>
              <boxGeometry args={[extOffset + 0.3 * S, 0.045 * S, 0.045 * S]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.2} />
            </mesh>
          </>
        )}

        {/* End Module (500 x 280 x 130 mm) */}
        <mesh position={[0.4 * S + extOffset, 0.14 * S, 0]} castShadow>
          <boxGeometry args={[0.5 * S, 0.13 * S, 0.28 * S]} />
          <meshStandardMaterial color="#CBD5E1" roughness={0.4} metalness={0.25} />
        </mesh>
        {/* Front Directional Status LED Light Bar */}
        <mesh position={[0.66 * S + extOffset, 0.16 * S, 0]}>
          <boxGeometry args={[0.04 * S, 0.07 * S, 0.24 * S]} />
          <meshStandardMaterial color={statusColor} emissive={statusColor} emissiveIntensity={1.2} />
        </mesh>

        {/* Clamping Posts (when extended) */}
        {robot.extended && (
          <>
            <mesh position={[-0.6 * S, 0.27 * S, 0]}>
              <boxGeometry args={[0.06 * S, 0.22 * S, 0.22 * S]} />
              <meshStandardMaterial color={statusColor} />
            </mesh>
            <mesh position={[0.6 * S + extOffset, 0.27 * S, 0]}>
              <boxGeometry args={[0.06 * S, 0.22 * S, 0.22 * S]} />
              <meshStandardMaterial color={statusColor} />
            </mesh>
          </>
        )}

        {/* Transfer Stretcher Bed (1,930 x 640 mm, deck ~850 mm) */}
        {showBed && (
          <group position={[extOffset * 0.4, 0, 0]}>
            {/* Bed mattress & deck */}
            <mesh position={[0, 0.58 * S, 0]} castShadow>
              <boxGeometry args={[1.93 * S, 0.16 * S, 0.64 * S]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.6} />
            </mesh>
            {/* Priority Color Frame Strip */}
            <mesh position={[0, 0.48 * S, 0]}>
              <boxGeometry args={[1.95 * S, 0.06 * S, 0.66 * S]} />
              <meshStandardMaterial color={bedColor} emissive={bedColor} emissiveIntensity={0.35} />
            </mesh>
            {/* Side rails */}
            <mesh position={[0, 0.72 * S, 0.31 * S]}>
              <boxGeometry args={[1.4 * S, 0.12 * S, 0.03 * S]} />
              <meshStandardMaterial color="#cbd5e1" />
            </mesh>
            <mesh position={[0, 0.72 * S, -0.31 * S]}>
              <boxGeometry args={[1.4 * S, 0.12 * S, 0.03 * S]} />
              <meshStandardMaterial color="#cbd5e1" />
            </mesh>
            {/* 4 Casters */}
            {[
              [-0.78 * S, 0.09 * S, 0.26 * S],
              [-0.78 * S, 0.09 * S, -0.26 * S],
              [0.78 * S, 0.09 * S, 0.26 * S],
              [0.78 * S, 0.09 * S, -0.26 * S],
            ].map((p, idx) => (
              <mesh key={idx} position={p as [number, number, number]}>
                <cylinderGeometry args={[0.08 * S, 0.08 * S, 0.05 * S, 10]} />
                <meshStandardMaterial color="#334155" />
              </mesh>
            ))}
          </group>
        )}
      </group>

      {/* World-aligned Diagonal Leader Line + Anchor Pin + Offset Callout Tag */}
      <mesh position={anchorPt}>
        <sphereGeometry args={[0.24, 12, 12]} />
        <meshBasicMaterial color={calloutColor} />
      </mesh>
      <mesh position={tipPt}>
        <sphereGeometry args={[0.14, 10, 10]} />
        <meshBasicMaterial color={calloutColor} />
      </mesh>
      <Line
        points={[anchorPt, elbowPt, tipPt]}
        color={calloutColor}
        lineWidth={isSelected ? 2.5 : 1.7}
        transparent
        opacity={0.92}
      />
      <Html position={tipPt} distanceFactor={85} zIndexRange={[10, 0]}>
        <div
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          style={{
            transform: 'translate(6px, -50%)',
            borderLeftWidth: 3,
            borderLeftColor: statusColor,
          }}
          className={`cursor-pointer px-2 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap border shadow-md transition ${
            isSelected
              ? 'bg-sky-950/95 border-sky-400 text-white'
              : 'bg-slate-900/90 border-slate-600/80 text-slate-100 hover:border-sky-400'
          }`}
        >
          <span className="inline-block w-2 h-2 rounded-full mr-1" style={{ backgroundColor: statusColor }} />
          {robot.id}
          {task ? ` · ${task.priority} → ${task.destLabel.split(' ')[0]}` : ` · ${tRobotState(lang, robot.state)}`}
        </div>
      </Html>
    </group>
  );
};

export const RobotFleet3D: React.FC<RobotFleet3DProps> = ({
  robots,
  tasks,
  elevators,
  map,
  lang,
  floorSpacingScale,
  selectedRobotId,
  onSelectRobot,
}) => {
  const taskMap = useMemo(() => {
    const m = new Map<string, Task>();
    for (const t of tasks) m.set(t.taskId, t);
    return m;
  }, [tasks]);

  const elevMap = useMemo(() => {
    const m = new Map<string, ElevatorCar>();
    for (const e of elevators) m.set(e.id, e);
    return m;
  }, [elevators]);

  return (
    <group>
      {robots.map((r) => {
        let floorForY = r.floor;
        if (r.floor === 'IN_ELEVATOR' && r.elevatorId) {
          floorForY = elevMap.get(r.elevatorId)?.floor ?? 'F1';
        }
        const yM = floorYMeters(floorForY, map.floors, floorSpacingScale) + 0.06;
        const pos: [number, number, number] = [r.x / 1000, yM, r.y / 1000];
        const task = r.taskId ? taskMap.get(r.taskId) : undefined;
        return (
          <SingleRobotMesh
            key={r.id}
            robot={r}
            task={task}
            lang={lang}
            targetPos={pos}
            isSelected={r.id === selectedRobotId}
            onSelect={() => onSelectRobot(r.id)}
          />
        );
      })}
    </group>
  );
};
