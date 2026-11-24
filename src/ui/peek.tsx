import { BedDouble, CalendarClock, History, LogIn, LogOut, Maximize2, MessageCircle, Pencil, Phone, Printer, Scissors, Send, Trash2, TriangleAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { deletePet, deleteVisits } from '../data/actions';
import { nowKey, visitState } from '../data/calendar';
import { lastVisitTemplate } from '../data/assist';
import { petVisits, visitBalance, visitPaid, visitTotal } from '../data/logic';
import { digits } from '../data/search';
import { mutate, put, useDb } from '../data/store';
import { useI18n } from '../i18n';
import { newId, type PayMethod, type TemplateKey } from '../types';
import { SendDialog } from '../pages/Messages';
import { withUndo } from './feedback';
import { Avatar, Chips, PetBadges, StatePill, useMoney, useVisitWhen, VisitRow } from './kit';
import { peekTo, usePeek } from './peekLink';

/* 옆 패널: 목록이나 일정을 그대로 둔 채 한 건을 옆에서 보고 바로 처리한다. 주소 규칙은 peekLink.ts 참고. */

function useClose(): () => void {
  const [params, setParams] = useSearchParams();
  return () => {
    const next = new URLSearchParams(params);
    next.delete('peek');
    setParams(next, { replace: true });
  };
}

function VisitPeek({ id, close }: { id: string; close: () => void }) {
  const db = useDb();
  const { t, fmtTime } = useI18n();
  const money = useMoney();
  const when = useVisitWhen();
  const [method, setMethod] = useState<PayMethod>('card');
  const [sending, setSending] = useState<TemplateKey | null>(null);
  const visit = db.visits.find((v) => v.id === id);
  const pet = visit && db.pets.find((p) => p.id === visit.petId);
  if (!visit || !pet) return <p className="muted peek-empty">{t('찾을 수 없어요')}</p>;

  const now = nowKey();
  const board = visit.kind === 'board';
  const total = visitTotal(db, visit);
  const paid = visitPaid(db, visit.id);
  const balance = total - paid;
  const services = visit.serviceIds.map((sid) => db.services.find((s) => s.id === sid)?.name).filter(Boolean);
  const live = visit.status === 'planned';
  const stamp = (patch: Partial<typeof visit>, text: string) => withUndo(text, () => put('visits', { ...visit, ...patch }));

  return (
    <>
      <div className="peek-hero">
        <Avatar url={pet.photoUrl} name={pet.name} size={56} />
        <div className="row-body">
          <Link className="peek-title" to={peekTo('p', pet.id)}>
            {pet.name}
          </Link>
          <span className="muted">
            {board ? t('호텔') : t('미용')} · {when(visit)}
          </span>
          <span className="tags">
            <PetBadges petId={pet.id} />
          </span>
        </div>
        <StatePill visit={visit} />
      </div>

      {pet.caution && (
        <p className="caution compact">
          <TriangleAlert size={18} aria-hidden="true" />
          <span>{pet.caution}</span>
        </p>
      )}

      {live && (
        <div className="peek-actions">
          {!visit.checkedInAt && (
            <button type="button" className="btn btn-primary" onClick={() => stamp({ checkedInAt: now }, board ? t('입실 처리했어요') : t('도착 처리했어요'))}>
              <LogIn size={18} aria-hidden="true" /> {board ? t('입실') : t('도착')}
            </button>
          )}
          {visit.checkedInAt && !visit.checkedOutAt && (
            <button type="button" className="btn btn-primary" onClick={() => stamp({ checkedOutAt: now }, board ? t('퇴실 처리했어요') : t('완료 처리했어요'))}>
              <LogOut size={18} aria-hidden="true" /> {board ? t('퇴실') : t('완료')}
            </button>
          )}
          {visit.checkedInAt && (
            <span className="muted peek-stamp">
              {board ? t('입실') : t('도착')} {fmtTime(visit.checkedInAt)}
              {visit.checkedOutAt && ` · ${board ? t('퇴실') : t('완료')} ${fmtTime(visit.checkedOutAt)}`}
            </span>
          )}
        </div>
      )}

      <section className="peek-block">
        <h3>{t('서비스')}</h3>
        <p>{services.length > 0 ? services.join(', ') : '—'}</p>
        <p className="line">
          <span className="muted">{t('합계')}</span>
          <strong>{money(total)}</strong>
        </p>
        <p className={`line ${balance > 0 ? 'bad' : 'good'}`}>
          <span>{balance > 0 ? t('남은 돈') : t('다 받았어요')}</span>
          <strong>{money(Math.max(0, balance))}</strong>
        </p>
        {balance > 0 && live && (
          <>
            <Chips
              label={t('결제 수단')}
              value={[method]}
              onChange={(v) => v[0] && setMethod(v[0])}
              options={[
                { value: 'card', label: t('카드') },
                { value: 'cash', label: t('현금') },
                { value: 'transfer', label: t('계좌이체') },
              ]}
            />
            <button
              type="button"
              className="btn btn-block"
              onClick={() => withUndo(t('{amount} 받았어요', { amount: money(balance) }), () => put('payments', { id: newId(), visitId: visit.id, familyId: pet.familyId, amount: balance, method, kind: 'payment', at: now, memo: '' }))}
            >
              {t('{amount} 받음', { amount: money(balance) })}
            </button>
          </>
        )}
      </section>

      {(visit.note || visit.familyNote) && (
        <section className="peek-block">
          {visit.note && (
            <>
              <h3>{t('내 메모')}</h3>
              <p className="pre">{visit.note}</p>
            </>
          )}
          {visit.familyNote && (
            <>
              <h3>{t('가족에게 남길 말')}</h3>
              <p className="pre">{visit.familyNote}</p>
            </>
          )}
        </section>
      )}

      <div className="peek-grid">
        <button type="button" className="tile" onClick={() => setSending('confirm')}>
          <Send aria-hidden="true" /> {t('예약 확인')}
        </button>
        <button type="button" className="tile" onClick={() => setSending('ready')}>
          <MessageCircle aria-hidden="true" /> {t('데리러 오세요')}
        </button>
        <Link className="tile" to={`/visits/${visit.id}`}>
          <Pencil aria-hidden="true" /> {t('자세히·수정')}
        </Link>
        <Link className="tile" to={`/visits/${visit.id}/receipt`}>
          <Printer aria-hidden="true" /> {t('영수증')}
        </Link>
        <Link className="tile" to={`/calendar${peekSearch(visit.id)}`}>
          <CalendarClock aria-hidden="true" /> {t('일정에서 보기')}
        </Link>
        <button
          type="button"
          className="tile tile-danger"
          onClick={() => {
            close();
            withUndo(t('예약을 지웠어요'), () => mutate((d) => deleteVisits(d, new Set([visit.id]))));
          }}
        >
          <Trash2 aria-hidden="true" /> {t('삭제')}
        </button>
      </div>

      {sending && <SendDialog pet={pet} templateKey={sending} visit={visit} refId={visit.id} onClose={() => setSending(null)} />}
    </>
  );
}

const peekSearch = (visitId: string): string => `?peek=v:${visitId}`;

function PetPeek({ id, close }: { id: string; close: () => void }) {
  const db = useDb();
  const { t } = useI18n();
  const money = useMoney();
  const pet = db.pets.find((p) => p.id === id);
  if (!pet) return <p className="muted peek-empty">{t('찾을 수 없어요')}</p>;

  const now = nowKey();
  const family = db.families.find((f) => f.id === pet.familyId);
  const contacts = db.contacts.filter((c) => c.familyId === pet.familyId);
  const visits = petVisits(db, pet.id);
  const upcoming = visits.filter((v) => ['planned', 'active'].includes(visitState(v, now))).reverse();
  const past = visits.filter((v) => visitState(v, now) === 'done').slice(0, 3);
  const unpaid = visits.filter((v) => (visitState(v, now) === 'done' || v.status === 'noshow') && visitBalance(db, v) > 0).reduce((s, v) => s + visitBalance(db, v), 0);
  const lastNote = visits.find((v) => v.note && visitState(v, now) === 'done');
  const again = lastVisitTemplate(db, pet.id, 'groom', now);

  return (
    <>
      <div className="peek-hero">
        <Avatar url={pet.photoUrl} name={pet.name} size={64} />
        <div className="row-body">
          <span className="peek-title">{pet.name}</span>
          <span className="muted">{[pet.breed, family?.name, pet.size].filter(Boolean).join(' · ')}</span>
          <span className="tags">
            <PetBadges petId={pet.id} />
            {pet.flags.map((f) => (
              <span key={f} className="tag tag-warn">
                {f}
              </span>
            ))}
          </span>
        </div>
      </div>

      {pet.caution && (
        <p className="caution compact">
          <TriangleAlert size={18} aria-hidden="true" />
          <span>{pet.caution}</span>
        </p>
      )}

      {again && (
        <Link className="again" to={`/visits/new?pet=${pet.id}&kind=groom&repeat=1`}>
          <History size={18} aria-hidden="true" />
          <span className="row-body">
            <strong>{t('지난번처럼 예약')}</strong>
            <span className="muted clamp">{again.serviceIds.map((sid) => db.services.find((x) => x.id === sid)?.name).join(', ')}</span>
          </span>
        </Link>
      )}

      <div className="peek-actions two">
        <Link className="btn btn-primary" to={`/visits/new?pet=${pet.id}&kind=groom`}>
          <Scissors size={18} aria-hidden="true" /> {t('미용 예약')}
        </Link>
        <Link className="btn" to={`/visits/new?pet=${pet.id}&kind=board`}>
          <BedDouble size={18} aria-hidden="true" /> {t('호텔 예약')}
        </Link>
      </div>

      <section className="peek-block">
        <h3>{t('가족')}</h3>
        {contacts.length === 0 && <p className="muted">{t('등록한 번호가 없어요.')}</p>}
        <ul className="contacts">
          {contacts.map((c) => (
            <li key={c.id}>
              <span className="contact-who">
                <strong>{c.label || c.name || '—'}</strong>
                <span className="contact-phone">{c.phone}</span>
              </span>
              {digits(c.phone) && (
                <span className="contact-actions">
                  <a className="round-btn" href={`tel:${c.phone}`} aria-label={`${c.label} ${t('전화')}`}>
                    <Phone size={18} aria-hidden="true" />
                  </a>
                  <a className="round-btn" href={`sms:${c.phone}`} aria-label={`${c.label} ${t('문자')}`}>
                    <MessageCircle size={18} aria-hidden="true" />
                  </a>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {unpaid > 0 && (
        <p className="line bad peek-block">
          <span>{t('못 받은 돈')}</span>
          <strong>{money(unpaid)}</strong>
        </p>
      )}

      {lastNote && (
        <section className="peek-block">
          <h3>{t('지난번 메모')}</h3>
          <p className="pre">{lastNote.note}</p>
        </section>
      )}

      {(upcoming.length > 0 || past.length > 0) && (
        <section className="peek-block">
          <h3>{t('방문')}</h3>
          <ul className="list">
            {[...upcoming, ...past].map((v) => (
              <li key={v.id}>
                <VisitRow visit={v} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="peek-grid">
        <Link className="tile" to={`/pets/${pet.id}`}>
          <Maximize2 aria-hidden="true" /> {t('전체 보기')}
        </Link>
        <Link className="tile" to={`/pets/${pet.id}/edit`}>
          <Pencil aria-hidden="true" /> {t('수정')}
        </Link>
        <button
          type="button"
          className="tile tile-danger"
          onClick={() => {
            close();
            withUndo(t('{name} 고객을 지웠어요', { name: pet.name }), () => mutate((d) => deletePet(d, pet.id)));
          }}
        >
          <Trash2 aria-hidden="true" /> {t('삭제')}
        </button>
      </div>
    </>
  );
}

export function PeekPanel() {
  const peek = usePeek();
  const close = useClose();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const { t } = useI18n();

  useEffect(() => {
    if (!peek) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!peek) return null;
  const full = peek.kind === 'v' ? `/visits/${peek.id}` : `/pets/${peek.id}`;

  return (
    <>
      <div className="peek-backdrop" onClick={close} />
      <aside className="peek" aria-label={t('빠른 보기')}>
        <div className="peek-head">
          <span className="eyebrow">{peek.kind === 'v' ? t('예약') : t('고객')}</span>
          <span className="grow" />
          {pathname !== full && (
            <button type="button" className="icon-btn" onClick={() => nav(full)} aria-label={t('전체 화면으로 열기')} title={t('전체 화면으로 열기')}>
              <Maximize2 size={18} aria-hidden="true" />
            </button>
          )}
          <button type="button" className="icon-btn" onClick={close} aria-label={t('닫기')}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="peek-body" key={`${peek.kind}:${peek.id}`}>
          {peek.kind === 'v' ? <VisitPeek id={peek.id} close={close} /> : <PetPeek id={peek.id} close={close} />}
        </div>
      </aside>
    </>
  );
}
