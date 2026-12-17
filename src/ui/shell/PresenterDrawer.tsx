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
    <div className="fixed top-16 right-4 z-40 w-80 max-h-[calc(100vh-5rem)] overflow-y-auto jm-glass rounded-2xl p-4 text-sm space-y-4">
      <div className="flex items-center justify-between border-b border-jm-border pb-2.5">
        <span className="font-bold text-jm-text flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-500" />
          {t(lang, 'topbar.controls')}
        </span>
        <button onClick={() => setPresenterDrawerOpen(false)} className="text-jm-textMuted hover:text-jm-text">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider text-jm-textMuted">
          {t(lang, 'console.inject')}
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            onClick={injectP0}
            className="px-2.5 py-2 rounded-xl bg-jindo-alert hover:opacity-90 text-white font-semibold flex items-center gap-1.5"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t(lang, 'console.inject.p0')}</span>
          </button>
          <button
            onClick={() => sendCommand({ type: 'CROWD_SURGE', zoneId: 'F1-Z-STREET', rho: 0.9, durationS: 300 })}
            className="px-2.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold flex items-center gap-1.5"
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t(lang, 'console.inject.crowd')}</span>
          </button>
          <button
            onClick={() => sendCommand({ type: 'ELEVATOR_QUEUE_OVERRIDE', elevatorId: 'L1', floor: 'F4', extraBeds: 4, extraPeople: 6 })}
            className="px-2.5 py-2 rounded-xl bg-jindo-blue hover:opacity-90 text-white font-semibold truncate"
          >
            {t(lang, 'console.inject.elevQ')}
          </button>
          <button
            onClick={() => sendCommand({ type: 'CLOSE_EDGE', edgeId: snapshot.map.edges[1]?.id ?? 'F1-E002', closed: true })}
            className="px-2.5 py-2 rounded-xl bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-jm-text font-semibold flex items-center gap-1.5"
          >
            <Ban className="w-3.5 h-3.5 text-jindo-alert shrink-0" />
            <span className="truncate">{t(lang, 'console.inject.closeEdge')}</span>
          </button>
          <button
            onClick={() => sendCommand({ type: 'ROBOT_ESTOP', robotId: snapshot.robots[0]?.id ?? 'JB-01', durationS: 60 })}
            className="px-2.5 py-2 rounded-xl bg-red-700 hover:bg-red-600 text-white font-semibold truncate"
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
            className="px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t(lang, 'console.inject.clearAll')}</span>
          </button>
        </div>
      </div>

      <div className="space-y-1.5 border-t border-jm-border pt-3 text-xs">
        <div className="flex justify-between text-jm-textSub font-medium">
          <span>{t(lang, 'presenter.bgRate')}</span>
          <span className="font-mono font-bold text-jindo-blue">{t(lang, 'presenter.perHour', { rate: bgRatePerHour })}</span>
        </div>
        <input
          type="range"
          min={0}
          max={40}
          step={2}
          value={bgRatePerHour}
          onChange={(e) => setBgRatePerHour(Number(e.target.value))}
          className="w-full accent-jindo-blue"
        />
      </div>

      <div className="space-y-2.5 border-t border-jm-border pt-3 text-xs">
        <div className="text-xs font-bold uppercase tracking-wider text-jm-textMuted">
          {t(lang, 'presenter.engineParams')}
        </div>
        {(
          [
            { key: 'alpha', label: t(lang, 'presenter.param.alpha'), min: 0, max: 4, step: 0.1, val: p.alpha },
            { key: 'beta', label: t(lang, 'presenter.param.beta'), min: 0, max: 10, step: 0.5, val: p.beta },
            { key: 'wP', label: t(lang, 'presenter.param.wP'), min: 0, max: 8, step: 0.5, val: p.wP },
            { key: 'kAgePerMin', label: t(lang, 'presenter.param.kAge'), min: 0, max: 15, step: 1, val: p.kAgePerMin },
            { key: 'replanLagThresholdS', label: t(lang, 'presenter.param.replanLag'), min: 5, max: 60, step: 5, val: p.replanLagThresholdS },
            { key: 'speedLoaded', label: t(lang, 'presenter.param.speedLoaded'), min: 0.3, max: 1.0, step: 0.05, val: p.speedLoaded },
          ] as const
        ).map((sl) => (
          <div key={sl.key} className="space-y-0.5">
            <div className="flex justify-between text-jm-textSub">
              <span>{sl.label}</span>
              <span className="font-mono font-bold text-jindo-blue">{sl.val}</span>
            </div>
            <input
              type="range"
              min={sl.min}
              max={sl.max}
              step={sl.step}
              value={sl.val}
              onChange={(e) => sendCommand({ type: 'UPDATE_PARAMS', patch: { [sl.key]: Number(e.target.value) } })}
              className="w-full accent-jindo-blue"
            />
          </div>
        ))}
      </div>
    </div>
  );
};
