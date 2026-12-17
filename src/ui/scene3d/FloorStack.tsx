import React, { useMemo } from 'react';
import * as THREE from 'three';
import { Html, useTexture } from '@react-three/drei';
import type { FloorDef, MapData, MapEdge, MapNode } from '../../engine/types';
import type { FloorMode, SceneStyle } from '../../store/simStore';
import { floorYMeters } from './coords';

interface FloorPlaneProps {
  floor: FloorDef;
  floors: FloorDef[];
  edges: MapEdge[];
  nodeMap: Map<string, MapNode>;
  opacity: number;
  visible: boolean;
  sceneStyle: SceneStyle;
  showNodes: boolean;
  floorSpacingScale: number;
  onSelectFloor: () => void;
}

const FloorPlane: React.FC<FloorPlaneProps> = ({
  floor,
  floors,
  edges,
  nodeMap,
  opacity,
  visible,
  sceneStyle,
  showNodes,
  floorSpacingScale,
  onSelectFloor,
}) => {
  const tex = useTexture(`./${floor.image}`);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const imgW = floor.imageWidthPx ?? 1200;
  const imgH = floor.imageHeightPx ?? 800;
  const widthM = (imgW * floor.mmPerPx) / 1000;
  const heightM = (imgH * floor.mmPerPx) / 1000;
  const cx = (floor.offset[0] + (imgW * floor.mmPerPx) / 2) / 1000;
  const cz = (floor.offset[1] + (imgH * floor.mmPerPx) / 2) / 1000;
  const yM = floorYMeters(floor.id, floors, floorSpacingScale);

  // Auto-generate low translucent corridor guide walls along floor edges in Architectural 3D mode
  const wallSegments = useMemo(() => {
    if (sceneStyle !== 'architectural') return [];
    const segs: { key: string; pos: [number, number, number]; len: number; rotY: number }[] = [];
    for (const e of edges) {
      const a = nodeMap.get(e.a);
      const b = nodeMap.get(e.b);
      if (!a || !b || a.floor !== floor.id || b.floor !== floor.id) continue;
      if (a.type !== 'junction' && a.type !== 'bay' && b.type !== 'junction' && b.type !== 'bay') continue;
      const dx = (b.x - a.x) / 1000;
      const dz = (b.y - a.y) / 1000;
      const len = Math.hypot(dx, dz);
      if (len < 1.5) continue;
      const angle = Math.atan2(dz, dx);
      const halfW = (e.width / 1000) * 0.55;
      const nx = -Math.sin(angle) * halfW;
      const nz = Math.cos(angle) * halfW;
      const mx = (a.x + b.x) / 2000;
      const mz = (a.y + b.y) / 2000;
      segs.push({ key: `${e.id}-L`, pos: [mx + nx, yM + 0.35, mz + nz], len, rotY: -angle });
      segs.push({ key: `${e.id}-R`, pos: [mx - nx, yM + 0.35, mz - nz], len, rotY: -angle });
    }
    return segs;
  }, [sceneStyle, edges, nodeMap, floor.id, yM]);

  const floorNodes = useMemo(() => {
    if (!showNodes) return [];
    const out: MapNode[] = [];
    for (const n of nodeMap.values()) {
      if (n.floor === floor.id) out.push(n);
    }
    return out;
  }, [showNodes, nodeMap, floor.id]);

  if (!visible) return null;

  return (
    <group>
      {/* Subtle architectural floor slab rim */}
      {sceneStyle === 'architectural' && (
        <mesh position={[cx, yM - 0.14, cz]} receiveShadow>
          <boxGeometry args={[widthM * 0.84, 0.22, heightM * 0.88]} />
          <meshStandardMaterial
            color="#1e293b"
            transparent
            opacity={opacity * 0.32}
            roughness={0.8}
            metalness={0.1}
          />
        </mesh>
      )}

      {/* Preprocessed transparent-cutout floor plan plane */}
      <mesh
        position={[cx, yM, cz]}
        rotation={[-Math.PI / 2, 0, (-floor.rotationDeg * Math.PI) / 180]}
        receiveShadow
        onDoubleClick={(ev) => {
          ev.stopPropagation();
          onSelectFloor();
        }}
      >
        <planeGeometry args={[widthM, heightM]} />
        <meshStandardMaterial
          map={tex}
          transparent
          opacity={opacity}
          alphaTest={0.05}
          roughness={0.85}
          metalness={0.05}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Translucent corridor walls */}
      {wallSegments.map((w) => (
        <mesh key={w.key} position={w.pos} rotation={[0, w.rotY, 0]}>
          <boxGeometry args={[w.len, 0.7, 0.12]} />
          <meshStandardMaterial
            color="#60a5fa"
            transparent
            opacity={opacity * 0.14}
            roughness={0.3}
          />
        </mesh>
      ))}

      {/* Road network edges & nodes overlay */}
      {showNodes &&
        edges.map((e) => {
          const a = nodeMap.get(e.a);
          const b = nodeMap.get(e.b);
          if (!a || !b || a.floor !== floor.id || b.floor !== floor.id) return null;
          const dx = (b.x - a.x) / 1000;
          const dz = (b.y - a.y) / 1000;
          const len = Math.hypot(dx, dz);
          const ang = Math.atan2(dz, dx);
          return (
            <mesh
              key={e.id}
              position={[(a.x + b.x) / 2000, yM + 0.05, (a.y + b.y) / 2000]}
              rotation={[0, -ang, 0]}
            >
              <boxGeometry args={[len, 0.03, e.singleLane ? 0.28 : 0.42]} />
              <meshBasicMaterial
                color={e.closed ? '#ef4444' : e.singleLane ? '#f59e0b' : '#38bdf8'}
                transparent
                opacity={opacity * (e.closed ? 0.85 : 0.35)}
              />
            </mesh>
          );
        })}

      {floorNodes.map((n) => {
        const col =
          n.type === 'bed'
            ? '#34d399'
            : n.type === 'dept'
              ? '#a78bfa'
              : n.type === 'lift_lobby'
                ? '#38bdf8'
                : n.type === 'bay'
                  ? '#fbbf24'
                  : n.type === 'charge'
                    ? '#22d3ee'
                    : n.type === 'standby'
                      ? '#94a3b8'
                      : '#64748b';
        return (
          <mesh key={n.id} position={[n.x / 1000, yM + 0.09, n.y / 1000]}>
            <cylinderGeometry args={[0.35, 0.35, 0.08, 10]} />
            <meshBasicMaterial color={col} transparent opacity={opacity * 0.78} />
          </mesh>
        );
      })}

      {/* Floor Label Badge on left edge */}
      <Html position={[cx - widthM * 0.43, yM + 0.6, cz - heightM * 0.35]} distanceFactor={95} zIndexRange={[10, 0]}>
        <button
          onClick={onSelectFloor}
          className="px-2 py-0.5 rounded-md bg-slate-900/90 border border-sky-400/50 text-sky-200 text-[11px] font-bold shadow whitespace-nowrap hover:bg-sky-900/90"
        >
          {floor.id}
        </button>
      </Html>
    </group>
  );
};

interface FloorStackProps {
  map: MapData;
  floorMode: FloorMode;
  focusedFloor: string;
  sceneStyle: SceneStyle;
  showNodes: boolean;
  floorSpacingScale: number;
  isDarkScene?: boolean;
  onSelectFloor: (floorId: string) => void;
}

export const FloorStack: React.FC<FloorStackProps> = ({
  map,
  floorMode,
  focusedFloor,
  sceneStyle,
  showNodes,
  floorSpacingScale,
  isDarkScene = false,
  onSelectFloor,
}) => {
  const nodeMap = useMemo(() => {
    const m = new Map<string, MapNode>();
    for (const n of map.nodes) m.set(n.id, n);
    return m;
  }, [map.nodes]);

  const focusedZ = map.floors.find((f) => f.id === focusedFloor)?.z ?? 1;

  return (
    <group>
      {map.floors.map((floor) => {
        let visible = true;
        let opacity = 1.0;
        if (floorMode === 'single') {
          opacity = floor.id === focusedFloor ? 1.0 : 0.14;
        } else if (floorMode === 'cutaway') {
          visible = floor.z <= focusedZ;
          opacity = floor.z === focusedZ ? 1.0 : 0.65;
        }
        return (
          <FloorPlane
            key={floor.id}
            floor={floor}
            floors={map.floors}
            edges={map.edges}
            nodeMap={nodeMap}
            opacity={opacity}
            visible={visible}
            sceneStyle={sceneStyle}
            showNodes={showNodes}
            floorSpacingScale={floorSpacingScale}
            onSelectFloor={() => onSelectFloor(floor.id)}
          />
        );
      })}
      {/* Ground reference grid below 1F */}
      <gridHelper
        args={[240, 24, isDarkScene ? '#1e3a6e' : '#bfd0e6', isDarkScene ? '#0d1b38' : '#d5e2f2']}
        position={[88, floorYMeters('F1', map.floors, floorSpacingScale) - 0.35, 58]}
      />
    </group>
  );
};
