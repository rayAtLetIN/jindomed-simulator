import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { Eye, Layers as LayersIcon, Camera, ChevronDown, Check } from 'lucide-react';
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
    pos: new THREE.Vector3(165, 86, 148),
    target: new THREE.Vector3(88, 5, 62),
  });

  useEffect(() => {
    const pos = new THREE.Vector3(165, 86, 148);
    const target = new THREE.Vector3(88, 5, 62);

    if (preset === 1 || preset === 6) {
      pos.set(162, 84, 146);
      target.set(88, 5, 62);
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
  forceDarkCanvas?: boolean;
}

export const HospitalScene: React.FC<HospitalSceneProps> = ({
  overrideSnapshot,
  compact,
  labelBadge,
  forceDarkCanvas,
}) => {
  const store = useSimStore();
  const snap = overrideSnapshot ?? store.snapshot;
  const lang = store.lang;
  const isDarkScene = forceDarkCanvas ?? store.theme === 'dark';
  const [openMenu, setOpenMenu] = useState<'view' | 'layers' | 'camera' | null>(null);
  const hudRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (hudRef.current && !hudRef.current.contains(e.target as Node)) setOpenMenu(null);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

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

  const activeLayerCount = Object.values(store.layers).filter(Boolean).length;

  return (
    <div
      className={`relative w-full h-full overflow-hidden select-none transition-colors ${
        isDarkScene
          ? 'bg-gradient-to-b from-[#061124] via-[#091834] to-[#050d1c]'
          : 'bg-gradient-to-b from-[#e9f1fb] via-[#dde8f7] to-[#d5e3f5]'
      }`}
    >
      <Canvas
        shadows
        camera={{ position: [162, 84, 146], fov: 42, near: 0.5, far: 1000 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <ambientLight intensity={isDarkScene ? 0.85 : 1.05} />
        <directionalLight position={[120, 140, 80]} intensity={1.1} castShadow />
        <directionalLight position={[20, 60, 120]} intensity={0.4} color="#93c5fd" />

        <Suspense fallback={null}>
          <FloorStack
            map={snap.map}
            floorMode={store.floorMode}
            focusedFloor={store.focusedFloor}
            sceneStyle={store.sceneStyle}
            showNodes={store.layers.nodes}
            isDarkScene={isDarkScene}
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

      {/* Top HUD: Compact 3-Menu Dropdown Bar (View | Layers | Camera) */}
      {labelBadge ? (
        <div className="absolute top-3 left-3 px-3 py-1.5 rounded-full jm-glass text-xs font-bold text-jm-text">
          {labelBadge}
        </div>
      ) : !store.recordingMode && !compact ? (
        <div ref={hudRef} className="absolute top-3 right-3 flex items-center gap-2 z-20">
          {/* 1. View Popover (3D Style + Floor Mode + Floor Picker) */}
          <div className="relative">
            <button
              onClick={() => setOpenMenu(openMenu === 'view' ? null : 'view')}
              className="px-3 py-1.5 rounded-full jm-glass text-xs font-semibold text-jm-text flex items-center gap-1.5 hover:opacity-95"
            >
              <Eye className="w-3.5 h-3.5 text-jindo-blue" />
              <span>{t(lang, 'hud.view')}</span>
              <span className="text-[11px] text-jm-textMuted">
                · {store.floorMode === 'all' ? '4F' : store.focusedFloor}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-jm-textMuted" />
            </button>
            {openMenu === 'view' && (
              <div className="absolute right-0 top-10 w-60 jm-card rounded-2xl p-3 space-y-3 z-30">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-jm-textMuted uppercase">3D Style</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['architectural', 'clean'] as SceneStyle[]).map((st) => (
                      <button
                        key={st}
                        onClick={() => store.setSceneStyle(st)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-semibold ${
                          store.sceneStyle === st ? 'bg-jindo-navy text-white' : 'bg-jm-pill text-jm-text'
                        }`}
                      >
                        {t(lang, `scene.style.${st}`)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5 border-t border-jm-border pt-2">
                  <div className="text-[11px] font-bold text-jm-textMuted uppercase">Floors</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['all', 'single', 'cutaway'] as FloorMode[]).map((fm) => (
                      <button
                        key={fm}
                        onClick={() => store.setFloorMode(fm)}
                        className={`py-1.5 px-1.5 rounded-lg text-[11px] font-semibold ${
                          store.floorMode === fm ? 'bg-jindo-blue text-white' : 'bg-jm-pill text-jm-text'
                        }`}
                      >
                        {t(lang, `scene.floorMode.${fm}`)}
                      </button>
                    ))}
                  </div>
                  {store.floorMode !== 'all' && (
                    <div className="grid grid-cols-4 gap-1 pt-1">
                      {snap.map.floors.map((f) => (
                        <button
                          key={f.id}
                          onClick={() => store.setFocusedFloor(f.id)}
                          className={`py-1 rounded-lg text-xs font-bold ${
                            store.focusedFloor === f.id ? 'bg-jindo-navy text-white' : 'bg-jm-pill text-jm-text'
                          }`}
                        >
                          {f.id}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 2. Layers Popover */}
          <div className="relative">
            <button
              onClick={() => setOpenMenu(openMenu === 'layers' ? null : 'layers')}
              className="px-3 py-1.5 rounded-full jm-glass text-xs font-semibold text-jm-text flex items-center gap-1.5 hover:opacity-95"
            >
              <LayersIcon className="w-3.5 h-3.5 text-emerald-600" />
              <span>{t(lang, 'hud.layers')}</span>
              <span className="px-1.5 py-0.2 rounded-full bg-jindo-blue/15 text-jindo-blue text-[11px] font-bold">
                {activeLayerCount}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-jm-textMuted" />
            </button>
            {openMenu === 'layers' && (
              <div className="absolute right-0 top-10 w-52 jm-card rounded-2xl p-2 space-y-1 z-30">
                {(['routes', 'reservations', 'crowd', 'heatmap', 'nodes'] as (keyof LayerFlags)[]).map((lk) => (
                  <button
                    key={lk}
                    onClick={() => store.toggleLayer(lk)}
                    className="w-full px-2.5 py-1.5 rounded-xl hover:bg-jm-accentSoft flex items-center justify-between text-xs font-semibold text-jm-text"
                  >
                    <span>{t(lang, `scene.layer.${lk}`)}</span>
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center ${
                        store.layers[lk] ? 'bg-jindo-blue text-white' : 'border border-jm-border'
                      }`}
                    >
                      {store.layers[lk] && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 3. Camera Presets Dropdown */}
          <div className="relative">
            <button
              onClick={() => setOpenMenu(openMenu === 'camera' ? null : 'camera')}
              className="px-3 py-1.5 rounded-full jm-glass text-xs font-semibold text-jm-text flex items-center gap-1.5 hover:opacity-95"
            >
              <Camera className="w-3.5 h-3.5 text-jindo-blue" />
              <span>{t(lang, 'hud.camera')}: {t(lang, `scene.cam.${store.cameraPreset}`)}</span>
              <ChevronDown className="w-3.5 h-3.5 text-jm-textMuted" />
            </button>
            {openMenu === 'camera' && (
              <div className="absolute right-0 top-10 w-52 jm-card rounded-2xl p-2 space-y-1 z-30">
                {([1, 2, 3, 4, 5, 6] as CameraPreset[]).map((p) => (
                  <button
                    key={p}
                    onClick={() => {
                      store.triggerCameraPreset(p);
                      setOpenMenu(null);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between text-xs font-semibold ${
                      store.cameraPreset === p ? 'bg-jindo-navy text-white' : 'hover:bg-jm-accentSoft text-jm-text'
                    }`}
                  >
                    <span>{t(lang, `scene.cam.${p}`)}</span>
                    <span className="font-mono text-[10px] opacity-75">[{p}]</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Permanent Simulation Watermark */}
      <div className="absolute bottom-2.5 right-3 z-20 px-2.5 py-1 rounded-full jm-glass text-[11px] font-medium text-jm-textMuted pointer-events-none">
        {t(lang, 'app.watermark')}
      </div>
    </div>
  );
};
