import React, { useEffect, useState } from 'react';
import { Activity, Cpu, GitBranch, ListOrdered, Radio, Route as RouteIcon } from 'lucide-react';
import { useSimStore, type ServiceTab } from '../../store/simStore';
import {
  t,
  tDecisionReason,
  tElevDoor,
  tElevMotion,
  tRouteAction,
  tRouteExplain,
  tStatus,
  tTimelineEvent,
} from '../../i18n';
import { findWaitGraphCycle } from '../../engine/traffic/trafficManager';

export const ServiceLayerPanel: React.FC = () => {
  const {
    snapshot,
    lang,
    serviceTab,
    setServiceTab,
    selectedRobotId,
    selectedTaskId,
    selectTask,
    selectRobot,
    moduleActivity,
  } = useSimStore();

  const [nowTick, setNowTick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const tabs: { id: ServiceTab; icon: React.ElementType; key: string }[] = [
    { id: 'tasks', icon: ListOrdered, key: 'service.tab.tasks' },
    { id: 'dispatch', icon: Cpu, key: 'service.tab.dispatch' },
    { id: 'path', icon: RouteIcon, key: 'service.tab.path' },
    { id: 'traffic', icon: GitBranch, key: 'service.tab.traffic' },
    { id: 'monitor', icon: Radio, key: 'service.tab.monitor' },
  ];

  const queuedTasks = snapshot.tasks
    .filter((tk) => ['QUEUED', 'ASSIGNED', 'TO_PICKUP'].includes(tk.status))
    .sort((a, b) => (b.dynamicScore ?? 0) - (a.dynamicScore ?? 0));

  const latestCostDecision = snapshot.decisions.find((d) => d.costTable);
  const focusRobot =
    snapshot.robots.find((r) => r.id === selectedRobotId) ??
    snapshot.robots.find((r) => r.route) ??
    snapshot.robots[0];
  const focusTask =
    snapshot.tasks.find((tk) => tk.taskId === (selectedTaskId ?? focusRobot?.taskId)) ??
    snapshot.tasks[0];

  const waitEdges = snapshot.traffic.waitEdges;
  const activeCycle = findWaitGraphCycle(waitEdges);
  const cycleSet = new Set(activeCycle ?? []);

  return (
    <div className="h-full flex flex-col bg-jm-card border-t border-jm-border overflow-hidden">
      {/* Header + 5 Service Layer Tabs */}
      <div className="px-4 pt-2.5 pb-0 border-b border-jm-border bg-jm-cardMuted shrink-0">
        <div className="flex items-center justify-between mb-2 pr-8">
          <div className="text-xs font-extrabold text-jm-text flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-jindo-blue" />
            <span>{t(lang, 'service.header')}</span>
          </div>
          <span className="text-xs text-jm-textMuted font-mono">
            {t(lang, 'service.summaryBar', {
              mode: t(lang, `topbar.mode.${snapshot.group ?? snapshot.mode}`),
              active: snapshot.kpi.activeTasks,
              done: snapshot.kpi.completedTasks,
            })}
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {tabs.map(({ id, icon: Icon, key }) => {
            const active = serviceTab === id;
            const pulsed = nowTick - (moduleActivity[id] ?? 0) < 1200;
            return (
              <button
                key={id}
                onClick={() => setServiceTab(id)}
                className={`px-3.5 py-2 rounded-t-xl text-xs font-bold flex items-center gap-1.5 border border-b-0 transition whitespace-nowrap ${
                  active
                    ? 'bg-jm-card border-jm-border text-jindo-blue shadow-sm'
                    : 'bg-transparent border-transparent text-jm-textMuted hover:text-jm-text'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t(lang, key)}</span>
                <span
                  className={`w-2 h-2 rounded-full transition ${
                    pulsed ? 'bg-emerald-500 shadow-[0_0_6px_#22c55e]' : 'bg-jm-border'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-4 text-xs">
        {serviceTab === 'tasks' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-jm-textSub flex items-center justify-between">
                <span>{t(lang, 'service.tasks.queueTitle')}</span>
                <span className="font-mono text-jindo-blue">k_age={snapshot.params.kAgePerMin}/m</span>
              </div>
              {queuedTasks.length === 0 ? (
                <div className="p-4 rounded-2xl bg-jm-cardMuted border border-jm-border text-jm-textMuted">
                  {t(lang, 'service.tasks.empty')}
                </div>
              ) : (
                queuedTasks.map((tk) => {
                  const sb = tk.scoreBreakdown ?? {
                    base: snapshot.params.baseScores[tk.priority],
                    age: 0,
                    due: 0,
                    total: snapshot.params.baseScores[tk.priority],
                  };
                  const maxBar = Math.max(1000, sb.total);
                  return (
                    <div
                      key={tk.taskId}
                      onClick={() => selectTask(tk.taskId)}
                      className="p-3 rounded-2xl bg-jm-cardMuted border border-jm-border hover:border-jindo-blue cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-jm-text">
                          {tk.taskId} <span className="text-jindo-blue">[{tk.priority}]</span>
                        </span>
                        <span className="font-mono text-amber-600 dark:text-amber-300 font-extrabold">
                          {t(lang, 'service.tasks.score', { total: sb.total.toFixed(1) })}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-jm-pill overflow-hidden flex">
                        <div style={{ width: `${(sb.base / maxBar) * 100}%` }} className="bg-jindo-navy" />
                        <div style={{ width: `${(sb.age / maxBar) * 100}%` }} className="bg-emerald-500" />
                        <div style={{ width: `${(sb.due / maxBar) * 100}%` }} className="bg-amber-500" />
                      </div>
                      <div className="text-[11px] text-jm-textMuted flex justify-between">
                        <span>{t(lang, 'service.tasks.scoreBreakdown', { base: sb.base, age: sb.age, due: sb.due })}</span>
                        <span className="font-semibold text-jm-textSub">{tStatus(lang, tk.status)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-bold text-jm-textSub">
                {t(lang, 'service.tasks.transitions')} {focusTask ? `(${focusTask.taskId})` : ''}
              </div>
              <div className="space-y-1.5 max-h-52 overflow-y-auto bg-jm-cardMuted border border-jm-border rounded-2xl p-3">
                {(focusTask?.timeline ?? []).slice().reverse().map((tl, idx) => (
                  <div key={idx} className="flex gap-2.5 text-xs border-b border-jm-border/60 pb-1.5 last:border-0">
                    <span className="font-mono text-jindo-blue w-10 shrink-0 font-bold">
                      {t(lang, 'unit.secShort', { val: Math.round(tl.t) })}
                    </span>
                    <span className="font-bold text-jm-text w-24 shrink-0">{tTimelineEvent(lang, tl.event)}</span>
                    <span className="text-jm-textSub truncate">{tl.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {serviceTab === 'dispatch' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-jm-textSub">
                {t(lang, 'service.dispatch.matrixTitle')}
              </div>
              {latestCostDecision?.costTable ? (
                <div className="overflow-x-auto bg-jm-cardMuted border border-jm-border rounded-2xl p-3">
                  <table className="w-full text-xs font-mono">
                    <thead>
                      <tr className="text-jm-textMuted border-b border-jm-border">
                        <th className="text-left py-1.5 pr-2">{t(lang, 'service.dispatch.robotTask')}</th>
                        {latestCostDecision.costTable.tasks.map((tid) => (
                          <th key={tid} className="text-right px-2 py-1.5">{tid.slice(-4)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {latestCostDecision.costTable.robots.map((rid, rIdx) => (
                        <tr key={rid} className="border-b border-jm-border/50 last:border-0">
                          <td className="py-1.5 pr-2 font-bold text-jm-text">{rid}</td>
                          {latestCostDecision.costTable!.matrix[rIdx].map((val, cIdx) => {
                            const chosen = latestCostDecision.costTable!.chosenPairs.some(
                              ([cr, cc]) => cr === rIdx && cc === cIdx
                            );
                            const eta = latestCostDecision.costTable!.etaMatrixMin[rIdx][cIdx];
                            return (
                              <td
                                key={cIdx}
                                className={`text-right px-2 py-1.5 rounded-lg ${
                                  chosen
                                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-extrabold ring-1 ring-emerald-500/60'
                                    : val >= 1e5
                                      ? 'text-jm-textMuted opacity-50'
                                      : 'text-jm-textSub'
                                }`}
                              >
                                {val >= 1e5 ? t(lang, 'service.dispatch.inelig') : `${val.toFixed(1)} (${t(lang, 'unit.minShort', { val: eta })})`}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-jm-cardMuted border border-jm-border text-jm-textMuted">
                  {t(lang, 'service.dispatch.awaiting')}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-bold text-jm-textSub">{t(lang, 'service.dispatch.logTitle')}</div>
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {snapshot.decisions.slice(0, 8).map((d, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-2xl border text-xs ${
                      d.isPreemption
                        ? 'bg-red-500/10 border-jindo-alert/50 text-jm-text'
                        : 'bg-jm-cardMuted border-jm-border text-jm-text'
                    }`}
                  >
                    <div className="flex justify-between font-mono text-[11px] text-jindo-blue font-bold mb-1">
                      <span>[{t(lang, 'unit.secShort', { val: Math.round(d.t) })}] {d.taskId} → {d.robotId}</span>
                      {d.isPreemption && <span className="text-jindo-alert font-extrabold">{t(lang, 'service.dispatch.p0Preempt')}</span>}
                    </div>
                    {d.reasons.map((rs, i) => (
                      <div key={i} className="text-jm-textSub">• {tDecisionReason(lang, rs, d.reasonEntries?.[i])}</div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {serviceTab === 'path' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-jm-textSub flex justify-between">
                <span>{t(lang, 'service.path.title', { robot: focusRobot?.id ?? t(lang, 'common.none') })}</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400">
                  {focusRobot?.route?.usedSpaceTime ? t(lang, 'service.path.whcaReserved') : t(lang, 'service.path.shortestPath')}
                </span>
              </div>
              {focusRobot?.route ? (
                <div className="p-3.5 rounded-2xl bg-jm-cardMuted border border-jm-border space-y-2.5">
                  <div className="text-sm text-jm-text font-bold">{tRouteExplain(lang, focusRobot.route)}</div>
                  {focusRobot.route.alternatives.length > 0 && (
                    <div className="flex flex-wrap gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                        {t(lang, 'service.path.chosenEta', { eta: Math.round(focusRobot.route.totalEtaS) })}
                      </span>
                      {focusRobot.route.alternatives.map((alt, i) => (
                        <span key={i} className="px-2.5 py-1 rounded-full bg-jm-pill border border-jm-border text-jm-textSub">
                          {t(lang, 'service.path.altEta', { via: alt.via, eta: alt.etaS })}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="text-[11px] text-jm-textMuted font-mono">
                    cost = durationS + penaltyS | durationS = L/(v/(1+α·ρ)) + W_wait + rideS | α={snapshot.params.alpha}, β={snapshot.params.beta}s
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-jm-cardMuted border border-jm-border text-jm-textMuted">
                  {t(lang, 'service.path.empty')}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-jm-textSub">{t(lang, 'service.path.legsTitle')}</div>
              <div className="max-h-52 overflow-y-auto bg-jm-cardMuted border border-jm-border rounded-2xl p-3 font-mono text-[11px] space-y-1">
                {focusRobot?.route?.legs.map((leg, i) => (
                  <div
                    key={i}
                    className={`flex items-center justify-between px-2 py-1 rounded-lg ${
                      i === focusRobot.routeLegIndex
                        ? 'bg-jindo-blue text-white font-bold'
                        : i < focusRobot.routeLegIndex
                          ? 'text-jm-textMuted opacity-60'
                          : 'text-jm-textSub'
                    }`}
                  >
                    <span>{leg.from} → {leg.to}</span>
                    <span>{tRouteAction(lang, leg.actionAtEnd)}</span>
                    <span>{leg.tStart !== undefined ? `[t=${leg.tStart}..${leg.tEnd}]` : `ETA ${leg.etaS}s`}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {serviceTab === 'traffic' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-bold text-jm-textSub flex justify-between">
                <span>{t(lang, 'service.traffic.wfgTitle')}</span>
                <span className={`font-mono font-bold ${activeCycle ? 'text-jindo-alert' : 'text-emerald-600 dark:text-emerald-400'}`}>
                  {activeCycle
                    ? t(lang, 'service.traffic.cycle', { cycle: activeCycle.join(' → ') })
                    : t(lang, 'service.traffic.acyclic')}
                </span>
              </div>
              <div className="h-44 rounded-2xl bg-jm-cardMuted border border-jm-border flex items-center justify-center">
                <svg viewBox="0 0 320 140" className="w-full h-full">
                  <defs>
                    <marker id="arrow" markerWidth="6" markerHeight="6" refX="14" refY="3" orient="auto">
                      <path d="M0,0 L6,3 L0,6 Z" fill="#d97706" />
                    </marker>
                    <marker id="arrow-red" markerWidth="6" markerHeight="6" refX="14" refY="3" orient="auto">
                      <path d="M0,0 L6,3 L0,6 Z" fill="#d3262b" />
                    </marker>
                  </defs>
                  {(() => {
                    const rCount = snapshot.robots.length;
                    const posMap: Record<string, { x: number; y: number }> = {};
                    snapshot.robots.forEach((r, i) => {
                      const ang = (i / Math.max(1, rCount)) * Math.PI * 2 - Math.PI / 2;
                      posMap[r.id] = { x: 160 + Math.cos(ang) * 95, y: 70 + Math.sin(ang) * 46 };
                    });
                    return (
                      <>
                        {waitEdges.map((we, idx) => {
                          const p1 = posMap[we.from];
                          const p2 = posMap[we.to];
                          if (!p1 || !p2) return null;
                          const inCycle = cycleSet.has(we.from) && cycleSet.has(we.to);
                          return (
                            <line
                              key={idx}
                              x1={p1.x}
                              y1={p1.y}
                              x2={p2.x}
                              y2={p2.y}
                              stroke={inCycle ? '#d3262b' : '#d97706'}
                              strokeWidth={inCycle ? 2.5 : 1.8}
                              markerEnd={inCycle ? 'url(#arrow-red)' : 'url(#arrow)'}
                            />
                          );
                        })}
                        {snapshot.robots.map((r) => {
                          const p = posMap[r.id];
                          const inCycle = cycleSet.has(r.id);
                          const waiting = waitEdges.some((w) => w.from === r.id);
                          return (
                            <g key={r.id} onClick={() => selectRobot(r.id)} className="cursor-pointer">
                              <circle
                                cx={p.x}
                                cy={p.y}
                                r={15}
                                fill={inCycle ? '#d3262b' : waiting ? '#d97706' : '#043070'}
                                stroke="#2074D0"
                                strokeWidth={2}
                              />
                              <text x={p.x} y={p.y + 3} textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="bold">
                                {r.id}
                              </text>
                            </g>
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-jm-textSub flex justify-between">
                <span>{t(lang, 'service.traffic.permitsTitle')}</span>
                <span className="font-mono text-amber-600 dark:text-amber-300 font-bold">
                  {t(lang, 'service.traffic.resolved', { count: snapshot.kpi.deadlockResolvedCount })}
                </span>
              </div>
              <div className="max-h-44 overflow-y-auto bg-jm-cardMuted border border-jm-border rounded-2xl p-3 space-y-1 font-mono text-[11px]">
                {Object.entries(snapshot.traffic.edgeHolders).map(([eid, holders]) => (
                  <div key={eid} className="flex justify-between text-jm-textSub">
                    <span className="text-jindo-blue font-bold">{eid}</span>
                    <span>{holders.join(', ')}</span>
                  </div>
                ))}
                {snapshot.traffic.deadlockLog.slice(-5).map((dl, idx) => (
                  <div key={idx} className="text-amber-600 dark:text-amber-300 border-t border-jm-border pt-1">
                    {t(lang, 'service.traffic.deadlockEntry', {
                      t: Math.round(dl.t),
                      cycle: dl.cycle.join('→'),
                      yielder: dl.yielder,
                      node: dl.retreatNode ?? '',
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {serviceTab === 'monitor' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-bold text-jm-textSub">
                {t(lang, 'service.monitor.elevTitle', { mae: snapshot.kpi.elevatorPredMaeMin })}
              </div>
              <div className="space-y-2">
                {snapshot.elevators.map((el) => {
                  const totalBeds = Object.values(el.hallQueue).reduce((a, q) => a + q.beds.length, 0);
                  const totalPpl = Object.values(el.hallQueue).reduce((a, q) => a + q.people, 0);
                  const maxPred = Math.max(...Object.values(el.predictedWaitByFloorMin));
                  return (
                    <div key={el.id} className="p-3 rounded-2xl bg-jm-cardMuted border border-jm-border flex items-center justify-between">
                      <div>
                        <div className="font-bold text-jm-text flex items-center gap-1.5">
                          <span>{el.id}</span>
                          {el.isolationCapable && (
                            <span className="px-1.5 py-0.5 rounded-full bg-pink-500/15 text-pink-600 text-[10px]">
                              {t(lang, 'common.isoBadge')}
                            </span>
                          )}
                          <span className="text-jindo-blue font-mono">@ {el.floor}</span>
                          <span className="text-[11px] text-jm-textMuted">
                            ({tElevMotion(lang, el.motionState)}, {tElevDoor(lang, el.door)})
                          </span>
                        </div>
                        <div className="text-[11px] text-jm-textMuted mt-0.5">
                          {t(lang, 'service.monitor.hallQueue', {
                            beds: totalBeds,
                            ppl: totalPpl,
                            cycle: el.estimatedCycleMin.toFixed(2),
                          })}
                        </div>
                      </div>
                      <div className="text-right font-mono">
                        <div className="text-[10px] text-jm-textMuted">{t(lang, 'service.monitor.maxWait')}</div>
                        <div className={`font-extrabold ${maxPred > 4 ? 'text-jindo-alert' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {t(lang, 'unit.min', { val: maxPred.toFixed(2) })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-jm-textSub">{t(lang, 'service.monitor.cctvTitle')}</div>
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {snapshot.map.cameraZones.slice(0, 12).map((z) => {
                  const rho = snapshot.crowdRhoByZone[z.id] ?? 0;
                  const ppl = snapshot.crowdPeopleByZone[z.id] ?? 0;
                  return (
                    <div key={z.id} className="flex items-center gap-2 text-xs">
                      <span className="w-32 truncate text-jm-textSub">{z.name ?? z.id}</span>
                      <div className="flex-1 h-2 rounded-full bg-jm-pill overflow-hidden">
                        <div
                          style={{ width: `${Math.round(rho * 100)}%` }}
                          className={`h-full ${rho >= 0.75 ? 'bg-jindo-alert' : rho >= 0.5 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                        />
                      </div>
                      <span className="w-20 text-right font-mono text-jm-textMuted">
                        {ppl} ({Math.round(rho * 100)}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
