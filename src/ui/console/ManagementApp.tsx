import React from 'react';
import {
  AlertOctagon,
  Battery,
  Check,
  Home,
  LocateFixed,
  OctagonAlert,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { useSimStore } from '../../store/simStore';
import { t, tFloor, tRobotState, tStatus } from '../../i18n';

export const ManagementApp: React.FC = () => {
  const {
    snapshot,
    lang,
    selectTask,
    selectRobot,
    sendCommand,
    submitTask,
    triggerCameraPreset,
  } = useSimStore();

  const sortedTasks = [...snapshot.tasks].sort((a, b) => (b.dynamicScore ?? 0) - (a.dynamicScore ?? 0));

  const injectEmergency = () => {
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
        createdBy: 'CTRL-DISP',
        source: 'scenario',
        autoConfirmAfterS: 10,
      });
    }
  };

  return (
    <div className="h-full overflow-y-auto p-3.5 space-y-4 bg-jm-card text-xs">
      {/* Live KPI Summary Cards */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-jm-textMuted">{t(lang, 'console.kpi')}</span>
          <span className="text-[11px] text-jm-textMuted">{t(lang, 'app.disclaimer')}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: t(lang, 'kpi.avgCompletion'), val: `${snapshot.kpi.avgCompletionMin}`, col: 'text-jindo-blue' },
            { label: t(lang, 'kpi.p0p1Resp'), val: `${snapshot.kpi.avgP0P1ResponseMin}`, col: 'text-emerald-600 dark:text-emerald-400' },
            { label: t(lang, 'kpi.collisions'), val: `${snapshot.kpi.collisionCount}`, col: snapshot.kpi.collisionCount === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-jindo-alert' },
            { label: t(lang, 'kpi.elevMae'), val: `${snapshot.kpi.elevatorPredMaeMin}`, col: 'text-jm-text' },
            { label: t(lang, 'kpi.deadlocks'), val: `${snapshot.kpi.deadlockResolvedCount}`, col: 'text-amber-600 dark:text-amber-400' },
            { label: t(lang, 'kpi.utilization'), val: `${snapshot.kpi.robotUtilizationPct}%`, col: 'text-jindo-blue' },
          ].map((k) => (
            <div key={k.label} className="p-2.5 rounded-2xl bg-jm-cardMuted border border-jm-border">
              <div className="text-[11px] text-jm-textMuted truncate">{k.label}</div>
              <div className={`text-base font-extrabold font-mono ${k.col}`}>{k.val}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Quick Event Injection */}
      <div className="space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider text-jm-textMuted flex items-center gap-1">
          <Zap className="w-3.5 h-3.5 text-amber-500" />
          {t(lang, 'console.inject')}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={injectEmergency} className="px-2.5 py-2 rounded-xl bg-jindo-alert hover:opacity-90 text-white font-bold">
            {t(lang, 'console.inject.p0')}
          </button>
          <button
            onClick={() => sendCommand({ type: 'CROWD_SURGE', zoneId: 'F2-Z-STREET', rho: 0.9, durationS: 300 })}
            className="px-2.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold"
          >
            {t(lang, 'console.inject.crowd')}
          </button>
          <button
            onClick={() => sendCommand({ type: 'ELEVATOR_QUEUE_OVERRIDE', elevatorId: 'L1', floor: 'F4', extraBeds: 4, extraPeople: 6 })}
            className="px-2.5 py-2 rounded-xl bg-jindo-blue hover:opacity-90 text-white font-bold"
          >
            {t(lang, 'console.inject.elevQ')}
          </button>
          <button
            onClick={() => sendCommand({ type: 'CLOSE_EDGE', edgeId: snapshot.map.edges[1]?.id ?? 'F1-E002', closed: true })}
            className="px-2.5 py-2 rounded-xl bg-jm-pill hover:bg-jm-accentSoft border border-jm-border text-jm-text font-bold"
          >
            {t(lang, 'console.inject.closeEdge')}
          </button>
        </div>
      </div>

      {/* Fleet Task Queue */}
      <div className="space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider text-jm-textMuted">
          {t(lang, 'console.tasks')} ({sortedTasks.length})
        </div>
        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
          {sortedTasks.map((tk) => (
            <div
              key={tk.taskId}
              onClick={() => {
                selectTask(tk.taskId);
                if (tk.robotId) triggerCameraPreset(3);
              }}
              className="p-2.5 rounded-2xl bg-jm-cardMuted hover:border-jindo-blue border border-jm-border cursor-pointer flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${tk.priority === 'P0' ? 'bg-jindo-alert text-white' : 'bg-jindo-navy text-white'}`}>
                    {tk.priority}
                  </span>
                  <span className="font-mono font-bold text-jm-text">{tk.taskId}</span>
                  <span className="text-[11px] text-jindo-blue font-mono font-bold">
                    {t(lang, 'console.scoreShort', { score: Math.round(tk.dynamicScore ?? 0) })}
                  </span>
                </div>
                <div className="text-xs text-jm-textSub truncate mt-0.5">
                  {tk.originLabel} → {tk.destLabel}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span className="px-2 py-0.5 rounded-full bg-jm-pill text-[10px] text-jindo-blue font-bold">{tStatus(lang, tk.status)}</span>
                {tk.priority !== 'P0' && !['DONE', 'CANCELLED'].includes(tk.status) && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      sendCommand({ type: 'OVERRIDE_PRIORITY', taskId: tk.taskId, priority: 'P0', reason: 'Dispatcher Escalation' });
                    }}
                    title={t(lang, 'console.escalateP0')}
                    className="p-1.5 rounded-lg bg-red-500/15 hover:bg-jindo-alert text-jindo-alert hover:text-white"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Robot Fleet Control */}
      <div className="space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider text-jm-textMuted">
          {t(lang, 'console.robots')} ({snapshot.robots.length})
        </div>
        <div className="space-y-1.5">
          {snapshot.robots.map((r) => (
            <div
              key={r.id}
              onClick={() => selectRobot(r.id)}
              className="p-2.5 rounded-2xl bg-jm-cardMuted border border-jm-border flex items-center justify-between gap-2 cursor-pointer hover:border-jindo-blue"
            >
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold text-jm-text">{r.id}</span>
                  {r.isolationCapable && <span className="px-1.5 py-0.5 rounded-full bg-pink-500/15 text-pink-600 text-[10px] font-bold">{t(lang, 'common.isoBadge')}</span>}
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-jindo-accentSoft text-jindo-blue font-bold">{tRobotState(lang, r.state)}</span>
                  <span className="text-[11px] text-jm-textMuted">{tFloor(lang, r.floor)}</span>
                </div>
                <div className="text-[11px] text-jm-textMuted flex items-center gap-2 mt-0.5">
                  <span className="flex items-center gap-0.5"><Battery className="w-3.5 h-3.5 text-emerald-500" /> {Math.round(r.battery)}%</span>
                  <span>{r.taskId ?? t(lang, 'console.noTask')}</span>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    selectRobot(r.id);
                    triggerCameraPreset(3);
                  }}
                  className="p-1.5 rounded-xl bg-jm-pill hover:bg-jm-accentSoft text-jindo-blue"
                  title={t(lang, 'paged.locate3d')}
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                </button>
                {r.state === 'ESTOP' ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      sendCommand({ type: 'ROBOT_CLEAR_ESTOP', robotId: r.id });
                    }}
                    className="px-2 py-1 rounded-xl bg-emerald-600 text-white text-[11px] font-bold"
                  >
                    {t(lang, 'console.clearEstopShort')}
                  </button>
                ) : (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      sendCommand({ type: 'ROBOT_ESTOP', robotId: r.id, durationS: 120 });
                    }}
                    className="p-1.5 rounded-xl bg-red-500/15 hover:bg-jindo-alert text-jindo-alert hover:text-white"
                    title={t(lang, 'paged.estop')}
                  >
                    <OctagonAlert className="w-3.5 h-3.5" />
                  </button>
                )}
                {!r.taskId && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      sendCommand({ type: 'ROBOT_SEND_HOME', robotId: r.id });
                    }}
                    className="p-1.5 rounded-xl bg-jm-pill hover:bg-jm-accentSoft text-jm-textSub"
                    title={t(lang, 'paged.sendHome')}
                  >
                    <Home className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Alert Center */}
      <div className="space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider text-jm-textMuted flex items-center gap-1">
          <AlertOctagon className="w-3.5 h-3.5 text-jindo-alert" />
          {t(lang, 'console.alerts')} ({snapshot.alerts.filter((a) => !a.acknowledged).length})
        </div>
        <div className="space-y-1.5 max-h-36 overflow-y-auto">
          {snapshot.alerts.length === 0 ? (
            <div className="text-xs text-jm-textMuted">{t(lang, 'console.noAlerts')}</div>
          ) : (
            snapshot.alerts.slice(0, 12).map((al) => (
              <div
                key={al.id}
                className={`p-2.5 rounded-2xl border text-xs flex items-start justify-between gap-2 ${
                  al.acknowledged
                    ? 'bg-jm-cardMuted border-jm-border text-jm-textMuted'
                    : al.level === 'critical'
                      ? 'bg-red-500/10 border-jindo-alert/50 text-jindo-alert font-medium'
                      : 'bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-300'
                }`}
              >
                <div>
                  <span className="font-mono text-[10px] mr-1.5">[{Math.round(al.t)}s {al.code}]</span>
                  <span>{al.text}</span>
                </div>
                {!al.acknowledged && (
                  <button
                    onClick={() => sendCommand({ type: 'ACKNOWLEDGE_ALERT', alertId: al.id })}
                    className="p-1 rounded-lg bg-jm-pill text-emerald-600 shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
