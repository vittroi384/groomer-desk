import { collect, undoPayment } from '../services/flows';
import { useService } from '../services/registry';
import { CalendarSearch, Camera, Droplets, History, Footprints, LogIn, LogOut, Pill, Printer, Repeat, Send, TriangleAlert, Utensils } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { addRecurring, deleteVisits, saveVisit } from '../data/actions';
import { addDays, addMinutes, daysBetween, nowKey, todayKey, visitState } from '../data/calendar';
import { blankVisit } from '../data/defaults';
import { familyBookings, freeSlots, lastVisitTemplate } from '../data/assist';
import { conflicts, overCapacityDays, packageLeft, serviceMinutes, visitPaid, visitTotal } from '../data/logic';
import { pickPhoto } from '../data/photo';
import { petCards, searchCards } from '../data/search';
import { mutate, put, remove, useDb } from '../data/store';
import { useI18n } from '../i18n';
import { newId, type CareType, type PayMethod, type Payment, type TemplateKey, type Visit, type VisitKind } from '../types';
import { Avatar, Card, Chips, Field, Page, PhotoGrid, StatePill, Tabs, useBack, useMoney } from '../ui/kit';
import { toast, withUndo } from '../ui/feedback';
import { SendDialog } from './Messages';

const NIGHTS = [1, 2, 3, 5, 7];
const CARE: { type: CareType; label: string; icon: typeof Utensils }[] = [
  { type: 'meal', label: '밥', icon: Utensils },
  { type: 'med', label: '약', icon: Pill },
  { type: 'walk', label: '산책', icon: Footprints },
  { type: 'potty', label: '배변', icon: Droplets },
];

export function VisitPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const db = useDb();
  const { t, fmtDate, fmtDateTime, fmtTime } = useI18n();
  const money = useMoney();
  const saved = id ? db.visits.find((v) => v.id === id) : undefined;

  const [visit, setVisit] = useState<Visit>(() => {
    if (saved) return saved;
    const day = params.get('date');
    const kind: VisitKind = params.get('kind') === 'board' ? 'board' : 'groom';
    const startAt = day ? `${day}T${params.get('time') ?? '10:00'}` : nowKey();
    const petId = params.get('pet') ?? '';
    // 주소에 repeat=1이 붙어 오면 지난번 서비스·담당을 미리 채운다.
    const again = params.get('repeat') && petId ? lastVisitTemplate(db, petId, kind, nowKey()) : null;
    return blankVisit({
      petId,
      kind,
      startAt,
      endAt: kind === 'board' ? addDays(startAt, 1) : '',
      staffId: again?.staffId || (db.staff.find((s) => s.active)?.id ?? ''),
      serviceIds: again?.serviceIds ?? [],
      note: again?.note ?? '',
    });
  });
  // 입실·퇴실처럼 바로 저장되는 값은 저장본을 따라간다.
  useEffect(() => {
    if (saved) setVisit((v) => ({ ...v, checkedInAt: saved.checkedInAt, checkedOutAt: saved.checkedOutAt }));
  }, [saved?.checkedInAt, saved?.checkedOutAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const [petQuery, setPetQuery] = useState('');
  const [problem, setProblem] = useState('');
  const [endTouched, setEndTouched] = useState(Boolean(saved));
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PayMethod>('card');
  const cardPay = useService('cardPay');
  const [paying, setPaying] = useState(false);
  const [updateText, setUpdateText] = useState('');
  const [updatePhoto, setUpdatePhoto] = useState('');
  const [sending, setSending] = useState<TemplateKey | null>(null);
  const [repeat, setRepeat] = useState({ weeks: db.settings.rebookWeeks, count: 3 });
  const back = useBack('/calendar');
  const [slots, setSlots] = useState<string[] | null>(null);
  const [together, setTogether] = useState<string[]>([]);

  if (id && !saved) return <Page title={t('찾을 수 없어요')} back>{null}</Page>;

  const set = (patch: Partial<Visit>) => setVisit((v) => ({ ...v, ...patch }));
  const pet = db.pets.find((p) => p.id === visit.petId);
  const contacts = pet ? db.contacts.filter((c) => c.familyId === pet.familyId) : [];
  const isBoard = visit.kind === 'board';
  const now = nowKey();
  const today = todayKey();
  const mainServices = db.services.filter((s) => s.active && s.kind === visit.kind);
  const addons = db.services.filter((s) => s.active && s.kind === 'addon');
  const size = pet?.size ?? 'S';

  // 미용은 고른 서비스 시간만큼 끝 시각을 채운다(직접 고치기 전까지).
  const withAutoEnd = (v: Visit): Visit => (v.kind === 'groom' && !endTouched ? { ...v, endAt: addMinutes(v.startAt, serviceMinutes(db, v.serviceIds) || 60) } : v);
  const draft = withAutoEnd(visit);

  const total = visitTotal(db, draft);
  const paid = id ? visitPaid(db, id) : 0;
  const balance = total - paid;
  const clash = pet ? conflicts(db, draft) : [];
  const over = overCapacityDays(db, draft);
  const badVaccines = pet && isBoard ? pet.vaccines.filter((v) => v.expires && daysBetween(today, v.expires) < 0) : [];
  const packs = pet ? db.packageSales.filter((s) => s.familyId === pet.familyId && draft.serviceIds.includes(s.serviceId) && (packageLeft(db, s.id) > 0 || s.id === draft.packageSaleId)) : [];
  const state = visitState(draft, now);
  // 끝난 예약은 돈 받는 일이 먼저라 결제를 위로 올린다.
  const settle = Boolean(id) && (state === 'done' || state === 'noshow') && balance > 0;
  const siblings = pet ? db.pets.filter((x) => x.familyId === pet.familyId && x.id !== pet.id) : [];
  const again = pet && !id ? lastVisitTemplate(db, pet.id, visit.kind, now) : null;
  const findSlots = () =>
    setSlots(slots ? null : freeSlots(db, { durationMin: serviceMinutes(db, visit.serviceIds) || 60, from: now, days: 14, staffId: visit.staffId, limit: 8, ignoreId: visit.id }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.petId) return setProblem(t('고객을 골라 주세요.'));
    if (isBoard && draft.endAt && draft.endAt < draft.startAt) return setProblem(t('퇴실이 입실보다 빨라요.'));
    mutate((d) => saveVisit(d, draft));
    // 같이 고른 가족의 다른 아이들도 이어서 잡는다.
    if (!id && together.length > 0) mutate((d) => familyBookings(d, draft, together).reduce((acc, v) => saveVisit(acc, v), d));
    toast(t('저장했어요'));
    if (id) back();
    else nav(`/visits/${draft.id}`, { replace: true });
  };

  const del = () => {
    withUndo(t('예약을 지웠어요'), () => mutate((d) => deleteVisits(d, new Set([draft.id]))));
    back();
  };

  const pay = async (kind: 'payment' | 'deposit') => {
    const amount = Number(payAmount) || (kind === 'deposit' ? db.settings.depositDefault : balance);
    if (!pet || amount <= 0 || paying) return;
    setPaying(true);
    const res = await collect(cardPay, { id: newId(), visitId: draft.id, familyId: pet.familyId, amount, method: payMethod, kind, at: now, memo: '', title: pet.name, currency: db.settings.currency });
    setPaying(false);
    if (!res.ok) {
      toast(res.reason === 'cancelled' ? t('결제를 취소했어요') : t('결제하지 못했어요. {detail}', { detail: res.detail }));
      return;
    }
    put('payments', res.payment);
    setPayAmount('');
  };

  /** 받은 돈 되돌리기: 손으로 적은 것은 지우고, 실제로 결제한 것은 환불을 넣는다. */
  const unpay = async (p: Payment) => {
    const res = await undoPayment(cardPay, p, newId(), now);
    if (!res.ok) {
      toast(t('환불하지 못했어요. {detail}', { detail: res.detail }));
      return;
    }
    if (res.remove) remove('payments', p.id);
    else put('payments', res.refund);
  };

  const stamp = (patch: Partial<Visit>) => saved && put('visits', { ...saved, ...patch });

  return (
    <Page
      title={id ? (pet?.name ?? t('예약')) : t('새 예약')}
      sub={id ? fmtDateTime(draft.startAt) : undefined}
      back
      actions={id ? <StatePill visit={draft} /> : undefined}
    >
      <form onSubmit={submit} className="form">
        <div className={`grid-2${settle ? ' settle' : ''}`}>
          <div>
            <Tabs
              label={t('종류')}
              value={visit.kind}
              onChange={(kind) => set({ kind, serviceIds: visit.serviceIds.filter((sid) => db.services.find((s) => s.id === sid)?.kind === 'addon'), endAt: kind === 'board' ? addDays(visit.startAt, 1) : '' })}
              options={[
                { value: 'groom', label: t('미용') },
                { value: 'board', label: t('호텔') },
              ]}
            />

            <Card>
              {pet ? (
                <div className="picked">
                  <Avatar url={pet.photoUrl} name={pet.name} />
                  <span className="row-body">
                    <strong>{pet.name}</strong>
                    <span className="muted">{[pet.breed, pet.size].filter(Boolean).join(' · ')}</span>
                  </span>
                  <Link className="btn btn-small" to={`/pets/${pet.id}`}>
                    {t('고객 보기')}
                  </Link>
                  {!id && (
                    <button type="button" className="btn btn-small" onClick={() => set({ petId: '', dropoffContactId: '', pickupContactId: '' })}>
                      {t('바꾸기')}
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <input type="search" placeholder={t('고객 찾기')} aria-label={t('고객 찾기')} value={petQuery} onChange={(e) => setPetQuery(e.target.value)} autoFocus />
                  <ul className="pick-list">
                    {searchCards(petCards(db), petQuery)
                      .slice(0, 6)
                      .map((c) => (
                        <li key={c.pet.id}>
                          <button type="button" className="row" onClick={() => set({ petId: c.pet.id })}>
                            <Avatar url={c.pet.photoUrl} name={c.pet.name} size={36} />
                            <span className="row-body">
                              <strong>{c.pet.name}</strong>
                              <span className="muted">{c.family.name}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                  </ul>
                  {db.pets.length === 0 && (
                    <Link className="btn btn-soft btn-block" to="/pets/new">
                      {t('고객 추가')}
                    </Link>
                  )}
                </>
              )}
              {pet && !id && siblings.length > 0 && (
                <div className="together">
                  <span className="field-label">{t('같이 예약할 가족')}</span>
                  <Chips label={t('같이 예약할 가족')} multi value={together} onChange={setTogether} options={siblings.map((x) => ({ value: x.id, label: x.name }))} />
                </div>
              )}
              {pet?.caution && (
                <p className="caution compact">
                  <TriangleAlert size={18} aria-hidden="true" />
                  <span>{pet.caution}</span>
                </p>
              )}
            </Card>

            <Card title={t('언제')}>
              <div className="fields when">
                <Field label={isBoard ? t('입실') : t('시작')} className="half">
                  <input type="datetime-local" value={visit.startAt} onChange={(e) => set({ startAt: e.target.value })} required />
                </Field>
                <Field label={isBoard ? t('퇴실') : t('끝')} className="half">
                  <input type="datetime-local" value={draft.endAt} min={visit.startAt} onChange={(e) => (setEndTouched(true), set({ endAt: e.target.value }))} />
                </Field>
              </div>
              <div className="chips-pick">
                <button type="button" className="chip-btn" onClick={() => set({ startAt: now })}>
                  {t('지금')}
                </button>
                <button type="button" className="chip-btn" onClick={() => set({ startAt: addDays(visit.startAt.slice(0, 10) === today ? visit.startAt : `${today}T${visit.startAt.slice(11)}`, 1) })}>
                  {t('내일')}
                </button>
                {isBoard &&
                  NIGHTS.map((n) => (
                    <button key={n} type="button" className={`chip-btn${visit.endAt === addDays(visit.startAt, n) ? ' on' : ''}`} onClick={() => set({ endAt: addDays(visit.startAt, n) })}>
                      {t('{n}박', { n })}
                    </button>
                  ))}
              </div>
              {!isBoard && (
                <button type="button" className="btn btn-soft btn-block find-slots" onClick={findSlots} aria-expanded={slots !== null}>
                  <CalendarSearch size={18} aria-hidden="true" /> {t('빈 시간 찾기')}
                </button>
              )}
              {slots && !isBoard && (
                <div className="chips-pick slot-list" role="group" aria-label={t('빈 시간')}>
                  {slots.length === 0 && <span className="muted">{t('2주 안에 빈 시간이 없어요')}</span>}
                  {slots.map((at) => (
                    <button key={at} type="button" className={`chip-btn${visit.startAt === at ? ' on' : ''}`} onClick={() => (setEndTouched(false), set({ startAt: at }))}>
                      {fmtDateTime(at)}
                    </button>
                  ))}
                </div>
              )}
              {clash.length > 0 && <p className="notice">{t('같은 시간에 다른 예약이 있어요: {names}', { names: clash.map((c) => db.pets.find((p) => p.id === c.petId)?.name).join(', ') })}</p>}
              {over.length > 0 && <p className="notice">{t('호텔 정원({n}마리)을 넘는 날이 있어요: {days}', { n: db.settings.boardCapacity, days: over.map(fmtDate).join(', ') })}</p>}
              {badVaccines.length > 0 && <p className="notice">{t('만료된 예방접종이 있어요: {names}', { names: badVaccines.map((v) => v.name).join(', ') })}</p>}
              {db.staff.length > 0 && (
                <Field label={t('담당')}>
                  <select value={visit.staffId} onChange={(e) => set({ staffId: e.target.value })}>
                    <option value="">—</option>
                    {db.staff
                      .filter((s) => s.active || s.id === visit.staffId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </Field>
              )}
              {isBoard && (
                <div className="fields">
                  <Field label={t('방')} className="half">
                    <input value={visit.room} onChange={(e) => set({ room: e.target.value })} />
                  </Field>
                  <Field label={t('가져온 물건')} className="half">
                    <input value={visit.belongings} onChange={(e) => set({ belongings: e.target.value })} placeholder={t('사료, 담요, 리드줄')} />
                  </Field>
                </div>
              )}
            </Card>

            <Card title={t('서비스')}>
              {again && (
                <button type="button" className="again" onClick={() => set({ serviceIds: again.serviceIds, staffId: again.staffId || visit.staffId, note: visit.note || again.note })}>
                  <History size={18} aria-hidden="true" />
                  <span className="row-body">
                    <strong>{t('지난번처럼')}</strong>
                    <span className="muted clamp">
                      {again.serviceIds.map((sid) => db.services.find((x) => x.id === sid)?.name).join(', ')} · {fmtDate(again.at)}
                    </span>
                  </span>
                </button>
              )}
              <Chips
                label={t('서비스')}
                multi
                value={visit.serviceIds}
                onChange={(serviceIds) => set({ serviceIds })}
                options={[...mainServices, ...addons].map((s) => ({ value: s.id, label: s.name, hint: money(s.prices[size]) }))}
              />
              {packs.length > 0 && (
                <Field label={t('횟수권으로 내기')}>
                  <select value={visit.packageSaleId} onChange={(e) => set({ packageSaleId: e.target.value })}>
                    <option value="">{t('쓰지 않음')}</option>
                    {packs.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({t('{n}회 남음', { n: packageLeft(db, s.id) })})
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {db.products.length > 0 && (
                <>
                  <span className="field-label">{t('같이 판 상품')}</span>
                  <Chips
                    label={t('같이 판 상품')}
                    multi
                    value={visit.productLines.map((l) => l.productId)}
                    onChange={(ids) => set({ productLines: ids.map((pid) => visit.productLines.find((l) => l.productId === pid) ?? { productId: pid, qty: 1, price: db.products.find((p) => p.id === pid)?.price ?? 0 }) })}
                    options={db.products.map((p) => ({ value: p.id, label: p.name, hint: money(p.price) }))}
                  />
                </>
              )}
              <div className="fields">
                <Field label={t('할인')} className="half">
                  <input type="number" inputMode="decimal" min="0" value={visit.discount || ''} onChange={(e) => set({ discount: Number(e.target.value) || 0 })} />
                </Field>
                <Field label={t('팁')} className="half">
                  <input type="number" inputMode="decimal" min="0" value={visit.tip || ''} onChange={(e) => set({ tip: Number(e.target.value) || 0 })} />
                </Field>
                <Field label={t('금액 직접 정하기')}>
                  <input type="number" inputMode="decimal" min="0" value={visit.priceOverride ?? ''} onChange={(e) => set({ priceOverride: e.target.value === '' ? null : Number(e.target.value) })} />
                </Field>
              </div>
              <p className="total">
                <span>{t('합계')}</span>
                <strong>{money(total)}</strong>
              </p>
            </Card>
          </div>

          <div>
            <div className={settle ? 'pay-first' : undefined}>
            {id && saved && (
              <Card title={t('진행')}>
                <div className="btn-row">
                  <button type="button" className={`btn ${saved.checkedInAt || state === 'done' ? '' : 'btn-primary'}`} onClick={() => stamp({ checkedInAt: saved.checkedInAt ? '' : now })}>
                    <LogIn size={18} aria-hidden="true" />
                    {saved.checkedInAt ? `${isBoard ? t('입실') : t('도착')} ${fmtTime(saved.checkedInAt)}` : isBoard ? t('입실 처리') : t('도착 처리')}
                  </button>
                  <button type="button" className={`btn ${saved.checkedInAt && !saved.checkedOutAt ? 'btn-primary' : ''}`} onClick={() => stamp({ checkedOutAt: saved.checkedOutAt ? '' : now })}>
                    <LogOut size={18} aria-hidden="true" />
                    {saved.checkedOutAt ? `${isBoard ? t('퇴실') : t('완료')} ${fmtTime(saved.checkedOutAt)}` : isBoard ? t('퇴실 처리') : t('완료 처리')}
                  </button>
                </div>
                {pet && (
                  <div className="btn-row">
                    {state !== 'done' && (
                      <button type="button" className="btn btn-soft" onClick={() => setSending('confirm')}>
                        <Send size={18} aria-hidden="true" /> {t('예약 확인 보내기')}
                      </button>
                    )}
                    <button type="button" className="btn btn-soft" onClick={() => setSending('ready')}>
                      <Send size={18} aria-hidden="true" /> {t('데리러 오세요 보내기')}
                    </button>
                  </div>
                )}
                {state === 'done' && pet && !isBoard && (
                  <Link className="btn btn-block" to={`/visits/new?pet=${pet.id}&kind=groom&date=${addDays(today, db.settings.rebookWeeks * 7)}&time=${draft.startAt.slice(11)}`}>
                    <Repeat size={18} aria-hidden="true" /> {t('{n}주 뒤 다음 예약 잡기', { n: db.settings.rebookWeeks })}
                  </Link>
                )}
              </Card>
            )}

            {id && pet && (
              <Card title={t('결제')}>
                <p className="line">
                  <span>{t('합계')}</span>
                  <strong>{money(total)}</strong>
                </p>
                <p className="line">
                  <span>{t('받은 돈')}</span>
                  <strong>{money(paid)}</strong>
                </p>
                <p className={`line ${balance > 0 ? 'bad' : 'good'}`}>
                  <span>{balance > 0 ? t('남은 돈') : t('다 받았어요')}</span>
                  <strong>{money(Math.max(0, balance))}</strong>
                </p>
                <Chips
                  label={t('결제 수단')}
                  value={[payMethod]}
                  onChange={(v) => v[0] && setPayMethod(v[0])}
                  options={[
                    { value: 'card', label: t('카드') },
                    { value: 'cash', label: t('현금') },
                    { value: 'transfer', label: t('계좌이체') },
                  ]}
                />
                <div className="inline-add">
                  <input type="number" inputMode="decimal" min="0" placeholder={money(Math.max(0, balance))} aria-label={t('받은 금액')} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
                  <button type="button" className="btn btn-primary" onClick={() => pay('payment')}>
                    {t('받음')}
                  </button>
                  <button type="button" className="btn" onClick={() => pay('deposit')}>
                    {t('예약금')}
                  </button>
                </div>
                <Link className="btn btn-block" to={`/visits/${id}/receipt`}>
                  <Printer size={18} aria-hidden="true" /> {t('영수증')}
                </Link>
                {db.payments
                  .filter((p) => p.visitId === id)
                  .map((p) => (
                    <p key={p.id} className="line small">
                      <span>
                        {fmtDateTime(p.at)} · {t({ cash: '현금', card: '카드', transfer: '계좌이체' }[p.method])}
                        {p.kind === 'deposit' && ` · ${t('예약금')}`}
                        {p.kind === 'refund' && ` · ${t('환불')}`}
                      </span>
                      <span>
                        {money(p.kind === 'refund' ? -p.amount : p.amount)}{' '}
                        {p.kind !== 'refund' && !db.payments.some((x) => x.kind === 'refund' && x.memo === p.id) && (
                          <button type="button" className="link" onClick={() => unpay(p)}>
                            {p.ref ? t('환불') : t('지우기')}
                          </button>
                        )}
                      </span>
                    </p>
                  ))}
              </Card>
            )}
            </div>

            <Card title={t('사진·메모')}>
              <span className="field-label">{t('미용 전')}</span>
              <PhotoGrid photos={visit.beforePhotos} onChange={(beforePhotos) => set({ beforePhotos })} label={t('사진 추가')} />
              <span className="field-label">{isBoard ? t('사진') : t('미용 후')}</span>
              <PhotoGrid photos={visit.photos} onChange={(photos) => set({ photos })} label={t('사진 추가')} />
              {visit.photos.length > 0 && (
                <label className="check">
                  <input type="checkbox" checked={visit.showcase} onChange={(e) => set({ showcase: e.target.checked })} />
                  {t('예약 페이지에 올리기 (사진 동의 받음)')}
                </label>
              )}
              <Field label={t('가족에게 남길 말')}>
                <textarea rows={2} value={visit.familyNote} onChange={(e) => set({ familyNote: e.target.value })} />
              </Field>
              <Field label={t('내 메모')}>
                <textarea rows={2} value={visit.note} onChange={(e) => set({ note: e.target.value })} />
              </Field>
            </Card>

            {!isBoard && (
              <details className="card more" open={Boolean(visit.report.coat || visit.report.skin || visit.report.behavior || visit.report.summary)}>
                <summary>{t('미용 리포트')}</summary>
                <div className="fields">
                  <Field label={t('털 상태')} className="half">
                    <input value={visit.report.coat} onChange={(e) => set({ report: { ...visit.report, coat: e.target.value } })} />
                  </Field>
                  <Field label={t('피부')} className="half">
                    <input value={visit.report.skin} onChange={(e) => set({ report: { ...visit.report, skin: e.target.value } })} />
                  </Field>
                  <Field label={t('오늘 태도')} className="half">
                    <input value={visit.report.behavior} onChange={(e) => set({ report: { ...visit.report, behavior: e.target.value } })} />
                  </Field>
                  <Field label={t('다음 권장일')} className="half">
                    <input type="date" value={visit.report.nextDate} onChange={(e) => set({ report: { ...visit.report, nextDate: e.target.value } })} />
                  </Field>
                </div>
                <button type="button" className="chip-btn" onClick={() => set({ report: { ...visit.report, nextDate: addDays(visit.startAt.slice(0, 10), db.settings.rebookWeeks * 7) } })}>
                  {t('{n}주 뒤', { n: db.settings.rebookWeeks })}
                </button>
              </details>
            )}

            <details className="card more" open={Boolean(visit.dropoffContactId || visit.pickupContactId || visit.status !== 'planned')}>
              <summary>{t('더 적기')}</summary>
              {contacts.length > 0 && (
                <>
                  <span className="field-label">{t('맡긴 사람')}</span>
                  <Chips label={t('맡긴 사람')} value={[visit.dropoffContactId]} onChange={(v) => set({ dropoffContactId: v[0] ?? '' })} options={contacts.map((c) => ({ value: c.id, label: c.label || c.name || c.phone }))} />
                  <span className="field-label">{t('찾으러 올 사람')}</span>
                  <Chips label={t('찾으러 올 사람')} value={[visit.pickupContactId]} onChange={(v) => set({ pickupContactId: v[0] ?? '' })} options={contacts.filter((c) => c.pickupOk).map((c) => ({ value: c.id, label: c.label || c.name || c.phone }))} />
                </>
              )}
              <span className="field-label">{t('상태')}</span>
              <Chips
                label={t('상태')}
                value={[visit.status]}
                onChange={(v) => set({ status: v[0] ?? 'planned' })}
                options={[
                  { value: 'planned', label: t('정상') },
                  { value: 'cancelled', label: t('취소') },
                  { value: 'noshow', label: t('노쇼') },
                ]}
              />
              {id && (
                <>
                  <span className="field-label">{t('반복 예약')}</span>
                  <div className="inline-add">
                    <select aria-label={t('간격')} value={repeat.weeks} onChange={(e) => setRepeat({ ...repeat, weeks: Number(e.target.value) })}>
                      {[2, 3, 4, 5, 6, 8, 10, 12].map((w) => (
                        <option key={w} value={w}>
                          {t('{n}주마다', { n: w })}
                        </option>
                      ))}
                    </select>
                    <select aria-label={t('횟수')} value={repeat.count} onChange={(e) => setRepeat({ ...repeat, count: Number(e.target.value) })}>
                      {[1, 2, 3, 4, 6, 12].map((c) => (
                        <option key={c} value={c}>
                          {t('{n}번 더', { n: c })}
                        </option>
                      ))}
                    </select>
                    <button type="button" className="btn" onClick={() => saved && withUndo(t('{n}번 더 잡았어요.', { n: repeat.count }), () => mutate((d) => addRecurring(d, saved, repeat.weeks, repeat.count)))}>
                      {t('잡기')}
                    </button>
                  </div>
                  <button type="button" className="btn btn-danger btn-block" onClick={del}>
                    {t('이 예약 삭제')}
                  </button>
                </>
              )}
            </details>

            {id && isBoard && (
              <Card title={t('돌봄 기록')}>
                {pet && (pet.feeding || pet.medication) && (
                  <p className="notice">
                    {pet.feeding && <>{t('먹이는 법')}: {pet.feeding} </>}
                    {pet.medication && <>{t('먹는 약')}: {pet.medication}</>}
                  </p>
                )}
                <div className="care-buttons">
                  {CARE.map((c) => (
                    <button key={c.type} type="button" className="care-btn" onClick={() => put('careLogs', { id: newId(), visitId: id, at: nowKey(), type: c.type, note: '' })}>
                      <c.icon aria-hidden="true" />
                      {t(c.label)}
                    </button>
                  ))}
                </div>
                <ul className="care-log">
                  {db.careLogs
                    .filter((c) => c.visitId === id)
                    .sort((a, b) => b.at.localeCompare(a.at))
                    .slice(0, 12)
                    .map((c) => (
                      <li key={c.id}>
                        <span>{t(CARE.find((x) => x.type === c.type)?.label ?? '')}</span>
                        <span className="muted">{fmtDateTime(c.at)}</span>
                        <button type="button" className="link" onClick={() => remove('careLogs', c.id)}>
                          {t('지우기')}
                        </button>
                      </li>
                    ))}
                </ul>
              </Card>
            )}

            {id && isBoard && (
              <Card title={t('가족에게 보내는 소식')}>
                <textarea rows={2} placeholder={t('밥 잘 먹고 산책했어요')} aria-label={t('소식')} value={updateText} onChange={(e) => setUpdateText(e.target.value)} />
                {updatePhoto && <img className="update-photo" src={updatePhoto} alt="" />}
                <div className="btn-row">
                  <label className="btn btn-soft">
                    <Camera size={18} aria-hidden="true" />
                    {t('사진 고르기')}
                    <input type="file" accept="image/*" hidden onChange={async (e) => e.target.files?.[0] && setUpdatePhoto(await pickPhoto(e.target.files[0]))} />
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      if (!updateText.trim() && !updatePhoto) return;
                      put('updates', { id: newId(), visitId: id, at: new Date().toISOString(), text: updateText.trim(), photoUrl: updatePhoto });
                      setUpdateText('');
                      setUpdatePhoto('');
                    }}
                  >
                    <Send size={18} aria-hidden="true" />
                    {t('올리기')}
                  </button>
                </div>
                <ul className="updates">
                  {db.updates
                    .filter((u) => u.visitId === id)
                    .sort((a, b) => b.at.localeCompare(a.at))
                    .map((u) => (
                      <li key={u.id}>
                        <span className="muted">{fmtDateTime(u.at)}</span>
                        {u.text && <p className="pre">{u.text}</p>}
                        {u.photoUrl && <img className="update-photo" src={u.photoUrl} alt="" />}
                        <button type="button" className="link" onClick={() => remove('updates', u.id)}>
                          {t('지우기')}
                        </button>
                      </li>
                    ))}
                </ul>
              </Card>
            )}
          </div>
        </div>

        <div className="savebar">
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
          <button className="btn btn-primary btn-big">{id ? t('저장') : t('예약 저장')}</button>
        </div>
      </form>

      {sending && pet && <SendDialog pet={pet} templateKey={sending} visit={draft} refId={draft.id} onClose={() => setSending(null)} />}
    </Page>
  );
}
