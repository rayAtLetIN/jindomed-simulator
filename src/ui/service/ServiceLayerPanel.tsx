import React, { useEffect, useState } from 'react';
import { Activity, Cpu, GitBranch, ListOrdered, Radio, Route as RouteIcon } from 'lucide-react';
import { useSimStore, type ServiceTab } from '../../store/simStore';
import { t } from '../../i18n';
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
    <div className="h-full flex flex-col bg-slate-900 border-t border-slate-800 overflow-hidden">
      {/* Header + 5 Service Layer Tabs matching reference wireframe */}
      <div className="px-3 pt-2 pb-0 border-b border-slate-800 bg-slate-950/60 shrink-0">
        <div className="flex items-center justify-between mb-1.5">
          <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-sky-400" />
            <span>{t(lang, 'service.header')}</span>
          </div>
          <span className="text-[10px] text-slate-400 font-mono">
            Mode: {snapshot.mode.toUpperCase()} · {snapshot.kpi.activeTasks} active / {snapshot.kpi.completedTasks} done
          </span>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto">
          {tabs.map(({ id, icon: Icon, key }) => {
            const active = serviceTab === id;
            const pulsed = nowTick - (moduleActivity[id] ?? 0) < 1200;
            return (
              <button
                key={id}
                onClick={() => setServiceTab(id)}
                className={`px-3 py-1.5 rounded-t-lg text-xs font-semibold flex items-center gap-1.5 border border-b-0 transition whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 border-slate-700 text-sky-300'
                    : 'bg-slate-950/70 border-slate-800/80 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t(lang, key)}</span>
                <span
                  className={`w-1.5 h-1.5 rounded-full transition ${
                    pulsed ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-slate-700'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-3 text-xs">
        {/* 1. Task Management */}
        {serviceTab === 'tasks' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-300 flex items-center justify-between">
                <span>Dynamic Priority Queue (score = B + k_age·t_wait + k_due·…)</span>
                <span className="font-mono text-sky-300">k_age={snapshot.params.kAgePerMin}/m</span>
              </div>
              {queuedTasks.length === 0 ? (
                <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 text-slate-500">
                  Priority queue is currently empty.
                </div>
              ) : (
                queuedTasks.map((tk) => {
                  const sb = tk.scoreBreakdown ?? { base: snapshot.params.baseScores[tk.priority], age: 0, due: 0, total: snapshot.params.baseScores[tk.priority] };
                  const maxBar = Math.max(1000, sb.total);
                  return (
                    <div
                      key={tk.taskId}
                      onClick={() => selectTask(tk.taskId)}
                      className="p-2 rounded-lg bg-slate-950/70 border border-slate-800 hover:border-sky-500/50 cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-white">
                          {tk.taskId} <span className="text-sky-400">[{tk.priority}]</span>
                        </span>
                        <span className="font-mono text-amber-300 font-bold">Score {sb.total.toFixed(1)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-800 overflow-hidden flex">
                        <div style={{ width: `${(sb.base / maxBar) * 100}%` }} className="bg-sky-500" title={`Base ${sb.base}`} />
                        <div style={{ width: `${(sb.age / maxBar) * 100}%` }} className="bg-emerald-500" title={`Aging ${sb.age}`} />
                        <div style={{ width: `${(sb.due / maxBar) * 100}%` }} className="bg-amber-500" title={`Due ${sb.due}`} />
                      </div>
                      <div className="text-[10px] text-slate-400 flex justify-between">
                        <span>Base {sb.base} + Age +{sb.age} + Due +{sb.due}</span>
                        <span>{tk.status}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">
                Recent State Machine Transitions {focusTask ? `(${focusTask.taskId})` : ''}
              </div>
              <div className="space-y-1 max-h-44 overflow-y-auto bg-slate-950/60 border border-slate-800 rounded-lg p-2">
                {(focusTask?.timeline ?? []).slice().reverse().map((tl, idx) => (
                  <div key={idx} className="flex gap-2 text-[11px] border-b border-slate-800/60 pb-1 last:border-0">
                    <span className="font-mono text-sky-400 w-10 shrink-0">{Math.round(tl.t)}s</span>
                    <span className="font-semibold text-white w-24 shrink-0">{tl.event}</span>
                    <span className="text-slate-400 truncate">{tl.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 2. Dispatch Engine */}
        {serviceTab === 'dispatch' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">
                Hungarian Cost Matrix C_ij = (1 + w_p·S̃_j)·ETA + Batt + Reassign
              </div>
              {latestCostDecision?.costTable ? (
                <div className="overflow-x-auto bg-slate-950/70 border border-slate-800 rounded-lg p-2">
                  <table className="w-full text-[11px] font-mono">
                    <thead>
                      <tr className="text-slate-400 border-b border-slate-800">
                        <th className="text-left py-1 pr-2">Robot \ Task</th>
                        {latestCostDecision.costTable.tasks.map((tid) => (
                          <th key={tid} className="text-right px-1.5 py-1">{tid.slice(-4)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {latestCostDecision.costTable.robots.map((rid, rIdx) => (
                        <tr key={rid} className="border-b border-slate-800/50 last:border-0">
                          <td className="py-1 pr-2 font-bold text-slate-200">{rid}</td>
                          {latestCostDecision.costTable!.matrix[rIdx].map((val, cIdx) => {
                            const chosen = latestCostDecision.costTable!.chosenPairs.some(
                              ([cr, cc]) => cr === rIdx && cc === cIdx
                            );
                            const eta = latestCostDecision.costTable!.etaMatrixMin[rIdx][cIdx];
                            return (
                              <td
                                key={cIdx}
                                className={`text-right px-1.5 py-1 rounded ${
                                  chosen
                                    ? 'bg-emerald-600/35 text-emerald-200 font-bold ring-1 ring-emerald-400/60'
                                    : val >= 1e5
                                      ? 'text-slate-600'
                                      : 'text-slate-300'
                                }`}
                              >
                                {val >= 1e5 ? 'INELIG' : `${val.toFixed(1)} (${eta}m)`}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 text-slate-500">
                  Awaiting multi-robot Hungarian batch decision...
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">Decision Reasoning Log (Human-Readable)</div>
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {snapshot.decisions.slice(0, 8).map((d, idx) => (
                  <div
                    key={idx}
                    className={`p-2 rounded-lg border text-[11px] ${
                      d.isPreemption
                        ? 'bg-red-950/50 border-red-500/60 text-red-100'
                        : 'bg-slate-950/70 border-slate-800 text-slate-200'
                    }`}
                  >
                    <div className="flex justify-between font-mono text-[10px] text-sky-300 mb-0.5">
                      <span>[{Math.round(d.t)}s] {d.taskId} → {d.robotId}</span>
                      {d.isPreemption && <span className="text-red-400 font-bold">P0 PREEMPT</span>}
                    </div>
                    {d.reasons.map((rs, i) => (
                      <div key={i} className="text-slate-300">• {rs}</div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 3. Path Planning */}
        {serviceTab === 'path' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-300 flex justify-between">
                <span>Time-Varying A* + ST-A* ({focusRobot?.id ?? 'None'})</span>
                <span className="font-mono text-emerald-300">
                  {focusRobot?.route?.usedSpaceTime ? 'WHCA* Reserved (120s)' : 'Shortest Path'}
                </span>
              </div>
              {focusRobot?.route ? (
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 space-y-2">
                  <div className="text-xs text-sky-200 font-medium">{focusRobot.route.explain}</div>
                  {focusRobot.route.alternatives.length > 0 && (
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-emerald-950 border border-emerald-500/50 text-emerald-300">
                        Chosen ETA: {Math.round(focusRobot.route.totalEtaS)}s
                      </span>
                      {focusRobot.route.alternatives.map((alt, i) => (
                        <span key={i} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-400">
                          Alt ({alt.via}): {alt.etaS}s
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="text-[10px] text-slate-400 font-mono">
                    c(e,t) = (L/v)·(1 + α·ρ) + β·n_turn + γ·q + W_elev | α={snapshot.params.alpha}, β={snapshot.params.beta}s
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 text-slate-500">
                  Select an active robot to inspect its Route legs & cost breakdown.
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">Route Legs (Tech Doc 7.5 Format)</div>
              <div className="max-h-44 overflow-y-auto bg-slate-950/70 border border-slate-800 rounded-lg p-2 font-mono text-[10px] space-y-1">
                {focusRobot?.route?.legs.map((leg, i) => (
                  <div
                    key={i}
                    className={`flex items-center justify-between px-1.5 py-0.5 rounded ${
                      i === focusRobot.routeLegIndex ? 'bg-sky-900/60 text-sky-200 font-bold' : i < focusRobot.routeLegIndex ? 'text-slate-600' : 'text-slate-300'
                    }`}
                  >
                    <span>{leg.from} → {leg.to}</span>
                    <span>{leg.actionAtEnd}</span>
                    <span>
                      {leg.tStart !== undefined ? `[t=${leg.tStart}..${leg.tEnd}]` : `ETA ${leg.etaS}s`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 4. Traffic Management & Wait-For Graph */}
        {serviceTab === 'traffic' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-300 flex justify-between">
                <span>Wait-For Graph (DFS Cycle Detection)</span>
                <span className={`font-mono ${activeCycle ? 'text-red-400 font-bold' : 'text-emerald-400'}`}>
                  {activeCycle ? `CYCLE: ${activeCycle.join(' → ')}` : 'ACYCLIC (0 Deadlocks)'}
                </span>
              </div>
              <div className="h-40 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center justify-center relative">
                <svg viewBox="0 0 320 140" className="w-full h-full">
                  <defs>
                    <marker id="arrow" markerWidth="6" markerHeight="6" refX="14" refY="3" orient="auto">
                      <path d="M0,0 L6,3 L0,6 Z" fill="#f59e0b" />
                    </marker>
                    <marker id="arrow-red" markerWidth="6" markerHeight="6" refX="14" refY="3" orient="auto">
                      <path d="M0,0 L6,3 L0,6 Z" fill="#ef4444" />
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
                              stroke={inCycle ? '#ef4444' : '#f59e0b'}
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
                                r={14}
                                fill={inCycle ? '#7f1d1d' : waiting ? '#78350f' : '#0f172a'}
                                stroke={inCycle ? '#ef4444' : waiting ? '#f59e0b' : '#38bdf8'}
                                strokeWidth={2}
                              />
                              <text x={p.x} y={p.y + 3} textAnchor="middle" fill="#f8fafc" fontSize="9" fontWeight="bold">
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
              <div className="text-[11px] font-semibold text-slate-300 flex justify-between">
                <span>Active Segment Permits & Deadlock Log</span>
                <span className="font-mono text-amber-300">Resolved: {snapshot.kpi.deadlockResolvedCount}</span>
              </div>
              <div className="max-h-40 overflow-y-auto bg-slate-950/70 border border-slate-800 rounded-lg p-2 space-y-1 font-mono text-[10px]">
                {Object.entries(snapshot.traffic.edgeHolders).map(([eid, holders]) => (
                  <div key={eid} className="flex justify-between text-slate-300">
                    <span className="text-sky-400">{eid}</span>
                    <span>{holders.join(', ')}</span>
                  </div>
                ))}
                {snapshot.traffic.deadlockLog.slice(-5).map((dl, idx) => (
                  <div key={idx} className="text-amber-300 border-t border-slate-800 pt-1">
                    [t={Math.round(dl.t)}s] Cycle [{dl.cycle.join('→')}] → Yield {dl.yielder} to {dl.retreatNode}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 5. Real-time Monitoring */}
        {serviceTab === 'monitor' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">
                Elevator Cars & Wait Prediction W_wait (MAE: {snapshot.kpi.elevatorPredMaeMin} min)
              </div>
              <div className="space-y-1.5">
                {snapshot.elevators.map((el) => {
                  const totalBeds = Object.values(el.hallQueue).reduce((a, q) => a + q.beds.length, 0);
                  const totalPpl = Object.values(el.hallQueue).reduce((a, q) => a + q.people, 0);
                  const maxPred = Math.max(...Object.values(el.predictedWaitByFloorMin));
                  return (
                    <div key={el.id} className="p-2 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-white flex items-center gap-1.5">
                          <span>{el.id}</span>
                          {el.isolationCapable && <span className="px-1 rounded bg-pink-900 text-pink-200 text-[9px]">ISO</span>}
                          <span className="text-sky-300 font-mono">@ {el.floor}</span>
                          <span className="text-[10px] text-slate-400">({el.motionState}, {el.door})</span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Hall Queues: 🛏 {totalBeds} beds · 👤 {totalPpl} ppl · Cycle {el.estimatedCycleMin.toFixed(2)}m
                        </div>
                      </div>
                      <div className="text-right font-mono">
                        <div className="text-[10px] text-slate-400">Max W_wait</div>
                        <div className={`font-bold ${maxPred > 4 ? 'text-amber-400' : 'text-emerald-400'}`}>
                          {maxPred.toFixed(2)} min
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">CCTV Zone Crowd Density ρ</div>
              <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                {snapshot.map.cameraZones.slice(0, 12).map((z) => {
                  const rho = snapshot.crowdRhoByZone[z.id] ?? 0;
                  const ppl = snapshot.crowdPeopleByZone[z.id] ?? 0;
                  return (
                    <div key={z.id} className="flex items-center gap-2 text-[11px]">
                      <span className="w-28 truncate text-slate-300">{z.name ?? z.id}</span>
                      <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          style={{ width: `${Math.round(rho * 100)}%` }}
                          className={`h-full ${rho >= 0.75 ? 'bg-red-500' : rho >= 0.5 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                        />
                      </div>
                      <span className="w-16 text-right font-mono text-slate-400">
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
