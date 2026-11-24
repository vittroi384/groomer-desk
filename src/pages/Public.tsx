import type { CSSProperties } from 'react';
import { Portfolio, shopSlug, showcase } from './ShopPage';
import { canHideBrand } from '../admin/logic';
import { LOCAL_TENANT } from '../admin/model';
import { usePlatform } from '../admin/store';
import { LegalLinks } from './Legal';
import { Check, ChevronDown, CircleCheck, Clock } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { formatPhone, freeSlots } from '../data/assist';
import { addDays, nowKey, todayKey, visitState } from '../data/calendar';
import { put, useDb } from '../data/store';
import { useI18n } from '../i18n';
import { newId, type VisitKind } from '../types';
import { Avatar, Chips, Field, KindIcon, PhotoGrid, Tabs, useMoney, useStateLabel, useVisitWhen } from '../ui/kit';

/* 손님이 보는 페이지. 로그인 없이 열리고 관리 메뉴가 없다. */

/** 가족 공용 링크. 가족에게 보여도 되는 것만 나온다(주의점·내 메모·번호·금액 제외). */
export function FamilyPage() {
  const { token = '' } = useParams();
  const db = useDb();
  const { t, fmtDate, fmtDateTime } = useI18n();
  const when = useVisitWhen();
  const label = useStateLabel();
  const pet = db.pets.find((p) => p.shareToken === token);
  if (!pet) return <p className="public-msg">{t('링크가 맞지 않아요. 가게에 다시 물어봐 주세요.')}</p>;

  const now = nowKey();
  const visits = db.visits.filter((v) => v.petId === pet.id && v.status === 'planned').sort((a, b) => b.startAt.localeCompare(a.startAt));

  return (
    <div className="public">
      <header className="public-head">
        {db.settings.shopName && <p className="shop-name">{db.settings.shopName}</p>}
        <Avatar url={pet.photoUrl} name={pet.name} size={112} />
        <h1>{t('{name} 소식', { name: pet.name })}</h1>
        {pet.breed && <p className="muted">{pet.breed}</p>}
      </header>

      {visits.length === 0 && <p className="public-msg">{t('아직 올라온 기록이 없어요.')}</p>}

      {visits.map((v) => {
        const state = visitState(v, now);
        const updates = db.updates.filter((u) => u.visitId === v.id).sort((a, b) => b.at.localeCompare(a.at));
        const r = v.report;
        return (
          <section key={v.id} className="card">
            <div className="visit-head">
              <KindIcon kind={v.kind} />
              <span className="row-body">
                <strong>{v.kind === 'board' ? t('호텔') : t('미용')}</strong>
                <span className="muted">{when(v)}</span>
              </span>
              <span className={`pill pill-${state}`}>{label(state, v.kind)}</span>
            </div>
            {v.familyNote && <p className="pre family-note">{v.familyNote}</p>}
            {(r.coat || r.skin || r.behavior || r.nextDate) && (
              <dl className="report">
                {r.coat && (
                  <>
                    <dt>{t('털 상태')}</dt>
                    <dd>{r.coat}</dd>
                  </>
                )}
                {r.skin && (
                  <>
                    <dt>{t('피부')}</dt>
                    <dd>{r.skin}</dd>
                  </>
                )}
                {r.behavior && (
                  <>
                    <dt>{t('오늘 태도')}</dt>
                    <dd>{r.behavior}</dd>
                  </>
                )}
                {r.nextDate && (
                  <>
                    <dt>{t('다음 권장일')}</dt>
                    <dd>{fmtDate(r.nextDate)}</dd>
                  </>
                )}
              </dl>
            )}
            {v.beforePhotos.length > 0 && (
              <>
                <span className="field-label">{t('미용 전')}</span>
                <PhotoGrid photos={v.beforePhotos} label={t('미용 전')} />
              </>
            )}
            {v.photos.length > 0 && (
              <>
                {v.beforePhotos.length > 0 && <span className="field-label">{t('미용 후')}</span>}
                <PhotoGrid photos={v.photos} label={t('사진')} />
              </>
            )}
            {updates.length > 0 && (
              <ul className="updates">
                {updates.map((u) => (
                  <li key={u.id}>
                    <span className="muted">{fmtDateTime(u.at)}</span>
                    {u.text && <p className="pre">{u.text}</p>}
                    {u.photoUrl && <img className="update-photo" src={u.photoUrl} alt="" loading="lazy" />}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** 손님이 보는 가게 페이지: 소개·영업 시간·가격표를 보고 빈 시간을 골라 예약을 요청한다. intake면 새 손님 등록 양식. */
export function BookPage({ intake = false }: { intake?: boolean }) {
  const db = useDb();
  const { t, fmtTime, fmtDate, lang } = useI18n();
  const money = useMoney();
  const s = db.settings;
  const { slug } = useParams();
  const platform = usePlatform();
  const grooms = db.services.filter((x) => x.active && x.kind === 'groom');
  const boards = db.services.filter((x) => x.active && x.kind === 'board');
  // 앞으로 2주의 날마다 빈 시간을 본다. 처음 들어오면 가장 빠른 빈 날이 골라져 있다.
  const staffId = db.staff.find((x) => x.active)?.id ?? '';
  const slotsOn = (day: string, serviceId: string) =>
    freeSlots(db, { durationMin: db.services.find((x) => x.id === serviceId)?.durationMin || 60, from: day === todayKey() ? nowKey() : `${day}T00:00`, days: 1, staffId, limit: 30 });
  const nextDays = Array.from({ length: 14 }, (_, i) => addDays(todayKey(), i));
  const weekday = (day: string) => new Date(`${day}T00:00`).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-US', { weekday: 'short' });
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({ petName: '', breed: '', ownerName: '', phone: '', kind: 'groom' as VisitKind, serviceId: grooms[0]?.id ?? '', day: nextDays.find((d) => slotsOn(d, grooms[0]?.id ?? '').length > 0) ?? addDays(todayKey(), 1), wish: '', note: '' });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const service = db.services.find((x) => x.id === form.serviceId);
  const slots = form.kind === 'groom' ? slotsOn(form.day, form.serviceId) : [];
  const morning = slots.filter((at) => at.slice(11) < '12:00');
  const afternoon = slots.filter((at) => at.slice(11) >= '12:00');
  const wish = form.kind === 'groom' ? form.wish : `${form.day}T10:00`;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!wish) return;
    put('requests', { id: newId(), at: new Date().toISOString(), status: 'new', intake, petName: form.petName, breed: form.breed, ownerName: form.ownerName, phone: form.phone, kind: form.kind, wish, note: form.note, serviceId: form.serviceId });
    setSent(true);
  };

  // 가게 주소로 들어왔는데 이 가게 주소가 아니면 없는 페이지다.
  if (slug !== undefined && slug !== shopSlug(s)) return <p className="public-msg">{t('찾을 수 없어요')}</p>;

  return (
    <div className="public" style={s.brandColor ? ({ '--brand': s.brandColor, '--brand-bright': s.brandColor } as CSSProperties) : undefined}>
      <header className="public-head">
        {s.logoUrl && <img className="shop-logo" src={s.logoUrl} alt="" />}
        <p className="shop-name">{s.shopName || 'Groomer Desk'}</p>
        <h1>{intake ? t('처음 오시는 분 등록') : t('예약 요청')}</h1>
        {s.shopIntro && <p className="pre shop-intro">{s.shopIntro}</p>}
        <p className="muted">{[`${s.openTime} – ${s.closeTime}`, s.phone, s.address].filter(Boolean).join(' · ')}</p>
      </header>

      {s.showPrices && !sent && (
        <section className="card">
          <div className="card-head">
            <h2>{t('가격')}</h2>
          </div>
          <div className="table">
            {[...grooms, ...boards].map((x) => (
              <div key={x.id} className="tr">
                <span className="grow">{x.name}</span>
                {x.durationMin > 0 && <span className="muted">{t('{n}분', { n: x.durationMin })}</span>}
                <strong className="price-range">
                  {money(x.prices.S)} – {money(x.prices.XL)}
                </strong>
              </div>
            ))}
          </div>
        </section>
      )}

      {s.showPortfolio && !sent && !intake && <Portfolio visits={showcase(db)} />}

      {!s.bookingOpen ? (
        <p className="public-msg">{t('지금은 온라인 예약을 받지 않아요. 전화로 문의해 주세요.')}</p>
      ) : sent ? (
        <div className="card sent">
          <CircleCheck size={48} aria-hidden="true" />
          <h2>{t('요청을 보냈어요')}</h2>
          <p className="muted">{t('가게에서 확인한 뒤 연락드릴게요. 아직 예약이 확정된 건 아니에요.')}</p>
        </div>
      ) : (
        <form className="card" onSubmit={submit}>
          <Tabs
            label={t('종류')}
            value={form.kind}
            onChange={(kind) => set({ kind, serviceId: (kind === 'groom' ? grooms : boards)[0]?.id ?? '', wish: '' })}
            options={[
              { value: 'groom', label: t('미용') },
              { value: 'board', label: t('호텔') },
            ]}
          />
          {form.kind === 'groom' && grooms.length > 0 && (
            <>
              <span className="field-label">{t('서비스')}</span>
              <Chips label={t('서비스')} value={[form.serviceId]} onChange={(v) => v[0] && set({ serviceId: v[0], wish: '' })} options={grooms.map((x) => ({ value: x.id, label: x.name }))} />
            </>
          )}
          {form.kind === 'board' && (
            <Field label={t('맡기는 날')}>
              <input type="date" value={form.day} min={todayKey()} onChange={(e) => set({ day: e.target.value, wish: '' })} required />
            </Field>
          )}
          {form.kind === 'groom' && (
            <>
              <span className="field-label">{t('날짜')}</span>
              <div className="day-strip" role="group" aria-label={t('날짜')}>
                {nextDays.map((d, i) => {
                  const open = slotsOn(d, form.serviceId).length > 0;
                  return (
                    <button key={d} type="button" className={`day-btn${form.day === d ? ' on' : ''}`} aria-pressed={form.day === d} disabled={!open} onClick={() => set({ day: d, wish: '' })}>
                      <span>{i === 0 ? t('오늘') : i === 1 ? t('내일') : weekday(d)}</span>
                      <strong>{Number(d.slice(8))}</strong>
                      <small>{open ? t('가능') : t('마감')}</small>
                    </button>
                  );
                })}
              </div>
              <details className="more inline other-day" open={!nextDays.includes(form.day)}>
                <summary>{t('더 뒤 날짜 고르기')}</summary>
                <input type="date" aria-label={t('날짜')} value={form.day} min={todayKey()} onChange={(e) => e.target.value && set({ day: e.target.value, wish: '' })} />
              </details>
              <span className="field-label">
                {t('시간')} · {fmtDate(form.day)}
              </span>
              {slots.length === 0 ? (
                <p className="muted slot-none">{t('{date}에는 빈 시간이 없어요', { date: fmtDate(form.day) })}</p>
              ) : (
                <SlotPicker
                  value={form.wish}
                  onChange={(wish) => set({ wish })}
                  groups={[
                    { label: t('오전'), slots: morning },
                    { label: t('오후'), slots: afternoon },
                  ]}
                />
              )}
            </>
          )}
          <div className="fields">
            <Field label={t('반려동물 이름')} className="half">
              <input value={form.petName} onChange={(e) => set({ petName: e.target.value })} required />
            </Field>
            <Field label={t('품종')} className="half">
              <input value={form.breed} onChange={(e) => set({ breed: e.target.value })} />
            </Field>
            <Field label={t('보호자 이름')} className="half">
              <input value={form.ownerName} onChange={(e) => set({ ownerName: e.target.value })} required autoComplete="name" />
            </Field>
            <Field label={t('전화번호')} className="half">
              <input type="tel" inputMode="tel" value={form.phone} onChange={(e) => set({ phone: formatPhone(e.target.value) })} required autoComplete="tel" />
            </Field>
            <Field label={t('전할 말')}>
              <textarea rows={3} value={form.note} onChange={(e) => set({ note: e.target.value })} />
            </Field>
          </div>
          {form.kind === 'groom' && form.wish && (
            <p className="pick-summary" role="status">
              <strong>
                {fmtDate(form.wish)} {fmtTime(form.wish)}
              </strong>
              <span className="muted">{[service?.name, service?.durationMin ? t('약 {n}분', { n: service.durationMin }) : ''].filter(Boolean).join(' · ')}</span>
            </p>
          )}
          <label className="check consent">
            <input type="checkbox" required />
            <span>
              {t('예약을 위해 이름·전화번호·반려동물 정보를 {shop}에 알리는 데 동의해요.', { shop: s.shopName || t('가게') })}{' '}
              <Link to="/privacy" target="_blank">
                {t('자세히')}
              </Link>
            </span>
          </label>
          <button className="btn btn-primary btn-big" disabled={!wish}>
            {form.kind === 'groom' && !form.wish ? t('시간을 골라 주세요') : t('요청 보내기')}
          </button>
        </form>
      )}
      <LegalLinks />
      {!(s.hideBrand && canHideBrand(platform, LOCAL_TENANT)) && <p className="powered">Powered by {platform.settings.serviceName}</p>}
    </div>
  );
}

/** 빈 시간을 한 칸에서 고른다. 누르면 아래로 펼쳐지고, 고르면 닫힌다. */
function SlotPicker({ value, onChange, groups }: { value: string; onChange: (at: string) => void; groups: { label: string; slots: string[] }[] }) {
  const { t, fmtTime } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const count = groups.reduce((n, g) => n + g.slots.length, 0);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className={`slot-picker${open ? ' open' : ''}`} ref={ref}>
      <button type="button" className={`slot-trigger${value ? ' picked-time' : ''}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Clock size={20} aria-hidden="true" />
        <span className="grow">{value ? fmtTime(value) : t('시간 고르기')}</span>
        {!value && <span className="slot-count">{t('빈 시간 {n}개', { n: count })}</span>}
        <ChevronDown size={20} aria-hidden="true" className="slot-caret" />
      </button>
      {open && (
        <div className="slot-panel" role="listbox" aria-label={t('시간')}>
          {groups
            .filter((g) => g.slots.length > 0)
            .map((g) => (
              <div key={g.label} className="slot-group" role="group" aria-label={g.label}>
                <span className="eyebrow">{g.label}</span>
                <div className="slot-grid">
                  {g.slots.map((at) => (
                    <button key={at} type="button" role="option" aria-selected={value === at} className={`slot-opt${value === at ? ' on' : ''}`} onClick={() => (onChange(at), setOpen(false))}>
                      {value === at && <Check size={16} aria-hidden="true" />}
                      {fmtTime(at)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
