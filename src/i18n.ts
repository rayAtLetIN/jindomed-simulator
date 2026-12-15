import en from './data/i18n/en.json';
import zhTW from './data/i18n/zh-TW.json';
import zhCN from './data/i18n/zh-CN.json';

export type Lang = 'en' | 'zh-TW' | 'zh-CN';

const DICTS: Record<Lang, Record<string, string | string[]>> = {
  en,
  'zh-TW': zhTW,
  'zh-CN': zhCN,
};

export function t(lang: Lang, key: string): string {
  const val = DICTS[lang]?.[key] ?? DICTS.en[key];
  if (Array.isArray(val)) return val.join(', ');
  return val ?? key;
}

export function tArr(lang: Lang, key: string): string[] {
  const val = DICTS[lang]?.[key] ?? DICTS.en[key];
  return Array.isArray(val) ? val : [];
}
