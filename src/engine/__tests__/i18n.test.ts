import { describe, expect, it } from 'vitest';
import en from '../../data/i18n/en.json';
import zhTW from '../../data/i18n/zh-TW.json';
import zhCN from '../../data/i18n/zh-CN.json';
import {
  t,
  tArr,
  tCue,
  tDecisionReason,
  tFloor,
  tRobotState,
  tRouteAction,
  tRouteExplain,
  tStatus,
  tTimelineEvent,
} from '../../i18n';

function extractPlaceholders(str: string): string[] {
  const matches = str.match(/\{(\w+)\}/g) ?? [];
  return [...new Set(matches)].sort();
}

describe('i18n dictionaries & helpers', () => {
  it('en, zh-TW, and zh-CN have identical key sets and array lengths', () => {
    const enKeys = Object.keys(en).sort();
    const twKeys = Object.keys(zhTW).sort();
    const cnKeys = Object.keys(zhCN).sort();

    expect(twKeys).toEqual(enKeys);
    expect(cnKeys).toEqual(enKeys);

    const enRecord = en as Record<string, string | string[]>;
    const twRecord = zhTW as Record<string, string | string[]>;
    const cnRecord = zhCN as Record<string, string | string[]>;

    for (const key of enKeys) {
      const ev = enRecord[key];
      const tv = twRecord[key];
      const cv = cnRecord[key];

      if (Array.isArray(ev)) {
        expect(Array.isArray(tv)).toBe(true);
        expect(Array.isArray(cv)).toBe(true);
        expect((tv as string[]).length).toBe(ev.length);
        expect((cv as string[]).length).toBe(ev.length);
      } else {
        expect(typeof tv).toBe('string');
        expect(typeof cv).toBe('string');
        expect((tv as string).trim().length).toBeGreaterThan(0);
        expect((cv as string).trim().length).toBeGreaterThan(0);
        expect(extractPlaceholders(tv as string)).toEqual(extractPlaceholders(ev));
        expect(extractPlaceholders(cv as string)).toEqual(extractPlaceholders(ev));
      }
    }
  });

  it('interpolates parameters and translates domain enums cleanly', () => {
    expect(t('zh-TW', 'unit.min', { val: 5 })).toBe('5 分鐘');
    expect(t('zh-CN', 'unit.min', { val: 5 })).toBe('5 分钟');
    expect(t('en', 'unit.min', { val: 5 })).toBe('5 min');

    expect(tStatus('zh-TW', 'TO_PICKUP')).toBe('前往取床');
    expect(tStatus('zh-CN', 'IN_TRANSIT')).toBe('转运中');
    expect(tRobotState('zh-TW', 'IDLE')).toBe('空閒');
    expect(tFloor('zh-TW', 'IN_ELEVATOR')).toBe('電梯中');
    expect(tFloor('zh-TW', 'F2')).toBe('F2');
    expect(tRouteAction('zh-TW', 'elevator_L2')).toBe('乘電梯 L2');
    expect(tTimelineEvent('zh-CN', 'BRAKE_RELEASED')).toBe('已松开床刹');
    expect(tArr('zh-TW', 'nurse.dockSteps')).toHaveLength(7);

    expect(
      tRouteExplain('zh-TW', {
        explain: 'Route via 6 segments, ETA 111s',
        explainKey: 'route.explain.direct',
        explainParams: { segments: 6, eta: 111 },
      })
    ).toBe('經 6 路段直達，預計 111 秒');

    expect(
      tDecisionReason('zh-CN', 'fallback', {
        key: 'decision.hungarianOptimal',
        params: { robot: 'JB-02', etaMin: 1.9, origin: '2A / 2A-01' },
      })
    ).toBe('经匈牙利算法 C_ij 最优指派 JB-02（距 2A / 2A-01 约 1.9 分钟）');

    expect(
      tCue('zh-TW', {
        label: 'Auto-order T1 (P2)',
        key: 'cue.autoOrder',
        params: { taskId: 'T1', priority: 'P2' },
      })
    ).toBe('自動下單 T1（P2）');
  });
});
