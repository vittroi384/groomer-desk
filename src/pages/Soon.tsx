import { LegalLinks } from './Legal';
import { Cloud, CreditCard, Laptop, Mail, PawPrint, Smartphone, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useService } from '../services/registry';
import { saveSettings, useDb } from '../data/store';
import { useI18n } from '../i18n';
import type { TemplateKey } from '../types';
import { toast } from '../ui/feedback';
import { Card, Chips, Field, Tabs } from '../ui/kit';
import { useTemplateName } from './Messages';

/*
 * 서버를 붙여야 실제로 동작하는 기능들의 화면.
 * 설정값은 지금도 저장되지만 실제 발송·결제·동기화는 일어나지 않는다. 그런 곳에는 "준비 중" 표시를 붙인다.
 */

export function Soon() {
  const { t } = useI18n();
  return <span className="pill pill-soon">{t('준비 중')}</span>;
}

const notYet = (text: string) => toast(text);

/* ───────── 로그인·가입 ───────── */

export function LoginPage() {
  const { t } = useI18n();
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in');
  const auth = useService('auth');
  const nav = useNavigate();
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!auth) {
      notYet(t('로그인은 준비 중이에요'));
      return;
    }
    const f = new FormData(e.currentTarget);
    const [email, password, shop] = ['email', 'password', 'shop'].map((k) => String(f.get(k) ?? ''));
    const res = mode === 'in' ? await auth.signIn(email, password) : mode === 'up' ? await auth.signUp(email, password, shop) : await auth.resetPassword(email);
    if (res.status === 'failed') notYet(res.reason);
    else if (mode === 'reset') notYet(t('재설정 메일을 보냈어요'));
    else nav('/');
  };
  return (
    <div className="auth">
      <form className="card auth-card" onSubmit={submit}>
        <Link to="/" className="brand">
          <span className="brand-mark">
            <PawPrint size={20} aria-hidden="true" />
          </span>
          <h1 className="brand-name">Groomer Desk</h1>
        </Link>
        <Tabs
          label={t('계정')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'in', label: t('로그인') },
            { value: 'up', label: t('가입') },
            { value: 'reset', label: t('비밀번호 찾기') },
          ]}
        />
        {mode === 'up' && (
          <Field label={t('가게 이름')}>
            <input name="shop" autoComplete="organization" required />
          </Field>
        )}
        <Field label={t('이메일')}>
          <input name="email" type="email" autoComplete="email" required />
        </Field>
        {mode !== 'reset' && (
          <Field label={t('비밀번호')}>
            <input name="password" type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} minLength={8} required />
          </Field>
        )}
        <button className="btn btn-primary btn-big">{mode === 'in' ? t('로그인') : mode === 'up' ? t('14일 무료로 시작') : t('재설정 메일 받기')}</button>
        {!auth && (
          <p className="center">
            <Soon />
          </p>
        )}
        <LegalLinks />
      </form>
    </div>
  );
}

/* ───────── 설정: 계정, 클라우드 보관 ───────── */

export function AccountCard() {
  const { t } = useI18n();
  const auth = useService('auth');
  const [, redraw] = useState(0);
  const session = auth?.session() ?? null;
  return (
    <Card title={t('계정')} action={auth ? undefined : <Soon />}>
      {auth && session ? (
        <p className="line">
          <span>{session.email}</span>
          <button type="button" className="btn btn-small" onClick={() => void auth.signOut().then(() => redraw((n) => n + 1))}>
            {t('로그아웃')}
          </button>
        </p>
      ) : (
        <p className="line">
          <span className="muted">{t('로그인하지 않았어요')}</span>
          <Link className="btn btn-small" to="/login">
            {t('로그인')}
          </Link>
        </p>
      )}
    </Card>
  );
}

export function CloudCard() {
  const db = useDb();
  const { t } = useI18n();
  return (
    <Card
      title={
        <>
          <Cloud size={18} aria-hidden="true" /> {t('클라우드 보관')}
        </>
      }
      action={<Soon />}
    >
      <p className="line">
        <span className="muted">{t('마지막으로 올린 때')}</span>
        <strong>—</strong>
      </p>
      <label className="check">
        <input type="checkbox" checked={db.settings.cloudAuto} onChange={(e) => saveSettings({ cloudAuto: e.target.checked })} />
        {t('바뀔 때마다 자동으로 올리기')}
      </label>
      <p className="eyebrow">{t('연결된 기기')}</p>
      <ul className="device-list">
        <li>
          {window.innerWidth < 900 ? <Smartphone size={18} aria-hidden="true" /> : <Laptop size={18} aria-hidden="true" />}
          <span className="grow">{t('이 기기')}</span>
          <span className="pill pill-done">{t('지금 사용 중')}</span>
        </li>
      </ul>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => notYet(t('클라우드 보관은 준비 중이에요'))}>
          {t('지금 올리기')}
        </button>
        <button type="button" className="btn" onClick={() => notYet(t('클라우드 보관은 준비 중이에요'))}>
          {t('다른 기기에서 가져오기')}
        </button>
      </div>
    </Card>
  );
}

/* ───────── 메시지: 자동 발송 ───────── */

const AUTO: { key: TemplateKey; when: string[] }[] = [
  { key: 'confirm', when: ['예약하자마자'] },
  { key: 'remind', when: ['하루 전 오후 6시', '하루 전 오전 10시', '2시간 전'] },
  { key: 'ready', when: ['완료 처리하자마자'] },
  { key: 'review', when: ['완료 2시간 뒤', '다음 날 오전 10시'] },
  { key: 'rebook', when: ['재방문 시기가 되면'] },
  { key: 'vaccine', when: ['만료 30일 전', '만료 7일 전'] },
  { key: 'birthday', when: ['생일 오전 10시'] },
];

export function AutoSendTab() {
  const db = useDb();
  const { t } = useI18n();
  const name = useTemplateName();
  const auto = db.settings.autoSend;
  const set = (key: TemplateKey, patch: { on?: boolean; when?: string }) => saveSettings({ autoSend: { ...auto, [key]: { on: false, when: AUTO.find((a) => a.key === key)!.when[0], ...auto[key], ...patch } } });

  return (
    <Card title={t('자동 발송')} action={<Soon />}>
      <p className="line">
        <span className="muted">{t('남은 문자')}</span>
        <strong>—</strong>
      </p>
      <ul className="plain-list">
        {AUTO.map((a) => {
          const cur = auto[a.key] ?? { on: false, when: a.when[0] };
          return (
            <li key={a.key}>
              <label className="check grow">
                <input type="checkbox" checked={cur.on} onChange={(e) => set(a.key, { on: e.target.checked })} />
                {name(a.key)}
              </label>
              <select className="when" aria-label={`${name(a.key)} ${t('보내는 때')}`} value={cur.when} onChange={(e) => set(a.key, { when: e.target.value })} disabled={a.when.length === 1}>
                {a.when.map((w) => (
                  <option key={w} value={w}>
                    {t(w)}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/* ───────── 매출·결제: 결제 연동, 예약금 ───────── */

export function PayConnectTab() {
  const db = useDb();
  const { t } = useI18n();
  const s = db.settings;
  const cardPay = useService('cardPay');
  return (
    <div className="grid-2">
      <Card
        title={
          <>
            <CreditCard size={18} aria-hidden="true" /> {t('카드 결제 연결')}
          </>
        }
        action={cardPay ? undefined : <Soon />}
      >
        <p className="line">
          <span className="muted">{t('연결 상태')}</span>
          <strong>{cardPay ? cardPay.name : t('연결 안 됨')}</strong>
        </p>
        {!cardPay && (
          <button type="button" className="btn btn-primary btn-block" onClick={() => notYet(t('카드 결제 연결은 준비 중이에요'))}>
            {t('결제 서비스 연결하기')}
          </button>
        )}
        <label className="check">
          <input type="checkbox" checked={s.payLink} onChange={(e) => saveSettings({ payLink: e.target.checked })} />
          {t('가족 링크에서 바로 결제받기')}
        </label>
      </Card>

      <Card title={t('예약금·노쇼')} action={<Soon />}>
        <span className="field-label">{t('예약할 때 받을 예약금')}</span>
        <Chips
          label={t('예약할 때 받을 예약금')}
          value={[s.depositMode]}
          onChange={(v) => v[0] && saveSettings({ depositMode: v[0] })}
          options={[
            { value: 'none', label: t('받지 않음') },
            { value: 'fixed', label: t('정액') },
            { value: 'percent', label: t('금액의 %') },
          ]}
        />
        {s.depositMode !== 'none' && (
          <Field label={s.depositMode === 'fixed' ? t('예약금 금액') : t('예약금 비율(%)')}>
            <input type="number" inputMode="decimal" min="0" value={s.depositValue || ''} onChange={(e) => saveSettings({ depositValue: Number(e.target.value) || 0 })} />
          </Field>
        )}
        <label className="check">
          <input type="checkbox" checked={s.noShowCharge} onChange={(e) => saveSettings({ noShowCharge: e.target.checked })} />
          {t('노쇼면 저장된 카드로 노쇼 요금 청구')}
        </label>
      </Card>
    </div>
  );
}

/* ───────── 직원: 초대, 권한 ───────── */

const AREAS = ['일정', '고객', '호텔', '메시지', '매출·결제', '보고서', '설정'];

export function StaffAccess() {
  const db = useDb();
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const perms = db.settings.permissions;
  const toggle = (role: 'groomer' | 'helper', area: string) => {
    const cur = perms[role];
    saveSettings({ permissions: { ...perms, [role]: cur.includes(area) ? cur.filter((x) => x !== area) : [...cur, area] } });
  };

  return (
    <div className="grid-2">
      <Card
        title={
          <>
            <UserPlus size={18} aria-hidden="true" /> {t('직원 초대')}
          </>
        }
        action={<Soon />}
      >
        <div className="inline-add">
          <input type="email" placeholder={t('이메일')} aria-label={t('초대할 이메일')} value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="button" className="btn" onClick={() => notYet(t('직원 초대는 준비 중이에요'))}>
            <Mail size={18} aria-hidden="true" /> {t('초대')}
          </button>
        </div>
      </Card>

      <Card title={t('역할별로 볼 수 있는 화면')} action={<Soon />}>
        <div className="perm-table" role="table">
          <div className="perm-row perm-head" role="row">
            <span role="columnheader">{t('화면 이름')}</span>
            <span role="columnheader">{t('미용사')}</span>
            <span role="columnheader">{t('보조')}</span>
          </div>
          {AREAS.map((area) => (
            <div key={area} className="perm-row" role="row">
              <span role="cell">{t(area)}</span>
              {(['groomer', 'helper'] as const).map((role) => (
                <label key={role} className="perm-cell" role="cell">
                  <input type="checkbox" aria-label={`${t(area)} ${role === 'groomer' ? t('미용사') : t('보조')}`} checked={perms[role].includes(area)} onChange={() => toggle(role, area)} />
                </label>
              ))}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
