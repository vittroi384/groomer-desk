import { Download, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { dayClose } from '../data/assist';
import { nowKey, todayKey, visitState } from '../data/calendar';
import { useDb } from '../data/store';
import { useI18n } from '../i18n';
import { Card, Empty, Modal, Stat, useMoney, VisitRow } from '../ui/kit';

/* 9차에 더한 화면 조각들: 앱처럼 설치, 미용 사진첩, 하루 마감, 단축키 안내 */

/* ───────── 앱처럼 설치 ───────── */

type InstallEvent = Event & { prompt: () => Promise<void> };

export function InstallCard() {
  const { t } = useI18n();
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [offline, setOffline] = useState(false);
  const installed = window.matchMedia('(display-mode: standalone)').matches;

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    navigator.serviceWorker?.getRegistration().then((reg) => setOffline(Boolean(reg?.active)));
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  return (
    <Card title={t('앱처럼 쓰기')}>
      <p className="line">
        <span className="muted">{t('홈 화면 설치')}</span>
        <strong>{installed ? t('설치됨') : prompt ? t('설치할 수 있어요') : t('브라우저 메뉴에서 추가')}</strong>
      </p>
      <p className="line">
        <span className="muted">{t('인터넷 없이 열기')}</span>
        <strong>{offline ? t('켜짐') : t('꺼짐')}</strong>
      </p>
      {prompt && !installed && (
        <button type="button" className="btn btn-primary btn-block" onClick={() => prompt.prompt().then(() => setPrompt(null))}>
          <Download size={18} aria-hidden="true" /> {t('홈 화면에 추가')}
        </button>
      )}
    </Card>
  );
}

/* ───────── 미용 사진첩 ───────── */

export function PhotoAlbum({ petId }: { petId: string }) {
  const db = useDb();
  const { t, fmtDate } = useI18n();
  const [open, setOpen] = useState('');
  const entries = db.visits
    .filter((v) => v.petId === petId && v.beforePhotos.length + v.photos.length > 0)
    .sort((a, b) => b.startAt.localeCompare(a.startAt));

  if (entries.length === 0) return <Empty title={t('아직 사진이 없어요')} />;

  const strip = (label: string, photos: string[]) =>
    photos.length > 0 && (
      <div className="album-side">
        <span className="eyebrow">{label}</span>
        <div className="album-photos">
          {photos.map((url) => (
            <button key={url.slice(-32)} type="button" className="album-photo" onClick={() => setOpen(url)} aria-label={`${label} ${t('사진 크게 보기')}`}>
              <img src={url} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      </div>
    );

  return (
    <>
      <ul className="album">
        {entries.map((v) => (
          <li key={v.id} className="card">
            <div className="card-head">
              <h2>{fmtDate(v.startAt)}</h2>
              <span className="muted clamp">{v.serviceIds.map((id) => db.services.find((s) => s.id === id)?.name).filter(Boolean).join(', ')}</span>
            </div>
            <div className="album-pair">
              {strip(t('미용 전'), v.beforePhotos)}
              {strip(v.kind === 'board' ? t('사진') : t('미용 후'), v.photos)}
            </div>
            {v.note && <p className="pre album-note">{v.note}</p>}
          </li>
        ))}
      </ul>
      {open && (
        <Modal title={t('사진')} onClose={() => setOpen('')}>
          <img className="album-full" src={open} alt="" />
        </Modal>
      )}
    </>
  );
}

/* ───────── 하루 마감 ───────── */

export function ClosingTab() {
  const db = useDb();
  const { t, fmtDate } = useI18n();
  const money = useMoney();
  const [day, setDay] = useState(todayKey());
  const now = nowKey();
  const c = dayClose(db, day, now);
  const pet = (id: string) => db.pets.find((p) => p.id === id);
  const pending = db.visits.filter((v) => v.startAt.slice(0, 10) === day && v.status === 'planned' && visitState(v, now) !== 'done').length;

  return (
    <div className="closing">
      <div className="closing-bar no-print">
        <input type="date" aria-label={t('마감할 날')} value={day} max={todayKey()} onChange={(e) => e.target.value && setDay(e.target.value)} />
        <button type="button" className="btn" onClick={() => window.print()}>
          <Printer size={18} aria-hidden="true" /> {t('인쇄')}
        </button>
      </div>
      <h2 className="print-only">
        {db.settings.shopName} · {t('하루 마감')} · {fmtDate(day)}
      </h2>
      <div className="stats">
        <Stat label={t('매출')} value={money(c.revenue)} hint={t('방문 {n}건', { n: c.visits })} />
        <Stat label={t('받은 돈')} value={money(c.collected)} />
        <Stat label={t('못 받은 돈')} value={money(c.unpaid)} tone={c.unpaid > 0 ? 'bad' : 'good'} />
        <Stat label={t('아직 안 끝난 예약')} value={pending} tone={pending > 0 ? 'warn' : ''} hint={c.noShows > 0 ? t('노쇼 {n}번', { n: c.noShows }) : undefined} />
      </div>
      <div className="grid-2">
        <Card title={t('수단별로 받은 돈')}>
          <div className="table">
            {(
              [
                [t('카드'), c.card],
                [t('현금'), c.cash],
                [t('계좌이체'), c.transfer],
              ] as const
            ).map(([label, amount]) => (
              <div key={label} className="tr">
                <span className="grow">{label}</span>
                <strong>{money(amount)}</strong>
              </div>
            ))}
            <div className="tr">
              <span className="grow muted">{t('이 중 예약금')}</span>
              <span className="muted">{money(c.deposits)}</span>
            </div>
            <div className="tr">
              <span className="grow muted">{t('환불')}</span>
              <span className="muted">{money(c.refunds)}</span>
            </div>
          </div>
        </Card>
        <Card title={t('끝난 방문')}>
          {c.rows.length === 0 && <p className="muted">{t('이 날 끝난 방문이 없어요.')}</p>}
          <ul className="list">
            {c.rows.map((r) => (
              <li key={r.visit.id}>
                <VisitRow visit={r.visit} title={pet(r.visit.petId)?.name ?? ''} right={<strong className={`row-meta${r.total - r.paid > 0 ? ' bad' : ''}`}>{money(r.total)}</strong>} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

/* ───────── 단축키 안내 ───────── */

export const SHORTCUTS: [string, string][] = [
  ['N', '새 예약'],
  ['C', '고객 추가'],
  ['/', '찾기'],
  ['H', '홈'],
  ['S', '일정'],
  ['P', '고객'],
  ['← →', '일정에서 앞뒤로'],
  ['D W M', '일정에서 일·주·월'],
  ['T', '일정에서 오늘'],
  ['Esc', '옆 패널 닫기'],
  ['?', '단축키 보기'],
];

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Modal title={t('단축키')} onClose={onClose}>
      <dl className="shortcut-list">
        {SHORTCUTS.map(([key, label]) => (
          <div key={key}>
            <dt>
              {key.split(' ').map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </dt>
            <dd>{t(label)}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

/** 글자를 치는 중인지(입력 칸에서는 단축키를 먹지 않는다) */
export const isTyping = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)));
};
