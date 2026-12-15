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
        metric: 'Avg Completion (m)',
        Smart: avg(batchResults.map((r) => r.smart.avgCompletionMin)),
        Baseline: avg(batchResults.map((r) => r.baseline.avgCompletionMin)),
      },
      {
        metric: 'Pickup Wait (m)',
        Smart: avg(batchResults.map((r) => r.smart.avgPickupWaitMin)),
        Baseline: avg(batchResults.map((r) => r.baseline.avgPickupWaitMin)),
      },
      {
        metric: 'P0/P1 Resp (m)',
        Smart: avg(batchResults.map((r) => r.smart.avgP0P1ResponseMin)),
        Baseline: avg(batchResults.map((r) => r.baseline.avgP0P1ResponseMin)),
      },
      {
        metric: 'Elev Wait (m)',
        Smart: avg(batchResults.map((r) => r.smart.avgElevatorActualWaitMin)),
        Baseline: avg(batchResults.map((r) => r.baseline.avgElevatorActualWaitMin)),
      },
    ];
  }, [batchResults]);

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
    <div className="h-full flex flex-col bg-slate-950 overflow-hidden text-xs">
      {/* Sub-mode switcher */}
      <div className="px-4 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSubMode('split3d')}
            className={`px-3 py-1.5 rounded-lg font-semibold ${subMode === 'split3d' ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300'}`}
          >
            {t(lang, 'compare.liveTitle')}
          </button>
          <button
            onClick={() => setSubMode('batch')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 ${
              subMode === 'batch' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            {t(lang, 'compare.batchTitle')}
          </button>
        </div>
        <span className="text-[11px] text-amber-300/90">{t(lang, 'app.disclaimer')}</span>
      </div>

      {subMode === 'split3d' ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 grid grid-cols-2 gap-1 bg-slate-950 p-1 min-h-0">
            <div className="rounded-lg overflow-hidden border border-emerald-500/40 relative">
              <HospitalScene overrideSnapshot={smartSnap} compact labelBadge={`SMART DISPATCH · ${smartSnap.clockStr}`} />
            </div>
            <div className="rounded-lg overflow-hidden border border-orange-500/40 relative">
              <HospitalScene overrideSnapshot={baseSnap} compact labelBadge={`BASELINE (GREEDY) · ${baseSnap.clockStr}`} />
            </div>
          </div>
          {/* Live Side-by-Side KPI Table */}
          <div className="h-44 shrink-0 bg-slate-900 border-t border-slate-800 p-3 overflow-y-auto">
            <div className="grid grid-cols-6 gap-2 text-center font-mono">
              {[
                { label: t(lang, 'kpi.avgCompletion'), s: smartSnap.kpi.avgCompletionMin, b: baseSnap.kpi.avgCompletionMin },
                { label: t(lang, 'kpi.pickupWait'), s: smartSnap.kpi.avgPickupWaitMin, b: baseSnap.kpi.avgPickupWaitMin },
                { label: t(lang, 'kpi.elevWait'), s: smartSnap.kpi.avgElevatorActualWaitMin, b: baseSnap.kpi.avgElevatorActualWaitMin },
                { label: t(lang, 'kpi.segWait'), s: smartSnap.kpi.totalSegmentWaitS, b: baseSnap.kpi.totalSegmentWaitS },
                { label: 'Completed', s: smartSnap.kpi.completedTasks, b: baseSnap.kpi.completedTasks },
                { label: t(lang, 'kpi.collisions'), s: smartSnap.kpi.collisionCount, b: baseSnap.kpi.collisionCount },
              ].map((m) => (
                <div key={m.label} className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                  <div className="text-[10px] text-slate-400 font-sans truncate mb-1">{m.label}</div>
                  <div className="text-emerald-400 font-bold text-sm">Smart: {m.s}</div>
                  <div className="text-orange-400 text-xs">Base: {m.b}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 p-4 overflow-y-auto space-y-4">
          <div className="flex flex-wrap items-center gap-3 bg-slate-900 border border-slate-800 p-3 rounded-xl">
            <select
              value={batchScId}
              onChange={(e) => setBatchScId(e.target.value as 'S1' | 'S2' | 'S3')}
              className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
            >
              <option value="S1">{t(lang, 'topbar.scenario.S1')}</option>
              <option value="S2">{t(lang, 'topbar.scenario.S2')}</option>
              <option value="S3">{t(lang, 'topbar.scenario.S3')}</option>
            </select>
            <label className="flex items-center gap-2 text-slate-300">
              <span>{t(lang, 'compare.seeds')}:</span>
              <input
                type="number"
                min={5}
                max={30}
                value={seedCount}
                onChange={(e) => setSeedCount(Math.max(1, Math.min(30, Number(e.target.value) || 10)))}
                className="w-16 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono"
              />
            </label>
            <button
              disabled={runningBatch}
              onClick={runBatchWorker}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              {runningBatch ? `${Math.round(progress * 100)}%` : t(lang, 'compare.runBatch')}
            </button>
            {batchResults.length > 0 && (
              <>
                <span className="px-3 py-1 rounded-full bg-emerald-950 border border-emerald-500/50 text-emerald-300 font-bold">
                  {t(lang, 'compare.smartWinRate')}: {smartWinRate}% ({batchResults.length} seeds)
                </span>
                <button
                  onClick={exportCsv}
                  className="ml-auto px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> {t(lang, 'compare.exportCsv')}
                </button>
              </>
            )}
          </div>

          {summaryChartData.length > 0 && (
            <div className="h-72 bg-slate-900 border border-slate-800 rounded-xl p-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summaryChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="metric" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155' }} />
                  <Legend />
                  <Bar dataKey="Smart" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Baseline" fill="#f97316" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {batchResults.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 overflow-x-auto">
              <table className="w-full text-[11px] font-mono">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="text-left py-1.5">Seed</th>
                    <th className="text-right">Smart Comp (m)</th>
                    <th className="text-right">Base Comp (m)</th>
                    <th className="text-right">Smart Elev (m)</th>
                    <th className="text-right">Base Elev (m)</th>
                    <th className="text-right">Smart Collisions</th>
                  </tr>
                </thead>
                <tbody>
                  {batchResults.map((r) => (
                    <tr key={r.seed} className="border-b border-slate-800/50">
                      <td className="py-1 text-slate-300">{r.seed}</td>
                      <td className="text-right text-emerald-300 font-bold">{r.smart.avgCompletionMin}</td>
                      <td className="text-right text-orange-300">{r.baseline.avgCompletionMin}</td>
                      <td className="text-right text-sky-300">{r.smart.avgElevatorActualWaitMin}</td>
                      <td className="text-right text-slate-300">{r.baseline.avgElevatorActualWaitMin}</td>
                      <td className="text-right text-emerald-400">{r.smart.collisionCount}</td>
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
