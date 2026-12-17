import React, { useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  History,
  OctagonAlert,
  PlusCircle,
  ShieldAlert,
  UserCheck,
  Navigation,
  Pause,
  Play,
  RefreshCw,
  Hand,
} from 'lucide-react';
import { useSimStore } from '../../store/simStore';
import {
  t,
  tArr,
  tCue,
  tDecisionReason,
  tFloor,
  tStatus,
  tSubStatus,
  tTaskType,
  tTimelineEvent,
} from '../../i18n';
import type { Priority, Task, TaskType } from '../../engine/types';

type NurseScreen = 'login' | 'home' | 'new' | 'track' | 'history';

export const NurseApp: React.FC = () => {
  const { snapshot, lang, urlWard, submitTask, sendCommand, selectTask, selectedTaskId } = useSimStore();
  const [screen, setScreen] = useState<NurseScreen>(urlWard ? 'home' : 'login');
  const [staffId, setStaffId] = useState('N-1032');
  const [pin, setPin] = useState('1234');
  const [roleLocation, setRoleLocation] = useState<string>(urlWard ?? '2A'); // Ward ID or Dept ID

  // 3-step new order wizard state
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [originNodeId, setOriginNodeId] = useState<string>('');
  const [bedId, setBedId] = useState<string>('');
  const [destNodeId, setDestNodeId] = useState<string>('');
  const [taskType, setTaskType] = useState<TaskType>('exam');
  const [scheduledDelayMin, setScheduledDelayMin] = useState<number>(0);
  const [escort, setEscort] = useState(false);
  const [oxygen, setOxygen] = useState(false);
  const [isolation, setIsolation] = useState(false);
  const [infusionPump, setInfusionPump] = useState(false);
  const [priority, setPriority] = useState<Priority>('P2');
  const [escalateReason, setEscalateReason] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [rerouteTarget, setRerouteTarget] = useState<string>('');

  const bedNodes = useMemo(() => snapshot.map.nodes.filter((n) => n.type === 'bed'), [snapshot.map.nodes]);
  const deptNodes = useMemo(() => snapshot.map.nodes.filter((n) => n.type === 'dept'), [snapshot.map.nodes]);
  const wards = useMemo(() => [...new Set(bedNodes.map((b) => b.ward!).filter(Boolean))], [bedNodes]);

  // Initialize wizard defaults cleanly
  const effectiveOriginNode = useMemo(() => {
    const found = bedNodes.find((b) => b.id === originNodeId);
    if (found) return found;
    return bedNodes.find((b) => b.ward === roleLocation) ?? bedNodes[0];
  }, [bedNodes, originNodeId, roleLocation]);

  const effectiveBedId = useMemo(() => {
    const beds = effectiveOriginNode?.beds ?? [];
    return beds.includes(bedId) ? bedId : (beds[0] ?? '2A-01');
  }, [effectiveOriginNode, bedId]);

  const effectiveDestNode = useMemo(() => {
    return deptNodes.find((d) => d.id === destNodeId) ?? deptNodes[0];
  }, [deptNodes, destNodeId]);

  const isReceivingDept = deptNodes.some((d) => d.dept === roleLocation);

  const wardTasks = useMemo(() => {
    if (isReceivingDept) {
      return snapshot.tasks.filter((tk) => {
        const dn = snapshot.map.nodes.find((n) => n.id === tk.destNode);
        return dn?.dept === roleLocation;
      });
    }
    // Show all ward tasks if ward matches or all tasks if demoing
    return snapshot.tasks;
  }, [snapshot.tasks, isReceivingDept, roleLocation, snapshot.map.nodes]);

  const trackedTask: Task | undefined = useMemo(() => {
    return (
      snapshot.tasks.find((tk) => tk.taskId === selectedTaskId) ??
      wardTasks.find((tk) => !['DONE', 'CANCELLED', 'REJECTED', 'FAILED', 'MANUAL'].includes(tk.status)) ??
      wardTasks[0]
    );
  }, [snapshot.tasks, selectedTaskId, wardTasks]);

  const trackedRobot = trackedTask?.robotId
    ? snapshot.robots.find((r) => r.id === trackedTask.robotId)
    : undefined;

  const trackedDecision = trackedTask
    ? snapshot.decisions.find((d) => d.taskId === trackedTask.taskId)
    : undefined;

  const dockSteps = tArr(lang, 'nurse.dockSteps');
  const cue = snapshot.automatedUiCue;

  const handleOpenNew = () => {
    setWizardStep(1);
    setSubmitError(null);
    setPriority(taskType === 'surgery' ? 'P1' : taskType === 'exam' ? 'P2' : 'P3');
    setScreen('new');
  };

  const handleSubmitOrder = () => {
    if (!effectiveOriginNode || !effectiveDestNode) return;
    if (priority === 'P0' && !escalateReason.trim()) {
      setSubmitError(t(lang, 'nurse.new.p0Warn'));
      return;
    }
    const res = submitTask({
      type: taskType,
      originNode: effectiveOriginNode.id,
      destNode: effectiveDestNode.id,
      bedId: effectiveBedId,
      priority,
      dueAt: scheduledDelayMin > 0 ? snapshot.simTimeS + scheduledDelayMin * 60 : undefined,
      clinicalFlags: { escort, oxygen, isolation, infusionPump },
      createdBy: staffId || 'N-1032',
      source: 'nurse',
      escalateReason: priority === 'P0' ? escalateReason : undefined,
    });
    if (!res.ok) {
      setSubmitError(res.error ?? t(lang, 'nurse.new.rejected'));
      return;
    }
    setSubmitError(null);
    if (res.taskId) selectTask(res.taskId);
    setScreen('track');
  };

  // Portrait Tablet Bezel wrapper (Spec Section 7)
  return (
    <div className="h-full flex flex-col items-center justify-center p-2.5 bg-jm-bg overflow-hidden">
      <div className="w-full max-w-[440px] h-full max-h-[820px] rounded-[26px] border-[5px] border-jindo-navy/80 bg-jm-card shadow-2xl flex flex-col overflow-hidden relative">
        {/* Tablet Status Bar */}
        <div className="h-8 bg-jindo-navy px-4 flex items-center justify-between text-xs text-white shrink-0">
          <span className="font-bold text-sky-200">{t(lang, 'nurse.brand')} · {roleLocation}</span>
          <span className="font-mono">{snapshot.clockStr.slice(0, 5)}</span>
          <span className="text-[11px] text-emerald-300 font-semibold">● {staffId}</span>
        </div>

        {/* Automated Nurse Cue Banner during S1-S3 */}
        {cue && (
          <div className="bg-jindo-accentSoft border-b border-jindo-blue/30 px-3 py-1.5 text-xs text-jindo-blue font-semibold flex items-center gap-1.5 shrink-0">
            <Bell className="w-3.5 h-3.5 text-jindo-blue animate-bounce" />
            <span>{tCue(lang, cue)}</span>
          </div>
        )}

        {/* Screen Body */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {screen === 'login' && (
            <div className="h-full flex flex-col justify-center space-y-4 px-2">
              <div className="text-center space-y-1">
                <img src="./logo-jindomed.png" alt="JindoMed" className="h-9 mx-auto bg-white rounded-md px-2 py-1" />
                <h2 className="text-base font-bold text-white pt-2">{t(lang, 'nurse.login.title')}</h2>
                <p className="text-[11px] text-slate-400">{t(lang, 'app.hospitalName')}</p>
              </div>
              <div className="space-y-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">{t(lang, 'nurse.login.staffId')}</span>
                  <input
                    value={staffId}
                    onChange={(e) => setStaffId(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">{t(lang, 'nurse.login.pin')}</span>
                  <input
                    type="password"
                    maxLength={4}
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white font-mono"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">{t(lang, 'nurse.login.ward')}</span>
                  <select
                    value={roleLocation}
                    onChange={(e) => setRoleLocation(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
                  >
                    <optgroup label={t(lang, 'nurse.login.wardsGroup')}>
                      {wards.map((w) => (
                        <option key={w} value={w}>{t(lang, 'nurse.login.wardItem', { ward: w })}</option>
                      ))}
                    </optgroup>
                    <optgroup label={t(lang, 'nurse.login.deptsGroup')}>
                      {deptNodes.map((d) => (
                        <option key={d.id} value={d.dept}>{d.dept} ({d.floor})</option>
                      ))}
                    </optgroup>
                  </select>
                </label>
                <button
                  onClick={() => setScreen('home')}
                  className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm shadow-lg"
                >
                  {t(lang, 'nurse.login.enter')}
                </button>
              </div>
            </div>
          )}

          {screen === 'home' && (
            <div className="space-y-3">
              <button
                onClick={handleOpenNew}
                className={`w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow ${
                  cue?.target === 'new_order' ? 'auto-cue-ring' : ''
                }`}
              >
                <PlusCircle className="w-4 h-4" />
                {t(lang, 'nurse.home.newBtn')}
              </button>

              {(['active', 'queued', 'done'] as const).map((cat) => {
                const list = wardTasks.filter((tk) => {
                  if (cat === 'queued') return tk.status === 'QUEUED' || tk.status === 'ASSIGNED';
                  if (cat === 'done') return ['DONE', 'CANCELLED', 'MANUAL', 'FAILED'].includes(tk.status);
                  return !['QUEUED', 'ASSIGNED', 'DONE', 'CANCELLED', 'REJECTED', 'FAILED', 'MANUAL'].includes(tk.status);
                });
                return (
                  <div key={cat} className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex justify-between">
                      <span>{t(lang, `nurse.home.${cat}`)}</span>
                      <span>{list.length}</span>
                    </div>
                    {list.length === 0 ? (
                      <div className="text-xs text-slate-500 bg-slate-950/50 rounded-lg p-2.5 border border-slate-800/80">
                        {t(lang, 'nurse.home.empty')}
                      </div>
                    ) : (
                      list.slice(0, 6).map((tk) => (
                        <button
                          key={tk.taskId}
                          onClick={() => {
                            selectTask(tk.taskId);
                            setScreen('track');
                          }}
                          className="w-full text-left p-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-800/80 border border-slate-800 transition space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs font-bold text-white">{tk.taskId}</span>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  tk.priority === 'P0'
                                    ? 'bg-red-600 text-white'
                                    : tk.priority === 'P1'
                                      ? 'bg-orange-500 text-white'
                                      : 'bg-sky-700 text-white'
                                }`}
                              >
                                {tk.priority}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-sky-300 font-semibold">
                                {tStatus(lang, tk.status)}
                              </span>
                            </div>
                          </div>
                          <div className="text-xs text-slate-300 truncate">
                            {tk.originLabel} → {tk.destLabel}
                          </div>
                          <div className="text-[10px] text-slate-400 flex justify-between">
                            <span>{t(lang, 'nurse.home.robotLabel', { robot: tk.robotId ?? t(lang, 'common.pending') })}</span>
                            <span>
                              {tk.predictedEtaS
                                ? t(lang, 'nurse.home.etaApprox', { min: Math.ceil(tk.predictedEtaS / 60) })
                                : ''}
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {screen === 'new' && (
            <div className="space-y-3">
              {/* Stepper Header */}
              <div className="grid grid-cols-3 gap-1 text-[10px] font-semibold">
                {([1, 2, 3] as const).map((st) => (
                  <div
                    key={st}
                    className={`py-1.5 px-2 rounded-lg text-center ${
                      wizardStep === st ? 'bg-sky-600 text-white' : wizardStep > st ? 'bg-emerald-700/60 text-emerald-200' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {t(lang, `nurse.new.step${st}`)}
                  </div>
                ))}
              </div>

              {submitError && (
                <div className="p-2.5 rounded-lg bg-red-950/90 border border-red-500 text-xs text-red-200">
                  {submitError}
                </div>
              )}

              {wizardStep === 1 && (
                <div className="space-y-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                  <label className="block space-y-1">
                    <span className="text-xs text-slate-300">{t(lang, 'nurse.new.originWard')}</span>
                    <select
                      value={effectiveOriginNode?.id ?? ''}
                      onChange={(e) => {
                        setOriginNodeId(e.target.value);
                        const n = bedNodes.find((x) => x.id === e.target.value);
                        if (n?.beds?.[0]) setBedId(n.beds[0]);
                      }}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white"
                    >
                      {bedNodes.map((bn) => (
                        <option key={bn.id} value={bn.id}>
                          {bn.floor} · {bn.label ?? bn.id}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs text-slate-300">{t(lang, 'nurse.new.bed')}</span>
                    <select
                      value={effectiveBedId}
                      onChange={(e) => setBedId(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white"
                    >
                      {(effectiveOriginNode?.beds ?? ['2A-01']).map((bid) => (
                        <option key={bid} value={bid}>{bid}</option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs text-slate-300">{t(lang, 'nurse.new.destDept')}</span>
                    <select
                      value={effectiveDestNode?.id ?? ''}
                      onChange={(e) => setDestNodeId(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white"
                    >
                      {['F1', 'F2', 'F3', 'F4'].map((fl) => (
                        <optgroup key={fl} label={fl}>
                          {deptNodes
                            .filter((d) => d.floor === fl)
                            .map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.label ?? d.dept ?? d.id}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>

                  <div className="space-y-1">
                    <span className="text-xs text-slate-300">{t(lang, 'nurse.new.type')}</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['exam', 'surgery', 'transfer', 'discharge', 'empty_bed'] as TaskType[]).map((tp) => (
                        <button
                          key={tp}
                          onClick={() => {
                            setTaskType(tp);
                            setPriority(tp === 'surgery' ? 'P1' : tp === 'exam' ? 'P2' : tp === 'empty_bed' ? 'P4' : 'P3');
                          }}
                          className={`py-1.5 rounded-lg text-[11px] font-semibold border ${
                            taskType === tp ? 'bg-sky-600 border-sky-400 text-white' : 'bg-slate-900 border-slate-700 text-slate-300'
                          }`}
                        >
                          {tTaskType(lang, tp)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{t(lang, 'nurse.new.schedule')}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setScheduledDelayMin(0)}
                        className={`px-2 py-1 rounded ${scheduledDelayMin === 0 ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300'}`}
                      >
                        {t(lang, 'nurse.new.immediate')}
                      </button>
                      <button
                        onClick={() => setScheduledDelayMin(15)}
                        className={`px-2 py-1 rounded ${scheduledDelayMin > 0 ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300'}`}
                      >
                        {t(lang, 'nurse.new.plus15min')}
                      </button>
                    </div>
                  </div>

                  <button
                    onClick={() => setWizardStep(2)}
                    className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs"
                  >
                    {t(lang, 'nurse.new.next')}
                  </button>
                </div>
              )}

              {wizardStep === 2 && (
                <div className="space-y-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                  {[
                    { checked: escort, set: setEscort, key: 'nurse.new.escort' },
                    { checked: oxygen, set: setOxygen, key: 'nurse.new.oxygen' },
                    { checked: isolation, set: setIsolation, key: 'nurse.new.isolation' },
                    { checked: infusionPump, set: setInfusionPump, key: 'nurse.new.infusion' },
                  ].map((item) => (
                    <label key={item.key} className="flex items-center gap-2.5 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) => item.set(e.target.checked)}
                        className="w-4 h-4 accent-sky-500"
                      />
                      <span className="text-xs text-slate-200">{t(lang, item.key)}</span>
                    </label>
                  ))}

                  <div className="space-y-1.5 pt-1">
                    <span className="text-xs text-slate-300">{t(lang, 'nurse.new.priority')}</span>
                    <div className="grid grid-cols-5 gap-1">
                      {(['P0', 'P1', 'P2', 'P3', 'P4'] as Priority[]).map((pr) => (
                        <button
                          key={pr}
                          onClick={() => setPriority(pr)}
                          className={`py-2 rounded-lg text-xs font-bold border ${
                            priority === pr
                              ? pr === 'P0'
                                ? 'bg-red-600 border-red-400 text-white'
                                : 'bg-sky-600 border-sky-400 text-white'
                              : 'bg-slate-900 border-slate-700 text-slate-300'
                          }`}
                        >
                          {pr}
                        </button>
                      ))}
                    </div>
                  </div>

                  {priority === 'P0' && (
                    <div className="p-2.5 rounded-lg bg-red-950/70 border border-red-500/70 space-y-1.5">
                      <div className="text-[11px] font-semibold text-red-200 flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
                        {t(lang, 'nurse.new.p0Warn')}
                      </div>
                      <input
                        value={escalateReason}
                        onChange={(e) => setEscalateReason(e.target.value)}
                        placeholder={t(lang, 'nurse.new.p0ReasonPlaceholder')}
                        className="w-full rounded bg-slate-950 border border-red-500/60 px-2 py-1.5 text-xs text-white"
                      />
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button onClick={() => setWizardStep(1)} className="flex-1 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold">
                      {t(lang, 'nurse.new.back')}
                    </button>
                    <button onClick={() => setWizardStep(3)} className="flex-1 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold">
                      {t(lang, 'nurse.new.next')}
                    </button>
                  </div>
                </div>
              )}

              {wizardStep === 3 && (
                <div className="space-y-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex justify-between"><span className="text-slate-400">{t(lang, 'nurse.new.summaryBed')}</span><span className="font-bold text-white">{effectiveBedId}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">{t(lang, 'paged.origin')}</span><span className="text-slate-200">{effectiveOriginNode?.label}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">{t(lang, 'nurse.new.summaryDest')}</span><span className="text-slate-200">{effectiveDestNode?.label}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400">{t(lang, 'nurse.new.summaryPriority')}</span><span className="font-bold text-sky-300">{priority}</span></div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">{t(lang, 'nurse.new.summaryFlags')}</span>
                      <span className="text-amber-300">
                        {[
                          escort && t(lang, 'flag.escort'),
                          oxygen && t(lang, 'flag.oxygen'),
                          isolation && t(lang, 'flag.isolation'),
                          infusionPump && t(lang, 'flag.infusion'),
                        ].filter(Boolean).join(', ') || t(lang, 'common.none')}
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <button onClick={() => setWizardStep(2)} className="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-300 font-semibold">
                      {t(lang, 'nurse.new.back')}
                    </button>
                    <button onClick={handleSubmitOrder} className="flex-[2] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">
                      {t(lang, 'nurse.new.submit')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {screen === 'track' && (
            <div className="space-y-3">
              {!trackedTask ? (
                <div className="text-xs text-slate-400 p-4 text-center">{t(lang, 'nurse.home.empty')}</div>
              ) : (
                <>
                  {/* Task Summary & Status */}
                  <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-white">{trackedTask.taskId}</span>
                      <span className="px-2 py-0.5 rounded-full bg-sky-600/30 border border-sky-500/50 text-[10px] font-bold text-sky-200">
                        {tStatus(lang, trackedTask.status)}{trackedTask.subStatus ? ` · ${tSubStatus(lang, trackedTask.subStatus)}` : ''}
                      </span>
                    </div>
                    <div className="text-xs text-slate-200 font-medium">
                      {trackedTask.originLabel} → {trackedTask.destLabel}
                    </div>
                  </div>

                  {/* A6 System Decision Explanation */}
                  {trackedDecision && (
                    <div className="p-2.5 rounded-xl bg-indigo-950/40 border border-indigo-500/40 space-y-1">
                      <div className="text-[11px] font-bold text-indigo-300">{t(lang, 'nurse.decision.title')}</div>
                      {trackedDecision.reasons.map((r, i) => (
                        <div key={i} className="text-[11px] text-slate-200 leading-snug">
                          • {tDecisionReason(lang, r, trackedDecision.reasonEntries?.[i])}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* A7 Live 2D Floor Tracking Mini-Map */}
                  {trackedRobot && (
                    <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950 relative">
                      {(() => {
                        const flId = trackedRobot.floor === 'IN_ELEVATOR' ? 'F1' : trackedRobot.floor;
                        const fl = snapshot.map.floors.find((f) => f.id === flId) ?? snapshot.map.floors[0];
                        const wPx = fl.imageWidthPx ?? 1200;
                        const hPx = fl.imageHeightPx ?? 800;
                        const rx = (trackedRobot.x - fl.offset[0]) / fl.mmPerPx;
                        const ry = (trackedRobot.y - fl.offset[1]) / fl.mmPerPx;
                        return (
                          <svg viewBox={`0 0 ${wPx} ${hPx}`} className="w-full h-36 bg-slate-900">
                            <image href={`./${fl.image}`} x={0} y={0} width={wPx} height={hPx} opacity={0.88} />
                            {/* Remaining legs on this floor */}
                            {trackedRobot.route?.legs.slice(trackedRobot.routeLegIndex).map((leg, i) => {
                              const na = snapshot.map.nodes.find((n) => n.id === leg.from);
                              const nb = snapshot.map.nodes.find((n) => n.id === leg.to);
                              if (!na || !nb || na.floor !== fl.id || nb.floor !== fl.id) return null;
                              return (
                                <line
                                  key={i}
                                  x1={(na.x - fl.offset[0]) / fl.mmPerPx}
                                  y1={(na.y - fl.offset[1]) / fl.mmPerPx}
                                  x2={(nb.x - fl.offset[0]) / fl.mmPerPx}
                                  y2={(nb.y - fl.offset[1]) / fl.mmPerPx}
                                  stroke="#38bdf8"
                                  strokeWidth={6}
                                  strokeDasharray="10 6"
                                />
                              );
                            })}
                            <circle cx={rx} cy={ry} r={18} fill="#10b981" stroke="#fff" strokeWidth={5} />
                          </svg>
                        );
                      })()}
                      <div className="px-2.5 py-1 bg-slate-900/90 text-[10px] text-slate-300 flex justify-between">
                        <span>{trackedRobot.id} · {tFloor(lang, trackedRobot.floor)}</span>
                        <span>{trackedRobot.speed} m/s · 🔋 {Math.round(trackedRobot.battery)}%</span>
                      </div>
                    </div>
                  )}

                  {/* A8 Boarding & 7-Step Docking Guide */}
                  {(trackedTask.status === 'DOCKING' || trackedTask.status === 'READY') && (
                    <div className="p-2.5 rounded-xl bg-slate-950/80 border border-emerald-500/40 space-y-2">
                      <div className="space-y-1">
                        {dockSteps.map((label, idx) => {
                          const cur = trackedTask.dockingStep ?? 0;
                          const done = trackedTask.status === 'READY' || idx < cur;
                          const active = trackedTask.status === 'DOCKING' && idx === cur;
                          return (
                            <div
                              key={idx}
                              className={`flex items-center gap-2 text-[11px] px-2 py-1 rounded ${
                                done ? 'bg-emerald-950/60 text-emerald-300' : active ? 'bg-sky-950/80 text-sky-200 font-semibold' : 'text-slate-500'
                              }`}
                            >
                              <CheckCircle2 className={`w-3.5 h-3.5 ${done ? 'text-emerald-400' : active ? 'text-sky-400 animate-pulse' : 'text-slate-600'}`} />
                              <span>{idx + 1}. {label}</span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="space-y-1.5 pt-1">
                        <button
                          onClick={() => sendCommand({ type: 'RELEASE_BRAKE', taskId: trackedTask.taskId })}
                          className={`w-full py-2 rounded-lg text-xs font-bold border ${
                            trackedTask.brakeReleased
                              ? 'bg-emerald-700/60 border-emerald-400 text-emerald-100'
                              : 'bg-amber-600/80 border-amber-400 text-white'
                          }`}
                        >
                          {t(lang, 'nurse.track.releaseBrake')}
                        </button>

                        {trackedTask.clinicalFlags.escort && (
                          <button
                            onClick={() => sendCommand({ type: 'CONFIRM_ESCORT', taskId: trackedTask.taskId })}
                            className={`w-full py-2 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 ${
                              trackedTask.escortArrived
                                ? 'bg-emerald-700/60 border-emerald-400 text-emerald-100'
                                : 'bg-slate-800 border-amber-400 text-amber-200'
                            }`}
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            {t(lang, 'nurse.track.confirmEscort')}
                          </button>
                        )}

                        <button
                          disabled={
                            trackedTask.status !== 'READY' ||
                            (trackedTask.clinicalFlags.escort && !trackedTask.escortArrived)
                          }
                          onClick={() => sendCommand({ type: 'CONFIRM_DEPART', taskId: trackedTask.taskId })}
                          className={`w-full py-2.5 rounded-xl text-xs font-bold transition ${
                            trackedTask.status === 'READY' && (!trackedTask.clinicalFlags.escort || trackedTask.escortArrived)
                              ? `bg-emerald-600 hover:bg-emerald-500 text-white ${cue?.target === 'confirm_depart' ? 'auto-cue-ring' : ''}`
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {t(lang, 'nurse.track.depart')}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* A9 & A10 In-Transit Controls + Operational Stop */}
                  {(trackedTask.status === 'IN_TRANSIT' || trackedTask.status === 'PAUSED') && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-1.5">
                        {trackedTask.status === 'IN_TRANSIT' ? (
                          <button
                            onClick={() => sendCommand({ type: 'PAUSE_TASK', taskId: trackedTask.taskId })}
                            className="py-2 rounded-lg bg-amber-600/80 text-white text-xs font-bold flex items-center justify-center gap-1"
                          >
                            <Pause className="w-3.5 h-3.5" /> {t(lang, 'nurse.track.pause')}
                          </button>
                        ) : (
                          <button
                            onClick={() => sendCommand({ type: 'RESUME_TASK', taskId: trackedTask.taskId })}
                            className="py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1"
                          >
                            <Play className="w-3.5 h-3.5" /> {t(lang, 'nurse.track.resume')}
                          </button>
                        )}
                        <button
                          onClick={() => sendCommand({ type: 'SWITCH_MANUAL', taskId: trackedTask.taskId })}
                          className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1"
                        >
                          <Hand className="w-3.5 h-3.5" /> {t(lang, 'nurse.track.manual')}
                        </button>
                      </div>

                      <div className="flex gap-1.5">
                        <select
                          value={rerouteTarget || trackedTask.destNode}
                          onChange={(e) => setRerouteTarget(e.target.value)}
                          className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-white"
                        >
                          {deptNodes.map((d) => (
                            <option key={d.id} value={d.id}>{d.label ?? d.dept}</option>
                          ))}
                        </select>
                        <button
                          onClick={() => {
                            if (rerouteTarget) sendCommand({ type: 'REROUTE_TASK', taskId: trackedTask.taskId, destNode: rerouteTarget });
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-700 text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" /> {t(lang, 'nurse.track.reroute')}
                        </button>
                      </div>

                      {/* A10 Red Controlled Operational Stop (distinct from hardware E-Stop) */}
                      <button
                        onClick={() => sendCommand({ type: 'OPERATIONAL_STOP', taskId: trackedTask.taskId, by: staffId })}
                        className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow"
                      >
                        <OctagonAlert className="w-4 h-4" />
                        {t(lang, 'nurse.track.opStop')}
                      </button>
                    </div>
                  )}

                  {/* Cancel allowed only before transit */}
                  {['QUEUED', 'ASSIGNED', 'TO_PICKUP', 'READY'].includes(trackedTask.status) && (
                    <button
                      onClick={() => sendCommand({ type: 'CANCEL_TASK', taskId: trackedTask.taskId })}
                      className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
                    >
                      {t(lang, 'nurse.track.cancel')}
                    </button>
                  )}

                  {/* A11 Arrival & Receiving Dept Handover */}
                  {trackedTask.status === 'ARRIVED' && (
                    <button
                      onClick={() => sendCommand({ type: 'CONFIRM_HANDOVER', taskId: trackedTask.taskId })}
                      className={`w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow ${
                        cue?.target === 'confirm_handover' ? 'auto-cue-ring' : ''
                      }`}
                    >
                      ✓ {t(lang, 'nurse.track.handover')}
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {screen === 'history' && (
            <div className="space-y-2">
              {!trackedTask ? (
                <div className="text-xs text-slate-400 p-4 text-center">{t(lang, 'nurse.home.empty')}</div>
              ) : (
                <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                  <div className="font-mono text-xs font-bold text-sky-300">
                    {t(lang, 'nurse.history.timeline', { taskId: trackedTask.taskId })}
                  </div>
                  {trackedTask.timeline.map((tl, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-[11px] border-l-2 border-sky-600 pl-2">
                      <span className="font-mono text-slate-400 w-10 shrink-0">{t(lang, 'unit.secShort', { val: Math.round(tl.t) })}</span>
                      <div>
                        <div className="font-semibold text-white">{tTimelineEvent(lang, tl.event)}</div>
                        {tl.detail && <div className="text-slate-400">{tl.detail}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Tablet Tab Navigation */}
        {screen !== 'login' && (
          <nav className="h-14 bg-jm-cardMuted border-t border-jm-border grid grid-cols-4 shrink-0">
            {(
              [
                { id: 'home', icon: ClipboardList, key: 'nurse.nav.home' },
                { id: 'new', icon: PlusCircle, key: 'nurse.nav.new' },
                { id: 'track', icon: Navigation, key: 'nurse.nav.track' },
                { id: 'history', icon: History, key: 'nurse.nav.history' },
              ] as const
            ).map(({ id, icon: Icon, key }) => (
              <button
                key={id}
                onClick={() => (id === 'new' ? handleOpenNew() : setScreen(id))}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
                  screen === id ? 'text-jindo-blue' : 'text-jm-textMuted hover:text-jm-text'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t(lang, key)}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
};
