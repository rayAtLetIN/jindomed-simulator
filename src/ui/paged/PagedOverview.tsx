import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  Search,
  Sparkles,
  UserCheck,
  OctagonAlert,
  Play,
  Pause,
} from 'lucide-react';
import { useSimStore } from '../../store/simStore';
import { t, tArr, tDecisionReason, tFloor, tRouteExplain, tStatus } from '../../i18n';
import type { Task } from '../../engine/types';

const STAGES = ['QUEUED', 'TO_PICKUP', 'DOCKING', 'IN_TRANSIT', 'ARRIVED'];

function stageIndex(status: Task['status']): number {
  if (status === 'CREATED' || status === 'VALIDATED' || status === 'QUEUED' || status === 'ASSIGNED') return 0;
  if (status === 'TO_PICKUP') return 1;
  if (status === 'DOCKING' || status === 'READY') return 2;
  if (status === 'IN_TRANSIT' || status === 'PAUSED') return 3;
  return 4;
}

export const PagedOverview: React.FC = () => {
  const {
    snapshot,
    lang,
    selectedTaskId,
    selectTask,
    setPagedTab,
    setNewOrderModalOpen,
    sendCommand,
    submitTask,
  } = useSimStore();

  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [fabOpen, setFabOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [showRecords, setShowRecords] = useState(false);

  const activeAndQueued = useMemo(
    () =>
      snapshot.tasks.filter((tk) =>
        !['DONE', 'CANCELLED', 'REJECTED', 'FAILED', 'MANUAL'].includes(tk.status)
      ),
    [snapshot.tasks]
  );

  const completedTasks = useMemo(
    () => snapshot.tasks.filter((tk) => tk.status === 'DONE').slice().reverse(),
    [snapshot.tasks]
  );

  const heroTask = useMemo(() => {
    return (
      snapshot.tasks.find((tk) => tk.taskId === selectedTaskId) ??
      activeAndQueued[0] ??
      completedTasks[0]
    );
  }, [snapshot.tasks, selectedTaskId, activeAndQueued, completedTasks]);

  const heroRobot = heroTask?.robotId
    ? snapshot.robots.find((r) => r.id === heroTask.robotId)
    : undefined;

  const heroDecision = heroTask
    ? snapshot.decisions.find((d) => d.taskId === heroTask.taskId)
    : undefined;

  const readyTask =
    activeAndQueued.find((tk) => tk.status === 'READY' || tk.status === 'DOCKING' || tk.status === 'ARRIVED') ??
    heroTask;

  const idleCount = snapshot.robots.filter((r) => r.state === 'IDLE').length;
  const busyCount = snapshot.robots.filter((r) => !['IDLE', 'CHARGING', 'OFFLINE', 'ESTOP'].includes(r.state)).length;
  const chargeCount = snapshot.robots.filter((r) => r.state === 'CHARGING').length;

  const dockSteps = tArr(lang, 'nurse.dockSteps');
  const filteredQueue = activeAndQueued.filter(
    (tk) =>
      !searchText ||
      tk.bedId.toLowerCase().includes(searchText.toLowerCase()) ||
      tk.destLabel.toLowerCase().includes(searchText.toLowerCase()) ||
      tk.taskId.toLowerCase().includes(searchText.toLowerCase())
  );

  const quickDispatchTo = (deptCode: string) => {
    const bedNode = snapshot.map.nodes.find((n) => n.type === 'bed');
    const deptNode = snapshot.map.nodes.find((n) => n.dept?.includes(deptCode)) ?? snapshot.map.nodes.find((n) => n.type === 'dept');
    if (bedNode && deptNode) {
      const busySet = new Set(activeAndQueued.map((tk) => tk.bedId));
      const freeBed = bedNode.beds?.find((b) => !busySet.has(b)) ?? bedNode.beds?.[0] ?? '1A-01';
      submitTask({
        type: 'exam',
        originNode: bedNode.id,
        destNode: deptNode.id,
        bedId: freeBed,
        priority: 'P2',
        clinicalFlags: { escort: false, oxygen: false, isolation: false, infusionPump: false },
        createdBy: 'NURSE-QUICK',
        source: 'nurse',
      });
    }
    setFabOpen(false);
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-5 space-y-5 relative">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-jm-textMuted uppercase tracking-wider">
            {t(lang, 'app.hospitalName')} · {t(lang, `topbar.scenario.${snapshot.scenarioId}`)}
          </div>
          <h1 className="text-2xl font-extrabold text-jm-text tracking-tight">
            {t(lang, 'rail.overview')}
          </h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-3 py-1.5 rounded-full jm-card text-xs font-bold text-emerald-600 dark:text-emerald-300">
            {t(lang, 'paged.idle')} {idleCount}
          </span>
          <span className="px-3 py-1.5 rounded-full jm-card text-xs font-bold text-jindo-blue">
            {t(lang, 'paged.active')} {busyCount}
          </span>
          <span className="px-3 py-1.5 rounded-full jm-card text-xs font-bold text-amber-600 dark:text-amber-300">
            {t(lang, 'paged.charging')} {chargeCount}
          </span>
          <div className="flex items-center jm-card rounded-full px-3 py-1.5 gap-1.5">
            <Search className="w-3.5 h-3.5 text-jm-textMuted" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={t(lang, 'paged.searchPlaceholder')}
              className="bg-transparent text-xs text-jm-text w-28 focus:outline-none"
            />
          </div>
          <button
            onClick={() => setShowRecords(!showRecords)}
            className="px-3.5 py-1.5 rounded-full bg-jm-pill border border-jm-border text-xs font-bold text-jm-text hover:bg-jm-accentSoft"
          >
            {t(lang, 'paged.records')} ({completedTasks.length})
          </button>
        </div>
      </div>

      {/* Optional Today's Completed Records Drawer */}
      {showRecords && (
        <div className="jm-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-jm-text">{t(lang, 'paged.records')}</h2>
            <span className="text-xs text-jm-textMuted">{t(lang, 'app.disclaimer')}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-2xl bg-jm-cardMuted">
              <div className="text-2xl font-extrabold text-jm-text">{snapshot.kpi.completedTasks}</div>
              <div className="text-xs text-jm-textMuted">{t(lang, 'kpi.completed')}</div>
            </div>
            <div className="p-3 rounded-2xl bg-jm-cardMuted">
              <div className="text-2xl font-extrabold text-jindo-blue">{t(lang, 'unit.minShort', { val: snapshot.kpi.avgCompletionMin })}</div>
              <div className="text-xs text-jm-textMuted">{t(lang, 'kpi.avgCompletion')}</div>
            </div>
            <div className="p-3 rounded-2xl bg-jm-cardMuted">
              <div className="text-2xl font-extrabold text-emerald-600">{t(lang, 'unit.minShort', { val: snapshot.kpi.elevatorPredMaeMin })}</div>
              <div className="text-xs text-jm-textMuted">{t(lang, 'kpi.elevMae')}</div>
            </div>
            <div className="p-3 rounded-2xl bg-jm-cardMuted">
              <div className="text-2xl font-extrabold text-jm-text">{snapshot.kpi.collisionCount}</div>
              <div className="text-xs text-jm-textMuted">{t(lang, 'kpi.collisions')}</div>
            </div>
          </div>
          {completedTasks.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-jm-textMuted border-b border-jm-border text-left">
                    <th className="py-2">{t(lang, 'table.task')}</th>
                    <th>{t(lang, 'table.bed')}</th>
                    <th>{t(lang, 'table.route')}</th>
                    <th>{t(lang, 'table.robot')}</th>
                    <th>{t(lang, 'table.duration')}</th>
                  </tr>
                </thead>
                <tbody>
                  {completedTasks.slice(0, 6).map((tk) => (
                    <tr key={tk.taskId} className="border-b border-jm-border/50 text-jm-text">
                      <td className="py-2.5 font-mono text-xs">{tk.taskId}</td>
                      <td className="font-bold">{tk.bedId}</td>
                      <td>{tk.originLabel} → {tk.destLabel}</td>
                      <td className="font-semibold text-jindo-blue">{tk.robotId}</td>
                      <td className="font-mono">
                        {tk.completedAt ? t(lang, 'unit.min', { val: ((tk.completedAt - tk.requestedAt) / 60).toFixed(1) }) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Main 60% / 40% Bento Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT HERO CARD (7 cols ~ 58%) */}
        <div className="lg:col-span-7 jm-card rounded-3xl p-6 space-y-5">
          {!heroTask ? (
            <div className="py-12 text-center space-y-3">
              <div className="text-base font-bold text-jm-textSub">{t(lang, 'paged.noActive')}</div>
              <button
                onClick={() => setNewOrderModalOpen(true)}
                className="px-5 py-2.5 rounded-full bg-jindo-navy text-white text-sm font-bold shadow"
              >
                + {t(lang, 'paged.newOrder')}
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    {tStatus(lang, heroTask.status)} {heroRobot ? `· ${heroRobot.id}` : ''}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
                      heroTask.priority === 'P0'
                        ? 'bg-jindo-alert text-white'
                        : 'bg-jindo-accentSoft text-jindo-blue'
                    }`}
                  >
                    {heroTask.priority}
                  </span>
                </div>
                <button
                  onClick={() => setPagedTab('map')}
                  className="px-3.5 py-1.5 rounded-full bg-jindo-navy text-white text-xs font-bold flex items-center gap-1.5 hover:opacity-95 shadow-sm"
                >
                  <Box className="w-3.5 h-3.5" />
                  <span>{t(lang, 'rail.map')}</span>
                </button>
              </div>

              <div>
                <div className="text-base font-semibold text-jm-textSub">
                  {heroTask.originLabel} → {heroTask.destLabel}
                </div>
                <div className="flex items-baseline gap-3 mt-1">
                  <span className="text-4xl font-extrabold text-jm-text tracking-tight">
                    {heroTask.predictedEtaS
                      ? t(lang, 'unit.min', { val: Math.max(1, Math.ceil(heroTask.predictedEtaS / 60)) })
                      : tStatus(lang, heroTask.status)}
                  </span>
                  <span className="text-sm text-jm-textMuted">
                    {heroRobot
                      ? t(lang, 'paged.robotTelemetry', {
                          floor: tFloor(lang, heroRobot.floor),
                          speed: heroRobot.speed,
                          battery: Math.round(heroRobot.battery),
                        })
                      : ''}
                  </span>
                </div>
              </div>

              {/* Clean Schematic Route Elevation Strip */}
              <div
                onClick={() => setPagedTab('map')}
                className="p-4 rounded-2xl bg-jm-cardMuted border border-jm-border cursor-pointer hover:border-jindo-blue transition space-y-2"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-jm-textSub">
                  <span>{heroTask.originLabel}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-jindo-accentSoft text-jindo-blue font-bold">
                    {heroRobot?.route?.legs.find((l) => l.elevatorId)?.elevatorId
                      ? t(lang, 'paged.elevatorVia', {
                          id: heroRobot.route.legs.find((l) => l.elevatorId)!.elevatorId!,
                        })
                      : heroTask.originLabel.slice(0, 1) === heroTask.destLabel.match(/F(\d)/)?.[1]
                        ? t(lang, 'paged.sameFloorRoute')
                        : t(lang, 'paged.multiFloorRoute')}
                  </span>
                  <span>{heroTask.destLabel}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-jindo-blue font-semibold">
                  <span>{heroRobot?.route ? tRouteExplain(lang, heroRobot.route) : t(lang, 'paged.routeDefault')}</span>
                  <span className="flex items-center gap-0.5 shrink-0">
                    3D <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>

              {/* 5-Stage Progress Bar */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-5 gap-1.5">
                  {STAGES.map((st, idx) => {
                    const curIdx = stageIndex(heroTask.status);
                    return (
                      <div key={st} className="space-y-1">
                        <div
                          className={`h-2 rounded-full transition-all ${
                            idx <= curIdx ? 'bg-jindo-navy' : 'bg-jm-pill'
                          }`}
                        />
                        <div
                          className={`text-[11px] text-center font-semibold ${
                            idx <= curIdx ? 'text-jm-text' : 'text-jm-textMuted'
                          }`}
                        >
                          {t(lang, `stage.${st}`)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* JindoMed Deep Navy Auto-Decision Callout */}
              {heroDecision && (
                <div className="p-4 rounded-2xl bg-jindo-navy text-white flex items-start gap-3 shadow-sm">
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-[11px] font-extrabold shrink-0 mt-0.5">
                    {t(lang, 'paged.autoExplainer')}
                  </span>
                  <div className="text-sm leading-relaxed space-y-0.5">
                    {heroDecision.reasons.map((r, i) => (
                      <div key={i}>{tDecisionReason(lang, r, heroDecision.reasonEntries?.[i])}</div>
                    ))}
                  </div>
                </div>
              )}

              {/* System Auto-Executed Activity Feed */}
              <div className="space-y-2 pt-1">
                <div className="text-xs font-bold text-jm-textMuted uppercase tracking-wider">
                  {t(lang, 'paged.autoLogs')}
                </div>
                <div className="space-y-1.5">
                  {snapshot.decisions.slice(0, 3).map((d, i) => (
                    <div
                      key={i}
                      className="px-3.5 py-2.5 rounded-xl bg-jm-cardMuted flex items-center justify-between text-xs"
                    >
                      <span className="text-jm-textSub truncate pr-2">
                        <b className="font-mono text-jm-text mr-1.5">{t(lang, 'unit.secShort', { val: Math.round(d.t) })}</b>
                        {d.taskId} → {d.robotId}: {tDecisionReason(lang, d.reasons[0], d.reasonEntries?.[0])}
                      </span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold shrink-0">
                        {t(lang, 'paged.executed')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* RIGHT STACK (5 cols ~ 42%) */}
        <div className="lg:col-span-5 space-y-5">
          {/* Active Queue Card with Inline Accordions */}
          <div className="jm-card rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-jm-text">{t(lang, 'paged.activeQueue')}</h2>
              <span className="text-xs font-mono font-bold text-jindo-blue">{filteredQueue.length}</span>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {filteredQueue.length === 0 ? (
                <div className="text-sm text-jm-textMuted py-4 text-center">{t(lang, 'nurse.home.empty')}</div>
              ) : (
                filteredQueue.map((tk) => {
                  const isSel = heroTask?.taskId === tk.taskId;
                  const isExp = expandedRow === tk.taskId;
                  return (
                    <div
                      key={tk.taskId}
                      onClick={() => selectTask(tk.taskId)}
                      className={`rounded-2xl p-3 border transition cursor-pointer ${
                        isSel
                          ? 'bg-jm-card border-jindo-navy ring-1 ring-jindo-navy'
                          : 'bg-jm-cardMuted border-jm-border hover:border-jindo-blue'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="px-2.5 py-1.5 min-w-[54px] whitespace-nowrap rounded-xl bg-jm-pill font-extrabold text-xs text-jm-text flex items-center justify-center shrink-0">
                            {tk.bedId}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-jm-text truncate">→ {tk.destLabel}</div>
                            <div className="text-xs text-jm-textMuted">
                              {tk.robotId ?? t(lang, 'paged.dispatching')} · {tk.priority}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                            {tStatus(lang, tk.status)}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedRow(isExp ? null : tk.taskId);
                            }}
                            className="p-1 rounded-full hover:bg-jm-pill text-jm-textMuted"
                          >
                            {isExp ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {isExp && (
                        <div className="mt-3 pt-2.5 border-t border-jm-border grid grid-cols-2 gap-1.5 text-xs text-jm-textSub">
                          <div>{t(lang, 'paged.taskId')} <b className="font-mono">{tk.taskId}</b></div>
                          <div>{t(lang, 'paged.score')} <b className="font-mono">{Math.round(tk.dynamicScore ?? 0)}</b></div>
                          <div>{t(lang, 'paged.origin')} <b>{tk.originLabel}</b></div>
                          <div>{t(lang, 'paged.eta')} <b>{tk.predictedEtaS ? t(lang, 'unit.minShort', { val: Math.ceil(tk.predictedEtaS / 60) }) : t(lang, 'paged.calculating')}</b></div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Readiness & Clinical Action Card */}
          <div className="jm-card rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-jm-text">
                {readyTask ? `${readyTask.bedId} · ` : ''}
                {t(lang, 'paged.readiness')}
              </h2>
              {readyTask && (
                <span className="text-xs font-bold text-jindo-blue">{tStatus(lang, readyTask.status)}</span>
              )}
            </div>

            {readyTask ? (
              <div className="space-y-2.5">
                {/* Auto-verified bed QR + docking status */}
                <div className="px-3.5 py-2.5 rounded-xl bg-jm-cardMuted flex items-center justify-between text-xs">
                  <span className="text-jm-textSub font-medium">{t(lang, 'paged.bedQrMatch')}</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">{t(lang, 'paged.autoVerified')}</span>
                </div>

                {(readyTask.status === 'DOCKING' || readyTask.status === 'READY') && (
                  <>
                    <div className="px-3.5 py-2.5 rounded-xl bg-jm-cardMuted flex items-center justify-between text-xs">
                      <span className="text-jm-textSub font-medium">
                        {t(lang, 'paged.dockingStep', {
                          step: (readyTask.dockingStep ?? 0) + 1,
                          label: dockSteps[readyTask.dockingStep ?? 0] ?? '',
                        })}
                      </span>
                      <span className="text-jindo-blue font-bold">
                        {readyTask.status === 'READY' ? t(lang, 'paged.locked') : t(lang, 'paged.inProgress')}
                      </span>
                    </div>

                    <div className="px-3.5 py-2.5 rounded-xl bg-jm-cardMuted flex items-center justify-between text-xs">
                      <span className="text-jm-textSub font-medium">{t(lang, 'nurse.track.releaseBrake')}</span>
                      <button
                        onClick={() => sendCommand({ type: 'RELEASE_BRAKE', taskId: readyTask.taskId })}
                        className={`px-3 py-1 rounded-full text-xs font-bold ${
                          readyTask.brakeReleased ? 'bg-emerald-600 text-white' : 'bg-jindo-navy text-white'
                        }`}
                      >
                        {readyTask.brakeReleased ? t(lang, 'paged.doneCheck') : t(lang, 'paged.confirm')}
                      </button>
                    </div>

                    {readyTask.clinicalFlags.escort && (
                      <div className="px-3.5 py-2.5 rounded-xl bg-jm-cardMuted flex items-center justify-between text-xs">
                        <span className="text-jm-textSub font-medium flex items-center gap-1">
                          <UserCheck className="w-3.5 h-3.5" /> {t(lang, 'nurse.track.confirmEscort')}
                        </span>
                        <button
                          onClick={() => sendCommand({ type: 'CONFIRM_ESCORT', taskId: readyTask.taskId })}
                          className={`px-3 py-1 rounded-full text-xs font-bold ${
                            readyTask.escortArrived ? 'bg-emerald-600 text-white' : 'bg-jindo-navy text-white'
                          }`}
                        >
                          {readyTask.escortArrived ? t(lang, 'paged.presentCheck') : t(lang, 'paged.assignMe')}
                        </button>
                      </div>
                    )}

                    <button
                      disabled={
                        readyTask.status !== 'READY' ||
                        (readyTask.clinicalFlags.escort && !readyTask.escortArrived)
                      }
                      onClick={() => sendCommand({ type: 'CONFIRM_DEPART', taskId: readyTask.taskId })}
                      className="w-full py-3 rounded-2xl bg-jindo-blue disabled:bg-jm-pill disabled:text-jm-textMuted text-white font-bold text-sm transition shadow-sm"
                    >
                      {t(lang, 'nurse.track.depart')}
                    </button>
                  </>
                )}

                {(readyTask.status === 'IN_TRANSIT' || readyTask.status === 'PAUSED') && (
                  <div className="flex gap-2">
                    <button
                      onClick={() =>
                        sendCommand({
                          type: readyTask.status === 'IN_TRANSIT' ? 'PAUSE_TASK' : 'RESUME_TASK',
                          taskId: readyTask.taskId,
                        })
                      }
                      className="flex-1 py-2.5 rounded-2xl bg-jm-pill border border-jm-border text-jm-text font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      {readyTask.status === 'IN_TRANSIT' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {readyTask.status === 'IN_TRANSIT' ? t(lang, 'nurse.track.pause') : t(lang, 'nurse.track.resume')}
                    </button>
                    <button
                      onClick={() => sendCommand({ type: 'OPERATIONAL_STOP', taskId: readyTask.taskId, by: 'NURSE-UI' })}
                      className="flex-1 py-2.5 rounded-2xl bg-jindo-alert text-white font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <OctagonAlert className="w-3.5 h-3.5" />
                      {t(lang, 'paged.stop')}
                    </button>
                  </div>
                )}

                {readyTask.status === 'ARRIVED' && (
                  <button
                    onClick={() => sendCommand({ type: 'CONFIRM_HANDOVER', taskId: readyTask.taskId })}
                    className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {t(lang, 'nurse.track.handover')}
                  </button>
                )}
              </div>
            ) : (
              <div className="text-xs text-jm-textMuted py-3 text-center">{t(lang, 'nurse.home.empty')}</div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom-Right Morphing FAB Quick Actions */}
      <div className="fixed bottom-6 right-6 z-30 flex flex-col items-end gap-2">
        {fabOpen && (
          <div className="w-56 rounded-2xl bg-jindo-navy text-white p-2.5 shadow-2xl space-y-1">
            <div className="px-2.5 py-1 text-[11px] font-bold text-sky-300 uppercase tracking-wider flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> {t(lang, 'paged.quickActions')}
            </div>
            <button
              onClick={() => {
                setFabOpen(false);
                setNewOrderModalOpen(true);
              }}
              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold"
            >
              + {t(lang, 'paged.newOrder')}
            </button>
            <button
              onClick={() => quickDispatchTo('CT-1')}
              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-medium"
            >
              {t(lang, 'paged.quickOrderCt')}
            </button>
            <button
              onClick={() => quickDispatchTo('US-3F')}
              className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-medium"
            >
              {t(lang, 'paged.quickOrderUs')}
            </button>
          </div>
        )}
        <button
          onClick={() => setFabOpen(!fabOpen)}
          className="w-14 h-14 rounded-full bg-jindo-navy hover:bg-jindo-blue text-white shadow-xl flex items-center justify-center transition-transform active:scale-95"
          title={t(lang, 'paged.quickActions')}
        >
          <Plus className={`w-6 h-6 transition-transform ${fabOpen ? 'rotate-45' : ''}`} />
        </button>
      </div>
    </div>
  );
};
