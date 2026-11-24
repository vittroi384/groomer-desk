import { ChevronLeft, ChevronRight, Move, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, addMinutes, monthGrid, nowKey, shiftMonth, todayKey, visitsOnDay, visitState, weekDays } from '../data/calendar';
import { getDb, put, useDb } from '../data/store';
import { useI18n } from '../i18n';
import type { Staff, Visit } from '../types';
import { withUndo } from '../ui/feedback';
import { Page, Tabs, VisitRow } from '../ui/kit';
import { isTyping } from './Extras';
import { peekTo } from '../ui/peekLink';

const STAFF_COLORS = ['#c2410c', '#2563eb', '#7c3aed', '#0f766e', '#be185d', '#a16207'];
/** 일하는 직원이 둘 이상일 때만 직원마다 다른 색을 준다(혼자면 색을 나눌 필요가 없다). */
export function staffColor(staff: Staff[], staffId: string): string | undefined {
  const active = staff.filter((x) => x.active);
  const i = active.findIndex((x) => x.id === staffId);
  return active.length > 1 && i >= 0 ? STAFF_COLORS[i % STAFF_COLORS.length] : undefined;
}

type View = 'day' | 'week' | 'month';
type Target = { day: string; min: number };
type Drag = { id: string; name: string; x: number; y: number; target: Target | null };
const HOUR = 60; // 한 시간 높이(px)
const LONG_PRESS = 380; // 손가락으로 이만큼 누르고 있으면 끌기 시작(ms)

const minutesOf = (at: string): number => Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16));
const hhmm = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** 겹치는 예약을 옆으로 나란히 놓기 위한 칸 번호 */
function layout(visits: Visit[]): { visit: Visit; col: number; cols: number }[] {
  const ends: number[] = [];
  const placed = visits.map((visit) => {
    const start = minutesOf(visit.startAt);
    const end = Math.max(start + 30, visit.endAt ? minutesOf(visit.endAt) : start + 60);
    let col = ends.findIndex((e) => e <= start);
    if (col === -1) col = ends.length;
    ends[col] = end;
    return { visit, col, start, end };
  });
  return placed.map((p) => ({ visit: p.visit, col: p.col, cols: Math.max(1, ...placed.filter((o) => o.start < p.end && p.start < o.end).map((o) => o.col + 1)) }));
}

/** 예약을 다른 날·시간으로 옮긴다. 길이는 그대로 둔다. */
function moveVisit(visitId: string, target: Target, done: string): void {
  const visit = getDb().visits.find((v) => v.id === visitId);
  if (!visit) return;
  const startAt = `${target.day}T${hhmm(target.min)}`;
  if (startAt === visit.startAt) return;
  const length = visit.endAt ? (new Date(visit.endAt).getTime() - new Date(visit.startAt).getTime()) / 60000 : 0;
  withUndo(done, () => put('visits', { ...visit, startAt, endAt: length ? addMinutes(startAt, length) : '' }));
}

/** 화면 좌표 아래에 있는 30분 칸 */
function slotAt(x: number, y: number): Target | null {
  const el = document.elementsFromPoint(x, y).find((e) => e instanceof HTMLElement && e.dataset.slotDay) as HTMLElement | undefined;
  return el ? { day: el.dataset.slotDay!, min: Number(el.dataset.slotMin) } : null;
}

type ColumnProps = {
  day: string;
  visits: Visit[];
  hours: number[];
  compact?: boolean;
  drag: Drag | null;
  moving: string | null;
  onGrab: (e: React.PointerEvent, visit: Visit, name: string) => void;
  onEventClick: (e: React.MouseEvent, visit: Visit) => void;
  onSlotClick: (e: React.MouseEvent, target: Target) => void;
};

function DayColumn({ day, visits, hours, compact, drag, moving, onGrab, onEventClick, onSlotClick }: ColumnProps) {
  const db = useDb();
  const { fmtTime } = useI18n();
  const now = nowKey();
  const first = hours[0] * 60;
  const grooms = visits.filter((v) => v.kind === 'groom');
  const slots = hours.flatMap((h) => [h * 60, h * 60 + 30]); // 30분 칸
  const nowMin = minutesOf(now);
  const showNow = day === now.slice(0, 10) && nowMin >= first && nowMin <= first + hours.length * 60;

  return (
    <div className="day-col" style={{ height: hours.length * HOUR }}>
      {slots.map((m) => (
        <Link
          key={m}
          className={`slot${m % 60 ? ' half' : ''}${drag?.target?.day === day && drag.target.min === m ? ' over' : ''}${moving ? ' pick' : ''}`}
          style={{ height: HOUR / 2 }}
          to={`/visits/new?date=${day}&time=${hhmm(m)}`}
          aria-label={`${day} ${hhmm(m)}`}
          data-slot-day={day}
          data-slot-min={m}
          draggable={false}
          onClick={(e) => onSlotClick(e, { day, min: m })}
        />
      ))}
      {showNow && <i className="now-line" style={{ top: ((nowMin - first) / 60) * HOUR }} />}
      {layout(grooms).map(({ visit, col, cols }) => {
        const start = Math.max(first, minutesOf(visit.startAt));
        const end = visit.endAt ? minutesOf(visit.endAt) : start + 60;
        const pet = db.pets.find((p) => p.id === visit.petId);
        const service = db.services.find((s) => visit.serviceIds.includes(s.id) && s.kind !== 'addon');
        return (
          <Link
            key={visit.id}
            to={peekTo('v', visit.id)}
            className={`event state-${visitState(visit, now)}${drag?.id === visit.id ? ' dragging' : ''}${moving === visit.id ? ' picked' : ''}`}
            style={{ top: ((start - first) / 60) * HOUR, height: Math.max(28, ((end - start) / 60) * HOUR - 2), left: `${(col / cols) * 100}%`, width: `${100 / cols}%`, borderLeftColor: staffColor(db.staff, visit.staffId) }}
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => onGrab(e, visit, pet?.name ?? '')}
            onClick={(e) => onEventClick(e, visit)}
          >
            <strong>{pet?.name}</strong>
            {!compact && <span>{[fmtTime(visit.startAt), service?.name].filter(Boolean).join(' · ')}</span>}
            {compact && service && <span>{service.name}</span>}
          </Link>
        );
      })}
    </div>
  );
}

export function Calendar() {
  const db = useDb();
  const { t, fmtDate, fmtMonth } = useI18n();
  const today = todayKey();
  const [view, setView] = useState<View>(() => (window.innerWidth >= 900 ? 'week' : 'day'));
  const [day, setDay] = useState(today);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** 눌러서 옮기기: 'pick'은 옮길 예약을 고르는 중, 그 밖의 값은 고른 예약 id */
  const [moving, setMoving] = useState<string | null>(null);
  const dragActive = useRef(false);
  const justDragged = useRef(false);
  const grid = useRef<HTMLDivElement>(null);

  // 끄는 동안에는 화면이 같이 밀리지 않게 막는다(손가락 끌기).
  useEffect(() => {
    const el = grid.current;
    if (!el) return;
    const block = (e: TouchEvent) => dragActive.current && e.preventDefault();
    el.addEventListener('touchmove', block, { passive: false });
    return () => el.removeEventListener('touchmove', block);
  });

  // 단축키: 화살표로 앞뒤, D·W·M으로 보기 바꾸기, T로 오늘
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector('dialog[open]')) return;
      const key = e.key.toLowerCase();
      if (e.key === 'ArrowLeft') move(-1);
      else if (e.key === 'ArrowRight') move(1);
      else if (key === 'd') setView('day');
      else if (key === 'w') setView('week');
      else if (key === 'm') setView('month');
      else if (key === 't') setDay(today);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** 마우스는 조금 움직이면, 손가락은 길게 누르면 끌기가 시작된다. */
  const grab = (e: React.PointerEvent, visit: Visit, name: string) => {
    if (moving || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const touch = e.pointerType !== 'mouse';
    const startX = e.clientX;
    const startY = e.clientY;
    let timer = 0;

    const activate = (x: number, y: number) => {
      dragActive.current = true;
      navigator.vibrate?.(12);
      setDrag({ id: visit.id, name, x, y, target: slotAt(x, y) });
    };
    const move = (ev: PointerEvent) => {
      if (!dragActive.current) {
        const far = Math.hypot(ev.clientX - startX, ev.clientY - startY) > 8;
        if (far && touch) cleanup(); // 손가락이 먼저 움직이면 화면 넘기기로 본다
        else if (far) activate(ev.clientX, ev.clientY);
        return;
      }
      // 화면 가장자리로 끌면 따라서 넘긴다
      if (ev.clientY < 96) window.scrollBy(0, -14);
      else if (ev.clientY > window.innerHeight - 110) window.scrollBy(0, 14);
      setDrag((d) => d && { ...d, x: ev.clientX, y: ev.clientY, target: slotAt(ev.clientX, ev.clientY) });
    };
    const up = (ev: PointerEvent) => {
      if (dragActive.current) {
        justDragged.current = true;
        setTimeout(() => (justDragged.current = false), 80);
        const target = slotAt(ev.clientX, ev.clientY);
        if (target) moveVisit(visit.id, target, t('예약을 옮겼어요'));
      }
      cleanup();
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cleanup);
      dragActive.current = false;
      setDrag(null);
    };

    if (touch) timer = window.setTimeout(() => activate(startX, startY), LONG_PRESS);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cleanup);
  };

  const eventClick = (e: React.MouseEvent, visit: Visit) => {
    if (justDragged.current) return e.preventDefault(); // 끌고 난 직후의 누름은 무시
    if (moving) {
      e.preventDefault();
      setMoving(visit.id);
    }
  };
  const slotClick = (e: React.MouseEvent, target: Target) => {
    if (!moving) return;
    e.preventDefault();
    if (moving === 'pick') return;
    moveVisit(moving, target, t('예약을 옮겼어요'));
    setMoving(null);
  };

  const openH = Number(db.settings.openTime.slice(0, 2));
  const closeH = Math.max(openH + 1, Number(db.settings.closeTime.slice(0, 2)));
  const hours = Array.from({ length: closeH - openH }, (_, i) => openH + i);
  const pet = (id: string) => db.pets.find((p) => p.id === id);
  const weekdays = t('일,월,화,수,목,금,토').split(',');

  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const move = (dir: number) => {
    if (view === 'month') {
      const m = shiftMonth(year, month, dir);
      setDay(`${m.year}-${String(m.month).padStart(2, '0')}-01`);
    } else setDay(addDays(day, dir * (view === 'week' ? 7 : 1)));
  };
  const days = view === 'week' ? weekDays(day) : [day];
  const title = view === 'day' ? fmtDate(day) : view === 'week' ? `${fmtDate(days[0])} – ${fmtDate(days[6])}` : fmtMonth(year, month);
  const boarders = (d: string) => visitsOnDay(db.visits, d).filter((v) => v.kind === 'board');
  const movingPet = moving && moving !== 'pick' ? pet(db.visits.find((v) => v.id === moving)?.petId ?? '') : undefined;

  return (
    <Page
      title={t('일정')}
      actions={
        <Link className="btn btn-primary desktop-only" to={`/visits/new?date=${day}`}>
          <Plus size={18} aria-hidden="true" /> {t('예약')}
        </Link>
      }
    >
      <div className="cal-bar">
        <div className="cal-nav">
          <button type="button" className="icon-btn" onClick={() => move(-1)} aria-label={t('이전')}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <strong>{title}</strong>
          <button type="button" className="icon-btn" onClick={() => move(1)} aria-label={t('다음')}>
            <ChevronRight aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-small" onClick={() => setDay(today)}>
            {t('오늘')}
          </button>
        </div>
        <Tabs
          label={t('보기')}
          value={view}
          onChange={setView}
          options={[
            { value: 'day', label: t('일') },
            { value: 'week', label: t('주') },
            { value: 'month', label: t('월') },
          ]}
        />
      </div>

      {view !== 'month' &&
        (moving ? (
          <div className="move-bar" role="status">
            <Move size={18} aria-hidden="true" />
            <span className="grow">{movingPet ? t('{name}: 옮길 시간을 누르세요', { name: movingPet.name }) : t('옮길 예약을 누르세요')}</span>
            <button type="button" className="btn btn-small" onClick={() => setMoving(null)}>
              <X size={16} aria-hidden="true" /> {t('그만')}
            </button>
          </div>
        ) : (
          <div className="cal-hint muted">
            <button type="button" className="link" onClick={() => setMoving('pick')}>
              <Move size={16} aria-hidden="true" /> {t('눌러서 옮기기')}
            </button>
            <ul className="cal-legend" aria-label={t('색 설명')}>
              <li>
                <i className="lg-planned" />
                {t('예정')}
              </li>
              <li>
                <i className="lg-done" />
                {t('끝남')}
              </li>
              <li>
                <i className="lg-board" />
                {t('호텔')}
              </li>
              {db.staff.filter((x) => x.active).length > 1 &&
                db.staff
                  .filter((x) => x.active)
                  .map((x) => (
                    <li key={x.id}>
                      <i className="lg-staff" style={{ background: staffColor(db.staff, x.id) }} />
                      {x.name}
                    </li>
                  ))}
            </ul>
          </div>
        ))}

      {view === 'month' ? (
        <div className="card month">
          {weekdays.map((w) => (
            <span key={w} className="weekday">
              {w}
            </span>
          ))}
          {monthGrid(year, month)
            .flat()
            .map((d, i) =>
              d === null ? (
                <span key={`b${i}`} className="month-blank" />
              ) : (
                <button
                  type="button"
                  key={d}
                  className={`month-day${d === today ? ' today' : ''}`}
                  onClick={() => {
                    setDay(d);
                    setView('day');
                  }}
                >
                  <span className="num">{Number(d.slice(8))}</span>
                  {visitsOnDay(db.visits, d)
                    .slice(0, 3)
                    .map((v) => (
                      <span key={v.id} className={`month-ev kind-${v.kind}`}>
                        {pet(v.petId)?.name}
                      </span>
                    ))}
                  {visitsOnDay(db.visits, d).length > 3 && <span className="muted more-count">+{visitsOnDay(db.visits, d).length - 3}</span>}
                </button>
              ),
            )}
        </div>
      ) : (
        <div ref={grid} className={`card timegrid${drag ? ' is-dragging' : ''}`} style={{ ['--days' as string]: days.length }}>
          <div className="tg-head">
            <span />
            {days.map((d) => (
              <button type="button" key={d} className={`tg-day${d === today ? ' today' : ''}`} onClick={() => (setDay(d), setView('day'))}>
                <span>{weekdays[new Date(`${d}T00:00`).getDay()]}</span>
                <strong>{Number(d.slice(8))}</strong>
              </button>
            ))}
          </div>
          <div className="tg-allday">
            <span className="tg-label">{t('호텔')}</span>
            {days.map((d) => (
              <div key={d} className="tg-stay">
                {boarders(d).map((v) => (
                  <Link key={v.id} to={peekTo('v', v.id)} className="stay-chip">
                    {pet(v.petId)?.name}
                  </Link>
                ))}
              </div>
            ))}
          </div>
          <div className="tg-body">
            <div className="tg-hours">
              {hours.map((h) => (
                <span key={h} style={{ height: HOUR }}>
                  {h}:00
                </span>
              ))}
            </div>
            {days.map((d) => (
              <DayColumn key={d} day={d} visits={visitsOnDay(db.visits, d)} hours={hours} compact={view === 'week'} drag={drag} moving={moving} onGrab={grab} onEventClick={eventClick} onSlotClick={slotClick} />
            ))}
          </div>
        </div>
      )}

      {drag && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y }}>
          <strong>{drag.name}</strong>
          <span>{drag.target ? `${fmtDate(drag.target.day)} ${hhmm(drag.target.min)}` : t('놓을 칸으로 끌어 주세요')}</span>
        </div>
      )}

      {view === 'day' && (
        <ul className="list">
          {visitsOnDay(db.visits, day).map((v) => (
            <li key={v.id}>
              <VisitRow visit={v} title={pet(v.petId)?.name ?? ''} />
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
