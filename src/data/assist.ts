import type { Db, Size, Visit, VisitKind } from '../types';
import { addDays, addMinutes, visitState } from './calendar';
import { blankVisit } from './defaults';
import { visitPaid, visitTotal } from './logic';

/* 입력을 줄여 주는 도우미: 지난번처럼 예약, 빈 시간 찾기, 전화번호·크기 자동 정리, 고객 한눈 표시 */

const digits = (s: string): string => s.replace(/\D/g, '');
const minutesBetween = (a: string, b: string): number => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000);

export type VisitTemplate = { serviceIds: string[]; staffId: string; priceOverride: number | null; note: string; durationMin: number; at: string };

/** 그 고객이 마지막으로 끝낸 같은 종류의 방문. "지난번처럼"에 쓴다. */
export function lastVisitTemplate(db: Db, petId: string, kind: VisitKind, now: string): VisitTemplate | null {
  const last = db.visits
    .filter((v) => v.petId === petId && v.kind === kind && v.serviceIds.length > 0 && visitState(v, now) === 'done')
    .sort((a, b) => b.startAt.localeCompare(a.startAt))[0];
  if (!last) return null;
  // 지금은 메뉴에서 빠진 서비스는 뺀다.
  const serviceIds = last.serviceIds.filter((id) => db.services.some((s) => s.id === id && s.active));
  if (serviceIds.length === 0) return null;
  return {
    serviceIds,
    staffId: db.staff.some((s) => s.id === last.staffId && s.active) ? last.staffId : '',
    priceOverride: last.priceOverride,
    note: last.note,
    durationMin: kind === 'groom' && last.endAt ? Math.max(0, minutesBetween(last.startAt, last.endAt)) : 0,
    at: last.startAt,
  };
}

export type SlotQuery = { durationMin: number; from: string; days: number; staffId: string; limit: number; ignoreId?: string };

/**
 * 비어 있는 미용 시작 시각을 빠른 것부터 찾는다.
 * 영업 시간 안에서 30분 단위로 보고, 같은 담당의 예약과 여유 시간까지 겹치지 않는 것만 고른다.
 */
export function freeSlots(db: Db, q: SlotQuery): string[] {
  const { openTime, closeTime, bufferMin } = db.settings;
  const duration = Math.max(30, q.durationMin);
  const busy = db.visits
    .filter((v) => v.kind === 'groom' && v.status === 'planned' && !v.checkedOutAt && v.staffId === q.staffId && v.id !== q.ignoreId)
    .map((v) => ({ start: v.startAt, end: v.endAt || addMinutes(v.startAt, 60) }));
  const out: string[] = [];
  const firstDay = q.from.slice(0, 10);
  for (let i = 0; i < q.days && out.length < q.limit; i++) {
    const day = addDays(firstDay, i);
    const close = `${day}T${closeTime}`;
    for (let start = `${day}T${openTime}`; out.length < q.limit; start = addMinutes(start, 30)) {
      const end = addMinutes(start, duration);
      if (end > close) break;
      if (start < q.from) continue;
      const clash = busy.some((b) => start < addMinutes(b.end, bufferMin) && b.start < addMinutes(end, bufferMin));
      if (!clash) out.push(start);
    }
  }
  return out;
}

/** 전화번호를 치는 대로 보기 좋게 끊는다. 국제 표기(+로 시작)나 모르는 꼴은 그대로 둔다. */
export function formatPhone(raw: string): string {
  if (raw.trim().startsWith('+') || !/^[\d\s().-]*$/.test(raw)) return raw;
  const d = digits(raw);
  // 한국: 0으로 시작. 지역번호 02는 두 자리, 나머지(010, 031 등)는 세 자리
  if (d.startsWith('0')) {
    const area = d.startsWith('02') ? 2 : 3;
    if (d.length <= area) return d;
    const head = d.slice(0, area);
    const rest = d.slice(area);
    if (rest.length > 8) return raw;
    if (rest.length <= 4) return `${head}-${rest}`;
    // 뒤 네 자리 앞에서 끊는다: 7자리면 3-4, 8자리면 4-4
    const mid = rest.length === 7 ? 3 : 4;
    return `${head}-${rest.slice(0, mid)}-${rest.slice(mid)}`;
  }
  // 미국·캐나다: 10자리를 3-3-4로
  if (d.length > 10) return raw;
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}

/** 몸무게 글자("4.2kg", "22 lb")에서 가격 기준 크기를 고른다. 못 읽으면 null. */
export function sizeFromWeight(weight: string): Size | null {
  const m = weight.replace(',', '.').match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const kg = Number(m[1]) * (/lb/i.test(weight) ? 0.4536 : 1);
  if (kg <= 0) return null;
  return kg < 7 ? 'S' : kg < 15 ? 'M' : kg < 30 ? 'L' : 'XL';
}

export type PetBadge = { visits: number; noShows: number; kind: 'new' | 'regular' | '' };

/** 고객을 보자마자 알아야 할 것: 처음 온 손님인지, 단골인지, 노쇼가 몇 번인지 */
export function petBadge(db: Db, petId: string, now: string): PetBadge {
  const mine = db.visits.filter((v: Visit) => v.petId === petId);
  const visits = mine.filter((v) => visitState(v, now) === 'done').length;
  return { visits, noShows: mine.filter((v) => v.status === 'noshow').length, kind: visits === 0 ? 'new' : visits >= 5 ? 'regular' : '' };
}

/* ───────── 하루 마감 ───────── */

export type DayClose = {
  visits: number;
  noShows: number;
  revenue: number;
  cash: number;
  card: number;
  transfer: number;
  deposits: number;
  refunds: number;
  collected: number;
  unpaid: number;
  rows: { visit: Visit; total: number; paid: number }[];
};

/** 그 날 시작한 방문의 매출과, 그 날 받은 돈을 수단별로 모은다. */
export function dayClose(db: Db, day: string, now: string): DayClose {
  const rows = db.visits
    .filter((v) => v.startAt.slice(0, 10) === day && v.status !== 'cancelled' && (v.status === 'noshow' || visitState(v, now) === 'done'))
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
    .map((visit) => ({ visit, total: visitTotal(db, visit), paid: visitPaid(db, visit.id) }));
  const pays = db.payments.filter((p) => p.at.slice(0, 10) === day);
  const net = (method: string) => pays.filter((p) => p.method === method).reduce((s, p) => s + (p.kind === 'refund' ? -p.amount : p.amount), 0);
  const cash = net('cash');
  const card = net('card');
  const transfer = net('transfer');
  return {
    visits: rows.filter((r) => r.visit.status !== 'noshow').length,
    noShows: rows.filter((r) => r.visit.status === 'noshow').length,
    revenue: rows.reduce((s, r) => s + r.total, 0),
    cash,
    card,
    transfer,
    deposits: pays.filter((p) => p.kind === 'deposit').reduce((s, p) => s + p.amount, 0),
    refunds: pays.filter((p) => p.kind === 'refund').reduce((s, p) => s + p.amount, 0),
    collected: cash + card + transfer,
    unpaid: rows.reduce((s, r) => s + Math.max(0, r.total - r.paid), 0),
    rows,
  };
}

/* ───────── 한 가족 여러 마리 한 번에 ───────── */

/**
 * 같은 가족의 다른 아이들 예약을 같이 만든다.
 * 미용은 앞 아이가 끝난 뒤 여유 시간을 두고 이어서 잡고, 호텔은 같은 기간으로 잡는다.
 */
export function familyBookings(db: Db, visit: Visit, siblingIds: string[]): Visit[] {
  const length = visit.endAt ? minutesBetween(visit.startAt, visit.endAt) : 60;
  let cursor = visit.endAt || addMinutes(visit.startAt, length);
  return siblingIds.map((petId) => {
    const base = { petId, kind: visit.kind, staffId: visit.staffId, serviceIds: visit.serviceIds, room: visit.room, dropoffContactId: visit.dropoffContactId, pickupContactId: visit.pickupContactId };
    if (visit.kind === 'board') return blankVisit({ ...base, startAt: visit.startAt, endAt: visit.endAt });
    const startAt = addMinutes(cursor, db.settings.bufferMin);
    cursor = addMinutes(startAt, length);
    return blankVisit({ ...base, startAt, endAt: cursor });
  });
}

/** 품종 자동완성에 쓰는 흔한 품종 */
export const BREEDS: Record<'ko' | 'en', string[]> = {
  ko: ['말티즈', '푸들', '토이 푸들', '비숑 프리제', '포메라니안', '시츄', '요크셔테리어', '치와와', '닥스훈트', '웰시코기', '시바견', '진돗개', '스피츠', '골든 리트리버', '래브라도 리트리버', '보더콜리', '슈나우저', '프렌치 불도그', '말티푸', '코카 스패니얼', '사모예드', '믹스'],
  en: ['Poodle', 'Toy Poodle', 'Maltese', 'Bichon Frise', 'Pomeranian', 'Shih Tzu', 'Yorkshire Terrier', 'Chihuahua', 'Dachshund', 'Corgi', 'Shiba Inu', 'Golden Retriever', 'Labrador Retriever', 'Goldendoodle', 'Labradoodle', 'Cockapoo', 'Schnauzer', 'French Bulldog', 'Border Collie', 'Cocker Spaniel', 'Samoyed', 'Mixed breed'],
};
