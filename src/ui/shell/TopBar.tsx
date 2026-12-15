import React from 'react';
import {
  Play,
  Pause,
  StepForward,
  RotateCcw,
  SlidersHorizontal,
  Video,
  Globe,
  Cpu,
  Layers,
  Map as MapIcon,
} from 'lucide-react';
import { useSimStore, type MainView } from '../../store/simStore';
import { t, type Lang } from '../../i18n';

export const TopBar: React.FC = () => {
  const {
    snapshot,
    playing,
    speed,
    seed,
    scenarioId,
    mode,
    lang,
    activeMainView,
    presenterDrawerOpen,
    recordingMode,
    setPlaying,
    setSpeed,
    setSeed,
    selectScenario,
    setMode,
    stepOnce,
    resetSim,
    setLang,
    setActiveMainView,
    setPresenterDrawerOpen,
    setRecordingMode,
  } = useSimStore();

  if (recordingMode) {
    return (
      <div className="fixed top-2 right-2 z-50 flex items-center gap-2">
        <span className="px-2.5 py-1 rounded-md bg-slate-900/80 border border-slate-700 text-xs font-mono text-sky-300">
          {snapshot.clockStr} · {speed}× · {mode.toUpperCase()}
        </span>
        <button
          onClick={() => setRecordingMode(false)}
          className="px-2.5 py-1 rounded-md bg-rose-600/90 hover:bg-rose-500 text-xs font-semibold text-white shadow"
        >
          {t(lang, 'topbar.exitRecord')}
        </button>
      </div>
    );
  }

  return (
    <header className="h-12 shrink-0 bg-slate-900 border-b border-slate-800 px-3 flex items-center justify-between gap-2 overflow-x-auto">
      {/* Left: Brand Logo + Clock + Playback + Scenario + Mode */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="flex items-center gap-2 pr-2 border-r border-slate-800">
          <img src="./logo-jindomed.png" alt="JindoMed" className="h-7 w-auto object-contain bg-white rounded px-1 py-0.5" />
          <div className="leading-tight hidden xl:block">
            <div className="text-xs font-bold text-white tracking-wide">{t(lang, 'app.title')}</div>
            <div className="text-[10px] text-slate-400">{t(lang, 'app.hospitalName')}</div>
          </div>
        </div>

        {/* Sim Clock */}
        <div className="px-2.5 py-1 rounded-md bg-slate-950 border border-slate-700 font-mono text-sm font-bold text-sky-300 tabular-nums">
          {snapshot.clockStr}
        </div>

        {/* Playback Controls */}
        <div className="flex items-center gap-1 bg-slate-950/70 border border-slate-800 rounded-md p-0.5">
          <button
            onClick={() => setPlaying(!playing)}
            title={playing ? t(lang, 'topbar.pause') : t(lang, 'topbar.play')}
            className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 ${
              playing ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-600 text-white'
            }`}
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{playing ? t(lang, 'topbar.pause') : t(lang, 'topbar.play')}</span>
          </button>
          <button
            onClick={() => {
              setPlaying(false);
              stepOnce(1.0);
            }}
            title={t(lang, 'topbar.step')}
            className="p-1.5 rounded text-slate-300 hover:bg-slate-800"
          >
            <StepForward className="w-3.5 h-3.5" />
          </button>
          {([1, 5, 10, 20] as const).map((sp) => (
            <button
              key={sp}
              onClick={() => setSpeed(sp)}
              className={`px-1.5 py-0.5 rounded text-[11px] font-mono ${
                speed === sp ? 'bg-sky-600 text-white font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              {sp}×
            </button>
          ))}
          <button onClick={resetSim} title={t(lang, 'topbar.reset')} className="p-1.5 rounded text-slate-300 hover:bg-slate-800">
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Scenario Selector */}
        <select
          value={scenarioId}
          onChange={(e) => selectScenario(e.target.value as 'S1' | 'S2' | 'S3' | 'free')}
          className="bg-slate-950 border border-slate-700 rounded-md px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
        >
          <option value="S1">{t(lang, 'topbar.scenario.S1')}</option>
          <option value="S2">{t(lang, 'topbar.scenario.S2')}</option>
          <option value="S3">{t(lang, 'topbar.scenario.S3')}</option>
          <option value="free">{t(lang, 'topbar.scenario.free')}</option>
        </select>

        {/* Smart vs Baseline Toggle */}
        <div className="flex items-center rounded-md bg-slate-950 border border-slate-800 p-0.5">
          {(['smart', 'baseline'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold transition ${
                mode === m
                  ? m === 'smart'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-orange-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t(lang, `topbar.mode.${m}`)}
            </button>
          ))}
        </div>

        {/* Seed Input */}
        <label className="hidden 2xl:flex items-center gap-1 text-[11px] text-slate-400">
          <span>{t(lang, 'topbar.seed')}</span>
          <input
            type="number"
            value={seed}
            onChange={(e) => setSeed(Number(e.target.value) || 20261216)}
            className="w-20 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-xs text-slate-200 font-mono"
          />
        </label>
      </div>

      {/* Right: Button 1 / 2 / 3 (3 Primary Views) + Controls + Record + Language */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center bg-slate-950 border border-slate-700 rounded-lg p-0.5">
          {(
            [
              { id: 'live', icon: Cpu, key: 'topbar.view.live' },
              { id: 'comparison', icon: Layers, key: 'topbar.view.comparison' },
              { id: 'editor', icon: MapIcon, key: 'topbar.view.editor' },
            ] as { id: MainView; icon: React.ElementType; key: string }[]
          ).map(({ id, icon: Icon, key }) => (
            <button
              key={id}
              onClick={() => setActiveMainView(id)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition ${
                activeMainView === id
                  ? 'bg-sky-600 text-white shadow'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t(lang, key)}</span>
            </button>
          ))}
        </div>

        <button
          onClick={() => setPresenterDrawerOpen(!presenterDrawerOpen)}
          className={`px-2 py-1 rounded-md text-xs font-medium border flex items-center gap-1 ${
            presenterDrawerOpen
              ? 'bg-indigo-600 border-indigo-400 text-white'
              : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
          }`}
          title={t(lang, 'topbar.controls')}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{t(lang, 'topbar.controls')}</span>
        </button>

        <button
          onClick={() => setRecordingMode(true)}
          className="px-2 py-1 rounded-md text-xs font-medium bg-slate-950 border border-slate-700 text-slate-300 hover:bg-slate-800 flex items-center gap-1"
          title={t(lang, 'topbar.record')}
        >
          <Video className="w-3.5 h-3.5 text-rose-400" />
        </button>

        {/* Language Switcher */}
        <div className="flex items-center bg-slate-950 border border-slate-700 rounded-md p-0.5">
          <Globe className="w-3 h-3 text-slate-400 mx-1" />
          {(
            [
              { code: 'en', label: 'EN' },
              { code: 'zh-TW', label: '繁' },
              { code: 'zh-CN', label: '简' },
            ] as { code: Lang; label: string }[]
          ).map((l) => (
            <button
              key={l.code}
              onClick={() => setLang(l.code)}
              className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                lang === l.code ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
};
