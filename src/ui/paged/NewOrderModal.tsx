import React, { useMemo, useState } from 'react';
import { X, ShieldAlert, Check } from 'lucide-react';
import { useSimStore } from '../../store/simStore';
import { t } from '../../i18n';
import type { Priority, TaskType } from '../../engine/types';

export const NewOrderModal: React.FC = () => {
  const { snapshot, lang, newOrderModalOpen, setNewOrderModalOpen, submitTask, selectTask } = useSimStore();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedBed, setSelectedBed] = useState<{ nodeId: string; bedId: string } | null>(null);
  const [destNodeId, setDestNodeId] = useState<string>('');
  const [taskType, setTaskType] = useState<TaskType>('exam');
  const [delayMin, setDelayMin] = useState(0);
  const [escort, setEscort] = useState(false);
  const [oxygen, setOxygen] = useState(false);
  const [isolation, setIsolation] = useState(false);
  const [infusionPump, setInfusionPump] = useState(false);
  const [priority, setPriority] = useState<Priority>('P2');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const allBeds = useMemo(() => {
    const out: { nodeId: string; ward: string; floor: string; bedId: string }[] = [];
    for (const n of snapshot.map.nodes) {
      if (n.type !== 'bed') continue;
      for (const b of n.beds ?? [n.id]) {
        out.push({ nodeId: n.id, ward: n.ward ?? n.floor, floor: n.floor, bedId: b });
      }
    }
    return out;
  }, [snapshot.map.nodes]);

  const busyBeds = useMemo(
    () =>
      new Set(
        snapshot.tasks
          .filter((tk) => !['DONE', 'CANCELLED', 'REJECTED', 'FAILED', 'MANUAL'].includes(tk.status))
          .map((tk) => tk.bedId)
      ),
    [snapshot.tasks]
  );

  const deptNodes = useMemo(() => snapshot.map.nodes.filter((n) => n.type === 'dept'), [snapshot.map.nodes]);

  if (!newOrderModalOpen) return null;

  const activeBed = selectedBed ?? allBeds.find((b) => !busyBeds.has(b.bedId)) ?? allBeds[0];
  const activeDest = deptNodes.find((d) => d.id === destNodeId) ?? deptNodes[0];

  const close = () => {
    setNewOrderModalOpen(false);
    setStep(1);
    setError(null);
  };

  const handleSubmit = () => {
    if (!activeBed || !activeDest) return;
    if (priority === 'P0' && !reason.trim()) {
      setError(t(lang, 'nurse.new.p0Warn'));
      return;
    }
    const res = submitTask({
      type: taskType,
      originNode: activeBed.nodeId,
      destNode: activeDest.id,
      bedId: activeBed.bedId,
      priority,
      dueAt: delayMin > 0 ? snapshot.simTimeS + delayMin * 60 : undefined,
      clinicalFlags: { escort, oxygen, isolation, infusionPump },
      createdBy: 'NURSE-01',
      source: 'nurse',
      escalateReason: priority === 'P0' ? reason : undefined,
    });
    if (!res.ok) {
      setError(res.error ?? t(lang, 'nurse.new.rejected'));
      return;
    }
    if (res.taskId) selectTask(res.taskId);
    close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl jm-card rounded-3xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-jm-text">{t(lang, 'paged.newOrder')}</h2>
            <div className="flex items-center gap-2 mt-2">
              {[1, 2, 3].map((s) => (
                <div
                  key={s}
                  className={`h-1.5 w-16 rounded-full transition ${
                    step >= s ? 'bg-jindo-navy' : 'bg-jm-pill'
                  }`}
                />
              ))}
            </div>
          </div>
          <button onClick={close} className="p-2 rounded-full bg-jm-pill text-jm-textMuted hover:text-jm-text">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-jindo-alert/50 text-sm text-jindo-alert font-semibold">
            {error}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="text-sm font-bold text-jm-textSub">{t(lang, 'nurse.new.bed')}</div>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-64 overflow-y-auto pr-1">
              {allBeds.map((b) => {
                const busy = busyBeds.has(b.bedId);
                const picked = activeBed?.bedId === b.bedId;
                return (
                  <button
                    key={b.bedId}
                    disabled={busy}
                    onClick={() => setSelectedBed({ nodeId: b.nodeId, bedId: b.bedId })}
                    className={`p-2.5 rounded-xl border text-center transition ${
                      busy
                        ? 'opacity-40 line-through bg-jm-cardMuted border-jm-border cursor-not-allowed text-jm-textMuted'
                        : picked
                          ? 'bg-jindo-navy border-jindo-navy text-white shadow-md'
                          : 'bg-jm-cardMuted border-jm-border text-jm-text hover:border-jindo-blue'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{b.bedId}</div>
                    <div className="text-[10px] opacity-75">{b.floor}</div>
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end pt-2">
              <button
                onClick={() => setStep(2)}
                className="px-6 py-2.5 rounded-full bg-jindo-navy text-white text-sm font-bold hover:opacity-95"
              >
                {t(lang, 'nurse.new.next')}
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="text-sm font-bold text-jm-textSub">{t(lang, 'nurse.new.destDept')}</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto pr-1">
              {deptNodes.map((d) => {
                const picked = activeDest?.id === d.id;
                return (
                  <button
                    key={d.id}
                    onClick={() => setDestNodeId(d.id)}
                    className={`p-3 rounded-2xl border text-left transition ${
                      picked
                        ? 'bg-jindo-navy border-jindo-navy text-white shadow'
                        : 'bg-jm-cardMuted border-jm-border text-jm-text hover:border-jindo-blue'
                    }`}
                  >
                    <div className="text-sm font-bold truncate">{d.dept ?? d.id}</div>
                    <div className="text-xs opacity-75">{d.floor} · {d.label ?? ''}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <div className="text-xs font-bold text-jm-textMuted mb-1.5">{t(lang, 'nurse.new.type')}</div>
                <select
                  value={taskType}
                  onChange={(e) => {
                    const tp = e.target.value as TaskType;
                    setTaskType(tp);
                    setPriority(tp === 'surgery' ? 'P1' : tp === 'exam' ? 'P2' : tp === 'empty_bed' ? 'P4' : 'P3');
                  }}
                  className="w-full rounded-xl bg-jm-cardMuted border border-jm-border px-3 py-2 text-sm font-semibold text-jm-text"
                >
                  <option value="exam">{t(lang, 'taskTypeOption.exam')}</option>
                  <option value="surgery">{t(lang, 'taskTypeOption.surgery')}</option>
                  <option value="transfer">{t(lang, 'taskTypeOption.transfer')}</option>
                  <option value="discharge">{t(lang, 'taskTypeOption.discharge')}</option>
                  <option value="empty_bed">{t(lang, 'taskTypeOption.empty_bed')}</option>
                </select>
              </div>
              <div>
                <div className="text-xs font-bold text-jm-textMuted mb-1.5">{t(lang, 'nurse.new.schedule')}</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setDelayMin(0)}
                    className={`py-2 rounded-xl text-xs font-bold border ${
                      delayMin === 0 ? 'bg-jindo-blue border-jindo-blue text-white' : 'bg-jm-pill border-jm-border text-jm-text'
                    }`}
                  >
                    {t(lang, 'nurse.new.immediate')}
                  </button>
                  <button
                    onClick={() => setDelayMin(15)}
                    className={`py-2 rounded-xl text-xs font-bold border ${
                      delayMin > 0 ? 'bg-jindo-blue border-jindo-blue text-white' : 'bg-jm-pill border-jm-border text-jm-text'
                    }`}
                  >
                    {t(lang, 'nurse.new.plus15min')}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-between pt-2">
              <button onClick={() => setStep(1)} className="px-5 py-2.5 rounded-full bg-jm-pill text-jm-text text-sm font-semibold">
                {t(lang, 'nurse.new.back')}
              </button>
              <button onClick={() => setStep(3)} className="px-6 py-2.5 rounded-full bg-jindo-navy text-white text-sm font-bold">
                {t(lang, 'nurse.new.next')}
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { val: escort, set: setEscort, key: 'nurse.new.escort' },
                { val: oxygen, set: setOxygen, key: 'nurse.new.oxygen' },
                { val: isolation, set: setIsolation, key: 'nurse.new.isolation' },
                { val: infusionPump, set: setInfusionPump, key: 'nurse.new.infusion' },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => f.set(!f.val)}
                  className={`p-3 rounded-2xl border text-left flex items-center justify-between text-xs font-semibold transition ${
                    f.val ? 'bg-jindo-accentSoft border-jindo-blue text-jm-text' : 'bg-jm-cardMuted border-jm-border text-jm-textSub'
                  }`}
                >
                  <span>{t(lang, f.key)}</span>
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center ${f.val ? 'bg-jindo-blue text-white' : 'border border-jm-border'}`}>
                    {f.val && <Check className="w-3.5 h-3.5" />}
                  </span>
                </button>
              ))}
            </div>

            <div>
              <div className="text-xs font-bold text-jm-textMuted mb-1.5">{t(lang, 'nurse.new.priority')}</div>
              <div className="grid grid-cols-5 gap-2">
                {(['P0', 'P1', 'P2', 'P3', 'P4'] as Priority[]).map((pr) => (
                  <button
                    key={pr}
                    onClick={() => setPriority(pr)}
                    className={`py-2 rounded-xl text-sm font-extrabold border transition ${
                      priority === pr
                        ? pr === 'P0'
                          ? 'bg-jindo-alert border-jindo-alert text-white'
                          : 'bg-jindo-navy border-jindo-navy text-white'
                        : 'bg-jm-pill border-jm-border text-jm-text'
                    }`}
                  >
                    {pr}
                  </button>
                ))}
              </div>
            </div>

            {priority === 'P0' && (
              <div className="p-3 rounded-2xl bg-red-500/10 border border-jindo-alert/50 space-y-2">
                <div className="text-xs font-bold text-jindo-alert flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  {t(lang, 'nurse.new.p0Warn')}
                </div>
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t(lang, 'nurse.new.p0ReasonPlaceholder')}
                  className="w-full rounded-xl bg-jm-card border border-jindo-alert/40 px-3 py-2 text-sm text-jm-text"
                />
              </div>
            )}

            <div className="p-3 rounded-2xl bg-jindo-navy text-white text-xs flex items-center gap-2.5">
              <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white font-bold text-[10px] shrink-0">
                {t(lang, 'paged.autoShort')}
              </span>
              <span>
                {t(lang, 'newOrder.autoAssignHint', {
                  bed: activeBed?.bedId ?? '',
                  dept: activeDest?.dept ?? '',
                  floor: activeDest?.floor ?? '',
                })}
              </span>
            </div>

            <div className="flex justify-between pt-2">
              <button onClick={() => setStep(2)} className="px-5 py-2.5 rounded-full bg-jm-pill text-jm-text text-sm font-semibold">
                {t(lang, 'nurse.new.back')}
              </button>
              <button onClick={handleSubmit} className="px-7 py-2.5 rounded-full bg-jindo-blue text-white text-sm font-bold shadow hover:opacity-95">
                {t(lang, 'nurse.new.submit')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
