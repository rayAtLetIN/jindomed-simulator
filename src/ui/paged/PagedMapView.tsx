import React from 'react';
import { ArrowLeft, Plus } from 'lucide-react';
import { useSimStore } from '../../store/simStore';
import { t, tDecisionReason, tStatus } from '../../i18n';
import { HospitalScene } from '../scene3d/HospitalScene';

export const PagedMapView: React.FC = () => {
  const { snapshot, lang, selectedTaskId, selectTask, setPagedTab, setNewOrderModalOpen } = useSimStore();

  const activeTasks = snapshot.tasks.filter(
    (tk) => !['DONE', 'CANCELLED', 'REJECTED', 'FAILED', 'MANUAL'].includes(tk.status)
  );
  const focusTask = snapshot.tasks.find((tk) => tk.taskId === selectedTaskId) ?? activeTasks[0];
  const focusRobot = focusTask?.robotId ? snapshot.robots.find((r) => r.id === focusTask.robotId) : undefined;
  const focusDecision = focusTask ? snapshot.decisions.find((d) => d.taskId === focusTask.taskId) : undefined;

  const idleRobots = snapshot.robots.filter((r) => r.state === 'IDLE').length;

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Full-bleed 4-Floor 3D Hospital Scene */}
      <HospitalScene hasBottomDock />

      {/* Top-Left Corner Frosted Overlay (Back + Active Bed Switcher + Elevator Comparison) */}
      <div className="absolute top-3 left-3 z-30 flex flex-col gap-2.5 max-w-xs">
        <button
          onClick={() => setPagedTab('overview')}
          className="self-start px-3.5 py-1.5 rounded-full jm-glass text-xs font-bold text-jm-text flex items-center gap-1.5 hover:opacity-95"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{t(lang, 'paged.backOverview')}</span>
        </button>

        {focusTask && (
          <div className="jm-glass rounded-3xl p-4 space-y-3">
            {activeTasks.length > 0 && (
              <div className="flex flex-wrap gap-1 bg-jm-pill p-1 rounded-full">
                {activeTasks.slice(0, 4).map((tk) => (
                  <button
                    key={tk.taskId}
                    onClick={() => selectTask(tk.taskId)}
                    className={`px-2.5 py-1 rounded-full text-xs font-bold transition ${
                      tk.taskId === focusTask.taskId ? 'bg-jindo-navy text-white' : 'text-jm-textMuted hover:text-jm-text'
                    }`}
                  >
                    {tk.bedId}
                  </button>
                ))}
              </div>
            )}

            <div>
              <div className="text-xs font-semibold text-jm-textSub truncate">
                {focusTask.originLabel} → {focusTask.destLabel} · {focusRobot?.id ?? t(lang, 'common.pending')}
              </div>
              <div className="text-3xl font-extrabold text-jm-text mt-0.5 tabular-nums">
                {focusTask.predictedEtaS
                  ? t(lang, 'unit.min', { val: Math.max(1, Math.ceil(focusTask.predictedEtaS / 60)) })
                  : tStatus(lang, focusTask.status)}
              </div>
            </div>

            {focusRobot?.route?.alternatives && focusRobot.route.alternatives.length > 0 && (
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    {t(lang, 'map.chosenRoute', {
                      via: focusRobot.route.legs.find((l) => l.elevatorId)?.elevatorId ?? t(lang, 'map.path'),
                    })}
                  </span>
                  <span className="font-mono font-bold text-jm-text">
                    {t(lang, 'unit.secShort', { val: Math.round(focusRobot.route.totalEtaS) })}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-jm-pill overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: '52%' }} />
                </div>
                <div className="flex items-center justify-between gap-2 text-jm-textMuted">
                  <span>{focusRobot.route.alternatives[0].via}</span>
                  <span className="font-mono">{t(lang, 'unit.secShort', { val: focusRobot.route.alternatives[0].etaS })}</span>
                </div>
                <div className="h-2 rounded-full bg-jm-pill overflow-hidden">
                  <div className="h-full bg-jindo-alert/75 rounded-full" style={{ width: '88%' }} />
                </div>
              </div>
            )}

            {focusDecision && (
              <div className="p-3 rounded-2xl bg-jindo-navy text-white text-xs leading-relaxed">
                <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-[10px] font-bold mr-1.5">
                  {t(lang, 'paged.autoShort')}
                </span>
                {tDecisionReason(lang, focusDecision.reasons[0], focusDecision.reasonEntries?.[0])}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Full-Width Frosted KPI Dock */}
      <div className="absolute bottom-11 left-3 right-3 z-30 jm-glass rounded-3xl px-5 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="grid grid-cols-4 gap-6 flex-1 min-w-[280px]">
          <div>
            <div className="text-lg font-extrabold text-jm-text font-mono">{activeTasks.length}</div>
            <div className="text-[11px] text-jm-textMuted">{t(lang, 'map.activeOrders')}</div>
          </div>
          <div>
            <div className="text-lg font-extrabold text-jindo-blue font-mono">
              {idleRobots}/{snapshot.robots.length}
            </div>
            <div className="text-[11px] text-jm-textMuted">{t(lang, 'map.idleRobots')}</div>
          </div>
          <div>
            <div className="text-lg font-extrabold text-emerald-600 font-mono">
              {t(lang, 'unit.minShort', { val: snapshot.kpi.elevatorPredMaeMin })}
            </div>
            <div className="text-[11px] text-jm-textMuted">{t(lang, 'kpi.elevMae')}</div>
          </div>
          <div>
            <div className="text-lg font-extrabold text-jm-text font-mono">{snapshot.kpi.collisionCount}</div>
            <div className="text-[11px] text-jm-textMuted">{t(lang, 'kpi.collisions')}</div>
          </div>
        </div>

        <button
          onClick={() => setNewOrderModalOpen(true)}
          className="px-5 py-2.5 rounded-full bg-jindo-navy hover:bg-jindo-blue text-white text-xs font-bold flex items-center gap-1.5 shadow transition"
        >
          <Plus className="w-4 h-4" />
          <span>{t(lang, 'paged.newOrder')}</span>
        </button>
      </div>
    </div>
  );
};
