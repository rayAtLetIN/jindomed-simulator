import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  StepForward,
  RotateCcw,
  SlidersHorizontal,
  Video,
  Globe,
  Sun,
  Moon,
  ChevronDown,
  Columns2,
  LayoutGrid,
  Wrench,
  ExternalLink,
  Gauge,
  BookOpen,
  FlaskConical,
  FileText,
  Gamepad2,
} from 'lucide-react';
import { useSimStore, type MainView } from '../../store/simStore';
import type { SimGroup } from '../../engine/types';
import { t, type Lang } from '../../i18n';

export const TopBar: React.FC = () => {
  const {
    snapshot,
    playing,
    speed,
    seed,
    scenarioId,
    group,
    lang,
    theme,
    layoutMode,
    activeMainView,
    presenterDrawerOpen,
    recordingMode,
    setPlaying,
    setSpeed,
    setSeed,
    selectScenario,
    setGroup,
    stepOnce,
    resetSim,
    setLang,
    setTheme,
    setLayoutMode,
    setActiveMainView,
    setPresenterDrawerOpen,
    setRecordingMode,
  } = useSimStore();

  const [openMenu, setOpenMenu] = useState<'playback' | 'tools' | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  if (recordingMode) {
    return (
      <div className="fixed top-3 right-3 z-50 flex items-center gap-2">
        <span className="px-3 py-1.5 rounded-full jm-glass text-xs font-mono font-bold text-jm-text">
          {snapshot.clockStr} · {speed}× · {t(lang, `topbar.mode.${group}`)}
        </span>
        <button
          onClick={() => setRecordingMode(false)}
          className="px-3 py-1.5 rounded-full bg-jindo-alert hover:opacity-90 text-xs font-bold text-white shadow"
        >
          {t(lang, 'topbar.exitRecord')}
        </button>
      </div>
    );
  }

  return (
    <header
      ref={barRef}
      className="h-14 shrink-0 jm-glass border-b border-jm-border px-4 flex items-center justify-between gap-3 relative z-30"
    >
      {/* Left: Brand Logo + Clock + Play/Pause + Playback Popover + Scenario + Dispatch Mode */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-2.5 pr-3 border-r border-jm-border shrink-0">
          <img
            src="./logo-jindomed.png"
            alt="JindoMed"
            className="h-8 w-auto object-contain bg-white rounded-lg px-1.5 py-0.5 shadow-sm border border-slate-200/80"
          />
          <div className="leading-tight hidden 2xl:block">
            <div className="text-sm font-extrabold text-jm-text tracking-tight">{t(lang, 'app.title')}</div>
            <div className="text-[11px] text-jm-textMuted">{t(lang, 'app.hospitalName')}</div>
          </div>
        </div>

        {/* Sim Clock */}
        <div className="px-3 py-1.5 rounded-full bg-jm-pill border border-jm-border font-mono text-sm font-bold text-jm-text tabular-nums shrink-0">
          {snapshot.clockStr}
        </div>

        {/* Play / Pause Primary Button */}
        <button
          onClick={() => setPlaying(!playing)}
          className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition shrink-0 ${
            playing
              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40'
              : 'bg-jindo-blue text-white shadow-sm hover:opacity-95'
          }`}
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{playing ? t(lang, 'topbar.pause') : t(lang, 'topbar.play')}</span>
        </button>

        {/* Playback Settings Popover (Speed, Step, Reset, Seed) */}
        <div className="relative shrink-0">
          <button
            onClick={() => setOpenMenu(openMenu === 'playback' ? null : 'playback')}
            className="px-2.5 py-1.5 rounded-full bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-xs font-semibold text-jm-text flex items-center gap-1.5 transition"
          >
            <Gauge className="w-3.5 h-3.5 text-jindo-blue" />
            <span className="font-mono">{speed}×</span>
            <ChevronDown className="w-3.5 h-3.5 text-jm-textMuted" />
          </button>

          {openMenu === 'playback' && (
            <div className="absolute left-0 top-11 w-64 jm-card rounded-2xl p-3.5 space-y-3 z-50">
              <div className="text-xs font-bold text-jm-text flex items-center justify-between">
                <span>{t(lang, 'topbar.playback')}</span>
                <span className="font-mono text-jindo-blue">{speed}×</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {([1, 5, 10, 20] as const).map((sp) => (
                  <button
                    key={sp}
                    onClick={() => setSpeed(sp)}
                    className={`py-1.5 rounded-lg text-xs font-mono font-bold transition ${
                      speed === sp ? 'bg-jindo-navy text-white' : 'bg-jm-pill text-jm-text hover:bg-jm-accentSoft'
                    }`}
                  >
                    {sp}×
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setPlaying(false);
                    stepOnce(1.0);
                  }}
                  className="flex-1 py-1.5 rounded-lg bg-jm-pill hover:bg-jm-accentSoft text-xs font-semibold text-jm-text flex items-center justify-center gap-1"
                >
                  <StepForward className="w-3.5 h-3.5" />
                  {t(lang, 'topbar.step')}
                </button>
                <button
                  onClick={() => {
                    resetSim();
                    setOpenMenu(null);
                  }}
                  className="flex-1 py-1.5 rounded-lg bg-jm-pill hover:bg-jm-accentSoft text-xs font-semibold text-jm-text flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t(lang, 'topbar.reset')}
                </button>
              </div>
              <label className="flex items-center justify-between gap-2 text-xs text-jm-textSub pt-1 border-t border-jm-border">
                <span>{t(lang, 'topbar.seed')}</span>
                <input
                  type="number"
                  value={seed}
                  onChange={(e) => setSeed(Number(e.target.value) || 20261216)}
                  className="w-28 bg-jm-cardMuted border border-jm-border rounded-lg px-2 py-1 text-xs text-jm-text font-mono"
                />
              </label>
            </div>
          )}
        </div>

        {/* Scenario Dropdown */}
        <select
          value={scenarioId}
          onChange={(e) => selectScenario(e.target.value as 'S1' | 'S2' | 'S3' | 'S3b' | 'free')}
          className="max-w-[165px] bg-jm-pill border border-jm-border rounded-full px-2.5 py-1.5 text-xs font-semibold text-jm-text focus:outline-none focus:border-jindo-blue cursor-pointer"
        >
          <option value="S1">{t(lang, 'topbar.scenario.S1')}</option>
          <option value="S2">{t(lang, 'topbar.scenario.S2')}</option>
          <option value="S3">{t(lang, 'topbar.scenario.S3')}</option>
          <option value="S3b">{t(lang, 'topbar.scenario.S3b')}</option>
          <option value="free">{t(lang, 'topbar.scenario.free')}</option>
        </select>

        {/* Dispatch Group Dropdown (B1) */}
        <select
          value={group}
          onChange={(e) => setGroup(e.target.value as SimGroup)}
          className={`max-w-[155px] rounded-full px-2.5 py-1.5 text-xs font-bold border focus:outline-none cursor-pointer ${
            group === 'smart'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
          }`}
        >
          <option value="smart">{t(lang, 'topbar.mode.smart')}</option>
          <option value="fair_forecast">{t(lang, 'topbar.mode.fair_forecast')}</option>
          <option value="fair_reactive">{t(lang, 'topbar.mode.fair_reactive')}</option>
          <option value="legacy">{t(lang, 'topbar.mode.legacy')}</option>
        </select>
      </div>

      {/* Right: All-in-One Subview Dropdown (when All-in-One) + Layout Toggle + Theme + Language + Tools */}
      <div className="flex items-center gap-2 shrink-0">
        {layoutMode === 'allinone' && (
          <select
            value={activeMainView}
            onChange={(e) => setActiveMainView(e.target.value as MainView)}
            className="bg-jindo-navy text-white rounded-full px-3 py-1.5 text-xs font-bold cursor-pointer focus:outline-none"
          >
            <option value="live">{t(lang, 'topbar.view.live')}</option>
            <option value="comparison">{t(lang, 'topbar.view.comparison')}</option>
            <option value="editor">{t(lang, 'topbar.view.editor')}</option>
          </select>
        )}

        {/* Paged vs All-in-One Layout Mode Pill */}
        <div className="flex items-center bg-jm-pill border border-jm-border rounded-full p-0.5">
          <button
            onClick={() => setLayoutMode('paged')}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1 transition ${
              layoutMode === 'paged' ? 'bg-jindo-navy text-white shadow-sm' : 'text-jm-textMuted hover:text-jm-text'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>{t(lang, 'topbar.layout.paged')}</span>
          </button>
          <button
            onClick={() => setLayoutMode('allinone')}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1 transition ${
              layoutMode === 'allinone' ? 'bg-jindo-navy text-white shadow-sm' : 'text-jm-textMuted hover:text-jm-text'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>{t(lang, 'topbar.layout.allinone')}</span>
          </button>
        </div>

        {/* Light / Dark Theme Toggle */}
        <button
          onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
          title={theme === 'light' ? t(lang, 'topbar.theme.dark') : t(lang, 'topbar.theme.light')}
          className="px-2.5 py-1.5 rounded-full bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-xs font-semibold text-jm-text flex items-center gap-1.5 transition"
        >
          {theme === 'light' ? <Sun className="w-3.5 h-3.5 text-amber-500" /> : <Moon className="w-3.5 h-3.5 text-sky-400" />}
          <span className="hidden md:inline">{t(lang, `topbar.theme.${theme}`)}</span>
        </button>

        {/* Language Dropdown */}
        <div className="flex items-center bg-jm-pill border border-jm-border rounded-full px-2 py-1">
          <Globe className="w-3.5 h-3.5 text-jindo-blue mr-1" />
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as Lang)}
            className="bg-transparent text-xs font-semibold text-jm-text focus:outline-none cursor-pointer"
          >
            <option value="en">EN</option>
            <option value="zh-TW">繁體</option>
            <option value="zh-CN">简体</option>
          </select>
        </div>

        {/* Tools Popover (Presenter Controls, 16:9 Record, Pop-out Nurse Tab) */}
        <div className="relative">
          <button
            onClick={() => setOpenMenu(openMenu === 'tools' ? null : 'tools')}
            className={`px-2.5 py-1.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition ${
              presenterDrawerOpen
                ? 'bg-jindo-blue border-jindo-blue text-white'
                : 'bg-jm-pill hover:bg-jm-accentSoft border-jm-border text-jm-text'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{t(lang, 'topbar.tools')}</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-70" />
          </button>

          {openMenu === 'tools' && (
            <div className="absolute right-0 top-11 w-56 jm-card rounded-2xl p-2 space-y-1 z-50">
              <button
                onClick={() => {
                  setPresenterDrawerOpen(!presenterDrawerOpen);
                  setOpenMenu(null);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-jm-accentSoft text-left text-xs font-semibold text-jm-text flex items-center gap-2"
              >
                <SlidersHorizontal className="w-4 h-4 text-jindo-blue" />
                <span>{t(lang, 'topbar.controls')}</span>
              </button>
              <button
                onClick={() => {
                  setRecordingMode(true);
                  setOpenMenu(null);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-jm-accentSoft text-left text-xs font-semibold text-jm-text flex items-center gap-2"
              >
                <Video className="w-4 h-4 text-jindo-alert" />
                <span>{t(lang, 'topbar.record')}</span>
              </button>
              <button
                onClick={() => {
                  window.open('?view=nurse&ward=2A', '_blank', 'noopener');
                  setOpenMenu(null);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-jm-accentSoft text-left text-xs font-semibold text-jm-text flex items-center gap-2"
              >
                <ExternalLink className="w-4 h-4 text-emerald-600" />
                <span>{t(lang, 'topbar.popoutNurse')}</span>
              </button>
              <div className="my-1 border-t border-jm-border" />
              <button
                onClick={() => {
                  window.open(`./guide/index.html?lang=${lang}`, '_blank', 'noopener');
                  setOpenMenu(null);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-jm-accentSoft text-left text-xs font-semibold text-jm-text flex items-center gap-2"
              >
                <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>{t(lang, 'topbar.openGuide')}</span>
              </button>
              <button
                onClick={() => {
                  window.open('./learn/index.html', '_blank', 'noopener');
                  setOpenMenu(null);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-jm-accentSoft text-left text-xs font-semibold text-jm-text flex items-center gap-2"
              >
                <BookOpen className="w-4 h-4 text-jindo-blue" />
                <span>{t(lang, 'topbar.openLearn')}</span>
              </button>
              <button
                onClick={() => {
                  window.open('./lab/index.html', '_blank', 'noopener');
                  setOpenMenu(null);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-jm-accentSoft text-left text-xs font-semibold text-jm-text flex items-center gap-2"
              >
                <FlaskConical className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <span>{t(lang, 'topbar.openLab')}</span>
              </button>
              <button
                onClick={() => {
                  window.open(`./arcade/index.html?lang=${lang}`, '_blank', 'noopener');
                  setOpenMenu(null);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-jm-accentSoft text-left text-xs font-semibold text-jm-text flex items-center gap-2"
              >
                <Gamepad2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>{t(lang, 'topbar.openArcade')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
