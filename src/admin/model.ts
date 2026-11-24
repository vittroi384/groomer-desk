import { newId } from '../types';

/*
 * 통합 관리자(서비스를 파는 쪽)가 보는 자료.
 * 지금은 서버가 없어서 이 기기에만 저장한다. 서버를 붙이면 같은 모양으로 옮긴다.
 */

/** 요금제로 켜고 끄는 기능. 가게 화면의 메뉴 주소와 1:1로 맞춘다. */
export const FEATURES = [
  { key: 'boarding', path: '/boarding', label: '호텔' },
  { key: 'messages', path: '/messages', label: '메시지' },
  { key: 'requests', path: '/requests', label: '예약 요청' },
  { key: 'sales', path: '/sales', label: '매출·결제' },
  { key: 'reports', path: '/reports', label: '보고서' },
  { key: 'marketing', path: '/marketing', label: '재방문·적립' },
  { key: 'products', path: '/products', label: '상품·재고' },
  { key: 'staff', path: '/staff', label: '직원' },
  { key: 'forms', path: '/forms', label: '동의서' },
] as const;

export type FeatureKey = (typeof FEATURES)[number]['key'];

export type Plan = {
  id: string;
  name: string;
  /** 한 달 요금(달러) */
  price: number;
  /** 고객(반려동물) 수 한도. 0이면 제한 없음 */
  petLimit: number;
  /** 한 달에 요금제 값에 들어 있는 문자 건수 */
  smsIncluded: number;
  /** 예약 페이지에서 서비스 이름 표시를 숨길 수 있는지 */
  whiteLabel: boolean;
  features: FeatureKey[];
  active: boolean;
};

export type TenantStatus = 'trial' | 'active' | 'past_due' | 'paused' | 'cancelled';

export type Tenant = {
  id: string;
  shopName: string;
  ownerName: string;
  email: string;
  country: string;
  planId: string;
  status: TenantStatus;
  createdAt: string;
  trialEndsAt: string;
  cancelledAt: string;
  lastSeenAt: string;
  /** 사용량: 등록한 고객 수, 최근 30일 예약 수 */
  pets: number;
  visits30d: number;
  note: string;
  /** 문자: 이번 달에 보낸 건수, 따로 충전해 둔 건수(달이 바뀌어도 남는다) */
  smsUsed: number;
  smsCredits: number;
  /** 가게별로 따로 켠 기능(요금제에 없어도 열어 준다) */
  extraFeatures: FeatureKey[];
};

export type Invoice = { id: string; tenantId: string; amount: number; status: 'paid' | 'failed' | 'refunded'; at: string; memo: string };
export type Ticket = { id: string; tenantId: string; subject: string; body: string; status: 'open' | 'answered' | 'closed'; at: string; reply: string };
export type Announcement = { id: string; title: string; body: string; at: string; active: boolean };
export type AuditEntry = { id: string; at: string; action: string; target: string };

export type PlatformSettings = {
  serviceName: string;
  trialDays: number;
  supportEmail: string;
  /** 약관·개인정보 안내에 적는 운영자(상호) */
  operator: string;
  /** 문자 충전 한 묶음의 건수와 값(달러) */
  smsPackSize: number;
  smsPackPrice: number;
};

export type Platform = {
  settings: PlatformSettings;
  plans: Plan[];
  tenants: Tenant[];
  invoices: Invoice[];
  tickets: Ticket[];
  announcements: Announcement[];
  audit: AuditEntry[];
};

export type PlatformCol = Exclude<keyof Platform, 'settings'>;

/** 이 기기에서 쓰는 가게. 관리자에서 이 가게를 바꾸면 가게 화면에 바로 반영된다. */
export const LOCAL_TENANT = 'this-device';

const ALL: FeatureKey[] = FEATURES.map((f) => f.key);

export const emptyPlatform = (): Platform => {
  const starter: Plan = { id: 'plan-starter', name: 'Starter', price: 9, petLimit: 100, smsIncluded: 100, whiteLabel: false, features: ['boarding', 'messages', 'forms'], active: true };
  const pro: Plan = { id: 'plan-pro', name: 'Pro', price: 19, petLimit: 0, smsIncluded: 500, whiteLabel: true, features: ALL, active: true };
  const now = new Date().toISOString();
  return {
    settings: { serviceName: 'Groomer Desk', trialDays: 14, supportEmail: '', operator: '', smsPackSize: 100, smsPackPrice: 3 },
    plans: [starter, pro],
    tenants: [
      { id: LOCAL_TENANT, shopName: '', ownerName: '', email: '', country: 'KR', planId: pro.id, status: 'trial', createdAt: now, trialEndsAt: addDaysIso(now, 14), cancelledAt: '', lastSeenAt: now, pets: 0, visits30d: 0, note: '', smsUsed: 0, smsCredits: 0, extraFeatures: [] },
    ],
    invoices: [],
    tickets: [],
    announcements: [],
    audit: [],
  };
};

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

/** 화면을 채워 볼 시연용 가게들. 이 기기의 가게는 건드리지 않는다. */
export function demoPlatform(p: Platform, ko = false): Platform {
  const now = new Date().toISOString();
  const rows: [string, string, string, string, string, Tenant['status'], number, number, number][] = [
    ['Paws & Co.', 'Jamie Lee', 'US', 'plan-pro', 'active', 'active', 210, 182, 96],
    ['Happy Tails Grooming', 'Maria Gomez', 'US', 'plan-starter', 'active', 'active', 150, 74, 41],
    ['The Dog House', 'Tom Baker', 'GB', 'plan-pro', 'active', 'active', 120, 240, 133],
    ['Fluff & Buff', 'Anna Schmidt', 'DE', 'plan-starter', 'past_due', 'past_due', 95, 58, 22],
    ['Bark Avenue', 'Chris Wong', 'CA', 'plan-pro', 'trial', 'trial', 6, 12, 9],
    ['Muddy Paws', 'Sophie Martin', 'AU', 'plan-starter', 'trial', 'trial', 2, 4, 1],
    ['Wag Studio', 'Liam Chen', 'US', 'plan-starter', 'cancelled', 'cancelled', 80, 31, 0],
    ['Clip Joint', 'Emma Davis', 'US', 'plan-pro', 'paused', 'paused', 64, 88, 0],
  ];
  const tenants: Tenant[] = rows.map(([shopName, ownerName, country, planId, , status, age, pets, visits30d], i) => {
    const createdAt = addDaysIso(now, -age);
    return {
      id: newId(),
      shopName,
      ownerName,
      email: `${ownerName.split(' ')[0].toLowerCase()}@example.com`,
      country,
      planId,
      status,
      createdAt,
      trialEndsAt: addDaysIso(createdAt, 14),
      cancelledAt: status === 'cancelled' ? addDaysIso(now, -9) : '',
      lastSeenAt: addDaysIso(now, status === 'cancelled' || status === 'paused' ? -20 - i : -(i % 3)),
      pets,
      visits30d,
      note: '',
      // 시연용: 예약 수에 견줘 문자를 보낸 것처럼 채운다.
      smsUsed: Math.round(visits30d * 1.5),
      smsCredits: i % 3 === 0 ? 100 : 0,
      extraFeatures: [],
    };
  });
  const price = (planId: string) => p.plans.find((x) => x.id === planId)?.price ?? 0;
  const invoices: Invoice[] = tenants.flatMap((t) => {
    if (t.status === 'trial') return [];
    const months = Math.min(5, Math.floor((Date.now() - new Date(t.trialEndsAt).getTime()) / (30 * 86400000)));
    return Array.from({ length: Math.max(0, months) }, (_, m) => ({
      id: newId(),
      tenantId: t.id,
      amount: price(t.planId),
      status: (t.status === 'past_due' && m === 0 ? 'failed' : 'paid') as Invoice['status'],
      at: addDaysIso(now, -m * 30 - 2),
      memo: '',
    }));
  });
  return {
    ...p,
    tenants: [...p.tenants, ...tenants],
    invoices: [...p.invoices, ...invoices],
    tickets: [
      ...p.tickets,
      { id: newId(), tenantId: tenants[0].id, subject: 'Can I import clients from a spreadsheet?', body: 'We have about 300 clients in Excel.', status: 'open', at: addDaysIso(now, -1), reply: '' },
      { id: newId(), tenantId: tenants[3].id, subject: 'Card was declined', body: 'My card expired. How do I update it?', status: 'open', at: addDaysIso(now, -2), reply: '' },
    ],
    announcements: [...p.announcements, { id: newId(), title: ko ? '일정을 끌어서 옮길 수 있어요' : 'Drag to reschedule is here', body: ko ? '일정에서 예약을 길게 누른 뒤 원하는 시간으로 끌어다 놓으세요.' : 'Press and hold a booking in the calendar, then drag it to a new time.', at: now, active: true }],
  };
}
