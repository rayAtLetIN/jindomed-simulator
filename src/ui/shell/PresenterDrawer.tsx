import React from 'react';
import { X, Zap, AlertTriangle, Users, Ban, RotateCcw } from 'lucide-react';
import { useSimStore } from '../../store/simStore';
import { t } from '../../i18n';

export const PresenterDrawer: React.FC = () => {
  const {
    presenterDrawerOpen,
    setPresenterDrawerOpen,
    snapshot,
    lang,
    bgRatePerHour,
    setBgRatePerHour,
    sendCommand,
    submitTask,
  } = useSimStore();

  if (!presenterDrawerOpen) return null;

  const p = snapshot.params;

  const injectP0 = () => {
    const bed = snapshot.map.nodes.find((n) => n.type === 'bed' && n.ward === '2B') ?? snapshot.map.nodes.find((n) => n.type === 'bed');
    const dept = snapshot.map.nodes.find((n) => n.dept === 'OR-2F') ?? snapshot.map.nodes.find((n) => n.type === 'dept');
    if (bed && dept) {
      submitTask({
        type: 'surgery',
        originNode: bed.id,
        destNode: dept.id,
        bedId: bed.beds?.[0] ?? '2B-01',
        priority: 'P0',
        clinicalFlags: { escort: true, oxygen: true, isolation: false, infusionPump: false },
        createdBy: 'DEMO-P0',
        source: 'scenario',
        autoConfirmAfterS: 10,
      });
    }
  };

  return (
    <div className="fixed top-12 right-3 z-40 w-80 max-h-[calc(100vh-4rem)] overflow-y-auto bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-xl shadow-2xl p-3.5 text-xs space-y-4">
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <span className="font-bold text-white flex items-center gap-1.5">
          <Zap className="w-4 h-4 text-amber-400" />
          {t(lang, 'topbar.controls')}
        </span>
        <button onClick={() => setPresenterDrawerOpen(false)} className="text-slate-400 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Fault / Scenario Injection */}
      <div className="space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t(lang, 'console.inject')}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={injectP0}
            className="px-2 py-1.5 rounded bg-rose-600/80 hover:bg-rose-600 text-white font-semibold flex items-center gap-1"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {t(lang, 'console.inject.p0')}
          </button>
          <button
            onClick={() => sendCommand({ type: 'CROWD_SURGE', zoneId: 'F1-Z-STREET', rho: 0.9, durationS: 300 })}
            className="px-2 py-1.5 rounded bg-amber-600/80 hover:bg-amber-600 text-white font-semibold flex items-center gap-1"
          >
            <Users className="w-3.5 h-3.5" />
            {t(lang, 'console.inject.crowd')}
          </button>
          <button
            onClick={() => sendCommand({ type: 'ELEVATOR_QUEUE_OVERRIDE', elevatorId: 'L1', floor: 'F4', extraBeds: 4, extraPeople: 6 })}
            className="px-2 py-1.5 rounded bg-sky-700 hover:bg-sky-600 text-white font-semibold"
          >
            {t(lang, 'console.inject.elevQ')}
          </button>
          <button
            onClick={() => sendCommand({ type: 'CLOSE_EDGE', edgeId: snapshot.map.edges[1]?.id ?? 'F1-E002', closed: true })}
            className="px-2 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-white font-semibold flex items-center gap-1"
          >
            <Ban className="w-3.5 h-3.5 text-rose-400" />
            {t(lang, 'console.inject.closeEdge')}
          </button>
          <button
            onClick={() => sendCommand({ type: 'ROBOT_ESTOP', robotId: snapshot.robots[0]?.id ?? 'JB-01', durationS: 60 })}
            className="px-2 py-1.5 rounded bg-red-800/80 hover:bg-red-700 text-white font-semibold"
          >
            {t(lang, 'console.inject.estop')}
          </button>
          <button
            onClick={() => {
              sendCommand({ type: 'CLOSE_EDGE', edgeId: snapshot.map.edges[1]?.id ?? 'F1-E002', closed: false });
              sendCommand({ type: 'ELEVATOR_FAULT', elevatorId: 'L1', fault: false });
              snapshot.robots.forEach((r) => {
                if (r.state === 'ESTOP') sendCommand({ type: 'ROBOT_CLEAR_ESTOP', robotId: r.id });
              });
            }}
            className="px-2 py-1.5 rounded bg-emerald-700/80 hover:bg-emerald-600 text-white font-semibold flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t(lang, 'console.inject.clearAll')}
          </button>
        </div>
      </div>

      {/* Background Tasks Slider (Free Mode) */}
      <div className="space-y-1 border-t border-slate-800 pt-3">
        <div className="flex justify-between text-slate-300">
          <span>Background Orders / hr (Free Mode)</span>
          <span className="font-mono text-sky-300">{bgRatePerHour}/hr</span>
        </div>
        <input
          type="range"
          min={0}
          max={40}
          step={2}
          value={bgRatePerHour}
          onChange={(e) => setBgRatePerHour(Number(e.target.value))}
          className="w-full accent-sky-500"
        />
      </div>

      {/* Engine Parameter Sliders (Spec 8) */}
      <div className="space-y-2.5 border-t border-slate-800 pt-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Engine Parameters (params.ts)
        </div>

        {(
          [
            { key: 'alpha', label: 'Congestion α', min: 0, max: 4, step: 0.1, val: p.alpha },
            { key: 'beta', label: 'Turn Penalty β (s)', min: 0, max: 10, step: 0.5, val: p.beta },
            { key: 'wP', label: 'Priority Weight w_p', min: 0, max: 8, step: 0.5, val: p.wP },
            { key: 'kAgePerMin', label: 'Aging k_age (/min)', min: 0, max: 15, step: 1, val: p.kAgePerMin },
            { key: 'replanLagThresholdS', label: 'Replan Lag (s)', min: 5, max: 60, step: 5, val: p.replanLagThresholdS },
            { key: 'speedLoaded', label: 'Loaded Speed (m/s)', min: 0.3, max: 1.0, step: 0.05, val: p.speedLoaded },
          ] as const
        ).map((sl) => (
          <div key={sl.key} className="space-y-0.5">
            <div className="flex justify-between text-slate-300">
              <span>{sl.label}</span>
              <span className="font-mono text-emerald-300">{sl.val}</span>
            </div>
            <input
              type="range"
              min={sl.min}
              max={sl.max}
              step={sl.step}
              value={sl.val}
              onChange={(e) => sendCommand({ type: 'UPDATE_PARAMS', patch: { [sl.key]: Number(e.target.value) } })}
              className="w-full accent-emerald-500"
            />
          </div>
        ))}
      </div>
    </div>
  );
};
