import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { en } from './en';

/*
 * 화면 글자는 코드에 한국어로 적고 t('저장')처럼 감싼다.
 * 영어는 en.ts에 '저장': 'Save'로 넣는다. 빠진 글자는 한국어가 그대로 보인다.
 */

export type Lang = 'ko' | 'en';
const LANG_KEY = 'groomer-desk:lang';

export function initialLang(): Lang {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved === 'ko' || saved === 'en') return saved;
  return navigator.language.toLowerCase().startsWith('ko') ? 'ko' : 'en';
}

type I18n = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (ko: string, vars?: Record<string, string | number>) => string;
  /** 'YYYY-MM-DD' 또는 'YYYY-MM-DDTHH:mm'을 그 언어의 날짜 글자로 */
  fmtDate: (value: string) => string;
  fmtDateTime: (value: string) => string;
  fmtTime: (value: string) => string;
  fmtMonth: (year: number, month: number) => string;
};

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  const setLang = useCallback((next: Lang) => {
    localStorage.setItem(LANG_KEY, next);
    document.documentElement.lang = next;
    setLangState(next);
  }, []);

  const value = useMemo<I18n>(() => {
    const locale = lang === 'ko' ? 'ko-KR' : 'en-US';
    const parse = (v: string) => new Date(v.length === 10 ? `${v}T00:00` : v);
    const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', weekday: 'short' });
    const dateTime = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' });
    const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });
    const month = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' });
    return {
      lang,
      setLang,
      t: (ko, vars) => Object.entries(vars ?? {}).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), lang === 'ko' ? ko : (en[ko] ?? ko)),
      fmtDate: (v) => (v ? date.format(parse(v)) : ''),
      fmtDateTime: (v) => (v ? dateTime.format(parse(v)) : ''),
      fmtTime: (v) => (v ? time.format(parse(v)) : ''),
      fmtMonth: (y, m) => month.format(new Date(y, m - 1, 1)),
    };
  }, [lang, setLang]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('I18nProvider missing');
  return ctx;
}
