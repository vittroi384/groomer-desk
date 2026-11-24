import type { Contact, Db, Pet, TemplateKey, Visit } from '../types';
import { addDays, addMinutes, daysBetween, minuteKey, nights, visitsOnDay, visitState } from './calendar';

const byId = <T extends { id: string }>(list: T[], id: string): T | undefined => list.find((x) => x.id === id);

/* ───────── 금액 ───────── */

/** 메뉴 가격으로 계산한 서비스 합계. 호텔 서비스는 박 수를 곱한다. */
export function serviceTotal(db: Db, v: Visit): number {
  const pet = byId(db.pets, v.petId);
  const size = pet?.size ?? 'S';
  const n = Math.max(1, nights(v.startAt, v.endAt));
  return v.serviceIds.reduce((sum, id) => {
    const s = byId(db.services, id);
    if (!s) return sum;
    return sum + s.prices[size] * (s.kind === 'board' ? n : 1);
  }, 0);
}

export function visitTotal(db: Db, v: Visit): number {
  if (v.status === 'cancelled') return 0;
  if (v.status === 'noshow') return db.settings.noShowFee;
  const services = v.priceOverride ?? serviceTotal(db, v);
  const products = v.productLines.reduce((s, l) => s + l.price * l.qty, 0);
  // 횟수권으로 낸 방문은 서비스 값이 0이다.
  return Math.max(0, (v.packageSaleId ? 0 : services) + products - v.discount) + v.tip;
}

export const visitPaid = (db: Db, visitId: string): number =>
  db.payments.filter((p) => p.visitId === visitId).reduce((s, p) => s + (p.kind === 'refund' ? -p.amount : p.amount), 0);

export const visitBalance = (db: Db, v: Visit): number => visitTotal(db, v) - visitPaid(db, v.id);

/** 서비스 시간 합(분). 미용 예약의 끝 시각을 채울 때 쓴다. */
export const serviceMinutes = (db: Db, serviceIds: string[]): number =>
  serviceIds.reduce((s, id) => s + (byId(db.services, id)?.durationMin ?? 0), 0);

/** 횟수권 남은 횟수 */
export const packageLeft = (db: Db, saleId: string): number => {
  const sale = byId(db.packageSales, saleId);
  if (!sale) return 0;
  return sale.count - db.visits.filter((v) => v.packageSaleId === saleId && v.status !== 'cancelled').length;
};

/* ───────── 일정 ───────── */

/** 같은 담당자(또는 담당자 없음끼리)의 미용 예약이 여유 시간까지 포함해 겹치는지. 이미 끝낸 예약은 따지지 않는다. */
export function conflicts(db: Db, v: Visit): Visit[] {
  if (v.kind !== 'groom' || v.status !== 'planned' || v.checkedOutAt) return [];
  const end = v.endAt || addMinutes(v.startAt, 60);
  const buffer = db.settings.bufferMin;
  return db.visits.filter((o) => {
    if (o.id === v.id || o.kind !== 'groom' || o.status !== 'planned' || o.checkedOutAt || o.staffId !== v.staffId) return false;
    const oEnd = addMinutes(o.endAt || addMinutes(o.startAt, 60), buffer);
    return o.startAt < addMinutes(end, buffer) && v.startAt < oEnd;
  });
}

/** 그 날 호텔에 있는 마릿수 */
export const boardCount = (db: Db, day: string): number => visitsOnDay(db.visits, day).filter((v) => v.kind === 'board' && v.status === 'planned').length;

/** 호텔 기간 중 정원을 넘는 날 */
export function overCapacityDays(db: Db, v: Visit): string[] {
  if (v.kind !== 'board') return [];
  const others = { ...db, visits: db.visits.filter((o) => o.id !== v.id) };
  const days: string[] = [];
  for (let d = v.startAt.slice(0, 10); d <= (v.endAt || v.startAt).slice(0, 10); d = addDays(d, 1)) {
    if (boardCount(others, d) + 1 > db.settings.boardCapacity) days.push(d);
  }
  return days;
}

/** 반복 예약: n주 간격으로 count번 뒤의 날짜들 */
export const recurringDates = (startAt: string, everyWeeks: number, count: number): string[] =>
  Array.from({ length: count }, (_, i) => addDays(startAt, everyWeeks * 7 * (i + 1)));

/* ───────── 사람·동물 ───────── */

export const petFamilyContacts = (db: Db, pet: Pet): Contact[] => db.contacts.filter((c) => c.familyId === pet.familyId);

export const petVisits = (db: Db, petId: string): Visit[] => db.visits.filter((v) => v.petId === petId).sort((a, b) => b.startAt.localeCompare(a.startAt));

/** 끝난 방문 수(취소·노쇼 제외) */
export const doneCount = (db: Db, petId: string, now: string): number => db.visits.filter((v) => v.petId === petId && visitState(v, now) === 'done').length;

/** 적립: 이번 보상까지 몇 번 채웠는지 */
export function loyalty(db: Db, petId: string, now: string): { stamps: number; every: number; rewards: number } {
  const every = Math.max(1, db.settings.loyaltyEvery);
  const done = doneCount(db, petId, now);
  return { stamps: done % every, every, rewards: Math.floor(done / every) };
}

export type VaccineAlert = { pet: Pet; name: string; expires: string; daysLeft: number };

/** 만료됐거나 within일 안에 만료되는 백신 */
export function vaccineAlerts(db: Db, today: string, within = 30): VaccineAlert[] {
  return db.pets
    .flatMap((pet) => pet.vaccines.filter((v) => v.expires).map((v) => ({ pet, name: v.name, expires: v.expires, daysLeft: daysBetween(today, v.expires) })))
    .filter((a) => a.daysLeft <= within)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

/** 마지막 미용 뒤 rebookWeeks가 지났는데 잡힌 예약이 없는 동물 */
export function rebookDue(db: Db, now: string): { pet: Pet; lastAt: string; weeks: number }[] {
  const today = now.slice(0, 10);
  return db.pets
    .map((pet) => {
      const visits = db.visits.filter((v) => v.petId === pet.id && v.kind === 'groom');
      if (visits.some((v) => visitState(v, now) === 'planned' || visitState(v, now) === 'active')) return null;
      const last = visits.filter((v) => visitState(v, now) === 'done').sort((a, b) => b.startAt.localeCompare(a.startAt))[0];
      if (!last) return null;
      const weeks = Math.floor(daysBetween(last.startAt, today) / 7);
      return weeks >= db.settings.rebookWeeks ? { pet, lastAt: last.startAt, weeks } : null;
    })
    .filter((x): x is { pet: Pet; lastAt: string; weeks: number } => x !== null)
    .sort((a, b) => b.weeks - a.weeks);
}

/** 앞으로 within일 안에 생일인 동물 */
export function birthdaysSoon(db: Db, today: string, within = 7): { pet: Pet; inDays: number }[] {
  const year = Number(today.slice(0, 4));
  return db.pets
    .filter((p) => p.birthday)
    .map((pet) => {
      const md = pet.birthday.slice(5);
      let inDays = daysBetween(today, `${year}-${md}`);
      if (inDays < 0) inDays = daysBetween(today, `${year + 1}-${md}`);
      return { pet, inDays };
    })
    .filter((b) => b.inDays <= within)
    .sort((a, b) => a.inDays - b.inDays);
}

/* ───────── 보낼 알림 ───────── */

export type Due = { key: TemplateKey; pet: Pet; refId: string; detail: string; visit?: Visit };

/** 지금 보내면 좋은 알림. 이미 보낸 것(같은 종류 + 같은 대상)은 뺀다. */
export function dueMessages(db: Db, now: string): Due[] {
  const today = now.slice(0, 10);
  const tomorrow = addDays(today, 1);
  const sent = new Set(db.messages.map((m) => `${m.templateKey}:${m.refId}`));
  const pet = (id: string) => byId(db.pets, id);
  const out: Due[] = [];

  for (const v of db.visits) {
    const p = pet(v.petId);
    if (!p || v.status !== 'planned') continue;
    if (v.startAt.slice(0, 10) === tomorrow) out.push({ key: 'remind', pet: p, refId: v.id, detail: '', visit: v });
    if (v.kind === 'groom' && v.checkedOutAt && v.checkedOutAt.slice(0, 10) === today) out.push({ key: 'review', pet: p, refId: v.id, detail: '', visit: v });
  }
  for (const a of vaccineAlerts(db, today)) out.push({ key: 'vaccine', pet: a.pet, refId: `${a.pet.id}:${a.name}:${a.expires}`, detail: a.name });
  for (const r of rebookDue(db, now)) out.push({ key: 'rebook', pet: r.pet, refId: `${r.pet.id}:${r.lastAt}`, detail: '' });
  for (const b of birthdaysSoon(db, today, 0)) out.push({ key: 'birthday', pet: b.pet, refId: `${b.pet.id}:${today.slice(0, 4)}`, detail: '' });

  return out.filter((d) => !sent.has(`${d.key}:${d.refId}`));
}

/** 템플릿의 {pet} 같은 자리를 채운다. */
export const fillTemplate = (body: string, vars: Record<string, string>): string => body.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);

/* ───────── 보고서 ───────── */

export type ReportData = {
  revenue: number;
  collected: number;
  unpaid: number;
  visits: number;
  noShows: number;
  noShowRate: number;
  cancelled: number;
  newPets: number;
  rebookRate: number;
  byService: { name: string; count: number; amount: number }[];
  byStaff: { name: string; count: number; amount: number; commission: number }[];
  byDay: { day: string; amount: number }[];
  topFamilies: { name: string; amount: number; count: number }[];
};

/** from~to('YYYY-MM-DD', 양 끝 포함)에 시작한 방문으로 만든 보고서 */
export function report(db: Db, from: string, to: string, now: string): ReportData {
  const inRange = db.visits.filter((v) => v.startAt.slice(0, 10) >= from && v.startAt.slice(0, 10) <= to);
  const counted = inRange.filter((v) => v.status !== 'cancelled' && visitState(v, now) !== 'planned');
  const done = counted.filter((v) => v.status !== 'noshow');
  const revenue = counted.reduce((s, v) => s + visitTotal(db, v), 0);
  const collected = db.payments.filter((p) => p.at.slice(0, 10) >= from && p.at.slice(0, 10) <= to).reduce((s, p) => s + (p.kind === 'refund' ? -p.amount : p.amount), 0);
  const noShows = counted.length - done.length;

  const group = <T,>(key: (v: Visit) => string[], make: (name: string, vs: Visit[]) => T): T[] => {
    const map = new Map<string, Visit[]>();
    for (const v of done) for (const k of key(v)) map.set(k, [...(map.get(k) ?? []), v]);
    return [...map.entries()].map(([k, vs]) => make(k, vs));
  };
  const size = (v: Visit) => byId(db.pets, v.petId)?.size ?? 'S';

  const byService = group(
    (v) => v.serviceIds,
    (id, vs) => {
      const s = byId(db.services, id);
      return { name: s?.name ?? '?', count: vs.length, amount: vs.reduce((sum, v) => sum + (s ? s.prices[size(v)] * (s.kind === 'board' ? Math.max(1, nights(v.startAt, v.endAt)) : 1) : 0), 0) };
    },
  ).sort((a, b) => b.amount - a.amount);

  const byStaff = group(
    (v) => [v.staffId],
    (id, vs) => {
      const st = byId(db.staff, id);
      const amount = vs.reduce((s, v) => s + visitTotal(db, v) - v.tip, 0);
      return { name: st?.name ?? '', count: vs.length, amount, commission: Math.round((amount * (st?.commissionPct ?? 0)) / 100) };
    },
  ).sort((a, b) => b.amount - a.amount);

  const dayMap = new Map<string, number>();
  for (const v of counted) dayMap.set(v.startAt.slice(0, 10), (dayMap.get(v.startAt.slice(0, 10)) ?? 0) + visitTotal(db, v));
  const byDay: { day: string; amount: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) byDay.push({ day: d, amount: dayMap.get(d) ?? 0 });

  const famMap = new Map<string, { amount: number; count: number }>();
  for (const v of done) {
    const fid = byId(db.pets, v.petId)?.familyId ?? '';
    const cur = famMap.get(fid) ?? { amount: 0, count: 0 };
    famMap.set(fid, { amount: cur.amount + visitTotal(db, v), count: cur.count + 1 });
  }
  const topFamilies = [...famMap.entries()]
    .map(([id, x]) => ({ name: byId(db.families, id)?.name ?? '', ...x }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  // 재예약률: 기간 안에 끝난 미용 중, 그 뒤로 같은 동물의 예약이 또 잡힌 비율
  const grooms = done.filter((v) => v.kind === 'groom');
  const rebooked = grooms.filter((v) => db.visits.some((o) => o.petId === v.petId && o.kind === 'groom' && o.status !== 'cancelled' && o.startAt > v.startAt));

  return {
    revenue,
    collected,
    unpaid: db.visits.filter((v) => visitState(v, now) === 'done' || v.status === 'noshow').reduce((s, v) => s + Math.max(0, visitBalance(db, v)), 0),
    visits: done.length,
    noShows,
    noShowRate: counted.length ? noShows / counted.length : 0,
    cancelled: inRange.filter((v) => v.status === 'cancelled').length,
    newPets: db.pets.filter((p) => p.createdAt.slice(0, 10) >= from && p.createdAt.slice(0, 10) <= to).length,
    rebookRate: grooms.length ? rebooked.length / grooms.length : 0,
    byService,
    byStaff,
    byDay,
    topFamilies,
  };
}

/** 근무 시간 합(시간 단위, 소수 1자리) */
export const shiftHours = (db: Db, staffId: string, from: string, to: string): number => {
  const ms = db.shifts
    .filter((s) => s.staffId === staffId && s.outAt && s.inAt.slice(0, 10) >= from && s.inAt.slice(0, 10) <= to)
    .reduce((sum, s) => sum + (new Date(s.outAt).getTime() - new Date(s.inAt).getTime()), 0);
  return Math.round(ms / 360000) / 10;
};

/** 재고가 기준 이하인 상품 */
export const lowStock = (db: Db) => db.products.filter((p) => p.stock <= p.lowAt);

/* ───────── 최근 활동 ───────── */

export type Activity = { id: string; at: string; kind: 'pay' | 'in' | 'out' | 'msg' | 'request' | 'new'; petId: string; who: string; amount: number; to: string };

/** 시각 표기를 'YYYY-MM-DDTHH:mm'으로 맞춘다(저장된 값에는 UTC 표기가 섞여 있다). */
const localMinute = (at: string): string => (at.length > 16 ? minuteKey(new Date(at)) : at);

/** 최근에 있었던 일을 새것부터. 홈 화면의 "최근 활동"에 쓴다. */
export function activityFeed(db: Db, limit = 8): Activity[] {
  const pet = (id: string) => db.pets.find((p) => p.id === id);
  const family = (id: string) => db.families.find((f) => f.id === id);
  const out: Activity[] = [];
  for (const p of db.payments) out.push({ id: `pay-${p.id}`, at: localMinute(p.at), kind: 'pay', petId: '', who: family(p.familyId)?.name ?? '', amount: p.kind === 'refund' ? -p.amount : p.amount, to: p.visitId ? `/visits/${p.visitId}` : '/sales' });
  for (const v of db.visits) {
    const name = pet(v.petId)?.name ?? '';
    if (v.checkedInAt) out.push({ id: `in-${v.id}`, at: v.checkedInAt, kind: 'in', petId: v.petId, who: name, amount: 0, to: `/visits/${v.id}` });
    if (v.checkedOutAt) out.push({ id: `out-${v.id}`, at: v.checkedOutAt, kind: 'out', petId: v.petId, who: name, amount: 0, to: `/visits/${v.id}` });
  }
  for (const m of db.messages) out.push({ id: `msg-${m.id}`, at: localMinute(m.at), kind: 'msg', petId: m.petId, who: pet(m.petId)?.name ?? '', amount: 0, to: '/messages' });
  for (const r of db.requests) out.push({ id: `req-${r.id}`, at: localMinute(r.at), kind: 'request', petId: '', who: r.petName, amount: 0, to: '/requests' });
  for (const p of db.pets) out.push({ id: `new-${p.id}`, at: localMinute(p.createdAt), kind: 'new', petId: p.id, who: p.name, amount: 0, to: `/pets/${p.id}` });
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
