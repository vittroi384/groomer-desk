import type { Db } from '../types';
import { FEATURES, LOCAL_TENANT, type FeatureKey, type Plan, type Platform, type Tenant } from './model';

const day = (iso: string): string => iso.slice(0, 10);

/** 돈을 내는 상태인지(미납도 구독은 살아 있다) */
export const isPaying = (t: Tenant): boolean => t.status === 'active' || t.status === 'past_due';

export const planOf = (p: Platform, t: Tenant): Plan | undefined => p.plans.find((x) => x.id === t.planId);

/** 가게가 쓸 수 있는 기능: 요금제 기능 + 가게별로 따로 켠 기능. 정지·해지 상태면 아무것도 못 쓴다. */
export function tenantFeatures(p: Platform, t: Tenant): FeatureKey[] {
  if (t.status === 'paused' || t.status === 'cancelled') return [];
  // 체험 중에는 전부 써 보게 한다.
  if (t.status === 'trial') return FEATURES.map((f) => f.key);
  return [...new Set([...(planOf(p, t)?.features ?? []), ...t.extraFeatures])];
}

/** 이 기기의 가게 화면에서 막아야 하는 메뉴 주소 */
export function lockedPaths(p: Platform): string[] {
  const local = p.tenants.find((t) => t.id === LOCAL_TENANT);
  if (!local) return [];
  const allowed = new Set(tenantFeatures(p, local));
  return FEATURES.filter((f) => !allowed.has(f.key)).map((f) => f.path);
}

/** 이 기기의 가게 줄에 실제 자료(가게 이름, 고객 수, 최근 30일 예약)를 채운다. */
export function withLocalUsage(p: Platform, db: Db, today: string): Platform {
  const from = new Date(`${today}T00:00`);
  from.setDate(from.getDate() - 30);
  const fromKey = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
  return {
    ...p,
    tenants: p.tenants.map((t) =>
      t.id === LOCAL_TENANT
        ? { ...t, shopName: db.settings.shopName || t.shopName, pets: db.pets.length, visits30d: db.visits.filter((v) => v.status !== 'cancelled' && day(v.startAt) >= fromKey && day(v.startAt) <= today).length }
        : t,
    ),
  };
}

export type Overview = {
  mrr: number;
  paying: number;
  trials: number;
  pastDue: number;
  cancelled: number;
  /** 체험이 끝난 가게 중 유료가 된 비율 */
  conversion: number;
  /** 이번 달 해지율: 이번 달 해지 ÷ (지금 유료 + 이번 달 해지) */
  churn: number;
  trialsEndingSoon: Tenant[];
  byPlan: { name: string; count: number; mrr: number }[];
  signups: { month: string; count: number }[];
  collected30d: number;
  failed30d: number;
};

export function overview(p: Platform, nowIso: string): Overview {
  const today = day(nowIso);
  const month = today.slice(0, 7);
  const paying = p.tenants.filter(isPaying);
  const price = (t: Tenant) => planOf(p, t)?.price ?? 0;
  const ended = p.tenants.filter((t) => day(t.trialEndsAt) < today);
  const converted = ended.filter((t) => t.status !== 'trial' && !(t.status === 'cancelled' && !p.invoices.some((i) => i.tenantId === t.id && i.status === 'paid')));
  const cancelledThisMonth = p.tenants.filter((t) => t.status === 'cancelled' && t.cancelledAt.slice(0, 7) === month).length;
  const soon = new Date(nowIso);
  soon.setDate(soon.getDate() + 3);
  const cutoff = new Date(nowIso);
  cutoff.setDate(cutoff.getDate() - 30);
  const recent = p.invoices.filter((i) => i.at >= cutoff.toISOString());

  const signups: { month: string; count: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    signups.push({ month: key, count: p.tenants.filter((t) => t.createdAt.slice(0, 7) === key).length });
  }

  return {
    mrr: paying.reduce((s, t) => s + price(t), 0),
    paying: paying.length,
    trials: p.tenants.filter((t) => t.status === 'trial').length,
    pastDue: p.tenants.filter((t) => t.status === 'past_due').length,
    cancelled: p.tenants.filter((t) => t.status === 'cancelled').length,
    conversion: ended.length ? converted.length / ended.length : 0,
    churn: paying.length + cancelledThisMonth ? cancelledThisMonth / (paying.length + cancelledThisMonth) : 0,
    trialsEndingSoon: p.tenants.filter((t) => t.status === 'trial' && day(t.trialEndsAt) <= day(soon.toISOString())).sort((a, b) => a.trialEndsAt.localeCompare(b.trialEndsAt)),
    byPlan: p.plans.map((plan) => {
      const rows = paying.filter((t) => t.planId === plan.id);
      return { name: plan.name, count: rows.length, mrr: rows.length * plan.price };
    }),
    signups,
    collected30d: recent.filter((i) => i.status === 'paid').reduce((s, i) => s + i.amount, 0),
    failed30d: recent.filter((i) => i.status === 'failed').length,
  };
}

/**
 * 문자 건수: 요금제에 들어 있는 것을 먼저 쓰고, 다 쓰면 충전해 둔 것에서 나간다.
 * left는 지금 더 보낼 수 있는 건수.
 */
export function smsBalance(p: Platform, t: Tenant): { included: number; used: number; credits: number; left: number } {
  const included = planOf(p, t)?.smsIncluded ?? 0;
  return { included, used: t.smsUsed, credits: t.smsCredits, left: Math.max(0, included - t.smsUsed) + t.smsCredits };
}

/** 문자 한 묶음을 충전한다: 건수를 더하고 결제 기록을 남긴다. */
export function topUpSms(p: Platform, tenantId: string, id: string, at: string): Platform {
  const { smsPackSize, smsPackPrice } = p.settings;
  return {
    ...p,
    tenants: p.tenants.map((t) => (t.id === tenantId ? { ...t, smsCredits: t.smsCredits + smsPackSize } : t)),
    invoices: [...p.invoices, { id, tenantId, amount: smsPackPrice, status: 'paid', at, memo: `SMS ${smsPackSize}` }],
  };
}

/** 문자를 n건 보냈을 때: 이번 달 기본 건수를 먼저 쓰고 넘는 만큼은 충전분에서 뺀다. 모자라면 null. */
export function spendSms(p: Platform, tenantId: string, n: number): Platform | null {
  const t = p.tenants.find((x) => x.id === tenantId);
  if (!t || smsBalance(p, t).left < n) return null;
  const included = planOf(p, t)?.smsIncluded ?? 0;
  const fromPlan = Math.min(n, Math.max(0, included - t.smsUsed));
  return { ...p, tenants: p.tenants.map((x) => (x.id === tenantId ? { ...x, smsUsed: x.smsUsed + n, smsCredits: x.smsCredits - (n - fromPlan) } : x)) };
}

/** 이 가게가 예약 페이지에서 서비스 이름 표시를 숨길 수 있는지(요금제에 달렸다) */
export const canHideBrand = (p: Platform, tenantId: string): boolean => {
  const t = p.tenants.find((x) => x.id === tenantId);
  return Boolean(t && planOf(p, t)?.whiteLabel);
};

/** 고객 수가 요금제 한도를 넘었는지 */
export const overLimit = (p: Platform, t: Tenant): boolean => {
  const limit = planOf(p, t)?.petLimit ?? 0;
  return limit > 0 && t.pets > limit;
};
