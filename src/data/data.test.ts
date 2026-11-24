import { describe, expect, it } from 'vitest';
import type { Contact, Db, Pet, Visit } from '../types';
import { addRecurring, approveRequest, deletePet, demoData, savePet, saveVisit } from './actions';
import { addDays, monthGrid, nights, shiftMonth, visitState, visitsOnDay, weekDays } from './calendar';
import { blankPet, blankVisit, emptyDb } from './defaults';
import { activityFeed, boardCount, conflicts, dueMessages, fillTemplate, loyalty, overCapacityDays, packageLeft, rebookDue, report, vaccineAlerts, visitBalance, visitTotal } from './logic';
import { matchedContact, petCards, searchCards } from './search';
import { migrateV1, normalize } from './store';

const NOW = '2026-11-24T12:00';
const family = { id: 'f1', name: '초코네', note: '', referral: '' };
const contact = (id: string, label: string, phone: string): Contact => ({ id, familyId: 'f1', label, name: '', phone, emergency: false, pickupOk: true });
const pet = (id: string, name: string, over: Partial<Pet> = {}): Pet => ({ ...blankPet('f1'), id, name, shareToken: `token-${id}`, ...over });
const visit = (id: string, over: Partial<Visit> = {}): Visit => blankVisit({ id, petId: 'd1', startAt: '2026-11-24T10:00', endAt: '2026-11-24T11:00', ...over });

function base(): Db {
  const db = emptyDb(true);
  return savePet(db, family, [contact('c1', '엄마', '010-1234-5678'), contact('c2', '딸', '010-9999-0000')], pet('d1', '초코', { size: 'M' }));
}
const svc = (db: Db, kind: 'groom' | 'board' | 'addon') => db.services.find((s) => s.kind === kind)!;

describe('찾기', () => {
  it('가족 중 누구 번호로 찾아도 같은 동물이 나오고, 맞은 번호를 알려 준다', () => {
    const cards = petCards(base());
    expect(searchCards(cards, '0000').map((c) => c.pet.name)).toEqual(['초코']);
    expect(matchedContact(cards[0], '0000')?.label).toBe('딸');
    expect(searchCards(cards, '56')).toHaveLength(0);
    expect(searchCards(cards, '초코네')).toHaveLength(1);
  });
  it('행동 표시로도 찾는다', () => {
    const db = savePet(base(), family, [], pet('d2', '보리', { flags: ['입질'] }));
    expect(searchCards(petCards(db), '입질').map((c) => c.pet.name)).toEqual(['보리']);
  });
});

describe('달력', () => {
  it('2026년 11월은 일요일에 시작해 5주다', () => {
    const grid = monthGrid(2026, 11);
    expect(grid).toHaveLength(5);
    expect(grid[0][0]).toBe('2026-11-01');
    expect(grid[4][2]).toBeNull();
  });
  it('주는 일요일부터 토요일까지', () => {
    expect(weekDays('2026-11-24')).toEqual(['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28']);
  });
  it('호텔은 입실일부터 퇴실일까지 매일 잡히고, 미용은 시작한 날만 잡힌다', () => {
    const board = visit('v1', { kind: 'board', startAt: '2026-11-24T09:00', endAt: '2026-11-27T18:00' });
    expect(visitsOnDay([board], '2026-11-26')).toHaveLength(1);
    expect(visitsOnDay([board], '2026-11-28')).toHaveLength(0);
    expect(visitsOnDay([visit('v2', { status: 'cancelled' })], '2026-11-24')).toHaveLength(0);
  });
  it('상태: 예정 → 진행 중 → 완료, 입실·퇴실 기록이 있으면 그게 우선', () => {
    const v = visit('v1');
    expect(visitState(v, '2026-11-24T09:00')).toBe('planned');
    expect(visitState(v, '2026-11-24T10:30')).toBe('active');
    expect(visitState(v, '2026-11-24T11:30')).toBe('done');
    expect(visitState({ ...v, checkedInAt: '2026-11-24T09:50' }, '2026-11-24T09:55')).toBe('active');
    expect(visitState({ ...v, checkedOutAt: '2026-11-24T10:40' }, '2026-11-24T10:45')).toBe('done');
    expect(visitState({ ...v, status: 'noshow' }, NOW)).toBe('noshow');
  });
  it('날짜 계산', () => {
    expect(addDays('2026-11-29T10:30', 3)).toBe('2026-12-02T10:30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(nights('2026-11-24T09:00', '2026-11-27T18:00')).toBe(3);
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
  });
});

describe('금액', () => {
  it('크기별 가격으로 합계를 내고 할인·팁을 반영한다', () => {
    const db = base();
    const v = visit('v1', { serviceIds: [svc(db, 'groom').id, svc(db, 'addon').id], discount: 5000, tip: 2000 });
    expect(visitTotal(db, v)).toBe(55000 + 5000 - 5000 + 2000);
  });
  it('호텔은 박 수를 곱한다', () => {
    const db = base();
    const v = visit('v1', { kind: 'board', startAt: '2026-11-24T09:00', endAt: '2026-11-27T18:00', serviceIds: [svc(db, 'board').id] });
    expect(visitTotal(db, v)).toBe(35000 * 3);
  });
  it('직접 정한 금액이 메뉴 가격보다 우선', () => {
    const db = base();
    expect(visitTotal(db, visit('v1', { serviceIds: [svc(db, 'groom').id], priceOverride: 40000 }))).toBe(40000);
  });
  it('취소는 0원, 노쇼는 노쇼 요금', () => {
    const db = { ...base(), settings: { ...base().settings, noShowFee: 10000 } };
    expect(visitTotal(db, visit('v1', { status: 'cancelled', priceOverride: 40000 }))).toBe(0);
    expect(visitTotal(db, visit('v1', { status: 'noshow', priceOverride: 40000 }))).toBe(10000);
  });
  it('받은 돈과 환불을 빼면 남은 금액', () => {
    let db = base();
    const v = visit('v1', { priceOverride: 50000 });
    db = saveVisit(db, v);
    db = { ...db, payments: [
      { id: 'p1', visitId: 'v1', familyId: 'f1', amount: 20000, method: 'cash', kind: 'deposit', at: NOW, memo: '' },
      { id: 'p2', visitId: 'v1', familyId: 'f1', amount: 30000, method: 'card', kind: 'payment', at: NOW, memo: '' },
      { id: 'p3', visitId: 'v1', familyId: 'f1', amount: 5000, method: 'cash', kind: 'refund', at: NOW, memo: '' },
    ] };
    expect(visitBalance(db, v)).toBe(5000);
  });
  it('횟수권으로 낸 방문은 서비스 값이 0이고 남은 횟수가 준다', () => {
    let db = base();
    db = { ...db, packageSales: [{ id: 's1', packageId: 'pk', familyId: 'f1', soldAt: NOW, count: 5, price: 200000, name: '5회권', serviceId: svc(db, 'groom').id }] };
    const v = visit('v1', { serviceIds: [svc(db, 'groom').id], packageSaleId: 's1', tip: 3000 });
    db = saveVisit(db, v);
    expect(visitTotal(db, v)).toBe(3000);
    expect(packageLeft(db, 's1')).toBe(4);
  });
});

describe('일정 겹침과 정원', () => {
  it('여유 시간까지 포함해 겹치는 미용을 찾는다', () => {
    let db = base();
    db = saveVisit(db, visit('v1'));
    expect(conflicts(db, visit('v2', { startAt: '2026-11-24T11:05', endAt: '2026-11-24T12:00' }))).toHaveLength(1);
    expect(conflicts(db, visit('v3', { startAt: '2026-11-24T11:10', endAt: '2026-11-24T12:00' }))).toHaveLength(0);
    expect(conflicts(db, visit('v4', { startAt: '2026-11-24T10:30', staffId: 'other' }))).toHaveLength(0);
    expect(conflicts(db, visit('v5', { startAt: '2026-11-24T10:30', checkedOutAt: '2026-11-24T10:50' }))).toHaveLength(0);
  });
  it('호텔 정원을 넘는 날을 알려 준다', () => {
    let db = base();
    db = { ...db, settings: { ...db.settings, boardCapacity: 1 } };
    db = saveVisit(db, visit('v1', { kind: 'board', startAt: '2026-11-24T09:00', endAt: '2026-11-26T18:00' }));
    expect(boardCount(db, '2026-11-25')).toBe(1);
    expect(overCapacityDays(db, visit('v2', { kind: 'board', startAt: '2026-11-26T09:00', endAt: '2026-11-27T18:00' }))).toEqual(['2026-11-26']);
  });
  it('반복 예약은 같은 길이로 n주마다 잡힌다', () => {
    let db = saveVisit(base(), visit('v1'));
    db = addRecurring(db, visit('v1'), 4, 3);
    const starts = db.visits.map((v) => v.startAt).sort();
    expect(starts).toEqual(['2026-11-24T10:00', '2026-12-22T10:00', '2027-01-19T10:00', '2027-02-16T10:00']);
    expect(db.visits.every((v) => v.recurringId === db.visits[0].recurringId && v.recurringId !== '')).toBe(true);
    expect(db.visits[1].endAt).toBe('2026-12-22T11:00');
  });
});

describe('알림', () => {
  it('내일 예약, 백신 만료, 재방문 시기를 뽑고 이미 보낸 건 뺀다', () => {
    let db = savePet(base(), family, [], pet('d1', '초코', { vaccines: [{ id: 'x', name: '종합백신', expires: '2026-12-01' }] }));
    db = saveVisit(db, visit('v1', { startAt: '2026-11-25T10:00', endAt: '2026-11-25T11:00' }));
    db = savePet(db, family, [], pet('d2', '라떼'));
    db = saveVisit(db, visit('old', { petId: 'd2', startAt: '2026-09-01T10:00', endAt: '2026-09-01T11:00' }));
    const keys = dueMessages(db, NOW).map((d) => `${d.key}:${d.pet.name}`).sort();
    expect(keys).toEqual(['rebook:라떼', 'remind:초코', 'vaccine:초코']);

    db = { ...db, messages: [{ id: 'm', familyId: 'f1', petId: 'd1', contactId: 'c1', templateKey: 'remind', body: '', at: NOW, refId: 'v1' }] };
    expect(dueMessages(db, NOW).map((d) => d.key).sort()).toEqual(['rebook', 'vaccine']);
  });
  it('잡힌 예약이 있으면 재방문 대상이 아니다', () => {
    let db = saveVisit(base(), visit('old', { startAt: '2026-09-01T10:00', endAt: '2026-09-01T11:00' }));
    expect(rebookDue(db, NOW)).toHaveLength(1);
    db = saveVisit(db, visit('next', { startAt: '2026-12-01T10:00', endAt: '2026-12-01T11:00' }));
    expect(rebookDue(db, NOW)).toHaveLength(0);
  });
  it('만료된 백신은 남은 날이 음수', () => {
    const db = savePet(base(), family, [], pet('d1', '초코', { vaccines: [{ id: 'x', name: '광견병', expires: '2026-11-20' }] }));
    expect(vaccineAlerts(db, '2026-11-24')[0].daysLeft).toBe(-4);
  });
  it('템플릿 자리 채우기', () => {
    expect(fillTemplate('{pet} {date} {없는것}', { pet: '초코', date: '11/25' })).toBe('초코 11/25 {없는것}');
  });
  it('적립', () => {
    let db = base();
    for (let i = 0; i < 12; i++) db = saveVisit(db, visit(`v${i}`, { startAt: `2026-10-${String(i + 1).padStart(2, '0')}T10:00`, endAt: `2026-10-${String(i + 1).padStart(2, '0')}T11:00` }));
    expect(loyalty(db, 'd1', NOW)).toEqual({ stamps: 2, every: 10, rewards: 1 });
  });
});

describe('보고서', () => {
  it('매출·노쇼율·서비스별 합계', () => {
    let db = base();
    const g = svc(db, 'groom').id;
    db = saveVisit(db, visit('v1', { startAt: '2026-11-10T10:00', endAt: '2026-11-10T12:00', serviceIds: [g] }));
    db = saveVisit(db, visit('v2', { startAt: '2026-11-12T10:00', endAt: '2026-11-12T12:00', serviceIds: [g], status: 'noshow' }));
    db = saveVisit(db, visit('v3', { startAt: '2026-11-13T10:00', endAt: '2026-11-13T12:00', status: 'cancelled' }));
    db = saveVisit(db, visit('v4', { startAt: '2026-11-28T10:00', endAt: '2026-11-28T12:00', serviceIds: [g] }));
    db = { ...db, payments: [{ id: 'p', visitId: 'v1', familyId: 'f1', amount: 55000, method: 'card', kind: 'payment', at: '2026-11-10T12:00', memo: '' }] };
    const r = report(db, '2026-11-01', '2026-11-30', NOW);
    expect(r.revenue).toBe(55000);
    expect(r.collected).toBe(55000);
    expect(r.visits).toBe(1);
    expect(r.noShows).toBe(1);
    expect(r.noShowRate).toBe(0.5);
    expect(r.cancelled).toBe(1);
    expect(r.byService[0]).toEqual({ name: '전체 미용', count: 1, amount: 55000 });
    expect(r.rebookRate).toBe(1);
    expect(r.byDay).toHaveLength(30);
  });
});

describe('최근 활동', () => {
  it('결제·도착·완료·새 고객을 새것부터 모은다', () => {
    let db = savePet(emptyDb(true), family, [], pet('d1', '초코', { createdAt: '2026-11-20T01:00:00.000Z' }));
    db = saveVisit(db, visit('v1', { checkedInAt: '2026-11-24T10:02', checkedOutAt: '2026-11-24T11:40' }));
    db = { ...db, payments: [{ id: 'p1', visitId: 'v1', familyId: 'f1', amount: 55000, method: 'card', kind: 'payment', at: '2026-11-24T11:45', memo: '' }] };
    const feed = activityFeed(db);
    expect(feed.map((a) => a.kind)).toEqual(['pay', 'out', 'in', 'new']);
    expect(feed[0]).toMatchObject({ who: '초코네', amount: 55000, to: '/visits/v1' });
    expect(activityFeed(db, 2)).toHaveLength(2);
  });
});

describe('저장 동작', () => {
  it('연락처를 지우면 방문에 적힌 그 사람도 비운다', () => {
    let db = saveVisit(base(), visit('v1', { dropoffContactId: 'c1', pickupContactId: 'c2' }));
    db = savePet(db, family, [contact('c1', '엄마', '010-1')], db.pets[0]);
    expect(db.visits[0].dropoffContactId).toBe('c1');
    expect(db.visits[0].pickupContactId).toBe('');
  });
  it('마지막 동물을 지우면 가족·연락처·방문·결제까지 지운다', () => {
    let db = savePet(base(), family, base().contacts, pet('d2', '라떼'));
    db = saveVisit(db, visit('v1'));
    db = { ...db, payments: [{ id: 'p', visitId: 'v1', familyId: 'f1', amount: 1, method: 'cash', kind: 'payment', at: NOW, memo: '' }] };
    db = deletePet(db, 'd1');
    expect(db.families).toHaveLength(1);
    expect(db.visits).toHaveLength(0);
    expect(db.payments).toHaveLength(0);
    db = deletePet(db, 'd2');
    expect(db.families).toHaveLength(0);
    expect(db.contacts).toHaveLength(0);
  });
  it('방문에 상품을 넣으면 재고가 줄고, 빼면 돌아온다', () => {
    let db = { ...base(), products: [{ id: 'pr', name: '샴푸', price: 18000, stock: 5, lowAt: 2 }] };
    db = saveVisit(db, visit('v1', { productLines: [{ productId: 'pr', qty: 2, price: 18000 }] }));
    expect(db.products[0].stock).toBe(3);
    db = saveVisit(db, visit('v1', { productLines: [{ productId: 'pr', qty: 1, price: 18000 }] }));
    expect(db.products[0].stock).toBe(4);
    db = saveVisit(db, visit('v1', { productLines: [] }));
    expect(db.products[0].stock).toBe(5);
  });
  it('예약 요청 수락: 아는 번호면 그 가족에, 모르는 번호면 새 가족으로', () => {
    const req = { id: 'r1', at: NOW, petName: '초코', breed: '', ownerName: '김', phone: '01012345678', kind: 'groom' as const, wish: '2026-11-30T11:00', note: '', status: 'new' as const, intake: false };
    const known = approveRequest({ ...base(), requests: [req] }, req, '초코네');
    expect(known.db.pets).toHaveLength(1);
    expect(known.db.visits[0].petId).toBe('d1');
    expect(known.db.requests[0].status).toBe('approved');

    const fresh = approveRequest(base(), { ...req, petName: '구름', phone: '010-5555-4444' }, '구름네');
    expect(fresh.db.pets).toHaveLength(2);
    expect(fresh.db.families.map((f) => f.name)).toContain('구름네');
  });
  it('첫 목업 자료를 새 구조로 옮긴다', () => {
    const db = migrateV1(
      {
        shopName: '멍멍살롱',
        families: [{ id: 'f1', name: '초코네' }],
        contacts: [{ id: 'c1', familyId: 'f1', label: '엄마', name: '', phone: '010-1' }],
        dogs: [{ id: 'd1', familyId: 'f1', name: '초코', breed: '푸들', birthday: '', caution: '', memo: '', photoUrl: '', shareToken: 't' }],
        visits: [{ id: 'v1', dogId: 'd1', kind: 'groom', status: 'done', startAt: '2026-11-24T10:00', endAt: '', note: '', familyNote: '', price: 30000, photos: [], dropoffContactId: '', pickupContactId: '' }],
        updates: [{ id: 'u1', visitId: 'v1', createdAt: '2026-11-24T03:00:00Z', text: '밥', photoUrl: '' }],
      },
      true,
    );
    expect(db.settings.shopName).toBe('멍멍살롱');
    expect(db.pets[0]).toMatchObject({ name: '초코', size: 'S', vaccines: [] });
    expect(db.visits[0]).toMatchObject({ petId: 'd1', status: 'planned', priceOverride: 30000, serviceIds: [] });
    expect(db.contacts[0].pickupOk).toBe(true);
    expect(db.updates[0].at).toBe('2026-11-24T03:00:00Z');
    expect(db.services.length).toBeGreaterThan(0);
  });
  it('새로 생긴 칸은 불러올 때 채운다', () => {
    const db = normalize({ pets: [{ id: 'd1', familyId: 'f1', name: '초코' } as Pet] }, true);
    expect(db.pets[0].flags).toEqual([]);
    expect(db.settings.rebookWeeks).toBe(6);
  });
  it('시연용 자료는 화면마다 볼 게 있게 채운다', () => {
    const db = demoData(emptyDb(true), true);
    expect(db.pets.length).toBe(6);
    expect(db.families.length).toBe(5);
    expect(db.visits.some((v) => v.kind === 'board')).toBe(true);
    expect(db.requests).toHaveLength(1);
    expect(db.payments.every((p) => p.amount > 0)).toBe(true);
  });
});
