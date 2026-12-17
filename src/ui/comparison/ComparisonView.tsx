import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Download, Play, FlaskConical } from 'lucide-react';
import { SCENARIOS, useSimStore } from '../../store/simStore';
import { t } from '../../i18n';
import { SimulationEngine } from '../../engine/sim';
import { HospitalScene } from '../scene3d/HospitalScene';
import type { KpiMetrics, Snapshot } from '../../engine/types';
import type { BatchSeedResult } from '../../worker/batch.worker';

export const ComparisonView: React.FC = () => {
  const { snapshot, scenarioId, seed, playing, speed, lang } = useSimStore();
  const [subMode, setSubMode] = useState<'split3d' | 'batch'>('split3d');

  // Dual live engines for side-by-side 3D comparison
  const smartRef = useRef<SimulationEngine | null>(null);
  const baseRef = useRef<SimulationEngine | null>(null);
  const [smartSnap, setSmartSnap] = useState<Snapshot>(snapshot);
  const [baseSnap, setBaseSnap] = useState<Snapshot>(snapshot);

  useEffect(() => {
    const sc = SCENARIOS[scenarioId === 'free' ? 'S1' : scenarioId];
    const sEng = new SimulationEngine();
    const bEng = new SimulationEngine();
    sEng.loadScenario({ ...structuredClone(sc), seed }, snapshot.map, snapshot.params, 'smart');
    bEng.loadScenario({ ...structuredClone(sc), seed }, snapshot.map, snapshot.params, 'baseline');
    smartRef.current = sEng;
    baseRef.current = bEng;
    setSmartSnap(sEng.snapshot());
    setBaseSnap(bEng.snapshot());
  }, [scenarioId, seed]);

  useEffect(() => {
    if (subMode !== 'split3d') return;
    let last = performance.now();
    let acc = 0;
    let raf = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (playing && smartRef.current && baseRef.current) {
        acc += dt * speed;
        const steps = Math.floor(acc / 0.1);
        if (steps > 0) {
          const c = Math.min(steps, 40);
          smartRef.current.step(c * 0.1);
          baseRef.current.step(c * 0.1);
          acc -= steps * 0.1;
          setSmartSnap(smartRef.current.snapshot());
          setBaseSnap(baseRef.current.snapshot());
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [subMode, playing, speed]);

  // Headless Web Worker Batch Experiment state
  const [seedCount, setSeedCount] = useState(15);
  const [batchScId, setBatchScId] = useState<'S1' | 'S2' | 'S3'>('S1');
  const [runningBatch, setRunningBatch] = useState(false);
  const [progress, setProgress] = useState(0);
  const [batchResults, setBatchResults] = useState<BatchSeedResult[]>([]);

  const runBatchWorker = () => {
    setRunningBatch(true);
    setProgress(0);
    setBatchResults([]);
    const worker = new Worker(new URL('../../worker/batch.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev) => {
      const msg = ev.data;
      if (typeof msg.progress === 'number') setProgress(msg.progress);
      if (msg.done && msg.results) {
        setBatchResults(msg.results);
        setRunningBatch(false);
        worker.terminate();
      }
    };
    worker.postMessage({
      scenario: SCENARIOS[batchScId],
      map: snapshot.map,
      params: snapshot.params,
      seedCount,
      baseSeed: seed,
    });
  };

  const summaryChartData = useMemo(() => {
    if (batchResults.length === 0) return [];
    const avg = (arr: number[]) => Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100;
    return [
      {
        metric: t(lang, 'kpi.avgCompletion'),
        Smart: avg(batchResults.map((r) => r.smart.avgCompletionMin)),
        Baseline: avg(batchResults.map((r) => r.baseline.avgCompletionMin)),
      },
      {
        metric: t(lang, 'kpi.pickupWait'),
        Smart: avg(batchResults.map((r) => r.smart.avgPickupWaitMin)),
        Baseline: avg(batchResults.map((r) => r.baseline.avgPickupWaitMin)),
      },
      {
        metric: t(lang, 'kpi.p0p1Resp'),
        Smart: avg(batchResults.map((r) => r.smart.avgP0P1ResponseMin)),
        Baseline: avg(batchResults.map((r) => r.baseline.avgP0P1ResponseMin)),
      },
      {
        metric: t(lang, 'kpi.elevWait'),
        Smart: avg(batchResults.map((r) => r.smart.avgElevatorActualWaitMin)),
        Baseline: avg(batchResults.map((r) => r.baseline.avgElevatorActualWaitMin)),
      },
    ];
  }, [batchResults, lang]);

  const smartWinRate = useMemo(() => {
    if (batchResults.length === 0) return 0;
    const wins = batchResults.filter((r) => r.smart.avgCompletionMin <= r.baseline.avgCompletionMin).length;
    return Math.round((wins / batchResults.length) * 100);
  }, [batchResults]);

  const exportCsv = () => {
    if (batchResults.length === 0) return;
    const header = [
      `# ${t(lang, 'app.disclaimer')}`,
      'seed,mode,completedTasks,avgCompletionMin,avgPickupWaitMin,avgP0P1ResponseMin,maxP3WaitMin,avgElevatorActualWaitMin,elevatorPredMaeMin,totalSegmentWaitS,deadlockResolvedCount,collisionCount',
    ];
    const row = (s: number, mode: string, k: KpiMetrics) =>
      [
        s,
        mode,
        k.completedTasks,
        k.avgCompletionMin,
        k.avgPickupWaitMin,
        k.avgP0P1ResponseMin,
        k.maxP3WaitMin,
        k.avgElevatorActualWaitMin,
        k.elevatorPredMaeMin,
        k.totalSegmentWaitS,
        k.deadlockResolvedCount,
        k.collisionCount,
      ].join(',');
    const lines = [...header];
    for (const r of batchResults) {
      lines.push(row(r.seed, 'smart', r.smart));
      lines.push(row(r.seed, 'baseline', r.baseline));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jindocloud_${batchScId}_ab_${batchResults.length}seeds.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full flex flex-col bg-jm-bg overflow-hidden text-xs">
      {/* Sub-mode switcher */}
      <div className="px-4 py-2.5 bg-jm-card border-b border-jm-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSubMode('split3d')}
            className={`px-3.5 py-1.5 rounded-full font-bold ${subMode === 'split3d' ? 'bg-jindo-navy text-white' : 'bg-jm-pill text-jm-text'}`}
          >
            {t(lang, 'compare.liveTitle')}
          </button>
          <button
            onClick={() => setSubMode('batch')}
            className={`px-3.5 py-1.5 rounded-full font-bold flex items-center gap-1.5 ${
              subMode === 'batch' ? 'bg-jindo-blue text-white' : 'bg-jm-pill text-jm-text'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            {t(lang, 'compare.batchTitle')}
          </button>
        </div>
        <span className="text-xs font-medium text-amber-600 dark:text-amber-300">{t(lang, 'app.disclaimer')}</span>
      </div>

      {subMode === 'split3d' ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 grid grid-cols-2 gap-2 bg-jm-bg p-2 min-h-0">
            <div className="rounded-2xl overflow-hidden border-2 border-emerald-500/60 relative">
              <HospitalScene overrideSnapshot={smartSnap} compact labelBadge={`${t(lang, 'topbar.mode.smart')} · ${smartSnap.clockStr}`} />
            </div>
            <div className="rounded-2xl overflow-hidden border-2 border-amber-500/60 relative">
              <HospitalScene overrideSnapshot={baseSnap} compact labelBadge={`${t(lang, 'topbar.mode.baseline')} · ${baseSnap.clockStr}`} />
            </div>
          </div>
          {/* Live Side-by-Side KPI Table */}
          <div className="h-36 shrink-0 bg-jm-card border-t border-jm-border p-3 overflow-y-auto">
            <div className="grid grid-cols-6 gap-2.5 text-center font-mono">
              {[
                { label: t(lang, 'kpi.avgCompletion'), s: smartSnap.kpi.avgCompletionMin, b: baseSnap.kpi.avgCompletionMin },
                { label: t(lang, 'kpi.pickupWait'), s: smartSnap.kpi.avgPickupWaitMin, b: baseSnap.kpi.avgPickupWaitMin },
                { label: t(lang, 'kpi.elevWait'), s: smartSnap.kpi.avgElevatorActualWaitMin, b: baseSnap.kpi.avgElevatorActualWaitMin },
                { label: t(lang, 'kpi.segWait'), s: smartSnap.kpi.totalSegmentWaitS, b: baseSnap.kpi.totalSegmentWaitS },
                { label: t(lang, 'kpi.completed'), s: smartSnap.kpi.completedTasks, b: baseSnap.kpi.completedTasks },
                { label: t(lang, 'kpi.collisions'), s: smartSnap.kpi.collisionCount, b: baseSnap.kpi.collisionCount },
              ].map((m) => (
                <div key={m.label} className="p-2.5 rounded-2xl bg-jm-cardMuted border border-jm-border">
                  <div className="text-[11px] text-jm-textMuted font-sans truncate mb-1">{m.label}</div>
                  <div className="text-emerald-600 dark:text-emerald-400 font-extrabold text-sm">
                    {t(lang, 'compare.smartShort', { val: m.s })}
                  </div>
                  <div className="text-amber-600 dark:text-amber-400 text-xs font-semibold">
                    {t(lang, 'compare.baseShort', { val: m.b })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 p-5 overflow-y-auto space-y-4">
          <div className="flex flex-wrap items-center gap-3 jm-card p-4 rounded-2xl">
            <select
              value={batchScId}
              onChange={(e) => setBatchScId(e.target.value as 'S1' | 'S2' | 'S3')}
              className="bg-jm-pill border border-jm-border rounded-full px-3.5 py-1.5 text-jm-text font-semibold"
            >
              <option value="S1">{t(lang, 'topbar.scenario.S1')}</option>
              <option value="S2">{t(lang, 'topbar.scenario.S2')}</option>
              <option value="S3">{t(lang, 'topbar.scenario.S3')}</option>
            </select>
            <label className="flex items-center gap-2 text-jm-textSub font-semibold">
              <span>{t(lang, 'compare.seeds')}:</span>
              <input
                type="number"
                min={5}
                max={30}
                value={seedCount}
                onChange={(e) => setSeedCount(Math.max(1, Math.min(30, Number(e.target.value) || 10)))}
                className="w-16 bg-jm-cardMuted border border-jm-border rounded-lg px-2 py-1 text-jm-text font-mono"
              />
            </label>
            <button
              disabled={runningBatch}
              onClick={runBatchWorker}
              className="px-5 py-2 rounded-full bg-jindo-navy hover:bg-jindo-blue disabled:opacity-50 text-white font-bold flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              {runningBatch ? `${Math.round(progress * 100)}%` : t(lang, 'compare.runBatch')}
            </button>
            {batchResults.length > 0 && (
              <>
                <span className="px-3.5 py-1.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                  {t(lang, 'compare.smartWinRate')}: {smartWinRate}% ({t(lang, 'compare.seedCountSuffix', { count: batchResults.length })})
                </span>
                <button
                  onClick={exportCsv}
                  className="ml-auto px-4 py-1.5 rounded-full bg-jm-pill border border-jm-border text-jm-text font-bold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> {t(lang, 'compare.exportCsv')}
                </button>
              </>
            )}
          </div>

          {summaryChartData.length > 0 && (
            <div className="h-72 jm-card rounded-3xl p-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summaryChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(100,116,139,0.2)" />
                  <XAxis dataKey="metric" stroke="#647b99" fontSize={12} />
                  <YAxis stroke="#647b99" fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="Smart" name={t(lang, 'topbar.mode.smart')} fill="#2074D0" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Baseline" name={t(lang, 'topbar.mode.baseline')} fill="#d97706" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {batchResults.length > 0 && (
            <div className="jm-card rounded-3xl p-4 overflow-x-auto">
              <table className="w-full text-xs font-mono">
                <thead>
                  <tr className="text-jm-textMuted border-b border-jm-border">
                    <th className="text-left py-2">{t(lang, 'compare.col.seed')}</th>
                    <th className="text-right">{t(lang, 'compare.col.smartComp')}</th>
                    <th className="text-right">{t(lang, 'compare.col.baseComp')}</th>
                    <th className="text-right">{t(lang, 'compare.col.smartElev')}</th>
                    <th className="text-right">{t(lang, 'compare.col.baseElev')}</th>
                    <th className="text-right">{t(lang, 'compare.col.smartCollisions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {batchResults.map((r) => (
                    <tr key={r.seed} className="border-b border-jm-border/50">
                      <td className="py-1.5 text-jm-text">{r.seed}</td>
                      <td className="text-right text-jindo-blue font-bold">{r.smart.avgCompletionMin}</td>
                      <td className="text-right text-amber-600 dark:text-amber-300">{r.baseline.avgCompletionMin}</td>
                      <td className="text-right text-jm-textSub">{r.smart.avgElevatorActualWaitMin}</td>
                      <td className="text-right text-jm-textMuted">{r.baseline.avgElevatorActualWaitMin}</td>
                      <td className="text-right text-emerald-600 font-bold">{r.smart.collisionCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
