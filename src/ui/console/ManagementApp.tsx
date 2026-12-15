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
import { t } from '../../i18n';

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
    <div className="h-full overflow-y-auto p-3 space-y-3 bg-slate-900 text-xs">
      {/* Live KPI Summary Cards */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{t(lang, 'console.kpi')}</span>
          <span className="text-[10px] text-slate-500">{t(lang, 'app.disclaimer')}</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { label: t(lang, 'kpi.avgCompletion'), val: `${snapshot.kpi.avgCompletionMin}`, col: 'text-sky-300' },
            { label: t(lang, 'kpi.p0p1Resp'), val: `${snapshot.kpi.avgP0P1ResponseMin}`, col: 'text-emerald-300' },
            { label: t(lang, 'kpi.collisions'), val: `${snapshot.kpi.collisionCount}`, col: snapshot.kpi.collisionCount === 0 ? 'text-emerald-400' : 'text-red-400' },
            { label: t(lang, 'kpi.elevMae'), val: `${snapshot.kpi.elevatorPredMaeMin}`, col: 'text-indigo-300' },
            { label: t(lang, 'kpi.deadlocks'), val: `${snapshot.kpi.deadlockResolvedCount}`, col: 'text-amber-300' },
            { label: t(lang, 'kpi.utilization'), val: `${snapshot.kpi.robotUtilizationPct}%`, col: 'text-cyan-300' },
          ].map((k) => (
            <div key={k.label} className="p-2 rounded-lg bg-slate-950/80 border border-slate-800">
              <div className="text-[10px] text-slate-400 truncate">{k.label}</div>
              <div className={`text-sm font-bold font-mono ${k.col}`}>{k.val}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Quick Event Injection */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
          <Zap className="w-3.5 h-3.5 text-amber-400" />
          {t(lang, 'console.inject')}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button onClick={injectEmergency} className="px-2 py-1.5 rounded bg-rose-600/80 hover:bg-rose-600 text-white font-semibold">
            {t(lang, 'console.inject.p0')}
          </button>
          <button
            onClick={() => sendCommand({ type: 'CROWD_SURGE', zoneId: 'F2-Z-STREET', rho: 0.9, durationS: 300 })}
            className="px-2 py-1.5 rounded bg-amber-600/80 hover:bg-amber-600 text-white font-semibold"
          >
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
            className="px-2 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-white font-semibold"
          >
            {t(lang, 'console.inject.closeEdge')}
          </button>
        </div>
      </div>

      {/* Fleet Task Queue */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {t(lang, 'console.tasks')} ({sortedTasks.length})
        </div>
        <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
          {sortedTasks.map((tk) => (
            <div
              key={tk.taskId}
              onClick={() => {
                selectTask(tk.taskId);
                if (tk.robotId) triggerCameraPreset(3);
              }}
              className="p-2 rounded-lg bg-slate-950/75 hover:bg-slate-800/80 border border-slate-800 cursor-pointer flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className={`px-1 rounded text-[10px] font-bold ${tk.priority === 'P0' ? 'bg-red-600 text-white' : 'bg-sky-700 text-white'}`}>
                    {tk.priority}
                  </span>
                  <span className="font-mono font-bold text-white">{tk.taskId}</span>
                  <span className="text-[10px] text-amber-300 font-mono">S={Math.round(tk.dynamicScore ?? 0)}</span>
                </div>
                <div className="text-[11px] text-slate-300 truncate">
                  {tk.originLabel} → {tk.destLabel}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-sky-300">{tk.status}</span>
                {tk.priority !== 'P0' && !['DONE', 'CANCELLED'].includes(tk.status) && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      sendCommand({ type: 'OVERRIDE_PRIORITY', taskId: tk.taskId, priority: 'P0', reason: 'Dispatcher Escalation' });
                    }}
                    title="Escalate to P0"
                    className="p-1 rounded bg-red-900/60 hover:bg-red-700 text-red-200"
                  >
                    <ShieldAlert className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Robot Fleet Control */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {t(lang, 'console.robots')} ({snapshot.robots.length})
        </div>
        <div className="space-y-1">
          {snapshot.robots.map((r) => (
            <div
              key={r.id}
              onClick={() => selectRobot(r.id)}
              className="p-2 rounded-lg bg-slate-950/75 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer hover:border-sky-500/50"
            >
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-white">{r.id}</span>
                  {r.isolationCapable && <span className="px-1 rounded bg-pink-900/80 text-pink-200 text-[9px]">ISO</span>}
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-sky-300">{r.state}</span>
                  <span className="text-[10px] text-slate-400">{r.floor}</span>
                </div>
                <div className="text-[10px] text-slate-400 flex items-center gap-2 mt-0.5">
                  <span className="flex items-center gap-0.5"><Battery className="w-3 h-3 text-emerald-400" /> {Math.round(r.battery)}%</span>
                  <span>{r.taskId ?? 'No task'}</span>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    selectRobot(r.id);
                    triggerCameraPreset(3);
                  }}
                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300"
                  title="Locate in 3D"
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                </button>
                {r.state === 'ESTOP' ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      sendCommand({ type: 'ROBOT_CLEAR_ESTOP', robotId: r.id });
                    }}
                    className="px-1.5 py-1 rounded bg-emerald-700 text-white text-[10px] font-semibold"
                  >
                    Clear
                  </button>
                ) : (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      sendCommand({ type: 'ROBOT_ESTOP', robotId: r.id, durationS: 120 });
                    }}
                    className="p-1 rounded bg-red-900/70 hover:bg-red-700 text-red-200"
                    title="E-Stop"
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
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                    title="Send Home"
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
      <div className="space-y-1.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
          <AlertOctagon className="w-3.5 h-3.5 text-rose-400" />
          {t(lang, 'console.alerts')} ({snapshot.alerts.filter((a) => !a.acknowledged).length})
        </div>
        <div className="space-y-1 max-h-36 overflow-y-auto">
          {snapshot.alerts.length === 0 ? (
            <div className="text-[11px] text-slate-500">No active alerts</div>
          ) : (
            snapshot.alerts.slice(0, 12).map((al) => (
              <div
                key={al.id}
                className={`p-2 rounded-lg border text-[11px] flex items-start justify-between gap-2 ${
                  al.acknowledged
                    ? 'bg-slate-950/40 border-slate-800 text-slate-500'
                    : al.level === 'critical'
                      ? 'bg-red-950/70 border-red-600/60 text-red-200'
                      : 'bg-amber-950/60 border-amber-600/50 text-amber-200'
                }`}
              >
                <div>
                  <span className="font-mono text-[10px] mr-1.5">[{Math.round(al.t)}s {al.code}]</span>
                  <span>{al.text}</span>
                </div>
                {!al.acknowledged && (
                  <button
                    onClick={() => sendCommand({ type: 'ACKNOWLEDGE_ALERT', alertId: al.id })}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 shrink-0"
                  >
                    <Check className="w-3 h-3" />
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
