import React, { Suspense, useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import type { Snapshot } from '../../engine/types';
import {
  useSimStore,
  type CameraPreset,
  type FloorMode,
  type LayerFlags,
  type SceneStyle,
} from '../../store/simStore';
import { t } from '../../i18n';
import { HOSPITAL_CENTER, floorYMeters } from './coords';
import { FloorStack } from './FloorStack';
import { ElevatorShafts } from './ElevatorShafts';
import { RobotFleet3D } from './RobotFleet3D';
import { RouteAndOverlays3D } from './RouteAndOverlays3D';

interface CameraRigProps {
  preset: CameraPreset;
  seq: number;
  snapshot: Snapshot;
  selectedRobotId?: string;
  focusedFloor: string;
}

const CameraRig: React.FC<CameraRigProps> = ({ preset, seq, snapshot, selectedRobotId, focusedFloor }) => {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const animRef = useRef<{ active: boolean; pos: THREE.Vector3; target: THREE.Vector3 }>({
    active: false,
    pos: new THREE.Vector3(165, 92, 145),
    target: new THREE.Vector3(...HOSPITAL_CENTER),
  });

  useEffect(() => {
    const pos = new THREE.Vector3(165, 92, 145);
    const target = new THREE.Vector3(...HOSPITAL_CENTER);

    if (preset === 1 || preset === 6) {
      pos.set(162, 88, 142);
      target.set(...HOSPITAL_CENTER);
    } else if (preset === 2) {
      const fy = floorYMeters(focusedFloor, snapshot.map.floors);
      pos.set(HOSPITAL_CENTER[0], fy + 95, HOSPITAL_CENTER[2] + 0.5);
      target.set(HOSPITAL_CENTER[0], fy, HOSPITAL_CENTER[2]);
    } else if (preset === 3) {
      const r = snapshot.robots.find((x) => x.id === selectedRobotId) ?? snapshot.robots[0];
      if (r) {
        const fy = floorYMeters(r.floor === 'IN_ELEVATOR' ? 'F1' : r.floor, snapshot.map.floors);
        target.set(r.x / 1000, fy + 1.0, r.y / 1000);
        pos.set(r.x / 1000 + 22, fy + 18, r.y / 1000 + 22);
      }
    } else if (preset === 4) {
      pos.set(145, 28, 60);
      target.set(96, 10, 52);
    } else if (preset === 5) {
      const p0 = snapshot.tasks.find((tk) => tk.priority === 'P0' && tk.status !== 'DONE');
      const r = p0?.robotId ? snapshot.robots.find((x) => x.id === p0.robotId) : snapshot.robots[0];
      if (r) {
        const fy = floorYMeters(r.floor === 'IN_ELEVATOR' ? 'F1' : r.floor, snapshot.map.floors);
        target.set(r.x / 1000, fy + 1.0, r.y / 1000);
        pos.set(r.x / 1000 + 24, fy + 20, r.y / 1000 + 24);
      }
    }
    animRef.current = { active: true, pos, target };
  }, [preset, seq]);

  useFrame((_, delta) => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    if (animRef.current.active) {
      camera.position.lerp(animRef.current.pos, Math.min(1, delta * 5));
      ctrl.target.lerp(animRef.current.target, Math.min(1, delta * 5));
      if (camera.position.distanceTo(animRef.current.pos) < 0.3) {
        animRef.current.active = false;
      }
    }
    ctrl.update();
  });

  return <OrbitControls ref={controlsRef} makeDefault enableDamping dampingFactor={0.08} maxDistance={320} minDistance={8} />;
};

interface HospitalSceneProps {
  overrideSnapshot?: Snapshot;
  compact?: boolean;
  labelBadge?: string;
}

export const HospitalScene: React.FC<HospitalSceneProps> = ({ overrideSnapshot, compact, labelBadge }) => {
  const store = useSimStore();
  const snap = overrideSnapshot ?? store.snapshot;
  const lang = store.lang;

  // Keyboard shortcuts 1-6 for camera presets
  useEffect(() => {
    if (compact) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (['1', '2', '3', '4', '5', '6'].includes(e.key)) {
        store.triggerCameraPreset(Number(e.key) as CameraPreset);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [compact]);

  return (
    <div className="relative w-full h-full bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 overflow-hidden select-none">
      <Canvas
        shadows
        camera={{ position: [162, 88, 142], fov: 42, near: 0.5, far: 1000 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <ambientLight intensity={0.85} />
        <directionalLight position={[120, 140, 80]} intensity={1.1} castShadow />
        <directionalLight position={[20, 60, 120]} intensity={0.4} color="#93c5fd" />

        <Suspense fallback={null}>
          <FloorStack
            map={snap.map}
            floorMode={store.floorMode}
            focusedFloor={store.focusedFloor}
            sceneStyle={store.sceneStyle}
            showNodes={store.layers.nodes}
            onSelectFloor={(f) => {
              store.setFocusedFloor(f);
              if (store.floorMode === 'all') store.setFloorMode('single');
            }}
          />
          <ElevatorShafts map={snap.map} elevators={snap.elevators} />
          <RouteAndOverlays3D
            map={snap.map}
            robots={snap.robots}
            reservations={snap.reservations}
            crowdPeopleByZone={snap.crowdPeopleByZone}
            crowdRhoByZone={snap.crowdRhoByZone}
            selectedRobotId={store.selectedRobotId}
            layers={store.layers}
          />
          <RobotFleet3D
            robots={snap.robots}
            tasks={snap.tasks}
            elevators={snap.elevators}
            map={snap.map}
            selectedRobotId={store.selectedRobotId}
            onSelectRobot={(id) => store.selectRobot(id)}
          />
        </Suspense>

        <CameraRig
          preset={store.cameraPreset}
          seq={store.cameraSeq}
          snapshot={snap}
          selectedRobotId={store.selectedRobotId}
          focusedFloor={store.focusedFloor}
        />
      </Canvas>

      {/* Top-Left Header / Badge */}
      {labelBadge ? (
        <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-md bg-slate-900/90 border border-slate-700 text-xs font-bold text-white shadow">
          {labelBadge}
        </div>
      ) : !store.recordingMode ? (
        <div className="absolute top-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none">
          <div className="flex flex-wrap items-center gap-1 pointer-events-auto bg-slate-900/85 backdrop-blur border border-slate-700/80 rounded-lg px-2 py-1 shadow">
            <span className="text-[11px] font-semibold text-sky-300 mr-1">{t(lang, 'scene.header')}</span>
            {/* 3D Visual Style Toggle */}
            {(['architectural', 'clean'] as SceneStyle[]).map((st) => (
              <button
                key={st}
                onClick={() => store.setSceneStyle(st)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition ${
                  store.sceneStyle === st ? 'bg-sky-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {t(lang, `scene.style.${st}`)}
              </button>
            ))}
            <span className="text-slate-600 mx-0.5">|</span>
            {/* Floor Mode */}
            {(['all', 'single', 'cutaway'] as FloorMode[]).map((fm) => (
              <button
                key={fm}
                onClick={() => store.setFloorMode(fm)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition ${
                  store.floorMode === fm ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {t(lang, `scene.floorMode.${fm}`)}
              </button>
            ))}
            {store.floorMode !== 'all' &&
              snap.map.floors.map((f) => (
                <button
                  key={f.id}
                  onClick={() => store.setFocusedFloor(f.id)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                    store.focusedFloor === f.id ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {f.id}
                </button>
              ))}
          </div>

          {/* Right HUD: Layers + Camera Presets */}
          <div className="flex flex-wrap items-center gap-1 pointer-events-auto bg-slate-900/85 backdrop-blur border border-slate-700/80 rounded-lg px-2 py-1 shadow">
            {(['routes', 'reservations', 'crowd', 'heatmap', 'nodes'] as (keyof LayerFlags)[]).map((lk) => (
              <button
                key={lk}
                onClick={() => store.toggleLayer(lk)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                  store.layers[lk] ? 'bg-emerald-600/80 text-white' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {t(lang, `scene.layer.${lk}`)}
              </button>
            ))}
            <span className="text-slate-600 mx-0.5">|</span>
            {([1, 2, 3, 4, 5, 6] as CameraPreset[]).map((p) => (
              <button
                key={p}
                onClick={() => store.triggerCameraPreset(p)}
                title={`${p}: ${t(lang, `scene.cam.${p}`)}`}
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                  store.cameraPreset === p ? 'bg-sky-500 text-slate-950 font-bold' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {p}·{t(lang, `scene.cam.${p}`)}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Permanent Simulation Watermark (Spec Section 12) */}
      <div className="absolute bottom-2 right-2.5 px-2 py-0.5 rounded bg-slate-950/75 border border-slate-800/80 text-[10px] text-slate-400 pointer-events-none">
        {t(lang, 'app.watermark')}
      </div>
    </div>
  );
};
