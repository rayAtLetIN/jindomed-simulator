import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  HelpCircle,
  Layers as LayersIcon,
  Minimize2,
  RotateCcw,
  RotateCw,
  UnfoldVertical,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { FloorDef, Snapshot } from '../../engine/types';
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

type NavCommand =
  | { type: 'pan'; dx: number; dy: number }
  | { type: 'orbit'; dAzimuth: number; dPolar: number }
  | { type: 'zoom'; factor: number }
  | { type: 'reset' };

function getOverviewCamera(floors: FloorDef[], spacingScale: number): { pos: THREE.Vector3; target: THREE.Vector3 } {
  const minY = floorYMeters(floors[0]?.id ?? 'F1', floors, spacingScale);
  const maxY = floorYMeters(floors[floors.length - 1]?.id ?? 'F4', floors, spacingScale);
  const midY = (minY + maxY) / 2;
  const extra = Math.max(0, spacingScale - 1);
  return {
    pos: new THREE.Vector3(162 + extra * 18, 84 + extra * 26, 146 + extra * 18),
    target: new THREE.Vector3(88, midY, 62),
  };
}

interface CameraRigProps {
  preset: CameraPreset;
  seq: number;
  snapshot: Snapshot;
  selectedRobotId?: string;
  focusedFloor: string;
  floorSpacingScale: number;
  navQueueRef: React.MutableRefObject<NavCommand[]>;
}

const CameraRig: React.FC<CameraRigProps> = ({
  preset,
  seq,
  snapshot,
  selectedRobotId,
  focusedFloor,
  floorSpacingScale,
  navQueueRef,
}) => {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const animRef = useRef<{ active: boolean; pos: THREE.Vector3; target: THREE.Vector3 }>({
    active: false,
    pos: new THREE.Vector3(165, 86, 148),
    target: new THREE.Vector3(88, 5, 62),
  });
  const prevScaleRef = useRef(floorSpacingScale);

  useEffect(() => {
    const ov = getOverviewCamera(snapshot.map.floors, floorSpacingScale);
    const pos = ov.pos.clone();
    const target = ov.target.clone();

    if (preset === 1 || preset === 6) {
      // already set to overview
    } else if (preset === 2) {
      const fy = floorYMeters(focusedFloor, snapshot.map.floors, floorSpacingScale);
      pos.set(HOSPITAL_CENTER[0], fy + 95, HOSPITAL_CENTER[2] + 0.5);
      target.set(HOSPITAL_CENTER[0], fy, HOSPITAL_CENTER[2]);
    } else if (preset === 3) {
      const r = snapshot.robots.find((x) => x.id === selectedRobotId) ?? snapshot.robots[0];
      if (r) {
        const fy = floorYMeters(r.floor === 'IN_ELEVATOR' ? 'F1' : r.floor, snapshot.map.floors, floorSpacingScale);
        target.set(r.x / 1000, fy + 1.0, r.y / 1000);
        pos.set(r.x / 1000 + 22, fy + 18, r.y / 1000 + 22);
      }
    } else if (preset === 4) {
      const midY = ov.target.y;
      const extra = Math.max(0, floorSpacingScale - 1);
      pos.set(145 + extra * 10, 28 + extra * 18, 60 + extra * 8);
      target.set(96, midY + 2, 52);
    } else if (preset === 5) {
      const p0 = snapshot.tasks.find((tk) => tk.priority === 'P0' && tk.status !== 'DONE');
      const r = p0?.robotId ? snapshot.robots.find((x) => x.id === p0.robotId) : snapshot.robots[0];
      if (r) {
        const fy = floorYMeters(r.floor === 'IN_ELEVATOR' ? 'F1' : r.floor, snapshot.map.floors, floorSpacingScale);
        target.set(r.x / 1000, fy + 1.0, r.y / 1000);
        pos.set(r.x / 1000 + 24, fy + 20, r.y / 1000 + 24);
      }
    }
    animRef.current = { active: true, pos, target };
  }, [preset, seq]);

  // Smoothly keep floors framed when the user toggles or adjusts floorSpacingScale
  useEffect(() => {
    const prevScale = prevScaleRef.current;
    if (prevScale === floorSpacingScale) return;
    prevScaleRef.current = floorSpacingScale;

    const ctrl = controlsRef.current;
    if (!ctrl) return;

    const prevOv = getOverviewCamera(snapshot.map.floors, prevScale);
    const nextOv = getOverviewCamera(snapshot.map.floors, floorSpacingScale);
    const deltaY = nextOv.target.y - prevOv.target.y;

    const nextTarget = ctrl.target.clone();
    nextTarget.y += deltaY;

    const offset = camera.position.clone().sub(ctrl.target);
    const prevDist = prevOv.pos.distanceTo(prevOv.target);
    const nextDist = nextOv.pos.distanceTo(nextOv.target);
    if (prevDist > 0) {
      offset.multiplyScalar(nextDist / prevDist);
    }
    const nextPos = nextTarget.clone().add(offset);

    animRef.current = { active: true, pos: nextPos, target: nextTarget };
  }, [floorSpacingScale, camera, snapshot.map.floors]);

  useFrame((_, delta) => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;

    if (navQueueRef.current.length > 0) {
      const cmds = navQueueRef.current.splice(0, navQueueRef.current.length);
      animRef.current.active = false;
      const offset = camera.position.clone().sub(ctrl.target);
      const up = new THREE.Vector3(0, 1, 0);

      for (const cmd of cmds) {
        if (cmd.type === 'reset') {
          const ov = getOverviewCamera(snapshot.map.floors, floorSpacingScale);
          animRef.current = { active: true, pos: ov.pos, target: ov.target };
          break;
        } else if (cmd.type === 'pan') {
          const forward = ctrl.target.clone().sub(camera.position);
          forward.y = 0;
          if (forward.lengthSq() < 1e-4) {
            forward.set(0, 0, -1);
          } else {
            forward.normalize();
          }
          const right = new THREE.Vector3().crossVectors(forward, up).normalize();
          const step = Math.max(4, offset.length() * 0.12);
          const shift = right.multiplyScalar(cmd.dx * step).add(forward.multiplyScalar(cmd.dy * step));
          camera.position.add(shift);
          ctrl.target.add(shift);
        } else if (cmd.type === 'orbit') {
          const spherical = new THREE.Spherical().setFromVector3(offset);
          spherical.theta += cmd.dAzimuth;
          spherical.phi = THREE.MathUtils.clamp(spherical.phi + cmd.dPolar, 0.12, Math.PI / 2 - 0.05);
          offset.setFromSpherical(spherical);
          camera.position.copy(ctrl.target).add(offset);
        } else if (cmd.type === 'zoom') {
          const newLen = THREE.MathUtils.clamp(offset.length() * cmd.factor, 12, 420);
          offset.setLength(newLen);
          camera.position.copy(ctrl.target).add(offset);
        }
      }
    }

    if (animRef.current.active) {
      camera.position.lerp(animRef.current.pos, Math.min(1, delta * 5));
      ctrl.target.lerp(animRef.current.target, Math.min(1, delta * 5));
      if (camera.position.distanceTo(animRef.current.pos) < 0.3) {
        animRef.current.active = false;
      }
    }
    ctrl.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      maxDistance={460}
      minDistance={8}
      onStart={() => {
        animRef.current.active = false;
      }}
    />
  );
};

interface HoldButtonProps {
  onTrigger: () => void;
  title: string;
  className?: string;
  children: React.ReactNode;
}

const HoldButton: React.FC<HoldButtonProps> = ({ onTrigger, title, className = '', children }) => {
  const timerRef = useRef<number | null>(null);

  const stopHold = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => stopHold, [stopHold]);

  return (
    <button
      type="button"
      title={title}
      onPointerDown={(e) => {
        e.preventDefault();
        onTrigger();
        stopHold();
        timerRef.current = window.setInterval(onTrigger, 120);
      }}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      className={className}
    >
      {children}
    </button>
  );
};

interface HospitalSceneProps {
  overrideSnapshot?: Snapshot;
  compact?: boolean;
  labelBadge?: string;
  forceDarkCanvas?: boolean;
  hasBottomDock?: boolean;
}

export const HospitalScene: React.FC<HospitalSceneProps> = ({
  overrideSnapshot,
  compact,
  labelBadge,
  forceDarkCanvas,
  hasBottomDock = false,
}) => {
  const store = useSimStore();
  const snap = overrideSnapshot ?? store.snapshot;
  const lang = store.lang;
  const isDarkScene = forceDarkCanvas ?? store.theme === 'dark';
  const [openMenu, setOpenMenu] = useState<'view' | 'layers' | 'camera' | null>(null);
  const [navOpen, setNavOpen] = useState(true);
  const [showNavHelp, setShowNavHelp] = useState(false);
  const hudRef = useRef<HTMLDivElement>(null);
  const navQueueRef = useRef<NavCommand[]>([]);

  const pushNav = useCallback((cmd: NavCommand) => {
    navQueueRef.current.push(cmd);
  }, []);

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
  const isExpanded = store.floorSpacingScale > 1.05;
  const spacingMeters = Math.round(6 * store.floorSpacingScale);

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
        camera={{ position: [162, 84, 146], fov: 42, near: 0.5, far: 1200 }}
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
            floorSpacingScale={store.floorSpacingScale}
            isDarkScene={isDarkScene}
            onSelectFloor={(f) => {
              store.setFocusedFloor(f);
              if (store.floorMode === 'all') store.setFloorMode('single');
            }}
          />
          <ElevatorShafts
            map={snap.map}
            elevators={snap.elevators}
            lang={lang}
            floorSpacingScale={store.floorSpacingScale}
          />
          <RouteAndOverlays3D
            map={snap.map}
            robots={snap.robots}
            reservations={snap.reservations}
            crowdPeopleByZone={snap.crowdPeopleByZone}
            crowdRhoByZone={snap.crowdRhoByZone}
            selectedRobotId={store.selectedRobotId}
            layers={store.layers}
            floorSpacingScale={store.floorSpacingScale}
          />
          <RobotFleet3D
            robots={snap.robots}
            tasks={snap.tasks}
            elevators={snap.elevators}
            map={snap.map}
            lang={lang}
            floorSpacingScale={store.floorSpacingScale}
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
          floorSpacingScale={store.floorSpacingScale}
          navQueueRef={navQueueRef}
        />
      </Canvas>

      {/* Top HUD: Compact Dropdown Bar (Expand Floors | View | Layers | Camera) */}
      {labelBadge ? (
        <div className="absolute top-3 left-3 px-3 py-1.5 rounded-full jm-glass text-xs font-bold text-jm-text">
          {labelBadge}
        </div>
      ) : !store.recordingMode && !compact ? (
        <div ref={hudRef} className="absolute top-3 right-3 flex items-center gap-2 z-20 flex-wrap justify-end">
          {/* Quick One-Click Expand / Compact Floor Spacing Toggle */}
          <button
            onClick={() => store.toggleExplodeFloors()}
            title={isExpanded ? t(lang, 'scene.explode.compact') : t(lang, 'scene.explode.expand')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition shadow-sm ${
              isExpanded
                ? 'bg-jindo-blue text-white border border-jindo-blue'
                : 'jm-glass text-jm-text hover:opacity-95'
            }`}
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <UnfoldVertical className="w-3.5 h-3.5 text-jindo-blue" />}
            <span>{isExpanded ? t(lang, 'scene.explode.compact') : t(lang, 'scene.explode.expand')}</span>
            {isExpanded && <span className="font-mono text-[10px] opacity-90">({spacingMeters}m)</span>}
          </button>

          {/* 1. View Popover (3D Style + Floor Mode + Floor Spacing Slider + Floor Picker) */}
          <div className="relative">
            <button
              onClick={() => setOpenMenu(openMenu === 'view' ? null : 'view')}
              className="px-3 py-1.5 rounded-full jm-glass text-xs font-semibold text-jm-text flex items-center gap-1.5 hover:opacity-95"
            >
              <Eye className="w-3.5 h-3.5 text-jindo-blue" />
              <span>{t(lang, 'hud.view')}</span>
              <span className="text-[11px] text-jm-textMuted">
                · {store.floorMode === 'all' ? t(lang, 'scene.floorMode.allShort') : store.focusedFloor}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-jm-textMuted" />
            </button>
            {openMenu === 'view' && (
              <div className="absolute right-0 top-10 w-64 jm-card rounded-2xl p-3 space-y-3 z-30">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-jm-textMuted uppercase">{t(lang, 'scene.menu.style')}</div>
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
                  <div className="text-[11px] font-bold text-jm-textMuted uppercase">{t(lang, 'scene.menu.floors')}</div>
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
                <div className="space-y-1.5 border-t border-jm-border pt-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-jm-textMuted uppercase">{t(lang, 'scene.explode.label')}</span>
                    <span className="font-mono font-bold text-jindo-blue">
                      {t(lang, 'scene.explode.meters', { m: spacingMeters })}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    step={0.5}
                    value={store.floorSpacingScale}
                    onChange={(e) => store.setFloorSpacingScale(Number(e.target.value))}
                    className="w-full accent-jindo-blue cursor-pointer"
                  />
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

      {/* Bottom-Right Visual 3D Navigation Pad & Mouse/Keyboard Guide */}
      {!store.recordingMode && !compact && (
        <div
          className={`absolute right-3 ${
            hasBottomDock ? 'bottom-32' : 'bottom-12'
          } z-20 flex flex-col items-end gap-1.5`}
        >
          {showNavHelp && (
            <div className="w-60 jm-card rounded-2xl p-3 text-[11px] text-jm-textSub space-y-1 shadow-lg">
              <div className="font-bold text-jm-text mb-1 flex items-center gap-1.5">
                <HelpCircle className="w-3.5 h-3.5 text-jindo-blue" />
                <span>{t(lang, 'scene.nav.helpToggle')}</span>
              </div>
              <div>• {t(lang, 'scene.nav.hintRotate')}</div>
              <div>• {t(lang, 'scene.nav.hintPan')}</div>
              <div>• {t(lang, 'scene.nav.hintZoom')}</div>
              <div>• {t(lang, 'scene.nav.hintFloor')}</div>
              <div>• {t(lang, 'scene.nav.hintKeys')}</div>
            </div>
          )}

          <div className="jm-glass rounded-2xl p-2 shadow-lg space-y-2 w-48">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1 text-[11px] font-bold text-jm-text">
                <Compass className="w-3.5 h-3.5 text-jindo-blue" />
                <span>{t(lang, 'scene.nav.title')}</span>
              </div>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setShowNavHelp((v) => !v)}
                  title={t(lang, 'scene.nav.helpToggle')}
                  className={`p-1 rounded-lg transition ${
                    showNavHelp ? 'bg-jindo-blue text-white' : 'text-jm-textMuted hover:bg-jm-accentSoft hover:text-jm-text'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setNavOpen((v) => !v)}
                  title={t(lang, 'scene.nav.title')}
                  className="p-1 rounded-lg text-jm-textMuted hover:bg-jm-accentSoft hover:text-jm-text transition"
                >
                  {navOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {navOpen && (
              <>
                {/* 3x3 Pan D-Pad */}
                <div className="grid grid-cols-3 gap-1 w-28 mx-auto">
                  <div />
                  <HoldButton
                    title={t(lang, 'scene.nav.panUp')}
                    onTrigger={() => pushNav({ type: 'pan', dx: 0, dy: 1 })}
                    className="h-7 rounded-lg bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-jm-text flex items-center justify-center active:scale-95"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </HoldButton>
                  <div />
                  <HoldButton
                    title={t(lang, 'scene.nav.panLeft')}
                    onTrigger={() => pushNav({ type: 'pan', dx: -1, dy: 0 })}
                    className="h-7 rounded-lg bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-jm-text flex items-center justify-center active:scale-95"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </HoldButton>
                  <button
                    type="button"
                    title={t(lang, 'scene.nav.reset')}
                    onClick={() => pushNav({ type: 'reset' })}
                    className="h-7 rounded-lg bg-jindo-navy hover:bg-jindo-blue text-white text-[10px] font-bold flex items-center justify-center active:scale-95"
                  >
                    1:1
                  </button>
                  <HoldButton
                    title={t(lang, 'scene.nav.panRight')}
                    onTrigger={() => pushNav({ type: 'pan', dx: 1, dy: 0 })}
                    className="h-7 rounded-lg bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-jm-text flex items-center justify-center active:scale-95"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </HoldButton>
                  <div />
                  <HoldButton
                    title={t(lang, 'scene.nav.panDown')}
                    onTrigger={() => pushNav({ type: 'pan', dx: 0, dy: -1 })}
                    className="h-7 rounded-lg bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-jm-text flex items-center justify-center active:scale-95"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </HoldButton>
                  <div />
                </div>

                {/* Orbit / Tilt / Zoom Row */}
                <div className="grid grid-cols-6 gap-1 pt-1 border-t border-jm-border">
                  <HoldButton
                    title={t(lang, 'scene.nav.rotateLeft')}
                    onTrigger={() => pushNav({ type: 'orbit', dAzimuth: 0.14, dPolar: 0 })}
                    className="h-7 rounded-lg bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-jm-text flex items-center justify-center active:scale-95"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </HoldButton>
                  <HoldButton
                    title={t(lang, 'scene.nav.rotateRight')}
                    onTrigger={() => pushNav({ type: 'orbit', dAzimuth: -0.14, dPolar: 0 })}
                    className="h-7 rounded-lg bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-jm-text flex items-center justify-center active:scale-95"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </HoldButton>
                  <HoldButton
                    title={t(lang, 'scene.nav.tiltUp')}
                    onTrigger={() => pushNav({ type: 'orbit', dAzimuth: 0, dPolar: -0.09 })}
                    className="h-7 rounded-lg bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-jm-text flex items-center justify-center active:scale-95"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </HoldButton>
                  <HoldButton
                    title={t(lang, 'scene.nav.tiltDown')}
                    onTrigger={() => pushNav({ type: 'orbit', dAzimuth: 0, dPolar: 0.09 })}
                    className="h-7 rounded-lg bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-jm-text flex items-center justify-center active:scale-95"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </HoldButton>
                  <HoldButton
                    title={t(lang, 'scene.nav.zoomIn')}
                    onTrigger={() => pushNav({ type: 'zoom', factor: 0.86 })}
                    className="h-7 rounded-lg bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-jm-text flex items-center justify-center active:scale-95"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </HoldButton>
                  <HoldButton
                    title={t(lang, 'scene.nav.zoomOut')}
                    onTrigger={() => pushNav({ type: 'zoom', factor: 1.16 })}
                    className="h-7 rounded-lg bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-jm-text flex items-center justify-center active:scale-95"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </HoldButton>
                </div>

                {/* Compact Mouse Hints */}
                <div className="pt-1 border-t border-jm-border text-[10px] leading-snug text-jm-textMuted space-y-0.5">
                  <div>{t(lang, 'scene.nav.hintRotate')}</div>
                  <div>{t(lang, 'scene.nav.hintPan')}</div>
                  <div>{t(lang, 'scene.nav.hintZoom')}</div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Permanent Simulation Watermark */}
      <div className="absolute bottom-2.5 right-3 z-20 px-2.5 py-1 rounded-full jm-glass text-[11px] font-medium text-jm-textMuted pointer-events-none">
        {t(lang, 'app.watermark')}
      </div>
    </div>
  );
};
