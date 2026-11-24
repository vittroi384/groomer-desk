import { Send } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { nowKey, todayKey } from '../data/calendar';
import { birthdaysSoon, loyalty, rebookDue, vaccineAlerts } from '../data/logic';
import { useDb } from '../data/store';
import { useI18n } from '../i18n';
import type { Pet, TemplateKey } from '../types';
import { Avatar, Card, Empty, Page, Tabs } from '../ui/kit';
import { SendDialog } from './Messages';

type Tab = 'rebook' | 'vaccine' | 'birthday' | 'loyalty' | 'source';
type Target = { pet: Pet; key: TemplateKey; refId: string; detail: string };

/** 다시 오게 만드는 일: 재방문 시기, 백신 만료, 생일, 적립, 유입 경로 */
export function Marketing() {
  const db = useDb();
  const { t, fmtDate } = useI18n();
  const [tab, setTab] = useState<Tab>('rebook');
  const [target, setTarget] = useState<Target | null>(null);
  const now = nowKey();
  const today = todayKey();

  const rebook = rebookDue(db, now);
  const vaccines = vaccineAlerts(db, today);
  const birthdays = birthdaysSoon(db, today, 30);
  const stamps = db.pets
    .map((pet) => ({ pet, ...loyalty(db, pet.id, now) }))
    .filter((x) => x.stamps + x.rewards > 0)
    .sort((a, b) => b.rewards * b.every + b.stamps - (a.rewards * a.every + a.stamps));
  const sources = [...db.families.reduce((m, f) => m.set(f.referral || t('모름'), (m.get(f.referral || t('모름')) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);

  const row = (pet: Pet, sub: string, tg?: Target) => (
    <li key={`${pet.id}${sub}`}>
      <div className="row">
        <Avatar url={pet.photoUrl} name={pet.name} />
        <Link className="row-body" to={`/pets/${pet.id}`}>
          <strong>{pet.name}</strong>
          <span className="muted clamp">{sub}</span>
        </Link>
        {tg && (
          <button type="button" className="btn btn-primary btn-small" onClick={() => setTarget(tg)}>
            <Send size={16} aria-hidden="true" /> {t('보내기')}
          </button>
        )}
      </div>
    </li>
  );

  return (
    <Page title={t('재방문·적립')}>
      <Tabs
        label={t('재방문·적립')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'rebook', label: t('재방문 시기'), count: rebook.length },
          { value: 'vaccine', label: t('백신'), count: vaccines.length },
          { value: 'birthday', label: t('생일'), count: birthdays.length },
          { value: 'loyalty', label: t('적립') },
          { value: 'source', label: t('유입 경로') },
        ]}
      />

      {tab === 'rebook' && (
        <>
          {rebook.length === 0 && <Empty title={t('다시 올 때가 된 손님이 없어요')} />}
          <ul className="list">{rebook.map((r) => row(r.pet, t('마지막 미용 {date} · {n}주 지남', { date: fmtDate(r.lastAt), n: r.weeks }), { pet: r.pet, key: 'rebook', refId: `${r.pet.id}:${r.lastAt}`, detail: '' }))}</ul>
        </>
      )}

      {tab === 'vaccine' && (
        <>
          {vaccines.length === 0 && <Empty title={t('30일 안에 만료되는 백신이 없어요')} />}
          <ul className="list">
            {vaccines.map((a) => row(a.pet, `${a.name} · ${a.daysLeft < 0 ? t('만료됨') : t('{n}일 남음', { n: a.daysLeft })}`, { pet: a.pet, key: 'vaccine', refId: `${a.pet.id}:${a.name}:${a.expires}`, detail: a.name }))}
          </ul>
        </>
      )}

      {tab === 'birthday' && (
        <>
          {birthdays.length === 0 && <Empty title={t('30일 안에 생일인 아이가 없어요')} />}
          <ul className="list">{birthdays.map((b) => row(b.pet, b.inDays === 0 ? t('오늘 생일') : t('{n}일 뒤 생일', { n: b.inDays }), { pet: b.pet, key: 'birthday', refId: `${b.pet.id}:${today.slice(0, 4)}`, detail: '' }))}</ul>
        </>
      )}

      {tab === 'loyalty' && (
        <>
          {stamps.length === 0 && <Empty title={t('아직 적립이 없어요')} />}
          <ul className="list">{stamps.map((s) => row(s.pet, `${t('적립 {a}/{b}', { a: s.stamps, b: s.every })} · ${t('지금까지 보상 {n}번', { n: s.rewards })}`))}</ul>
        </>
      )}

      {tab === 'source' && (
        <Card title={t('어떻게 알고 왔나요')}>
          <div className="table">
            {sources.map(([name, n]) => (
              <div key={name} className="tr">
                <span className="grow">{name}</span>
                <strong>{t('{n}가족', { n })}</strong>
              </div>
            ))}
          </div>
        </Card>
      )}

      {target && <SendDialog pet={target.pet} templateKey={target.key} refId={target.refId} detail={target.detail} onClose={() => setTarget(null)} />}
    </Page>
  );
}
