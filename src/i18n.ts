import en from './data/i18n/en.json';
import zhTW from './data/i18n/zh-TW.json';
import zhCN from './data/i18n/zh-CN.json';

export type Lang = 'en' | 'zh-TW' | 'zh-CN';

const DICTS: Record<Lang, Record<string, string | string[]>> = {
  en,
  'zh-TW': zhTW,
  'zh-CN': zhCN,
};

export function hasKey(key: string): boolean {
  return key in DICTS.en;
}

export function t(
  lang: Lang,
  key: string,
  params?: Record<string, string | number>
): string {
  const val = DICTS[lang]?.[key] ?? DICTS.en[key];
  let out = Array.isArray(val) ? val.join(', ') : (val ?? key);
  if (params) {
    out = out.replace(/\{(\w+)\}/g, (match, k: string) =>
      params[k] !== undefined ? String(params[k]) : match
    );
  }
  return out;
}

export function tArr(lang: Lang, key: string): string[] {
  const val = DICTS[lang]?.[key] ?? DICTS.en[key];
  return Array.isArray(val) ? val : [];
}

export function tStatus(lang: Lang, status: string): string {
  const key = `status.${status}`;
  return hasKey(key) ? t(lang, key) : status;
}

export function tSubStatus(lang: Lang, sub?: string): string {
  if (!sub) return '';
  const key = `subStatus.${sub}`;
  return hasKey(key) ? t(lang, key) : sub;
}

export function tRobotState(lang: Lang, state: string): string {
  const key = `robotState.${state}`;
  return hasKey(key) ? t(lang, key) : state;
}

export function tTaskType(lang: Lang, type: string): string {
  const key = `taskType.${type}`;
  return hasKey(key) ? t(lang, key) : type;
}

export function tFloor(lang: Lang, floor: string): string {
  return floor === 'IN_ELEVATOR' ? t(lang, 'common.inElevator') : floor;
}

export function tNodeType(lang: Lang, nodeType: string): string {
  const key = `editor.nodeType.${nodeType}`;
  return hasKey(key) ? t(lang, key) : nodeType;
}

export function tElevMotion(lang: Lang, state: string): string {
  const key = `elevator.motion.${state}`;
  return hasKey(key) ? t(lang, key) : state;
}

export function tElevDoor(lang: Lang, door: string): string {
  const key = `elevator.door.${door}`;
  return hasKey(key) ? t(lang, key) : door;
}

export function tRouteAction(lang: Lang, action: string): string {
  if (action.startsWith('elevator_')) {
    return t(lang, 'route.action.elevator', { id: action.slice('elevator_'.length) });
  }
  const key = `route.action.${action}`;
  return hasKey(key) ? t(lang, key) : action;
}

export function tTimelineEvent(lang: Lang, event: string): string {
  const tlKey = `timeline.event.${event}`;
  if (hasKey(tlKey)) return t(lang, tlKey);
  const stKey = `status.${event}`;
  if (hasKey(stKey)) return t(lang, stKey);
  return event;
}

export function tRouteExplain(
  lang: Lang,
  route?: { explain: string; explainKey?: string; explainParams?: Record<string, string | number> }
): string {
  if (!route) return '';
  if (route.explainKey && hasKey(route.explainKey)) {
    return t(lang, route.explainKey, route.explainParams);
  }
  return route.explain;
}

export function tDecisionReason(
  lang: Lang,
  fallback: string,
  entry?: { key: string; params?: Record<string, string | number> }
): string {
  if (entry && hasKey(entry.key)) {
    return t(lang, entry.key, entry.params);
  }
  return fallback;
}

export function tCue(
  lang: Lang,
  cue?: { label: string; key?: string; params?: Record<string, string | number> }
): string {
  if (!cue) return '';
  if (cue.key && hasKey(cue.key)) {
    return t(lang, cue.key, cue.params);
  }
  return cue.label;
}
