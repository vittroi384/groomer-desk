import { ArrowLeft, BadgeDollarSign, Building2, ClipboardList, LayoutDashboard, LifeBuoy, Megaphone, MessageSquare, Pause, Play, Plug, Plus, Receipt, Search, Settings, ShieldCheck, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { todayKey } from '../data/calendar';
import { useDb } from '../data/store';
import { useI18n } from '../i18n';
import { newId } from '../types';
import { toast } from '../ui/feedback';
import { Bars, Card, Chips, EditDialog, Empty, Field, Fields, LongText, Page, Stat, Tabs, useMore } from '../ui/kit';
import { Soon } from '../pages/Soon';
import { Integrations } from './Integrations';
import { isPaying, overLimit, overview, planOf, smsBalance, tenantFeatures, topUpSms, withLocalUsage } from './logic';
import { addDaysIso, demoPlatform, emptyPlatform, FEATURES, LOCAL_TENANT, type Announcement, type FeatureKey, type Invoice, type Plan, type Platform, type Tenant, type TenantStatus } from './model';
import { act, getPlatform, savePlatformSettings, setPlatform, upsert, usePlatform, without } from './store';

/* 통합 관리자: 서비스를 파는 쪽이 가게들·요금제·결제·문의·공지를 한곳에서 본다. */

const usd = (n: number): string => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const pct = (n: number): string => `${Math.round(n * 100)}%`;

const NAV = [
  { path: '/admin', label: '한눈에 보기', icon: LayoutDashboard },
  { path: '/admin/shops', label: '가게', icon: Building2 },
  { path: '/admin/plans', label: '요금제', icon: BadgeDollarSign },
  { path: '/admin/billing', label: '구독 결제', icon: Receipt },
  { path: '/admin/support', label: '문의', icon: LifeBuoy },
  { path: '/admin/announcements', label: '공지', icon: Megaphone },
  { path: '/admin/audit', label: '활동 기록', icon: ClipboardList },
  { path: '/admin/integrations', label: '연결', icon: Plug },
  { path: '/admin/settings', label: '관리자 설정', icon: Settings },
];

function useStatusLabel() {
  const { t } = useI18n();
  return (s: TenantStatus) => ({ trial: t('체험 중'), active: t('이용 중'), past_due: t('미납'), paused: t('정지'), cancelled: t('해지') })[s];
}

const STATUS_PILL: Record<TenantStatus, string> = { trial: 'pill-planned', active: 'pill-done', past_due: 'pill-noshow', paused: '', cancelled: 'pill-cancelled' };

/** 이 기기의 가게 줄에 실제 사용량을 채운 자료 */
function useLive(): Platform {
  return withLocalUsage(usePlatform(), useDb(), todayKey());
}

/* ───────── 한눈에 보기 ───────── */

function AdminHome() {
  const p = useLive();
  const { t, fmtDate } = useI18n();
  const o = overview(p, new Date().toISOString());
  const open = p.tickets.filter((x) => x.status === 'open');
  const [endingSoon, moreEnding] = useMore(o.trialsEndingSoon, 5);

  return (
    <Page title={t('한눈에 보기')} sub={p.settings.serviceName}>
      <div className="stats">
        <Stat label={t('월 반복 매출')} value={usd(o.mrr)} hint={t('유료 가게 {n}곳', { n: o.paying })} />
        <Stat label={t('체험 중')} value={o.trials} hint={t('곧 끝남 {n}곳', { n: o.trialsEndingSoon.length })} />
        <Stat label={t('체험 → 유료 전환')} value={pct(o.conversion)} tone={o.conversion >= 0.5 ? 'good' : ''} />
        <Stat label={t('이번 달 해지율')} value={pct(o.churn)} tone={o.churn > 0.05 ? 'bad' : 'good'} hint={t('해지 {n}곳', { n: o.cancelled })} />
        <Stat label={t('최근 30일 수금')} value={usd(o.collected30d)} />
        <Stat label={t('결제 실패')} value={o.failed30d} tone={o.failed30d > 0 ? 'bad' : 'good'} hint={t('미납 가게 {n}곳', { n: o.pastDue })} />
      </div>

      <div className="grid-2">
        <Card title={t('월별 새 가입')}>
          <Bars labels data={o.signups.map((s) => ({ label: s.month.slice(5), value: s.count }))} format={(n) => String(n)} />
        </Card>
        <Card title={t('요금제별')}>
          <div className="table">
            {o.byPlan.map((x) => (
              <div key={x.name} className="tr">
                <span className="grow">{x.name}</span>
                <span className="muted">{t('{n}곳', { n: x.count })}</span>
                <strong>{usd(x.mrr)}</strong>
              </div>
            ))}
          </div>
        </Card>
        <Card title={t('곧 끝나는 체험')} action={<Link className="link" to="/admin/shops">{t('가게 전체')}</Link>}>
          {o.trialsEndingSoon.length === 0 && <p className="muted">{t('3일 안에 끝나는 체험이 없어요.')}</p>}
          <div className="table">
            {endingSoon.map((x) => (
              <div key={x.id} className="tr">
                <span className="grow clamp">{x.shopName || t('이름 없는 가게')}</span>
                <span className="muted">{fmtDate(x.trialEndsAt.slice(0, 10))}</span>
                <button type="button" className="btn btn-small" onClick={() => act('체험 7일 연장', x.shopName, (q) => upsert(q, 'tenants', { ...x, trialEndsAt: addDaysIso(x.trialEndsAt, 7) }))}>
                  {t('7일 연장')}
                </button>
              </div>
            ))}
          </div>
          {moreEnding}
        </Card>
        <Card title={t('답할 문의')} action={<Link className="link" to="/admin/support">{t('문의 전체')}</Link>}>
          {open.length === 0 && <p className="muted">{t('기다리는 문의가 없어요.')}</p>}
          <div className="table">
            {open.slice(0, 5).map((x) => (
              <Link key={x.id} className="tr" to="/admin/support">
                <span className="grow clamp">{x.subject}</span>
                <span className="muted">{p.tenants.find((s) => s.id === x.tenantId)?.shopName}</span>
              </Link>
            ))}
          </div>
        </Card>
        <Card title={t('최근 결제')} action={<Link className="link" to="/admin/billing">{t('결제 전체')}</Link>}>
          {p.invoices.length === 0 && <p className="muted">{t('아직 결제가 없어요.')}</p>}
          <div className="table">
            {[...p.invoices]
              .sort((a, b) => b.at.localeCompare(a.at))
              .slice(0, 5)
              .map((x) => (
                <div key={x.id} className="tr">
                  <span className="grow clamp">{p.tenants.find((s) => s.id === x.tenantId)?.shopName}</span>
                  <span className="muted">{fmtDate(x.at.slice(0, 10))}</span>
                  <strong className={x.status === 'failed' ? 'bad' : ''}>{x.status === 'failed' ? t('실패') : usd(x.status === 'refunded' ? -x.amount : x.amount)}</strong>
                </div>
              ))}
          </div>
        </Card>
        <Card title={t('최근 활동')} action={<Link className="link" to="/admin/audit">{t('활동 전체')}</Link>}>
          {p.audit.length === 0 && <p className="muted">{t('아직 활동이 없어요.')}</p>}
          <div className="table">
            {[...p.audit]
              .sort((a, b) => b.at.localeCompare(a.at))
              .slice(0, 5)
              .map((x) => (
                <div key={x.id} className="tr">
                  <span className="grow clamp">
                    {t(x.action)}
                    {x.target ? ` · ${x.target}` : ''}
                  </span>
                  <span className="muted">{fmtDate(x.at.slice(0, 10))}</span>
                </div>
              ))}
          </div>
        </Card>
      </div>
    </Page>
  );
}

/* ───────── 가게 ───────── */

function ShopPanel({ tenant, onClose }: { tenant: Tenant; onClose: () => void }) {
  const p = useLive();
  const { t, fmtDate } = useI18n();
  const label = useStatusLabel();
  const plan = planOf(p, tenant);
  const invoices = p.invoices.filter((i) => i.tenantId === tenant.id).sort((a, b) => b.at.localeCompare(a.at));
  const save = (action: string, patch: Partial<Tenant>) => act(action, tenant.shopName, (q) => upsert(q, 'tenants', { ...tenant, ...patch }));
  const now = new Date().toISOString();
  const local = tenant.id === LOCAL_TENANT;
  const sms = smsBalance(p, tenant);

  return (
    <aside className="peek" aria-label={t('가게 자세히')}>
      <div className="peek-head">
        <span className="eyebrow">{local ? t('이 기기의 가게') : t('가게')}</span>
        <span className="grow" />
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('닫기')}>
          <X aria-hidden="true" />
        </button>
      </div>
      <div className="peek-body">
        <div className="peek-hero">
          <div className="row-body">
            <span className="peek-title">{tenant.shopName || t('이름 없는 가게')}</span>
            <span className="muted">{[tenant.ownerName, tenant.email, tenant.country].filter(Boolean).join(' · ')}</span>
          </div>
          <span className={`pill ${STATUS_PILL[tenant.status]}`}>{label(tenant.status)}</span>
        </div>

        <div className="peek-actions">
          {tenant.status === 'trial' && (
            <>
              <button type="button" className="btn btn-primary" onClick={() => save('유료로 전환', { status: 'active' })}>
                {t('유료로 전환')}
              </button>
              <button type="button" className="btn" onClick={() => save('체험 7일 연장', { trialEndsAt: addDaysIso(tenant.trialEndsAt, 7) })}>
                {t('7일 연장')}
              </button>
            </>
          )}
          {isPaying(tenant) && (
            <button type="button" className="btn" onClick={() => save('정지', { status: 'paused' })}>
              <Pause size={18} aria-hidden="true" /> {t('정지')}
            </button>
          )}
          {tenant.status === 'past_due' && (
            <button type="button" className="btn btn-primary" onClick={() => save('미납 해제', { status: 'active' })}>
              {t('미납 해제')}
            </button>
          )}
          {(tenant.status === 'paused' || tenant.status === 'cancelled') && (
            <button type="button" className="btn btn-primary" onClick={() => save('다시 열기', { status: 'active', cancelledAt: '' })}>
              <Play size={18} aria-hidden="true" /> {t('다시 열기')}
            </button>
          )}
          {tenant.status !== 'cancelled' && (
            <button type="button" className="btn btn-danger" onClick={() => save('해지', { status: 'cancelled', cancelledAt: now })}>
              {t('해지')}
            </button>
          )}
        </div>

        <section className="peek-block">
          <h3>{t('문자')}</h3>
          <p className="line">
            <span className="muted">{t('이번 달 보낸 건수')}</span>
            <strong className={sms.used > sms.included ? 'bad' : ''}>
              {sms.used} / {sms.included}
            </strong>
          </p>
          <p className="line">
            <span className="muted">{t('충전해 둔 건수')}</span>
            <strong>{sms.credits}</strong>
          </p>
          <p className="line">
            <span className="muted">{t('더 보낼 수 있는 건수')}</span>
            <strong className={sms.left === 0 ? 'bad' : ''}>{sms.left}</strong>
          </p>
          <button type="button" className="btn btn-block" onClick={() => act('문자 충전', tenant.shopName, (q) => topUpSms(q, tenant.id, newId(), new Date().toISOString()))}>
            <Plus size={18} aria-hidden="true" /> {t('{n}건 충전 · {price}', { n: p.settings.smsPackSize, price: usd(p.settings.smsPackPrice) })}
          </button>
        </section>

        <section className="peek-block">
          <h3>{t('요금제')}</h3>
          <select aria-label={t('요금제')} value={tenant.planId} onChange={(e) => save('요금제 변경', { planId: e.target.value })}>
            {p.plans.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · {usd(x.price)}
              </option>
            ))}
          </select>
          <p className="line">
            <span className="muted">{t('고객 수')}</span>
            <strong className={overLimit(p, tenant) ? 'bad' : ''}>
              {tenant.pets}
              {plan && plan.petLimit > 0 ? ` / ${plan.petLimit}` : ''}
            </strong>
          </p>
          <p className="line">
            <span className="muted">{t('최근 30일 예약')}</span>
            <strong>{tenant.visits30d}</strong>
          </p>
          <p className="line">
            <span className="muted">{tenant.status === 'trial' ? t('체험 끝나는 날') : t('가입일')}</span>
            <strong>{fmtDate((tenant.status === 'trial' ? tenant.trialEndsAt : tenant.createdAt).slice(0, 10))}</strong>
          </p>
        </section>

        <section className="peek-block">
          <h3>{t('이 가게만 따로 켠 기능')}</h3>
          <Chips
            label={t('이 가게만 따로 켠 기능')}
            multi
            value={tenant.extraFeatures}
            onChange={(extraFeatures: FeatureKey[]) => save('기능 따로 켜기', { extraFeatures })}
            options={FEATURES.filter((f) => !plan?.features.includes(f.key)).map((f) => ({ value: f.key, label: t(f.label) }))}
          />
          <p className="muted">{t('지금 쓸 수 있는 기능 {n}개', { n: tenantFeatures(p, tenant).length })}</p>
        </section>

        <section className="peek-block">
          <h3>{t('결제 기록')}</h3>
          {invoices.length === 0 && <p className="muted">{t('아직 결제 기록이 없어요.')}</p>}
          {invoices.slice(0, 5).map((i) => (
            <p key={i.id} className="line small">
              <span>
                {fmtDate(i.at.slice(0, 10))} · {t({ paid: '결제됨', failed: '실패', refunded: '환불' }[i.status])}
              </span>
              <span>{usd(i.amount)}</span>
            </p>
          ))}
          <button
            type="button"
            className="btn btn-block"
            onClick={() => act('결제 기록 추가', tenant.shopName, (q) => upsert(q, 'invoices', { id: newId(), tenantId: tenant.id, amount: plan?.price ?? 0, status: 'paid', at: now, memo: '' }))}
          >
            <Plus size={18} aria-hidden="true" /> {t('{amount} 결제 기록', { amount: usd(plan?.price ?? 0) })}
          </button>
        </section>

        <section className="peek-block">
          <h3>{t('메모')}</h3>
          <textarea rows={3} aria-label={t('메모')} defaultValue={tenant.note} onBlur={(e) => e.target.value !== tenant.note && save('메모 수정', { note: e.target.value })} />
        </section>

        {!local && (
          <button type="button" className="btn btn-block" onClick={() => toast(t('가게로 들어가 보기는 준비 중이에요'))}>
            {t('이 가게로 들어가 보기')} <Soon />
          </button>
        )}
        {local && (
          <Link className="btn btn-block" to="/">
            {t('이 가게 화면 열기')}
          </Link>
        )}
      </div>
    </aside>
  );
}

function Shops() {
  const p = useLive();
  const { t, fmtDate } = useI18n();
  const label = useStatusLabel();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<TenantStatus[]>([]);
  const [openId, setOpenId] = useState('');
  const [adding, setAdding] = useState<Tenant | null>(null);
  const q = query.trim().toLowerCase();
  const rows = p.tenants.filter((x) => (!filter[0] || x.status === filter[0]) && (!q || [x.shopName, x.ownerName, x.email].some((v) => v.toLowerCase().includes(q))));
  const [shownRows, moreRows] = useMore(rows, 20);
  const open = p.tenants.find((x) => x.id === openId);
  const statuses: TenantStatus[] = ['trial', 'active', 'past_due', 'paused', 'cancelled'];

  const removeShop = (x: Tenant) => {
    const before = getPlatform();
    act('가게 삭제', x.shopName, (s) => ({ ...without(s, 'tenants', x.id), invoices: s.invoices.filter((i) => i.tenantId !== x.id), tickets: s.tickets.filter((k) => k.tenantId !== x.id) }));
    if (openId === x.id) setOpenId('');
    toast(t('{name} 가게를 지웠어요', { name: x.shopName }), () => setPlatform(before));
  };

  return (
    <div className={open ? 'admin-split has-panel' : 'admin-split'}>
      <Page
        title={t('가게')}
        sub={t('{n}곳', { n: p.tenants.length })}
        actions={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              const now = new Date().toISOString();
              setAdding({ ...emptyPlatform().tenants[0], id: newId(), planId: p.plans[0]?.id ?? '', createdAt: now, trialEndsAt: addDaysIso(now, p.settings.trialDays), lastSeenAt: now });
            }}
          >
            <Plus size={18} aria-hidden="true" /> {t('가게 추가')}
          </button>
        }
      >
        <div className="search-wrap">
          <Search className="search-icon" size={20} aria-hidden="true" />
          <input className="search" type="search" placeholder={t('가게, 원장, 이메일')} aria-label={t('가게, 원장, 이메일')} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <Chips label={t('상태')} value={filter} onChange={setFilter} options={statuses.map((s) => ({ value: s, label: label(s), hint: String(p.tenants.filter((x) => x.status === s).length) }))} />

        {rows.length === 0 && <Empty title={t('찾는 가게가 없어요')} />}
        {rows.length > 0 && (
          <div className="card data-table">
            <div className="dt-row dt-head">
              <span className="dt-name">{t('가게')}</span>
              <span className="dt-col">{t('요금제')}</span>
              <span className="dt-col">{t('상태')}</span>
              <span className="dt-col num">{t('고객 수')}</span>
              <span className="dt-col num">{t('30일 예약')}</span>
              <span className="dt-col">{t('마지막 접속')}</span>
              <span className="dt-actions" />
            </div>
            <ul>
              {shownRows.map((x) => (
                <li key={x.id} className={`dt-row${openId === x.id ? ' picked' : ''}`}>
                  <button type="button" className="dt-name row-link link-row" onClick={() => setOpenId(x.id)}>
                    <strong>
                      {x.shopName || t('이름 없는 가게')}
                      {x.id === LOCAL_TENANT && <span className="tag tag-warn">{t('이 기기')}</span>}
                    </strong>
                    <span className="muted clamp">{[x.ownerName, x.country].filter(Boolean).join(' · ')}</span>
                  </button>
                  <span className="dt-col">
                    {planOf(p, x)?.name} <span className="muted">{usd(planOf(p, x)?.price ?? 0)}</span>
                  </span>
                  <span className="dt-col">
                    <span className={`pill ${STATUS_PILL[x.status]}`}>{label(x.status)}</span>
                  </span>
                  <span className={`dt-col num${overLimit(p, x) ? ' bad' : ''}`}>{x.pets}</span>
                  <span className="dt-col num">{x.visits30d}</span>
                  <span className="dt-col muted">{fmtDate(x.lastSeenAt.slice(0, 10))}</span>
                  <span className="dt-actions">
                    {isPaying(x) && (
                      <button type="button" className="icon-btn" title={t('정지')} aria-label={`${x.shopName} ${t('정지')}`} onClick={() => act('정지', x.shopName, (s) => upsert(s, 'tenants', { ...x, status: 'paused' }))}>
                        <Pause size={18} aria-hidden="true" />
                      </button>
                    )}
                    {x.status === 'paused' && (
                      <button type="button" className="icon-btn" title={t('다시 열기')} aria-label={`${x.shopName} ${t('다시 열기')}`} onClick={() => act('다시 열기', x.shopName, (s) => upsert(s, 'tenants', { ...x, status: 'active' }))}>
                        <Play size={18} aria-hidden="true" />
                      </button>
                    )}
                    {x.id !== LOCAL_TENANT && (
                      <button type="button" className="icon-btn danger" title={t('삭제')} aria-label={`${x.shopName} ${t('삭제')}`} onClick={() => removeShop(x)}>
                        <Trash2 size={18} aria-hidden="true" />
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {moreRows}
          </div>
        )}
      </Page>

      {open && <ShopPanel tenant={open} onClose={() => setOpenId('')} />}
      {adding && (
        <EditDialog
          title={t('가게 추가')}
          initial={adding}
          fields={[
            { key: 'shopName', label: t('가게 이름') },
            { key: 'ownerName', label: t('원장 이름'), half: true },
            { key: 'country', label: t('나라'), half: true },
            { key: 'email', label: t('이메일') },
            { key: 'planId', label: t('요금제'), type: 'select', options: p.plans.map((x) => ({ value: x.id, label: x.name })) },
          ]}
          onSave={(v) => act('가게 추가', v.shopName, (s) => upsert(s, 'tenants', v))}
          onClose={() => setAdding(null)}
        />
      )}
    </div>
  );
}

/* ───────── 요금제 ───────── */

function Plans() {
  const p = useLive();
  const { t } = useI18n();
  const [editing, setEditing] = useState<Plan | null>(null);

  return (
    <Page
      title={t('요금제')}
      actions={
        <button type="button" className="btn btn-primary" onClick={() => setEditing({ id: newId(), name: '', price: 0, petLimit: 0, smsIncluded: 0, whiteLabel: false, features: [], active: true })}>
          <Plus size={18} aria-hidden="true" /> {t('요금제 추가')}
        </button>
      }
    >
      <div className="plan-grid">
        {p.plans.map((plan) => {
          const shops = p.tenants.filter((x) => x.planId === plan.id);
          return (
            <Card
              key={plan.id}
              title={plan.name}
              action={
                <button type="button" className="link" onClick={() => setEditing(plan)}>
                  {t('수정')}
                </button>
              }
            >
              <p className="plan-price">
                {usd(plan.price)}
                <span className="muted"> / {t('월')}</span>
              </p>
              <p className="muted">
                {plan.petLimit > 0 ? t('고객 {n}마리까지', { n: plan.petLimit }) : t('고객 수 제한 없음')} · {t('{n}곳', { n: shops.length })}
              </p>
              <p className="plan-sms">
                <MessageSquare size={16} aria-hidden="true" /> {t('문자 한 달 {n}건 포함', { n: plan.smsIncluded })}
              </p>
              {plan.whiteLabel && <p className="muted">{t('예약 페이지에서 서비스 이름 숨기기')}</p>}
              <ul className="plan-features">
                {FEATURES.filter((f) => plan.features.includes(f.key)).map((f) => (
                  <li key={f.key} className="on">
                    {t(f.label)}
                  </li>
                ))}
              </ul>
              {FEATURES.some((f) => !plan.features.includes(f.key)) && (
                <details className="more inline plan-off">
                  <summary>{t('빠진 기능 {n}개', { n: FEATURES.filter((f) => !plan.features.includes(f.key)).length })}</summary>
                  <ul className="plan-features">
                    {FEATURES.filter((f) => !plan.features.includes(f.key)).map((f) => (
                      <li key={f.key}>{t(f.label)}</li>
                    ))}
                  </ul>
                </details>
              )}
            </Card>
          );
        })}
      </div>

      <Card title={t('문자 충전')}>
        <Fields
          value={p.settings}
          onChange={savePlatformSettings}
          fields={[
            { key: 'smsPackSize', label: t('한 묶음 건수'), type: 'number', half: true },
            { key: 'smsPackPrice', label: t('한 묶음 값(달러)'), type: 'number', half: true },
          ]}
        />
      </Card>

      {editing && (
        <EditDialog
          title={t('요금제')}
          initial={editing}
          fields={[
            { key: 'name', label: t('이름') },
            { key: 'price', label: t('한 달 요금(달러)'), type: 'number', half: true },
            { key: 'petLimit', label: t('고객 수 한도 (0은 제한 없음)'), type: 'number', half: true },
            { key: 'smsIncluded', label: t('기본 문자 건수 (한 달)'), type: 'number', half: true },
            { key: 'whiteLabel', label: t('예약 페이지에서 서비스 이름 숨기기 허용'), type: 'checkbox' },
          ]}
          extra={(value, set) => (
            <>
              <span className="field-label">{t('쓸 수 있는 기능')}</span>
              <Chips label={t('쓸 수 있는 기능')} multi value={value.features} onChange={(features: FeatureKey[]) => set({ ...value, features })} options={FEATURES.map((f) => ({ value: f.key, label: t(f.label) }))} />
            </>
          )}
          onSave={(v) => act('요금제 저장', v.name, (s) => upsert(s, 'plans', v))}
          onDelete={p.plans.some((x) => x.id === editing.id) && !p.tenants.some((x) => x.planId === editing.id) ? () => act('요금제 삭제', editing.name, (s) => without(s, 'plans', editing.id)) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </Page>
  );
}

/* ───────── 구독 결제 ───────── */

function Billing() {
  const p = useLive();
  const { t, fmtDate } = useI18n();
  const o = overview(p, new Date().toISOString());
  const invoices = [...p.invoices].sort((a, b) => b.at.localeCompare(a.at));
  const [shownInvoices, moreInvoices] = useMore(invoices, 20);
  const shop = (id: string) => p.tenants.find((x) => x.id === id)?.shopName ?? '';
  const mark = (i: Invoice, status: Invoice['status'], action: string) => act(action, shop(i.tenantId), (s) => upsert(s, 'invoices', { ...i, status }));

  return (
    <Page title={t('구독 결제')}>
      <div className="stats">
        <Stat label={t('월 반복 매출')} value={usd(o.mrr)} />
        <Stat label={t('최근 30일 수금')} value={usd(o.collected30d)} />
        <Stat label={t('결제 실패')} value={o.failed30d} tone={o.failed30d > 0 ? 'bad' : 'good'} />
        <Stat label={t('미납')} value={o.pastDue} tone={o.pastDue > 0 ? 'bad' : 'good'} />
      </div>
      {invoices.length === 0 && <Empty title={t('아직 결제 기록이 없어요')} />}
      {invoices.length > 0 && (
        <div className="card data-table">
          <ul>
            {shownInvoices.map((i) => (
              <li key={i.id} className="dt-row">
                <span className="dt-name clamp">
                  <strong>{shop(i.tenantId)}</strong>
                  {i.memo && <span className="muted"> · {i.memo}</span>}
                </span>
                <span className="dt-col muted">{fmtDate(i.at.slice(0, 10))}</span>
                <span className="dt-col">
                  <span className={`pill ${i.status === 'paid' ? 'pill-done' : i.status === 'failed' ? 'pill-noshow' : ''}`}>{t({ paid: '결제됨', failed: '실패', refunded: '환불' }[i.status])}</span>
                </span>
                <strong className="row-meta">{usd(i.amount)}</strong>
                <span className="dt-actions wide">
                  {i.status === 'failed' && (
                    <button type="button" className="btn btn-small" onClick={() => mark(i, 'paid', '결제됨으로 표시')}>
                      {t('결제됨으로')}
                    </button>
                  )}
                  {i.status === 'paid' && (
                    <button type="button" className="btn btn-small" onClick={() => mark(i, 'refunded', '환불로 표시')}>
                      {t('환불로')}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {moreInvoices}
        </div>
      )}
    </Page>
  );
}

/* ───────── 문의 ───────── */

function Support() {
  const p = useLive();
  const { t, fmtDate } = useI18n();
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const list = p.tickets.filter((x) => (tab === 'open' ? x.status === 'open' : x.status !== 'open')).sort((a, b) => b.at.localeCompare(a.at));
  const shop = (id: string) => p.tenants.find((x) => x.id === id)?.shopName || t('이름 없는 가게');

  return (
    <Page title={t('문의')}>
      <Tabs
        label={t('문의')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'open', label: t('답할 문의'), count: p.tickets.filter((x) => x.status === 'open').length },
          { value: 'done', label: t('끝난 문의') },
        ]}
      />
      {list.length === 0 && <Empty title={tab === 'open' ? t('기다리는 문의가 없어요.') : t('끝난 문의가 없어요')} />}
      {list.map((x) => (
        <Card key={x.id} title={x.subject} action={<span className="muted">{shop(x.tenantId)} · {fmtDate(x.at.slice(0, 10))}</span>}>
          <LongText text={x.body} />
          {x.reply && (
            <div className="last-note">
              <span className="eyebrow">{t('내 답')}</span>
              <LongText text={x.reply} />
            </div>
          )}
          {x.status === 'open' && (
            <>
              <Field label={t('답하기')}>
                <textarea rows={3} value={drafts[x.id] ?? ''} onChange={(e) => setDrafts({ ...drafts, [x.id]: e.target.value })} />
              </Field>
              <div className="btn-row tight">
                <button type="button" className="btn btn-primary" disabled={!(drafts[x.id] ?? '').trim()} onClick={() => act('문의 답변', x.subject, (s) => upsert(s, 'tickets', { ...x, reply: drafts[x.id].trim(), status: 'answered' }))}>
                  {t('답 보내기')}
                </button>
                <button type="button" className="btn" onClick={() => act('문의 닫기', x.subject, (s) => upsert(s, 'tickets', { ...x, status: 'closed' }))}>
                  {t('답 없이 닫기')}
                </button>
              </div>
            </>
          )}
        </Card>
      ))}
    </Page>
  );
}

/* ───────── 공지 ───────── */

function Announcements() {
  const p = useLive();
  const { t, fmtDate } = useI18n();
  const [editing, setEditing] = useState<Announcement | null>(null);
  const list = [...p.announcements].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <Page
      title={t('공지')}
      actions={
        <button type="button" className="btn btn-primary" onClick={() => setEditing({ id: newId(), title: '', body: '', at: new Date().toISOString(), active: true })}>
          <Plus size={18} aria-hidden="true" /> {t('공지 쓰기')}
        </button>
      }
    >
      {list.length === 0 && <Empty title={t('아직 공지가 없어요')} />}
      {list.map((a) => (
        <Card
          key={a.id}
          title={a.title}
          action={
            <span className="btn-row tight">
              <label className="check">
                <input type="checkbox" checked={a.active} onChange={(e) => act(e.target.checked ? '공지 켜기' : '공지 끄기', a.title, (s) => upsert(s, 'announcements', { ...a, active: e.target.checked }))} />
                {t('보이기')}
              </label>
              <button type="button" className="link" onClick={() => setEditing(a)}>
                {t('수정')}
              </button>
            </span>
          }
        >
          <LongText text={a.body} lines={3} />
          <p className="field-hint">{fmtDate(a.at.slice(0, 10))}</p>
        </Card>
      ))}
      {editing && (
        <EditDialog
          title={t('공지')}
          initial={editing}
          fields={[
            { key: 'title', label: t('제목') },
            { key: 'body', label: t('내용'), type: 'textarea' },
            { key: 'active', label: t('가게 화면에 보이기'), type: 'checkbox' },
          ]}
          onSave={(v) => act('공지 저장', v.title, (s) => upsert(s, 'announcements', v))}
          onDelete={p.announcements.some((x) => x.id === editing.id) ? () => act('공지 삭제', editing.title, (s) => without(s, 'announcements', editing.id)) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </Page>
  );
}

/* ───────── 활동 기록, 설정 ───────── */

function Audit() {
  const p = usePlatform();
  const { t, fmtDateTime } = useI18n();
  const [shown, more] = useMore(p.audit, 30);
  return (
    <Page title={t('활동 기록')}>
      {p.audit.length === 0 && <Empty title={t('아직 기록이 없어요')} />}
      {p.audit.length > 0 && (
        <Card>
          <div className="table">
            {shown.map((a) => (
              <div key={a.id} className="tr">
                <span className="muted nowrap">{fmtDateTime(a.at)}</span>
                <strong>{t(a.action)}</strong>
                <span className="grow clamp">{a.target}</span>
              </div>
            ))}
          </div>
          {more}
        </Card>
      )}
    </Page>
  );
}

function AdminSettings() {
  const p = usePlatform();
  const { t, lang } = useI18n();
  return (
    <Page title={t('관리자 설정')}>
      <div className="grid-2">
        <Card title={t('서비스')}>
          <Fields
            value={p.settings}
            onChange={savePlatformSettings}
            fields={[
              { key: 'serviceName', label: t('서비스 이름') },
              { key: 'trialDays', label: t('무료 체험 기간(일)'), type: 'number', half: true },
              { key: 'supportEmail', label: t('문의 받을 이메일'), half: true },
              { key: 'operator', label: t('운영자(상호)') },
            ]}
          />
        </Card>
        <Card title={t('자료')}>
          <p className="notice">{t('자료는 이 기기에만 저장돼요.')}</p>
          <div className="btn-row">
            <button type="button" className="btn" onClick={() => (setPlatform(demoPlatform(getPlatform(), lang === 'ko')), toast(t('시연용 가게를 넣었어요.')))}>
              {t('시연용 가게 넣기')}
            </button>
            <button type="button" className="btn btn-danger" onClick={() => confirm(t('관리자 자료를 모두 지울까요? 가게 화면의 자료는 그대로 남아요.')) && setPlatform(emptyPlatform())}>
              {t('관리자 자료 지우기')}
            </button>
          </div>
        </Card>
      </div>
    </Page>
  );
}

/* ───────── 틀 ───────── */

function AdminShell() {
  const p = usePlatform();
  const { t } = useI18n();
  const open = p.tickets.filter((x) => x.status === 'open').length;
  return (
    <div className="shell admin">
      <aside className="sidebar">
        <Link to="/admin" className="brand">
          <span className="brand-mark admin-mark">
            <ShieldCheck size={20} aria-hidden="true" />
          </span>
          <span className="brand-name">{t('통합 관리자')}</span>
        </Link>
        <nav className="grow">
          {NAV.map((n) => (
            <NavLink key={n.path} to={n.path} end={n.path === '/admin'} className="nav-link">
              <span className="nav-icon">
                <n.icon size={20} aria-hidden="true" />
              </span>
              <span className="nav-label">{t(n.label)}</span>
              {n.path === '/admin/support' && open > 0 && <span className="count">{open}</span>}
            </NavLink>
          ))}
        </nav>
        <Link to="/" className="nav-link">
          <span className="nav-icon">
            <ArrowLeft size={20} aria-hidden="true" />
          </span>
          <span className="nav-label">{t('가게 화면으로')}</span>
        </Link>
      </aside>
      <main className="main">
        <nav className="admin-tabs" aria-label={t('통합 관리자')}>
          {NAV.map((n) => (
            <NavLink key={n.path} to={n.path} end={n.path === '/admin'} className="chip-btn">
              {t(n.label)}
            </NavLink>
          ))}
          <Link to="/" className="chip-btn">
            {t('가게 화면으로')}
          </Link>
        </nav>
        <Outlet />
      </main>
    </div>
  );
}

export function AdminRoutes() {
  return (
    <Routes>
      <Route element={<AdminShell />}>
        <Route index element={<AdminHome />} />
        <Route path="shops" element={<Shops />} />
        <Route path="plans" element={<Plans />} />
        <Route path="billing" element={<Billing />} />
        <Route path="support" element={<Support />} />
        <Route path="announcements" element={<Announcements />} />
        <Route path="audit" element={<Audit />} />
        <Route path="integrations" element={<Integrations />} />
        <Route path="settings" element={<AdminSettings />} />
      </Route>
    </Routes>
  );
}
