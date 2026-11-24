import type { Visit } from '../types';

const pad = (n: number): string => String(n).padStart(2, '0');

/** Date를 현지 날짜 'YYYY-MM-DD'로 */
export const dayKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Date를 현지 시각 'YYYY-MM-DDTHH:mm'으로 */
export const minuteKey = (d: Date): string => `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export const nowKey = (): string => minuteKey(new Date());
export const todayKey = (): string => dayKey(new Date());

/** 달력 한 달. 일요일부터 시작하는 주 단위 배열이고, 그 달이 아닌 칸은 null이다. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(year, month - 1, 1).getDay();
  const days = new Date(year, month, 0).getDate();
  const cells: (string | null)[] = [
    ...Array<null>(first).fill(null),
    ...Array.from({ length: days }, (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

/** 그 날이 든 주의 일요일부터 토요일까지 */
export function weekDays(day: string): string[] {
  const d = new Date(`${day}T00:00`);
  d.setDate(d.getDate() - d.getDay());
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d);
    x.setDate(d.getDate() + i);
    return dayKey(x);
  });
}

/** 그 날에 걸친 방문. 호텔은 입실일부터 퇴실일까지 매일 잡힌다. 취소된 건 뺀다. */
export function visitsOnDay(visits: Visit[], day: string): Visit[] {
  return visits
    .filter((v) => {
      if (v.status === 'cancelled') return false;
      const start = v.startAt.slice(0, 10);
      const end = v.kind === 'board' ? (v.endAt || v.startAt).slice(0, 10) : start;
      return start <= day && day <= end;
    })
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

export type VisitState = 'planned' | 'active' | 'done' | 'cancelled' | 'noshow';

/**
 * 화면에 보일 상태. 취소·노쇼가 아니면 시간과 입·퇴실 기록으로 정한다.
 * now는 'YYYY-MM-DDTHH:mm'.
 */
export function visitState(v: Pick<Visit, 'status' | 'startAt' | 'endAt' | 'checkedInAt' | 'checkedOutAt'>, now: string): VisitState {
  if (v.status === 'cancelled') return 'cancelled';
  if (v.status === 'noshow') return 'noshow';
  if (v.checkedOutAt) return 'done';
  if (v.checkedInAt) return 'active';
  if (v.startAt > now) return 'planned';
  if ((v.endAt || v.startAt) >= now) return 'active';
  return 'done';
}

/** 'YYYY-MM-DDTHH:mm'에 날짜를 더한다. */
export function addDays(value: string, days: number): string {
  const d = new Date(value);
  d.setDate(d.getDate() + days);
  return value.length === 10 ? dayKey(d) : minuteKey(d);
}

export function addMinutes(value: string, minutes: number): string {
  const d = new Date(value);
  d.setMinutes(d.getMinutes() + minutes);
  return minuteKey(d);
}

/** 호텔 박 수. 같은 날이면 0. */
export function nights(startAt: string, endAt: string): number {
  if (!endAt) return 1;
  const a = new Date(`${startAt.slice(0, 10)}T00:00`).getTime();
  const b = new Date(`${endAt.slice(0, 10)}T00:00`).getTime();
  return Math.max(0, Math.round((b - a) / 86400000));
}

/** 두 날짜 사이 일수(b - a). 'YYYY-MM-DD' */
export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b.slice(0, 10)}T00:00`).getTime() - new Date(`${a.slice(0, 10)}T00:00`).getTime()) / 86400000);
}
