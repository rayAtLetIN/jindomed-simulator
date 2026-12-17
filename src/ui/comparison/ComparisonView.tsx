import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Download, Play, FlaskConical, AlertTriangle } from 'lucide-react';
import { SCENARIOS, useSimStore } from '../../store/simStore';
import { t } from '../../i18n';
import { SimulationEngine } from '../../engine/sim';
import { getDefaultSwitches } from '../../engine/params';
import { generateExogenousStream } from '../../engine/exogenous';
import { HospitalScene } from '../scene3d/HospitalScene';
import type { KpiMetrics, SimGroup, SimSwitches, Snapshot } from '../../engine/types';
import type { BatchSeedResult } from '../../worker/batch.worker';

const fmtStat = (v: number | null | undefined, naText: string): string =>
  v === null || v === undefined ? naText : String(v);

const SWITCH_KEYS: (keyof SimSwitches)[] = [
  'useLayeredAssignment',
  'useAging',
  'useDueScore',
  'useElevatorForecast',
  'useSpaceTimeReservation',
  'useP0Preemption',
  'allowReassign',
  'useComfortCost',
];

export const ComparisonView: React.FC = () => {
  const { snapshot, scenarioId, seed, playing, speed, lang } = useSimStore();
  const [subMode, setSubMode] = useState<'split3d' | 'batch'>('split3d');
  const [liveBaseGroup, setLiveBaseGroup] = useState<'fair_reactive' | 'fair_forecast' | 'legacy'>('fair_reactive');

  // Dual live engines for side-by-side 3D comparison (using shared ExogenousStream)
  const smartRef = useRef<SimulationEngine | null>(null);
  const baseRef = useRef<SimulationEngine | null>(null);
  const [smartSnap, setSmartSnap] = useState<Snapshot>(snapshot);
  const [baseSnap, setBaseSnap] = useState<Snapshot>(snapshot);

  useEffect(() => {
    const sc = SCENARIOS[scenarioId === 'free' ? 'S1' : scenarioId] ?? SCENARIOS.S1;
    const exo = generateExogenousStream(sc, snapshot.map, snapshot.params, seed, 4200);
    const sEng = new SimulationEngine();
    const bEng = new SimulationEngine();
    sEng.loadScenario({ ...structuredClone(sc), seed }, snapshot.map, snapshot.params, 'smart', undefined, exo);
    bEng.loadScenario({ ...structuredClone(sc), seed }, snapshot.map, snapshot.params, liveBaseGroup, undefined, exo);
    smartRef.current = sEng;
    baseRef.current = bEng;
    setSmartSnap(sEng.snapshot());
    setBaseSnap(bEng.snapshot());
  }, [scenarioId, seed, liveBaseGroup]);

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
  const [batchScId, setBatchScId] = useState<'S1' | 'S2' | 'S3' | 'S3b'>('S1');
  const [batchSwitches, setBatchSwitches] = useState<SimSwitches>(() => getDefaultSwitches('smart'));
  const [runS3Grid, setRunS3Grid] = useState(false);
  const [runningBatch, setRunningBatch] = useState(false);
  const [progress, setProgress] = useState(0);
  const [batchResults, setBatchResults] = useState<BatchSeedResult[]>([]);
  const [resultsStale, setResultsStale] = useState(false);

  const markStaleIfHasResults = () => {
    if (batchResults.length > 0) setResultsStale(true);
  };

  const toggleSwitch = (k: keyof SimSwitches) => {
    setBatchSwitches((prev) => ({ ...prev, [k]: !prev[k] }));
    markStaleIfHasResults();
  };

  const runBatchWorker = () => {
    setRunningBatch(true);
    setProgress(0);
    setResultsStale(false);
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
      switchesOverride: batchSwitches,
      runS3Grid: runS3Grid || batchScId === 'S3',
    });
  };

  const naText = t(lang, 'common.na');

  const summaryChartData = useMemo(() => {
    if (batchResults.length === 0) return [];
    const avg = (arr: number[]) =>
      arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100 : 0;
    const avgNullable = (arr: (number | null)[]) => {
      const valid = arr.filter((x): x is number => x !== null);
      return valid.length > 0 ? Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100) / 100 : 0;
    };
    return [
      {
        metric: t(lang, 'kpi.avgCompletion'),
        Smart: avg(batchResults.map((r) => r.resultsByGroup.smart.avgCompletionMin)),
        FairForecast: avg(batchResults.map((r) => r.resultsByGroup.fair_forecast.avgCompletionMin)),
        FairReactive: avg(batchResults.map((r) => r.resultsByGroup.fair_reactive.avgCompletionMin)),
        Legacy: avg(batchResults.map((r) => r.resultsByGroup.legacy.avgCompletionMin)),
      },
      {
        metric: t(lang, 'kpi.p0RespMed'),
        Smart: avgNullable(batchResults.map((r) => r.resultsByGroup.smart.pickupResponseByGroup.P0.median)),
        FairForecast: avgNullable(batchResults.map((r) => r.resultsByGroup.fair_forecast.pickupResponseByGroup.P0.median)),
        FairReactive: avgNullable(batchResults.map((r) => r.resultsByGroup.fair_reactive.pickupResponseByGroup.P0.median)),
        Legacy: avgNullable(batchResults.map((r) => r.resultsByGroup.legacy.pickupResponseByGroup.P0.median)),
      },
      {
        metric: t(lang, 'kpi.elevWait'),
        Smart: avg(batchResults.map((r) => r.resultsByGroup.smart.avgElevatorActualWaitMin)),
        FairForecast: avg(batchResults.map((r) => r.resultsByGroup.fair_forecast.avgElevatorActualWaitMin)),
        FairReactive: avg(batchResults.map((r) => r.resultsByGroup.fair_reactive.avgElevatorActualWaitMin)),
        Legacy: avg(batchResults.map((r) => r.resultsByGroup.legacy.avgElevatorActualWaitMin)),
      },
    ];
  }, [batchResults, lang]);

  const smartWinRate = useMemo(() => {
    if (batchResults.length === 0) return 0;
    const wins = batchResults.filter(
      (r) => r.resultsByGroup.smart.avgCompletionMin <= r.resultsByGroup.fair_reactive.avgCompletionMin
    ).length;
    return Math.round((wins / batchResults.length) * 100);
  }, [batchResults]);

  const exportRunsCsv = () => {
    if (batchResults.length === 0) return;
    const header = [
      `# ${t(lang, 'app.disclaimer')}`,
      'seed,group,completed,total,incompleteRate,avgCompletionMin,p0MedPickupMin,p1MedPickupMin,p24MedPickupMin,avgElevWaitMin,reassignTotal,p0Preemptions,collisionEpisodes,nearMissEpisodes,deadlockResolved,windowNoSafeStop,manualVerifyRequired',
    ];
    const fmt = (v: number | null) => (v === null ? 'N/A' : String(v));
    const row = (s: number, group: string, k: KpiMetrics) =>
      [
        s,
        group,
        k.completedTasks,
        k.totalTasks,
        k.incompleteRate,
        k.avgCompletionMin,
        fmt(k.pickupResponseByGroup.P0.median),
        fmt(k.pickupResponseByGroup.P1.median),
        fmt(k.pickupResponseByGroup.P2_P4.median),
        k.avgElevatorActualWaitMin,
        k.reassignTotalCount,
        k.p0PreemptionCount,
        k.collisionCount,
        k.nearMissCount,
        k.deadlockResolvedCount,
        k.windowNoSafeStopCount,
        k.manualVerifyRequiredCount,
      ].join(',');

    const lines = [...header];
    const groups: SimGroup[] = ['legacy', 'fair_reactive', 'fair_forecast', 'smart'];
    for (const r of batchResults) {
      for (const g of groups) {
        lines.push(row(r.seed, g, r.resultsByGroup[g]));
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jindocloud_${batchScId}_runs_${batchResults.length}seeds.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full flex flex-col bg-jm-bg overflow-hidden text-xs">
      {/* Sub-mode switcher */}
      <div className="px-4 py-2.5 bg-jm-card border-b border-jm-border flex items-center justify-between gap-2 flex-wrap">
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
          {subMode === 'split3d' && (
            <select
              value={liveBaseGroup}
              onChange={(e) => setLiveBaseGroup(e.target.value as 'fair_reactive' | 'fair_forecast' | 'legacy')}
              className="bg-jm-pill border border-jm-border rounded-full px-3 py-1.5 text-jm-text font-semibold"
            >
              <option value="fair_reactive">{t(lang, 'topbar.mode.fair_reactive')}</option>
              <option value="fair_forecast">{t(lang, 'topbar.mode.fair_forecast')}</option>
              <option value="legacy">{t(lang, 'topbar.mode.legacy')}</option>
            </select>
          )}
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
              <HospitalScene overrideSnapshot={baseSnap} compact labelBadge={`${t(lang, `topbar.mode.${liveBaseGroup}`)} · ${baseSnap.clockStr}`} />
            </div>
          </div>
          {/* Live Side-by-Side KPI Table */}
          <div className="h-36 shrink-0 bg-jm-card border-t border-jm-border p-3 overflow-y-auto">
            <div className="grid grid-cols-6 gap-2.5 text-center font-mono">
              {[
                { label: t(lang, 'kpi.avgCompletion'), s: smartSnap.kpi.avgCompletionMin, b: baseSnap.kpi.avgCompletionMin },
                { label: t(lang, 'kpi.p0RespMed'), s: fmtStat(smartSnap.kpi.pickupResponseByGroup.P0.median, naText), b: fmtStat(baseSnap.kpi.pickupResponseByGroup.P0.median, naText) },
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
          <div className="jm-card p-4 rounded-2xl space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={batchScId}
                onChange={(e) => {
                  setBatchScId(e.target.value as 'S1' | 'S2' | 'S3' | 'S3b');
                  markStaleIfHasResults();
                }}
                className="bg-jm-pill border border-jm-border rounded-full px-3.5 py-1.5 text-jm-text font-semibold"
              >
                <option value="S1">{t(lang, 'topbar.scenario.S1')}</option>
                <option value="S2">{t(lang, 'topbar.scenario.S2')}</option>
                <option value="S3">{t(lang, 'topbar.scenario.S3')}</option>
                <option value="S3b">{t(lang, 'topbar.scenario.S3b')}</option>
              </select>
              <label className="flex items-center gap-2 text-jm-textSub font-semibold">
                <span>{t(lang, 'compare.seeds')}:</span>
                <input
                  type="number"
                  min={5}
                  max={30}
                  value={seedCount}
                  onChange={(e) => {
                    setSeedCount(Math.max(1, Math.min(30, Number(e.target.value) || 10)));
                    markStaleIfHasResults();
                  }}
                  className="w-16 bg-jm-cardMuted border border-jm-border rounded-lg px-2 py-1 text-jm-text font-mono"
                />
              </label>
              <label className="flex items-center gap-1.5 text-jm-textSub font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={runS3Grid || batchScId === 'S3'}
                  onChange={(e) => {
                    setRunS3Grid(e.target.checked);
                    markStaleIfHasResults();
                  }}
                />
                <span>{t(lang, 'compare.s3Grid')}</span>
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
                    onClick={exportRunsCsv}
                    className="ml-auto px-4 py-1.5 rounded-full bg-jm-pill border border-jm-border text-jm-text font-bold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> {t(lang, 'compare.exportCsv')}
                  </button>
                </>
              )}
            </div>

            {/* B2 8 Mechanism Switches */}
            <div className="pt-2 border-t border-jm-border">
              <div className="text-[11px] font-bold text-jm-textMuted mb-1.5">{t(lang, 'compare.switchesTitle')}</div>
              <div className="flex flex-wrap gap-2">
                {SWITCH_KEYS.map((k) => (
                  <label
                    key={k}
                    className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer flex items-center gap-1.5 ${
                      batchSwitches[k]
                        ? 'bg-jindo-blue/10 border-jindo-blue/40 text-jindo-blue'
                        : 'bg-jm-pill border-jm-border text-jm-textMuted'
                    }`}
                  >
                    <input type="checkbox" checked={batchSwitches[k]} onChange={() => toggleSwitch(k)} />
                    <span>{t(lang, `switch.${k}`)}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {resultsStale && batchResults.length > 0 && (
            <div className="px-4 py-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'compare.staleNotice')}</span>
            </div>
          )}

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
                  <Bar dataKey="FairForecast" name={t(lang, 'topbar.mode.fair_forecast')} fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="FairReactive" name={t(lang, 'topbar.mode.fair_reactive')} fill="#d97706" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Legacy" name={t(lang, 'topbar.mode.legacy')} fill="#94a3b8" radius={[6, 6, 0, 0]} />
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
                    <th className="text-right">{t(lang, 'topbar.mode.fair_forecast')}</th>
                    <th className="text-right">{t(lang, 'compare.col.baseComp')}</th>
                    <th className="text-right">{t(lang, 'topbar.mode.legacy')}</th>
                    <th className="text-right">P0 (S/FR)</th>
                    <th className="text-right">{t(lang, 'compare.col.smartElev')}</th>
                    <th className="text-right">{t(lang, 'compare.col.smartCollisions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {batchResults.map((r) => (
                    <tr key={r.seed} className="border-b border-jm-border/50">
                      <td className="py-1.5 text-jm-text">{r.seed}</td>
                      <td className="text-right text-jindo-blue font-bold">{r.resultsByGroup.smart.avgCompletionMin}</td>
                      <td className="text-right text-emerald-600 dark:text-emerald-400">{r.resultsByGroup.fair_forecast.avgCompletionMin}</td>
                      <td className="text-right text-amber-600 dark:text-amber-300">{r.resultsByGroup.fair_reactive.avgCompletionMin}</td>
                      <td className="text-right text-jm-textMuted">{r.resultsByGroup.legacy.avgCompletionMin}</td>
                      <td className="text-right text-jm-textSub">
                        {fmtStat(r.resultsByGroup.smart.pickupResponseByGroup.P0.median, naText)} /{' '}
                        {fmtStat(r.resultsByGroup.fair_reactive.pickupResponseByGroup.P0.median, naText)}
                      </td>
                      <td className="text-right text-jm-textSub">{r.resultsByGroup.smart.avgElevatorActualWaitMin}</td>
                      <td className="text-right text-emerald-600 font-bold">{r.resultsByGroup.smart.collisionCount}</td>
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
