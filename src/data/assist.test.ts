import { describe, expect, it } from 'vitest';
import type { Visit } from '../types';
import { savePet, saveVisit } from './actions';
import { dayClose, familyBookings, formatPhone, freeSlots, lastVisitTemplate, petBadge, sizeFromWeight } from './assist';
import { blankPet, blankVisit, emptyDb } from './defaults';

const NOW = '2026-11-24T12:00';
const family = { id: 'f1', name: '초코네', note: '', referral: '' };
const visit = (id: string, over: Partial<Visit> = {}): Visit => blankVisit({ id, petId: 'd1', startAt: '2026-11-24T10:00', endAt: '2026-11-24T11:00', ...over });
const base = () => savePet(emptyDb(true), family, [], { ...blankPet('f1'), id: 'd1', name: '초코' });
const groom = (db: ReturnType<typeof base>) => db.services.filter((s) => s.kind === 'groom');

describe('지난번처럼', () => {
  it('마지막으로 끝낸 미용의 서비스·담당·길이를 가져온다', () => {
    let db = base();
    const [full, bath] = groom(db);
    db = { ...db, staff: [{ id: 's1', name: '원장', role: 'owner', commissionPct: 0, active: true }] };
    db = saveVisit(db, visit('old', { startAt: '2026-09-01T10:00', endAt: '2026-09-01T11:00', serviceIds: [bath.id] }));
    db = saveVisit(db, visit('last', { startAt: '2026-11-01T10:00', endAt: '2026-11-01T12:30', serviceIds: [full.id], staffId: 's1', note: '7mm' }));
    db = saveVisit(db, visit('future', { startAt: '2026-12-01T10:00', endAt: '2026-12-01T11:00', serviceIds: [bath.id] }));
    expect(lastVisitTemplate(db, 'd1', 'groom', NOW)).toMatchObject({ serviceIds: [full.id], staffId: 's1', note: '7mm', durationMin: 150 });
  });
  it('끝낸 방문이 없으면 없음. 메뉴에서 빠진 서비스는 뺀다', () => {
    let db = base();
    expect(lastVisitTemplate(db, 'd1', 'groom', NOW)).toBeNull();
    const [full, bath] = groom(db);
    db = saveVisit(db, visit('last', { startAt: '2026-11-01T10:00', endAt: '2026-11-01T12:00', serviceIds: [full.id, bath.id] }));
    db = { ...db, services: db.services.map((s) => (s.id === full.id ? { ...s, active: false } : s)) };
    expect(lastVisitTemplate(db, 'd1', 'groom', NOW)?.serviceIds).toEqual([bath.id]);
  });
});

describe('빈 시간 찾기', () => {
  it('영업 시간 안에서, 다른 예약과 여유 시간까지 피해서 찾는다', () => {
    // 09:00~19:00, 여유 10분. 10:00~11:00 예약이 있다.
    const db = saveVisit(base(), visit('v1', { startAt: '2026-11-25T10:00', endAt: '2026-11-25T11:00' }));
    const slots = freeSlots(db, { durationMin: 60, from: '2026-11-25T00:00', days: 1, staffId: '', limit: 4 });
    // 09:00은 끝이 10:00이라 여유 10분에 걸린다. 11:00도 앞 예약 끝에서 10분이 안 돼서 건너뛴다.
    expect(slots).toEqual(['2026-11-25T11:30', '2026-11-25T12:00', '2026-11-25T12:30', '2026-11-25T13:00']);
  });
  it('지금보다 이른 시간과 문 닫는 시간을 넘는 건 뺀다', () => {
    const slots = freeSlots(base(), { durationMin: 120, from: '2026-11-25T16:10', days: 2, staffId: '', limit: 3 });
    expect(slots).toEqual(['2026-11-25T16:30', '2026-11-25T17:00', '2026-11-26T09:00']);
  });
  it('담당이 다르면 겹쳐도 된다. 고치는 중인 예약은 자기 자신과 겹치지 않는다', () => {
    const db = saveVisit(base(), visit('v1', { startAt: '2026-11-25T09:00', endAt: '2026-11-25T10:00', staffId: 'a' }));
    expect(freeSlots(db, { durationMin: 60, from: '2026-11-25T00:00', days: 1, staffId: 'b', limit: 1 })).toEqual(['2026-11-25T09:00']);
    expect(freeSlots(db, { durationMin: 60, from: '2026-11-25T00:00', days: 1, staffId: 'a', limit: 1 })).toEqual(['2026-11-25T10:30']);
    expect(freeSlots(db, { durationMin: 60, from: '2026-11-25T00:00', days: 1, staffId: 'a', limit: 1, ignoreId: 'v1' })).toEqual(['2026-11-25T09:00']);
  });
});

describe('전화번호 정리', () => {
  it('한국 휴대전화는 치는 대로 끊는다', () => {
    expect(formatPhone('010')).toBe('010');
    expect(formatPhone('0101')).toBe('010-1');
    expect(formatPhone('01012345')).toBe('010-1234-5');
    expect(formatPhone('01012345678')).toBe('010-1234-5678');
    expect(formatPhone('010-1234-5678')).toBe('010-1234-5678');
    expect(formatPhone('0111234567')).toBe('011-123-4567');
  });
  it('지역번호', () => {
    expect(formatPhone('0212345678')).toBe('02-1234-5678');
    expect(formatPhone('021234567')).toBe('02-123-4567');
    expect(formatPhone('0311234567')).toBe('031-123-4567');
  });
  it('미국 10자리', () => {
    expect(formatPhone('4155550134')).toBe('415-555-0134');
    expect(formatPhone('(415) 555-0134')).toBe('415-555-0134');
  });
  it('국제 표기나 글자가 섞이면 건드리지 않는다', () => {
    expect(formatPhone('+82 10 1234 5678')).toBe('+82 10 1234 5678');
    expect(formatPhone('엄마 번호')).toBe('엄마 번호');
    expect(formatPhone('010123456789012')).toBe('010123456789012');
  });
});

describe('몸무게로 크기 고르기', () => {
  it('kg와 lb를 읽는다', () => {
    expect(sizeFromWeight('4.2kg')).toBe('S');
    expect(sizeFromWeight('7')).toBe('M');
    expect(sizeFromWeight('14,9 kg')).toBe('M');
    expect(sizeFromWeight('28kg')).toBe('L');
    expect(sizeFromWeight('35')).toBe('XL');
    expect(sizeFromWeight('22 lb')).toBe('M');
    expect(sizeFromWeight('모름')).toBeNull();
  });
});

describe('하루 마감', () => {
  it('그 날 매출과 수단별로 받은 돈, 못 받은 돈을 모은다', () => {
    let db = base();
    db = saveVisit(db, visit('a', { startAt: '2026-11-24T09:00', endAt: '2026-11-24T10:00', priceOverride: 50000 }));
    db = saveVisit(db, visit('b', { startAt: '2026-11-24T10:30', endAt: '2026-11-24T11:30', priceOverride: 30000 }));
    db = saveVisit(db, visit('later', { startAt: '2026-11-24T15:00', endAt: '2026-11-24T16:00', priceOverride: 99000 }));
    db = saveVisit(db, visit('gone', { startAt: '2026-11-24T08:00', endAt: '2026-11-24T08:30', status: 'cancelled', priceOverride: 77000 }));
    db = saveVisit(db, visit('other', { startAt: '2026-11-23T09:00', endAt: '2026-11-23T10:00', priceOverride: 11000 }));
    const pay = (id: string, visitId: string, amount: number, method: 'cash' | 'card' | 'transfer', kind: 'payment' | 'deposit' | 'refund' = 'payment', at = '2026-11-24T10:05') => ({ id, visitId, familyId: 'f1', amount, method, kind, at, memo: '' });
    db = { ...db, payments: [pay('1', 'a', 20000, 'cash', 'deposit'), pay('2', 'a', 30000, 'card'), pay('3', 'b', 10000, 'transfer'), pay('4', 'a', 5000, 'cash', 'refund'), pay('5', 'other', 11000, 'card', 'payment', '2026-11-23T10:00')] };
    const c = dayClose(db, '2026-11-24', NOW);
    expect(c.visits).toBe(2);
    expect(c.revenue).toBe(80000);
    expect({ cash: c.cash, card: c.card, transfer: c.transfer }).toEqual({ cash: 15000, card: 30000, transfer: 10000 });
    expect(c.deposits).toBe(20000);
    expect(c.refunds).toBe(5000);
    expect(c.collected).toBe(55000);
    // a는 50000 중 45000(20000+30000-5000), b는 30000 중 10000을 받았다.
    expect(c.unpaid).toBe(5000 + 20000);
    expect(c.rows.map((r) => r.visit.id)).toEqual(['a', 'b']);
  });
});

describe('한 가족 여러 마리', () => {
  it('미용은 여유 시간을 두고 이어서, 호텔은 같은 기간으로 잡는다', () => {
    const db = base();
    const groomFirst = visit('g', { startAt: '2026-11-25T10:00', endAt: '2026-11-25T11:30', serviceIds: ['s'] });
    const more = familyBookings(db, groomFirst, ['d2', 'd3']);
    expect(more.map((v) => [v.petId, v.startAt, v.endAt])).toEqual([
      ['d2', '2026-11-25T11:40', '2026-11-25T13:10'],
      ['d3', '2026-11-25T13:20', '2026-11-25T14:50'],
    ]);
    expect(more[0].serviceIds).toEqual(['s']);
    expect(new Set([groomFirst.id, ...more.map((v) => v.id)]).size).toBe(3);

    const stay = visit('b', { kind: 'board', startAt: '2026-11-25T09:00', endAt: '2026-11-27T18:00' });
    expect(familyBookings(db, stay, ['d2']).map((v) => [v.kind, v.startAt, v.endAt])).toEqual([['board', '2026-11-25T09:00', '2026-11-27T18:00']]);
  });
});

describe('고객 한눈 표시', () => {
  it('첫 방문, 단골, 노쇼 횟수', () => {
    let db = base();
    expect(petBadge(db, 'd1', NOW)).toEqual({ visits: 0, noShows: 0, kind: 'new' });
    for (let i = 1; i <= 5; i++) db = saveVisit(db, visit(`v${i}`, { startAt: `2026-10-0${i}T10:00`, endAt: `2026-10-0${i}T11:00` }));
    db = saveVisit(db, visit('n1', { startAt: '2026-10-10T10:00', endAt: '2026-10-10T11:00', status: 'noshow' }));
    db = saveVisit(db, visit('f1', { startAt: '2026-12-10T10:00', endAt: '2026-12-10T11:00' }));
    expect(petBadge(db, 'd1', NOW)).toEqual({ visits: 5, noShows: 1, kind: 'regular' });
  });
});
