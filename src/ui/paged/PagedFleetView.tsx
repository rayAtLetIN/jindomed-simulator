import React, { useState } from 'react';
import { Home, LayoutGrid, List, LocateFixed, OctagonAlert } from 'lucide-react';
import { useSimStore } from '../../store/simStore';
import { t, tFloor, tRobotState, tRouteExplain, tStatus } from '../../i18n';

export const PagedFleetView: React.FC = () => {
  const {
    snapshot,
    lang,
    selectedRobotId,
    selectRobot,
    setPagedTab,
    triggerCameraPreset,
    sendCommand,
  } = useSimStore();

  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [filter, setFilter] = useState<'all' | 'active' | 'idle' | 'charging'>('all');

  const filteredRobots = snapshot.robots.filter((r) => {
    if (filter === 'idle') return r.state === 'IDLE';
    if (filter === 'charging') return r.state === 'CHARGING';
    if (filter === 'active') return !['IDLE', 'CHARGING'].includes(r.state);
    return true;
  });

  const selected =
    filteredRobots.find((r) => r.id === selectedRobotId) ??
    filteredRobots[0] ??
    snapshot.robots[0];
  const selTask = selected?.taskId ? snapshot.tasks.find((tk) => tk.taskId === selected.taskId) : undefined;
  const avgBatt = Math.round(
    snapshot.robots.reduce((a, r) => a + r.battery, 0) / Math.max(1, snapshot.robots.length)
  );

  return (
    <div className="h-full overflow-y-auto px-6 py-5 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-jm-text">{t(lang, 'rail.fleet')}</h1>
          <p className="text-xs text-jm-textMuted mt-0.5">
            {t(lang, 'fleet.summary', {
              count: snapshot.robots.length,
              avgBatt,
              util: snapshot.kpi.robotUtilizationPct,
            })}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex bg-jm-pill border border-jm-border rounded-full p-0.5">
            {(['all', 'active', 'idle', 'charging'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                  filter === f ? 'bg-jindo-navy text-white' : 'text-jm-textMuted hover:text-jm-text'
                }`}
              >
                {t(lang, `paged.${f}`)}
              </button>
            ))}
          </div>

          <div className="flex bg-jm-pill border border-jm-border rounded-full p-0.5">
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${
                viewMode === 'list' ? 'bg-jindo-navy text-white' : 'text-jm-textMuted'
              }`}
            >
              <List className="w-3.5 h-3.5" /> {t(lang, 'paged.list')}
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${
                viewMode === 'grid' ? 'bg-jindo-navy text-white' : 'text-jm-textMuted'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> {t(lang, 'paged.grid')}
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredRobots.map((r) => {
            const rTask = r.taskId ? snapshot.tasks.find((tk) => tk.taskId === r.taskId) : undefined;
            return (
              <div
                key={r.id}
                onClick={() => {
                  selectRobot(r.id);
                  setViewMode('list');
                }}
                className="jm-card rounded-3xl p-5 space-y-3 cursor-pointer hover:border-jindo-blue transition"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-extrabold text-jm-text">{r.id}</span>
                    {r.isolationCapable && (
                      <span className="px-2 py-0.5 rounded-full bg-pink-500/15 text-pink-600 dark:text-pink-300 text-[10px] font-bold">
                        {t(lang, 'common.isoBadge')}
                      </span>
                    )}
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-jindo-accentSoft text-jindo-blue text-xs font-bold">
                    {tRobotState(lang, r.state)}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-jm-pill overflow-hidden">
                  <div
                    className={`h-full rounded-full ${r.battery < 25 ? 'bg-jindo-alert' : 'bg-emerald-500'}`}
                    style={{ width: `${Math.round(r.battery)}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs text-jm-textSub">
                  <span>{t(lang, 'fleet.floor')} <b>{tFloor(lang, r.floor)}</b></span>
                  <span>{t(lang, 'fleet.battery')} <b>{Math.round(r.battery)}%</b></span>
                  <span>{t(lang, 'fleet.distance')} <b>{((r.loadedDistanceMm + r.emptyDistanceMm) / 1e6).toFixed(2)} km</b></span>
                </div>
                <div className="text-xs text-jm-textMuted truncate">
                  {rTask ? `${rTask.originLabel} → ${rTask.destLabel}` : t(lang, 'fleet.standbyReady')}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Master List */}
          <div className="lg:col-span-4 space-y-2.5">
            {filteredRobots.map((r) => {
              const isSel = selected?.id === r.id;
              return (
                <div
                  key={r.id}
                  onClick={() => selectRobot(r.id)}
                  className={`jm-card rounded-2xl p-4 cursor-pointer transition space-y-2 ${
                    isSel ? 'bg-jindo-accentSoft ring-2 ring-jindo-navy border-jindo-navy' : 'hover:border-jindo-blue'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-base font-extrabold text-jm-text">{r.id}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-jindo-accentSoft text-jindo-blue text-xs font-bold">
                      {tRobotState(lang, r.state)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-jm-pill overflow-hidden">
                    <div
                      className={`h-full ${r.battery < 25 ? 'bg-jindo-alert' : 'bg-emerald-500'}`}
                      style={{ width: `${Math.round(r.battery)}%` }}
                    />
                  </div>
                  <div className="text-xs text-jm-textMuted flex justify-between">
                    <span>{Math.round(r.battery)}% · {tFloor(lang, r.floor)}</span>
                    <span>{r.taskId ?? t(lang, 'paged.idle')}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Detail Bento */}
          {selected && (
            <div className="lg:col-span-8 space-y-4">
              {/* Identity Header */}
              <div className="jm-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full border-4 border-emerald-500 flex items-center justify-center font-extrabold text-sm text-jm-text">
                    {Math.round(selected.battery)}%
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-extrabold text-jm-text">{selected.id}</h2>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                        {tRobotState(lang, selected.state)}
                      </span>
                    </div>
                    <div className="text-xs text-jm-textMuted mt-0.5">
                      {t(lang, 'fleet.modelSubtitle', {
                        floor: tFloor(lang, selected.floor),
                        speed: selected.speed,
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex gap-6 text-center">
                  <div>
                    <div className="text-lg font-extrabold text-jm-text font-mono">
                      {((selected.loadedDistanceMm + selected.emptyDistanceMm) / 1e6).toFixed(2)} km
                    </div>
                    <div className="text-[11px] text-jm-textMuted">{t(lang, 'fleet.distance').replace(/[:：]$/, '')}</div>
                  </div>
                  <div>
                    <div className="text-lg font-extrabold text-jindo-blue font-mono">
                      {t(lang, 'unit.secShort', { val: Math.round(selected.loadedTimeS) })}
                    </div>
                    <div className="text-[11px] text-jm-textMuted">{t(lang, 'fleet.loadedTime')}</div>
                  </div>
                </div>
              </div>

              {/* Current Task & Hardware Telemetry */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="jm-card rounded-3xl p-5 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-jm-textMuted">{t(lang, 'fleet.currentTask')}</div>
                  {selTask ? (
                    <>
                      <div className="text-base font-bold text-jm-text">
                        {selTask.originLabel} → {selTask.destLabel}
                      </div>
                      <div className="text-xs text-jm-textSub">
                        {t(lang, 'fleet.taskMeta', {
                          taskId: selTask.taskId,
                          priority: selTask.priority,
                          status: tStatus(lang, selTask.status),
                        })}
                      </div>
                      <div className="text-xs text-jindo-blue font-medium">
                        {selected.route ? tRouteExplain(lang, selected.route) : t(lang, 'fleet.followingCorridor')}
                      </div>
                    </>
                  ) : (
                    <div className="text-sm text-jm-textMuted">{t(lang, 'fleet.noActiveTask')}</div>
                  )}
                </div>

                <div className="jm-card rounded-3xl p-5 space-y-2 text-xs">
                  <div className="font-bold uppercase tracking-wider text-jm-textMuted mb-1">{t(lang, 'fleet.sensorsDocking')}</div>
                  <div className="flex justify-between py-1 border-b border-jm-border/60">
                    <span className="text-jm-textSub">{t(lang, 'fleet.lidar')}</span>
                    <span className="font-bold text-emerald-600">{t(lang, 'fleet.normal')}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-jm-border/60">
                    <span className="text-jm-textSub">{t(lang, 'fleet.clampArms')}</span>
                    <span className="font-bold text-jm-text">{selected.extended ? t(lang, 'fleet.extended') : t(lang, 'fleet.retracted')}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-jm-border/60">
                    <span className="text-jm-textSub">{t(lang, 'fleet.isolationRated')}</span>
                    <span className="font-bold text-jm-text">{selected.isolationCapable ? t(lang, 'fleet.yes') : t(lang, 'fleet.standard')}</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-jm-textSub">{t(lang, 'fleet.heldLocks')}</span>
                    <span className="font-mono text-jindo-blue">{selected.nodeId}</span>
                  </div>
                </div>
              </div>

              {/* Action Bar */}
              <div className="grid grid-cols-3 gap-3">
                <button
                  onClick={() => {
                    selectRobot(selected.id);
                    triggerCameraPreset(3);
                    setPagedTab('map');
                  }}
                  className="py-3 rounded-2xl jm-card font-bold text-xs text-jm-text flex items-center justify-center gap-1.5 hover:border-jindo-blue"
                >
                  <LocateFixed className="w-4 h-4 text-jindo-blue" /> {t(lang, 'paged.locate3d')}
                </button>
                <button
                  disabled={Boolean(selected.taskId)}
                  onClick={() => sendCommand({ type: 'ROBOT_SEND_HOME', robotId: selected.id })}
                  className="py-3 rounded-2xl jm-card font-bold text-xs text-jm-text disabled:opacity-40 flex items-center justify-center gap-1.5 hover:border-jindo-blue"
                >
                  <Home className="w-4 h-4 text-emerald-600" /> {t(lang, 'paged.sendHome')}
                </button>
                {selected.state === 'ESTOP' ? (
                  <button
                    onClick={() => sendCommand({ type: 'ROBOT_CLEAR_ESTOP', robotId: selected.id })}
                    className="py-3 rounded-2xl bg-emerald-600 text-white font-bold text-xs"
                  >
                    {t(lang, 'paged.clearEstop')}
                  </button>
                ) : (
                  <button
                    onClick={() => sendCommand({ type: 'ROBOT_ESTOP', robotId: selected.id, durationS: 120 })}
                    className="py-3 rounded-2xl bg-red-500/15 border border-jindo-alert/40 text-jindo-alert font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-jindo-alert hover:text-white transition"
                  >
                    <OctagonAlert className="w-4 h-4" /> {t(lang, 'paged.estop')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
