import { describe, expect, it } from 'vitest';
import { blankPet, blankVisit, emptyDb } from '../data/defaults';
import { canHideBrand, lockedPaths, overLimit, overview, smsBalance, spendSms, tenantFeatures, topUpSms, withLocalUsage } from './logic';
import { demoPlatform, emptyPlatform, LOCAL_TENANT, type Platform, type Tenant } from './model';
import { normalizePlatform, upsert, without } from './store';

const NOW = '2026-11-24T12:00:00.000Z';
const tenant = (over: Partial<Tenant>): Tenant => ({
  ...emptyPlatform().tenants[0],
  id: 't1',
  shopName: 'A',
  planId: 'plan-starter',
  status: 'active',
  createdAt: '2026-09-01T00:00:00.000Z',
  trialEndsAt: '2026-09-15T00:00:00.000Z',
  ...over,
});
const base = (tenants: Tenant[]): Platform => ({ ...emptyPlatform(), tenants });

describe('문자 건수', () => {
  it('요금제 기본 건수를 먼저 쓰고, 넘으면 충전분에서 나간다', () => {
    let p: Platform = { ...emptyPlatform(), tenants: [tenant({ smsUsed: 90 })] };
    expect(smsBalance(p, p.tenants[0])).toEqual({ included: 100, used: 90, credits: 0, left: 10 });
    expect(spendSms(p, 't1', 11)).toBeNull();
    p = topUpSms(p, 't1', 'inv1', NOW);
    expect(smsBalance(p, p.tenants[0]).left).toBe(110);
    expect(p.invoices.at(-1)).toMatchObject({ tenantId: 't1', amount: 3, status: 'paid', memo: 'SMS 100' });
    p = spendSms(p, 't1', 25)!;
    // 기본 10건을 다 쓰고 15건은 충전분에서 나갔다.
    expect(smsBalance(p, p.tenants[0])).toEqual({ included: 100, used: 115, credits: 85, left: 85 });
  });

  it('전에 저장한 요금제에는 기본 건수를 채운다', () => {
    const old = emptyPlatform();
    const raw = { ...old, plans: old.plans.map(({ smsIncluded: _drop, whiteLabel: _w, ...rest }) => rest), tenants: old.tenants.map(({ smsUsed: _a, smsCredits: _b, ...rest }) => rest) };
    const p = normalizePlatform(raw as unknown as Partial<Platform>);
    expect(p.plans.map((x) => x.smsIncluded)).toEqual([100, 500]);
    expect(p.plans.map((x) => x.whiteLabel)).toEqual([false, true]);
    // 표시 숨기기는 요금제에 달렸다
    const shops: Platform = { ...p, tenants: [tenant({ id: 'a', planId: 'plan-starter' }), tenant({ id: 'b', planId: 'plan-pro' })] };
    expect([canHideBrand(shops, 'a'), canHideBrand(shops, 'b'), canHideBrand(shops, 'none')]).toEqual([false, true, false]);
    expect([p.tenants[0].smsUsed, p.tenants[0].smsCredits]).toEqual([0, 0]);
  });
});

describe('통합 관리자 계산', () => {
  it('월 반복 매출은 유료·미납 가게의 요금 합', () => {
    const p = base([
      tenant({ id: 'a' }),
      tenant({ id: 'b', planId: 'plan-pro' }),
      tenant({ id: 'c', status: 'past_due' }),
      tenant({ id: 'd', status: 'trial' }),
      tenant({ id: 'e', status: 'cancelled' }),
      tenant({ id: 'f', status: 'paused' }),
    ]);
    const o = overview(p, NOW);
    expect(o.mrr).toBe(9 + 19 + 9);
    expect(o.paying).toBe(3);
    expect(o.trials).toBe(1);
    expect(o.pastDue).toBe(1);
    expect(o.byPlan).toEqual([
      { name: 'Starter', count: 2, mrr: 18 },
      { name: 'Pro', count: 1, mrr: 19 },
    ]);
  });

  it('전환율: 체험이 끝난 가게 중 유료가 된 비율(돈 낸 적 없이 해지한 가게는 실패)', () => {
    const p: Platform = {
      ...base([
        tenant({ id: 'paid' }),
        tenant({ id: 'left', status: 'cancelled', cancelledAt: '2026-09-16T00:00:00.000Z' }),
        tenant({ id: 'paidThenLeft', status: 'cancelled', cancelledAt: '2026-11-10T00:00:00.000Z' }),
        tenant({ id: 'stillTrial', status: 'trial', trialEndsAt: '2026-12-01T00:00:00.000Z' }),
      ]),
      invoices: [{ id: 'i', tenantId: 'paidThenLeft', amount: 9, status: 'paid', at: '2026-10-01T00:00:00.000Z', memo: '' }],
    };
    const o = overview(p, NOW);
    expect(o.conversion).toBeCloseTo(2 / 3);
    // 이번 달 해지 1 ÷ (지금 유료 1 + 이번 달 해지 1)
    expect(o.churn).toBeCloseTo(1 / 2);
  });

  it('곧 끝나는 체험과 최근 30일 결제', () => {
    const p: Platform = {
      ...base([
        tenant({ id: 'soon', status: 'trial', trialEndsAt: '2026-11-26T00:00:00.000Z' }),
        tenant({ id: 'later', status: 'trial', trialEndsAt: '2026-12-05T00:00:00.000Z' }),
      ]),
      invoices: [
        { id: '1', tenantId: 'x', amount: 19, status: 'paid', at: '2026-11-20T00:00:00.000Z', memo: '' },
        { id: '2', tenantId: 'x', amount: 19, status: 'failed', at: '2026-11-21T00:00:00.000Z', memo: '' },
        { id: '3', tenantId: 'x', amount: 19, status: 'paid', at: '2026-09-01T00:00:00.000Z', memo: '' },
      ],
    };
    const o = overview(p, NOW);
    expect(o.trialsEndingSoon.map((t) => t.id)).toEqual(['soon']);
    expect(o.collected30d).toBe(19);
    expect(o.failed30d).toBe(1);
    expect(o.signups).toHaveLength(6);
  });

  it('기능: 체험은 전부, 유료는 요금제 + 따로 켠 것, 정지·해지는 없음', () => {
    const p = emptyPlatform();
    expect(tenantFeatures(p, tenant({ status: 'trial' }))).toHaveLength(9);
    expect(tenantFeatures(p, tenant({}))).toEqual(['boarding', 'messages', 'forms']);
    expect(tenantFeatures(p, tenant({ extraFeatures: ['reports'] }))).toContain('reports');
    expect(tenantFeatures(p, tenant({ status: 'paused' }))).toEqual([]);
  });

  it('이 기기의 가게 요금제에 따라 가게 화면 메뉴가 잠긴다', () => {
    const p = emptyPlatform();
    expect(lockedPaths(p)).toEqual([]);
    const starter: Platform = { ...p, tenants: [{ ...p.tenants[0], status: 'active', planId: 'plan-starter' }] };
    expect(lockedPaths(starter)).toEqual(['/requests', '/sales', '/reports', '/marketing', '/products', '/staff']);
  });

  it('이 기기의 가게 줄에 실제 사용량을 채운다', () => {
    const empty = emptyDb(true);
    const db = {
      ...empty,
      settings: { ...empty.settings, shopName: '멍멍살롱' },
      pets: [{ ...blankPet('f1'), name: '초코' }],
      visits: [blankVisit({ startAt: '2026-11-20T10:00' }), blankVisit({ startAt: '2026-09-01T10:00' }), blankVisit({ startAt: '2026-11-21T10:00', status: 'cancelled' })],
    };
    const local = withLocalUsage(emptyPlatform(), db, '2026-11-24').tenants.find((t) => t.id === LOCAL_TENANT)!;
    expect(local).toMatchObject({ shopName: '멍멍살롱', pets: 1, visits30d: 1 });
  });

  it('고객 수 한도 초과', () => {
    const p = emptyPlatform();
    expect(overLimit(p, tenant({ pets: 101 }))).toBe(true);
    expect(overLimit(p, tenant({ pets: 100 }))).toBe(false);
    expect(overLimit(p, tenant({ planId: 'plan-pro', pets: 5000 }))).toBe(false);
  });

  it('저장 도우미와 시연용 자료', () => {
    let p = emptyPlatform();
    p = upsert(p, 'tenants', tenant({ id: 'x', shopName: 'X' }));
    p = upsert(p, 'tenants', tenant({ id: 'x', shopName: 'Y' }));
    expect(p.tenants.filter((t) => t.id === 'x').map((t) => t.shopName)).toEqual(['Y']);
    expect(without(p, 'tenants', 'x').tenants).toHaveLength(1);
    const demo = demoPlatform(emptyPlatform());
    expect(demo.tenants).toHaveLength(9);
    expect(demo.tenants[0].id).toBe(LOCAL_TENANT);
    expect(demo.tickets).toHaveLength(2);
    expect(normalizePlatform({ tenants: [] }).tenants[0].id).toBe(LOCAL_TENANT);
  });
});
