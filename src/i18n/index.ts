import { bar } from './bar';
import { interfaceText } from './interfaceText';
import { feedback } from './feedback';
import { notes } from './notes';
import { titles } from './titles';
import { specials } from './specials';

export type Locale = 'zh-CN' | 'en' | 'ja';
const messages: Readonly<Record<string, readonly [string, string]>> =
  { ...bar, ...interfaceText, ...feedback, ...notes, ...titles, ...specials };

export function resolveLocale(languages: readonly string[], saved?: string | null): Locale {
  if (saved === 'zh-CN' || saved === 'ja' || saved === 'en') return saved;
  for (const language of languages) {
    const base = language.toLowerCase().split(/[-_]/)[0];
    if (base === 'zh') return 'zh-CN';
    if (base === 'en' || base === 'ja') return base;
  }
  return 'en';
}

// Translate only authored text. Insert user content once, after lookup.
export function translator(locale: Locale = 'zh-CN') {
  return (key: string, ...values: (string | number)[]) => {
    const text = locale === 'zh-CN' ? key : messages[key]?.[locale === 'ja' ? 1 : 0] ?? key;
    return values.length ? text.replace(/\{(\d+)\}/g, (_, i) => String(values[i])) : text;
  };
}

export function shortName(name: string) {
  return name.replace(/^([㐀-鿿]+) [A-Za-z].*$/, '$1');
}

export function drops(locale: Locale, amount: number, compact = false) {
  if (locale === 'en') return `${amount} ${amount === 1 ? 'drop' : 'drops'}`;
  return `${amount}${compact ? '' : ' '}滴`;
}
