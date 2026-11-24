import { Cake, Check, ChevronRight, Inbox, Megaphone, MessageCircle, Package, Phone, Plus, Syringe, TriangleAlert, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { addDays, dayKey, nowKey, todayKey, visitsOnDay, visitState } from '../data/calendar';
import { activityFeed, birthdaysSoon, boardCount, dueMessages, lowStock, report, vaccineAlerts } from '../data/logic';
import { usePlatform } from '../admin/store';
import { put, useDb } from '../data/store';
import { useI18n } from '../i18n';
import type { Visit } from '../types';
import { withUndo } from '../ui/feedback';
import { Avatar, Card, Empty, Page, Stat, StatePill, useMoney, VisitRow } from '../ui/kit';
import { peekTo } from '../ui/peekLink';

/** 도착·완료를 한 번에 누르는 버튼 */
export function CheckButton({ visit }: { visit: Visit }) {
  const { t } = useI18n();
  const state = visitState(visit, nowKey());
  if (visit.status !== 'planned' || visit.checkedOutAt) return null;
  const arrived = Boolean(visit.checkedInAt);
  // 도착을 안 눌렀어도 시간이 지나 끝난 예약에는 버튼을 띄우지 않는다.
  if (!arrived && state === 'done') return null;
  if (!arrived && state === 'planned' && visit.startAt.slice(0, 10) !== todayKey()) return null;
  const board = visit.kind === 'board';
  const label = arrived ? (board ? t('퇴실') : t('완료')) : board ? t('입실') : t('도착');
  return (
    <button
      type="button"
      className={`btn btn-small ${arrived ? 'btn-primary' : 'btn-soft'}`}
      onClick={(e) => {
        e.preventDefault();
        withUndo(t('{what} 처리했어요', { what: label }), () => put('visits', arrived ? { ...visit, checkedOutAt: nowKey() } : { ...visit, checkedInAt: nowKey() }));
      }}
    >
      {label}
    </button>
  );
}

function Todo({ to, icon, text, count }: { to: string; icon: ReactNode; text: string; count: number }) {
  if (count === 0) return null;
  return (
    <Link to={to} className="todo">
      <span className="todo-icon">{icon}</span>
      <span className="grow">{text}</span>
      <span className="count">{count}</span>
      <ChevronRight size={18} aria-hidden="true" />
    </Link>
  );
}

const SEEN_KEY = 'groomer-desk:seen-announcements';

export function Dashboard() {
  const db = useDb();
  const { t, fmtDateTime, fmtDate, fmtTime } = useI18n();
  const money = useMoney();
  const now = nowKey();
  const today = todayKey();
  const monthStart = `${today.slice(0, 8)}01`;

  const todays = visitsOnDay(db.visits, today).filter((v) => v.status === 'planned');
  const grooms = todays.filter((v) => v.kind === 'groom');
  const boarders = todays.filter((v) => v.kind === 'board');
  const pet = (id: string) => db.pets.find((p) => p.id === id);

  // 지난달 같은 날짜까지와 비교
  const prevStartDate = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1);
  const prevStart = dayKey(prevStartDate);
  const prevEnd = addDays(prevStart, Number(today.slice(8)) - 1);
  const month = report(db, monthStart, today, now);
  const prev = report(db, prevStart, prevEnd, now);
  const delta = prev.revenue > 0 ? (month.revenue - prev.revenue) / prev.revenue : null;
  const spark = report(db, addDays(today, -13), today, now).byDay.map((d) => d.amount);

  // 다음 차례: 아직 안 끝난 오늘 미용 중 가장 빠른 것
  const next = grooms.find((v) => visitState(v, now) !== 'done');
  const nextPet = next ? pet(next.petId) : undefined;
  // 오늘 미용이 없거나 다 끝났으면 그다음에 잡힌 미용을 보여 준다.
  const later = next ? undefined : db.visits.filter((v) => v.kind === 'groom' && v.status === 'planned' && v.startAt > now).sort((a, b) => a.startAt.localeCompare(b.startAt))[0];
  const laterPet = later ? pet(later.petId) : undefined;
  // 지난번에 적어 둔 내 메모(클리퍼 길이 등)를 다음 차례 카드에 같이 보여 준다.
  const lastNote = nextPet
    ? db.visits
        .filter((v) => v.petId === nextPet.id && v.id !== next?.id && v.note && visitState(v, now) === 'done')
        .sort((a, b) => b.startAt.localeCompare(a.startAt))[0]
    : undefined;
  const nextContacts = nextPet ? db.contacts.filter((c) => c.familyId === nextPet.familyId && c.phone) : [];
  const week = Array.from({ length: 7 }, (_, i) => boardCount(db, addDays(today, i)));
  const cap = Math.max(1, db.settings.boardCapacity);

  const due = dueMessages(db, now).length;
  const newRequests = db.requests.filter((r) => r.status === 'new').length;
  const vaccines = vaccineAlerts(db, today).length;
  const birthdays = birthdaysSoon(db, today).length;
  const low = lowStock(db).length;
  const todoTotal = due + newRequests + vaccines + birthdays + low;

  // 관리자가 올린 공지. 닫은 공지는 이 기기에서 다시 띄우지 않는다.
  const platform = usePlatform();
  const [seen, setSeen] = useState<string[]>(() => JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]);
  const notices = platform.announcements.filter((a) => a.active && !seen.includes(a.id));
  const dismiss = (id: string) => {
    const next = [...seen, id];
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    setSeen(next);
  };

  const feed = activityFeed(db);
  const feedText = (a: (typeof feed)[number]) =>
    ({
      pay: t('{who} {amount} 받음', { who: a.who, amount: money(a.amount) }),
      in: t('{who} 도착'),
      out: t('{who} 완료'),
      msg: t('{who}에게 메시지 보냄'),
      request: t('{who} 예약 요청'),
      new: t('{who} 새 고객'),
    })[a.kind].replace('{who}', a.who);

  const steps = [
    { done: Boolean(db.settings.shopName), label: t('가게 이름 넣기'), to: '/settings' },
    { done: db.pets.length > 0, label: t('첫 고객 등록하기'), to: '/pets/new' },
    { done: db.visits.length > 0, label: t('첫 예약 잡기'), to: '/visits/new' },
  ];
  const stepsDone = steps.filter((s) => s.done).length;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? t('좋은 아침이에요') : hour < 18 ? t('좋은 오후예요') : t('오늘도 수고했어요');

  return (
    <Page
      title={greeting}
      sub={fmtDate(today)}
    >
      {notices.map((a) => (
        <section key={a.id} className="announce" role="status">
          <Megaphone size={20} aria-hidden="true" />
          <div className="grow">
            <strong>{a.title}</strong>
            <p className="pre">{a.body}</p>
          </div>
          <button type="button" className="icon-btn" onClick={() => dismiss(a.id)} aria-label={t('공지 닫기')}>
            <X aria-hidden="true" />
          </button>
        </section>
      ))}

      {stepsDone < steps.length && (
        <section className="card onboarding">
          <div className="card-head">
            <h2>{t('시작하기')}</h2>
            <span className="muted">
              {stepsDone} / {steps.length}
            </span>
          </div>
          <div className="progress" aria-hidden="true">
            <i style={{ width: `${(stepsDone / steps.length) * 100}%` }} />
          </div>
          <div className="steps">
            {steps.map((s) => (
              <Link key={s.label} to={s.to} className={`step${s.done ? ' done' : ''}`}>
                <span className="step-mark">{s.done && <Check size={14} aria-hidden="true" />}</span>
                {s.label}
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="bento">
        <section className="card next-up">
          <span className="eyebrow">{t('다음 차례')}</span>
          {next && nextPet ? (
            <>
              <Link to={peekTo('v', next.id)} className="next-main">
                <Avatar url={nextPet.photoUrl} name={nextPet.name} size={64} />
                <span className="row-body">
                  <strong className="next-name">{nextPet.name}</strong>
                  <span className="muted">{[nextPet.breed, next.serviceIds.map((id) => db.services.find((s) => s.id === id)?.name).filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="next-time">{fmtTime(next.startAt)}</span>
              </Link>
              {nextPet.caution && (
                <p className="caution compact">
                  <TriangleAlert size={18} aria-hidden="true" />
                  <span>{nextPet.caution}</span>
                </p>
              )}
              {lastNote && (
                <div className="last-note">
                  <span className="eyebrow">{t('지난번 메모')} · {fmtDate(lastNote.startAt)}</span>
                  <p className="pre">{lastNote.note}</p>
                </div>
              )}
              {nextContacts.length > 0 && (
                <div className="chips-pick">
                  {nextContacts.map((c) => (
                    <a key={c.id} className="chip-btn" href={`tel:${c.phone}`}>
                      <Phone size={16} aria-hidden="true" /> {c.label || c.name || c.phone}
                    </a>
                  ))}
                </div>
              )}
              <div className="btn-row next-actions">
                <CheckButton visit={next} />
                <Link className="btn btn-small" to={peekTo('p', nextPet.id)}>
                  {t('고객 보기')}
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="next-done">{grooms.length > 0 ? t('오늘 미용은 다 끝났어요') : t('오늘은 미용 예약이 없어요')}</p>
              {later && laterPet && (
                <Link to={peekTo('v', later.id)} className="next-main">
                  <Avatar url={laterPet.photoUrl} name={laterPet.name} size={56} />
                  <span className="row-body">
                    <span className="eyebrow">{t('다음 예약')}</span>
                    <strong className="next-name">{laterPet.name}</strong>
                    <span className="muted">{fmtDateTime(later.startAt)}</span>
                  </span>
                </Link>
              )}
              <div className="btn-row next-actions">
                <Link className="btn btn-soft" to="/visits/new">
                  <Plus size={18} aria-hidden="true" /> {t('예약 잡기')}
                </Link>
              </div>
            </>
          )}
        </section>

        <Stat label={t('이번 달 매출')} value={money(month.revenue)} hint={t('방문 {n}건', { n: month.visits })} delta={delta} spark={spark} />
        <Stat label={t('오늘 미용')} value={grooms.length} hint={t('{n}건 끝남', { n: grooms.filter((v) => visitState(v, now) === 'done').length })} />
        <div className={`stat${week[0] >= cap ? ' warn' : ''}`}>
          <span className="stat-label">{t('호텔')}</span>
          <strong className="stat-value">
            {week[0]} / {cap}
          </strong>
          <span className="week-bars" aria-label={t('앞으로 7일 호텔')}>
            {week.map((n, i) => (
              <i key={i} className={n >= cap ? 'full' : ''} style={{ height: `${Math.max(8, (n / cap) * 100)}%` }} />
            ))}
          </span>
        </div>
        <Stat label={t('못 받은 돈')} value={money(month.unpaid)} tone={month.unpaid > 0 ? 'bad' : 'good'} hint={month.unpaid > 0 ? t('매출·결제에서 확인') : t('없음')} />
      </div>

      <div className="grid-2">
        <Card title={t('오늘 일정')} action={<Link className="link" to="/calendar">{t('전체 일정')}</Link>}>
          {todays.length === 0 && <Empty title={t('오늘은 일정이 없어요')} />}
          <ul className="timeline">
            {grooms.map((v) => (
              <li key={v.id} className={`state-${visitState(v, now)}`}>
                <span className="tl-time">{fmtTime(v.startAt)}</span>
                <Link to={peekTo('v', v.id)} className="tl-body">
                  <strong>{pet(v.petId)?.name}</strong>
                  <span className="muted clamp">{v.serviceIds.map((id) => db.services.find((s) => s.id === id)?.name).filter(Boolean).join(', ')}</span>
                </Link>
                <CheckButton visit={v} />
                <StatePill visit={v} />
              </li>
            ))}
          </ul>
          {boarders.length > 0 && <p className="eyebrow">{t('호텔')}</p>}
          <ul className="list">
            {boarders.map((v) => (
              <li key={v.id}>
                <VisitRow visit={v} title={pet(v.petId)?.name ?? ''} sub={v.endAt ? t('{date}까지', { date: fmtDate(v.endAt) }) : t('호텔')} right={<CheckButton visit={v} />} />
              </li>
            ))}
          </ul>
        </Card>

        <Card title={t('챙길 것')}>
          {todoTotal === 0 && <Empty title={t('지금은 챙길 게 없어요')} />}
          <div className="todos">
            <Todo to="/requests" icon={<Inbox size={20} aria-hidden="true" />} text={t('새 예약 요청')} count={newRequests} />
            <Todo to="/messages" icon={<MessageCircle size={20} aria-hidden="true" />} text={t('보낼 알림')} count={due} />
            <Todo to="/marketing" icon={<Syringe size={20} aria-hidden="true" />} text={t('백신 만료 임박')} count={vaccines} />
            <Todo to="/marketing" icon={<Cake size={20} aria-hidden="true" />} text={t('이번 주 생일')} count={birthdays} />
            <Todo to="/products" icon={<Package size={20} aria-hidden="true" />} text={t('재고 부족')} count={low} />
          </div>
          {feed.length > 0 && (
            <>
              <p className="eyebrow">{t('최근 활동')}</p>
              <ul className="feed">
                {feed.map((a) => (
                  <li key={a.id}>
                    <i className={`feed-dot ${a.kind === 'pay' ? 'pay' : a.kind === 'msg' ? 'msg' : ''}`} />
                    <Link className="grow clamp" to={a.to}>
                      {feedText(a)}
                    </Link>
                    <time>{a.at.slice(0, 10) === today ? fmtTime(a.at) : fmtDate(a.at)}</time>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>
    </Page>
  );
}
