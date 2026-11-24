import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { addDays, nowKey, todayKey, visitsOnDay, visitState } from '../data/calendar';
import { boardCount } from '../data/logic';
import { useDb } from '../data/store';
import { useI18n } from '../i18n';
import { Card, Empty, Page, Stat, VisitRow } from '../ui/kit';
import { CheckButton } from './Dashboard';

/** 호텔: 지금 머무는 아이, 오늘 들어오고 나가는 아이, 앞으로 2주 객실 현황 */
export function Boarding() {
  const db = useDb();
  const { t, fmtDate } = useI18n();
  const today = todayKey();
  const now = nowKey();
  const cap = db.settings.boardCapacity;
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const weekdays = t('일,월,화,수,목,금,토').split(',');
  const pet = (id: string) => db.pets.find((p) => p.id === id);

  const stays = db.visits.filter((v) => v.kind === 'board' && v.status === 'planned');
  const here = stays.filter((v) => visitState(v, now) === 'active').sort((a, b) => (a.endAt || '').localeCompare(b.endAt || ''));
  const arriving = stays.filter((v) => v.startAt.slice(0, 10) === today && !v.checkedInAt);
  const leaving = stays.filter((v) => (v.endAt || '').slice(0, 10) === today && !v.checkedOutAt);
  const upcoming = stays.filter((v) => v.startAt.slice(0, 10) > today).sort((a, b) => a.startAt.localeCompare(b.startAt));

  return (
    <Page
      title={t('호텔')}
      actions={
        <Link className="btn btn-primary desktop-only" to="/visits/new?kind=board">
          <Plus size={18} aria-hidden="true" /> {t('호텔 예약')}
        </Link>
      }
    >
      <div className="stats">
        <Stat label={t('지금 머무는 아이')} value={`${boardCount(db, today)} / ${cap}`} tone={boardCount(db, today) >= cap ? 'warn' : ''} />
        <Stat label={t('오늘 입실')} value={arriving.length} />
        <Stat label={t('오늘 퇴실')} value={leaving.length} />
        <Stat label={t('다가오는 예약')} value={upcoming.length} />
      </div>

      <Card title={t('앞으로 2주 객실 현황')}>
        <div className="occupancy">
          {days.map((d) => {
            const n = boardCount(db, d);
            return (
              <div key={d} className={`occ${n >= cap ? ' full' : n > 0 ? ' some' : ''}${d === today ? ' today' : ''}`} title={`${fmtDate(d)} · ${n}/${cap}`}>
                <span className="occ-wd">{weekdays[new Date(`${d}T00:00`).getDay()]}</span>
                <strong>{Number(d.slice(8))}</strong>
                <span className="occ-n">
                  {n}/{cap}
                </span>
                <span className="occ-names">
                  {visitsOnDay(db.visits, d)
                    .filter((v) => v.kind === 'board')
                    .map((v) => pet(v.petId)?.name)
                    .join(', ')}
                </span>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid-2">
        <Card title={t('지금 머무는 아이')}>
          {here.length === 0 && <Empty title={t('지금 맡은 아이가 없어요')} />}
          <ul className="list">
            {here.map((v) => (
              <li key={v.id}>
                <VisitRow visit={v} title={pet(v.petId)?.name ?? ''} sub={[v.endAt && t('{date}까지', { date: fmtDate(v.endAt) }), v.room, pet(v.petId)?.feeding].filter(Boolean).join(' · ')} right={<CheckButton visit={v} />} />
              </li>
            ))}
          </ul>
        </Card>
        <Card title={t('다가오는 예약')}>
          {arriving.length + upcoming.length === 0 && <Empty title={t('잡힌 호텔 예약이 없어요')} />}
          <ul className="list">
            {[...arriving, ...upcoming].map((v) => (
              <li key={v.id}>
                <VisitRow visit={v} title={pet(v.petId)?.name ?? ''} right={<CheckButton visit={v} />} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </Page>
  );
}
