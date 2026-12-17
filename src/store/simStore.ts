import { create } from 'zustand';
import { SimulationEngine } from '../engine/sim';
import { DEFAULT_PARAMS, getDefaultSwitches } from '../engine/params';
import type {
  MapData,
  NewTaskInput,
  Params,
  RobotInit,
  ScenarioDef,
  SimCommand,
  SimGroup,
  SimMode,
  SimSwitches,
  Snapshot,
} from '../engine/types';
import { t, type Lang } from '../i18n';
import hospitalGraph from '../data/hospital/graph.json';
import s1Json from '../data/scenarios/S1.json';
import s2Json from '../data/scenarios/S2.json';
import s3Json from '../data/scenarios/S3.json';
import s3bJson from '../data/scenarios/S3b.json';

export type MainView = 'live' | 'comparison' | 'editor';
export type ThemeMode = 'light' | 'dark';
export type LayoutMode = 'paged' | 'allinone';
export type PagedTab = 'overview' | 'map' | 'fleet' | 'service' | 'comparison' | 'editor';
export type LeftTab = 'nurse' | 'console';
export type ServiceTab = 'tasks' | 'dispatch' | 'path' | 'traffic' | 'monitor';
export type FloorMode = 'all' | 'single' | 'cutaway';
export type SceneStyle = 'architectural' | 'clean';
export type CameraPreset = 1 | 2 | 3 | 4 | 5 | 6;
export type UrlViewMode = 'all' | 'nurse' | 'console' | '3d' | 'editor';

export const SCENARIOS: Record<string, ScenarioDef> = {
  S1: s1Json as ScenarioDef,
  S2: s2Json as ScenarioDef,
  S3: s3Json as ScenarioDef,
  S3b: s3bJson as ScenarioDef,
};

const FREE_ROBOTS: RobotInit[] = [
  { id: 'JB-01', node: 'F1-STBY1', battery: 95, isolationCapable: true },
  { id: 'JB-02', node: 'F2-STBY1', battery: 91, isolationCapable: false },
  { id: 'JB-03', node: 'F3-STBY1', battery: 94, isolationCapable: false },
  { id: 'JB-04', node: 'F4-STBY1', battery: 88, isolationCapable: false },
  { id: 'JB-05', node: 'F1-CHG1', battery: 98, isolationCapable: true },
];

export interface LayerFlags {
  routes: boolean;
  reservations: boolean;
  crowd: boolean;
  heatmap: boolean;
  nodes: boolean;
}

interface SimStoreState {
  snapshot: Snapshot;
  playing: boolean;
  speed: 1 | 5 | 10 | 20;
  seed: number;
  scenarioId: 'S1' | 'S2' | 'S3' | 'S3b' | 'free';
  mode: 'smart' | 'baseline';
  group: SimGroup;
  switches: SimSwitches;
  lang: Lang;
  urlView: UrlViewMode;
  urlWard?: string;
  isHost: boolean;

  activeMainView: MainView;
  theme: ThemeMode;
  layoutMode: LayoutMode;
  pagedTab: PagedTab;
  newOrderModalOpen: boolean;
  leftTab: LeftTab;
  serviceTab: ServiceTab;
  leftCollapsed: boolean;
  serviceCollapsed: boolean;
  presenterDrawerOpen: boolean;
  recordingMode: boolean;

  selectedRobotId?: string;
  selectedTaskId?: string;
  floorMode: FloorMode;
  focusedFloor: string;
  floorSpacingScale: number;
  sceneStyle: SceneStyle;
  layers: LayerFlags;
  cameraPreset: CameraPreset;
  cameraSeq: number;
  bgRatePerHour: number;

  // Module activity timestamps for pulsing service tabs
  moduleActivity: Record<ServiceTab, number>;

  // Actions
  setLang: (lang: Lang) => void;
  setTheme: (theme: ThemeMode) => void;
  setLayoutMode: (layoutMode: LayoutMode) => void;
  setPagedTab: (tab: PagedTab) => void;
  setNewOrderModalOpen: (open: boolean) => void;
  setActiveMainView: (view: MainView) => void;
  setLeftTab: (tab: LeftTab) => void;
  setServiceTab: (tab: ServiceTab) => void;
  toggleLeftCollapsed: () => void;
  toggleServiceCollapsed: () => void;
  setPresenterDrawerOpen: (open: boolean) => void;
  setRecordingMode: (rec: boolean) => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: 1 | 5 | 10 | 20) => void;
  setSeed: (seed: number) => void;
  selectScenario: (id: 'S1' | 'S2' | 'S3' | 'S3b' | 'free') => void;
  setMode: (mode: SimMode) => void;
  setGroup: (group: SimGroup) => void;
  setSwitch: (key: keyof SimSwitches, value: boolean) => void;
  stepOnce: (dtS?: number) => void;
  resetSim: () => void;
  setBgRatePerHour: (rate: number) => void;
  selectRobot: (robotId?: string) => void;
  selectTask: (taskId?: string) => void;
  setFloorMode: (fm: FloorMode) => void;
  setFocusedFloor: (floor: string) => void;
  setFloorSpacingScale: (scale: number) => void;
  toggleExplodeFloors: () => void;
  setSceneStyle: (st: SceneStyle) => void;
  toggleLayer: (k: keyof LayerFlags) => void;
  triggerCameraPreset: (preset: CameraPreset) => void;

  submitTask: (input: NewTaskInput) => { ok: boolean; taskId?: string; error?: string };
  sendCommand: (cmd: SimCommand) => { ok: boolean; error?: string };
  applyCustomMap: (map: MapData) => void;
}

function parseUrlParams(): { view: UrlViewMode; ward?: string } {
  if (typeof window === 'undefined') return { view: 'all' };
  const sp = new URLSearchParams(window.location.search);
  const v = sp.get('view');
  const ward = sp.get('ward') ?? undefined;
  if (v === 'nurse' || v === 'console' || v === '3d' || v === 'editor') {
    return { view: v, ward };
  }
  return { view: 'all', ward };
}

const urlInfo = parseUrlParams();
const hostEngine = new SimulationEngine();
let currentMapData: MapData = structuredClone(hospitalGraph as unknown as MapData);
let currentParams: Params = structuredClone(DEFAULT_PARAMS);

// BroadcastChannel multi-tab sync (Spec Section 2)
let channel: BroadcastChannel | null = null;
let isSecondaryTab = urlInfo.view !== 'all';

function initHostWithScenario(
  scenarioId: 'S1' | 'S2' | 'S3' | 'S3b' | 'free',
  seed: number,
  group: SimGroup,
  onCam?: (p: string) => void
) {
  if (scenarioId === 'free') {
    hostEngine.load(currentMapData, FREE_ROBOTS, currentParams, seed, '08:30');
    hostEngine.setMode(group);
  } else {
    const sc = { ...structuredClone(SCENARIOS[scenarioId]), seed };
    hostEngine.loadScenario(sc, currentMapData, currentParams, group, onCam);
  }
}

initHostWithScenario('S1', SCENARIOS.S1.seed, 'smart');

export const useSimStore = create<SimStoreState>((set, get) => {
  // Attach event bus activity pulses
  const attachBusListeners = () => {
    hostEngine.on('task/*', () => {
      set((s) => ({ moduleActivity: { ...s.moduleActivity, tasks: Date.now() } }));
    });
    hostEngine.on('dispatch/decision', () => {
      set((s) => ({ moduleActivity: { ...s.moduleActivity, dispatch: Date.now() } }));
    });
    hostEngine.on('robot/*/route', () => {
      set((s) => ({ moduleActivity: { ...s.moduleActivity, path: Date.now() } }));
    });
    hostEngine.on('traffic/*', () => {
      set((s) => ({ moduleActivity: { ...s.moduleActivity, traffic: Date.now() } }));
    });
    hostEngine.on('crowd/update', () => {
      set((s) => ({ moduleActivity: { ...s.moduleActivity, monitor: Date.now() } }));
    });
  };
  attachBusListeners();

  if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('jindocloud-sim');
    if (isSecondaryTab) {
      channel.postMessage({ type: 'REQUEST_SNAPSHOT' });
    }
    channel.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (!isSecondaryTab) {
        // Host handles remote commands
        if (msg.type === 'REQUEST_SNAPSHOT') {
          channel?.postMessage({ type: 'SNAPSHOT', snapshot: hostEngine.snapshot() });
        } else if (msg.type === 'REMOTE_SUBMIT') {
          hostEngine.submitTask(msg.input);
          const snap = hostEngine.snapshot();
          set({ snapshot: snap });
          channel?.postMessage({ type: 'SNAPSHOT', snapshot: snap });
        } else if (msg.type === 'REMOTE_CMD') {
          hostEngine.command(msg.cmd);
          const snap = hostEngine.snapshot();
          set({ snapshot: snap });
          channel?.postMessage({ type: 'SNAPSHOT', snapshot: snap });
        }
      } else if (msg.type === 'SNAPSHOT' && msg.snapshot) {
        set({ snapshot: msg.snapshot });
      }
    };
  }

  const mapCameraPresetName = (preset: string) => {
    const mapP: Record<string, CameraPreset> = {
      overview: 1,
      top: 2,
      follow_robot: 3,
      elevator_shaft: 4,
      follow_p0: 5,
      reset: 6,
    };
    const p = mapP[preset] ?? 1;
    set((s) => ({ cameraPreset: p, cameraSeq: s.cameraSeq + 1 }));
  };

  const initialMainView: MainView = urlInfo.view === 'editor' ? 'editor' : 'live';
  const initialTheme: ThemeMode =
    typeof window !== 'undefined' && window.localStorage?.getItem('jm-theme') === 'dark' ? 'dark' : 'light';
  const initialLayout: LayoutMode =
    typeof window !== 'undefined' && window.localStorage?.getItem('jm-layout') === 'allinone' ? 'allinone' : 'paged';
  const savedLang = typeof window !== 'undefined' ? window.localStorage?.getItem('jm-lang') : null;
  const initialLang: Lang = savedLang === 'zh-TW' || savedLang === 'zh-CN' || savedLang === 'en' ? savedLang : 'en';
  const applyLangToDocument = (l: Lang) => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = l;
      document.title = `${t(l, 'app.title')} · ${t(l, 'app.subtitle')}`;
    }
  };
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = initialTheme;
    applyLangToDocument(initialLang);
  }

  return {
    snapshot: hostEngine.snapshot(),
    playing: true,
    speed: 1,
    seed: SCENARIOS.S1.seed,
    scenarioId: 'S1',
    mode: 'smart',
    group: 'smart',
    switches: getDefaultSwitches('smart'),
    lang: initialLang,
    urlView: urlInfo.view,
    urlWard: urlInfo.ward,
    isHost: !isSecondaryTab,

    activeMainView: initialMainView,
    theme: initialTheme,
    layoutMode: initialLayout,
    pagedTab: urlInfo.view === 'editor' ? 'editor' : urlInfo.view === '3d' ? 'map' : 'overview',
    newOrderModalOpen: false,
    leftTab: urlInfo.view === 'console' ? 'console' : 'nurse',
    serviceTab: 'tasks',
    leftCollapsed: urlInfo.view === '3d',
    serviceCollapsed: urlInfo.view === '3d',
    presenterDrawerOpen: false,
    recordingMode: false,

    selectedRobotId: 'JB-01',
    selectedTaskId: undefined,
    floorMode: 'all',
    focusedFloor: 'F1',
    floorSpacingScale: 1.0,
    sceneStyle: 'architectural',
    layers: {
      routes: true,
      reservations: true,
      crowd: true,
      heatmap: true,
      nodes: true,
    },
    cameraPreset: 1,
    cameraSeq: 0,
    bgRatePerHour: 0,
    moduleActivity: { tasks: 0, dispatch: 0, path: 0, traffic: 0, monitor: 0 },

    setLang: (lang) => {
      applyLangToDocument(lang);
      if (typeof window !== 'undefined') window.localStorage?.setItem('jm-lang', lang);
      set({ lang });
    },
    setTheme: (theme) => {
      if (typeof document !== 'undefined') document.documentElement.dataset.theme = theme;
      if (typeof window !== 'undefined') window.localStorage?.setItem('jm-theme', theme);
      set({ theme });
    },
    setLayoutMode: (layoutMode) => {
      if (typeof window !== 'undefined') window.localStorage?.setItem('jm-layout', layoutMode);
      set({ layoutMode });
    },
    setPagedTab: (pagedTab) =>
      set({
        pagedTab,
        activeMainView: pagedTab === 'comparison' ? 'comparison' : pagedTab === 'editor' ? 'editor' : 'live',
      }),
    setNewOrderModalOpen: (newOrderModalOpen) => set({ newOrderModalOpen }),
    setActiveMainView: (activeMainView) => set({ activeMainView }),
    setLeftTab: (leftTab) => set({ leftTab }),
    setServiceTab: (serviceTab) => set({ serviceTab }),
    toggleLeftCollapsed: () => set((s) => ({ leftCollapsed: !s.leftCollapsed })),
    toggleServiceCollapsed: () => set((s) => ({ serviceCollapsed: !s.serviceCollapsed })),
    setPresenterDrawerOpen: (presenterDrawerOpen) => set({ presenterDrawerOpen }),
    setRecordingMode: (recordingMode) => set({ recordingMode }),
    setPlaying: (playing) => set({ playing }),
    setSpeed: (speed) => set({ speed }),
    setSeed: (seed) => {
      set({ seed });
      get().resetSim();
    },
    selectScenario: (scenarioId) => {
      const seed = scenarioId === 'free' ? get().seed : SCENARIOS[scenarioId].seed;
      initHostWithScenario(scenarioId, seed, get().group, mapCameraPresetName);
      attachBusListeners();
      const snap = hostEngine.snapshot();
      set({ scenarioId, seed, snapshot: snap, playing: true });
      channel?.postMessage({ type: 'SNAPSHOT', snapshot: snap });
    },
    setMode: (mode) => {
      const group: SimGroup = mode === 'baseline' ? 'legacy' : mode;
      hostEngine.setMode(group);
      const snap = hostEngine.snapshot();
      set({ mode: snap.mode, group: snap.group, switches: snap.switches, snapshot: snap });
    },
    setGroup: (group) => {
      hostEngine.setMode(group);
      const snap = hostEngine.snapshot();
      set({ mode: snap.mode, group: snap.group, switches: snap.switches, snapshot: snap });
    },
    setSwitch: (key, value) => {
      hostEngine.setSwitches({ [key]: value });
      const snap = hostEngine.snapshot();
      set({ switches: snap.switches, snapshot: snap });
    },
    stepOnce: (dtS = 1.0) => {
      if (isSecondaryTab) return;
      hostEngine.step(dtS);
      const snap = hostEngine.snapshot();
      set({ snapshot: snap });
      channel?.postMessage({ type: 'SNAPSHOT', snapshot: snap });
    },
    resetSim: () => {
      const { scenarioId, seed, group, switches, bgRatePerHour } = get();
      initHostWithScenario(scenarioId, seed, group, mapCameraPresetName);
      hostEngine.setSwitches(switches);
      hostEngine.setBackgroundRate(scenarioId === 'free' ? bgRatePerHour : 0);
      attachBusListeners();
      const snap = hostEngine.snapshot();
      set({ snapshot: snap });
      channel?.postMessage({ type: 'SNAPSHOT', snapshot: snap });
    },
    setBgRatePerHour: (rate) => {
      hostEngine.setBackgroundRate(rate);
      set({ bgRatePerHour: rate });
    },
    selectRobot: (selectedRobotId) => {
      const snap = get().snapshot;
      const r = snap.robots.find((x) => x.id === selectedRobotId);
      set({
        selectedRobotId,
        selectedTaskId: r?.taskId ?? get().selectedTaskId,
        focusedFloor: r && r.floor !== 'IN_ELEVATOR' ? r.floor : get().focusedFloor,
      });
    },
    selectTask: (selectedTaskId) => {
      const snap = get().snapshot;
      const task = snap.tasks.find((t) => t.taskId === selectedTaskId);
      set({
        selectedTaskId,
        selectedRobotId: task?.robotId ?? get().selectedRobotId,
      });
    },
    setFloorMode: (floorMode) => set({ floorMode }),
    setFocusedFloor: (focusedFloor) => set({ focusedFloor }),
    setFloorSpacingScale: (scale) =>
      set({ floorSpacingScale: Math.min(6, Math.max(1, Math.round(scale * 10) / 10)) }),
    toggleExplodeFloors: () =>
      set((s) => ({ floorSpacingScale: s.floorSpacingScale <= 1.2 ? 4.0 : 1.0 })),
    setSceneStyle: (sceneStyle) => set({ sceneStyle }),
    toggleLayer: (k) => set((s) => ({ layers: { ...s.layers, [k]: !s.layers[k] } })),
    triggerCameraPreset: (cameraPreset) =>
      set((s) => ({ cameraPreset, cameraSeq: s.cameraSeq + 1 })),

    submitTask: (input) => {
      if (isSecondaryTab && channel) {
        channel.postMessage({ type: 'REMOTE_SUBMIT', input });
        return { ok: true, taskId: 'SYNCED' };
      }
      const res = hostEngine.submitTask(input);
      const snap = hostEngine.snapshot();
      set({ snapshot: snap, selectedTaskId: res.taskId ?? get().selectedTaskId });
      channel?.postMessage({ type: 'SNAPSHOT', snapshot: snap });
      return res;
    },

    sendCommand: (cmd) => {
      if (isSecondaryTab && channel) {
        channel.postMessage({ type: 'REMOTE_CMD', cmd });
        return { ok: true };
      }
      if (cmd.type === 'UPDATE_PARAMS') {
        currentParams = { ...currentParams, ...cmd.patch };
      }
      const res = hostEngine.command(cmd);
      const snap = hostEngine.snapshot();
      set({ snapshot: snap });
      channel?.postMessage({ type: 'SNAPSHOT', snapshot: snap });
      return res;
    },

    applyCustomMap: (map) => {
      currentMapData = structuredClone(map);
      get().resetSim();
    },
  };
});

// Host simulation loop (~20 Hz UI updates, 0.1s physics step accuracy)
let rafStarted = false;
export function startSimLoop(): void {
  if (rafStarted || typeof window === 'undefined' || isSecondaryTab) return;
  rafStarted = true;
  let lastTime = performance.now();
  let accumSimS = 0;
  let lastBroadcast = 0;

  const tick = (now: number) => {
    const dtReal = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;

    const state = useSimStore.getState();
    if (state.playing && state.activeMainView !== 'editor') {
      accumSimS += dtReal * state.speed;
      const steps = Math.floor(accumSimS / 0.1);
      if (steps > 0) {
        // Cap max steps per frame so high speeds stay responsive
        const cappedSteps = Math.min(steps, 40);
        hostEngine.step(cappedSteps * 0.1);
        accumSimS -= steps * 0.1;
        const snap = hostEngine.snapshot();
        useSimStore.setState({ snapshot: snap });
        if (now - lastBroadcast > 150) {
          lastBroadcast = now;
          channel?.postMessage({ type: 'SNAPSHOT', snapshot: snap });
        }
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
