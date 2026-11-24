import { copyText } from '../data/clip';
import { BedDouble, Check, Clock, ExternalLink, Gift, Link2, MessageCircle, Pencil, Phone, Scissors, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { nowKey, todayKey, visitState, daysBetween } from '../data/calendar';
import { loyalty, packageLeft, petVisits, visitBalance, visitTotal } from '../data/logic';
import { digits } from '../data/search';
import { put, remove, useDb } from '../data/store';
import { useI18n } from '../i18n';
import { newId, type Agreement } from '../types';
import { Avatar, Card, Empty, Field, Modal, Page, PetBadges, SignaturePad, Tabs, useMoney, VisitRow } from '../ui/kit';
import { PhotoAlbum } from './Extras';

type Tab = 'overview' | 'history' | 'photos' | 'health' | 'docs' | 'pay';

function SignDialog({ petId, agreements, onClose }: { petId: string; agreements: Agreement[]; onClose: () => void }) {
  const { t } = useI18n();
  const [agreementId, setAgreementId] = useState(agreements[0]?.id ?? '');
  const [signerName, setSignerName] = useState('');
  const [dataUrl, setDataUrl] = useState('');
  const agreement = agreements.find((a) => a.id === agreementId);
  const save = () => {
    if (!agreement || !dataUrl || !signerName.trim()) return;
    put('signatures', { id: newId(), agreementId, agreementName: agreement.name, petId, signerName: signerName.trim(), dataUrl, at: new Date().toISOString() });
    onClose();
  };
  return (
    <Modal
      title={t('동의서 서명 받기')}
      onClose={onClose}
      footer={
        <>
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>
            {t('취소')}
          </button>
          <button type="button" className="btn btn-primary" disabled={!dataUrl || !signerName.trim()} onClick={save}>
            {t('서명 저장')}
          </button>
        </>
      }
    >
      <Field label={t('동의서')}>
        <select value={agreementId} onChange={(e) => setAgreementId(e.target.value)}>
          {agreements.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </Field>
      <p className="agreement-body">{agreement?.body}</p>
      <Field label={t('서명하는 분 이름')}>
        <input value={signerName} onChange={(e) => setSignerName(e.target.value)} />
      </Field>
      <span className="field-label">{t('서명')}</span>
      <SignaturePad onChange={setDataUrl} />
    </Modal>
  );
}

export function PetDetail() {
  const { id = '' } = useParams();
  const db = useDb();
  const { t, fmtDate, fmtDateTime } = useI18n();
  const money = useMoney();
  const [tab, setTab] = useState<Tab>('overview');
  const [copied, setCopied] = useState(false);
  const [signing, setSigning] = useState(false);
  const [incident, setIncident] = useState('');

  const pet = db.pets.find((p) => p.id === id);
  if (!pet) return <Page title={t('찾을 수 없어요')} back>{null}</Page>;

  const now = nowKey();
  const today = todayKey();
  const family = db.families.find((f) => f.id === pet.familyId);
  const contacts = db.contacts.filter((c) => c.familyId === pet.familyId);
  const siblings = db.pets.filter((p) => p.familyId === pet.familyId && p.id !== pet.id);
  const visits = petVisits(db, pet.id);
  const upcoming = visits.filter((v) => ['planned', 'active'].includes(visitState(v, now))).reverse();
  const past = visits.filter((v) => !upcoming.includes(v));
  const stamps = loyalty(db, pet.id, now);
  const packs = db.packageSales.filter((s) => s.familyId === pet.familyId).map((s) => ({ sale: s, left: packageLeft(db, s.id) }));
  const members = db.memberships.filter((m) => m.familyId === pet.familyId && m.active);
  const signatures = db.signatures.filter((s) => s.petId === pet.id);
  const incidents = db.incidents.filter((i) => i.petId === pet.id).sort((a, b) => b.at.localeCompare(a.at));
  const waiting = db.waitlist.find((w) => w.petId === pet.id);
  const unpaid = visits.filter((v) => (visitState(v, now) === 'done' || v.status === 'noshow') && visitBalance(db, v) > 0);
  const link = `${location.origin}/f/${pet.shareToken}`;

  const copy = async () => {
    await copyText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Page
      title={pet.name}
      sub={[pet.breed, family?.name, pet.weight, pet.birthday && fmtDate(pet.birthday)].filter(Boolean).join(' · ')}
      back
      actions={
        <Link className="btn" to={`/pets/${pet.id}/edit`}>
          <Pencil size={18} aria-hidden="true" /> {t('수정')}
        </Link>
      }
    >
      <div className="pet-top">
        <Avatar url={pet.photoUrl} name={pet.name} size={88} />
        <div className="pet-top-body">
          <div className="tags">
            <span className="tag">{pet.size}</span>
            <PetBadges petId={pet.id} />
            {pet.flags.map((f) => (
              <span key={f} className="tag tag-warn">
                {f}
              </span>
            ))}
            {pet.allergies && <span className="tag tag-warn">{t('알레르기')}: {pet.allergies}</span>}
          </div>
          <div className="actions">
            <Link className="action action-groom" to={`/visits/new?pet=${pet.id}&kind=groom`}>
              <Scissors aria-hidden="true" />
              {t('미용 예약')}
            </Link>
            <Link className="action action-board" to={`/visits/new?pet=${pet.id}&kind=board`}>
              <BedDouble aria-hidden="true" />
              {t('호텔 예약')}
            </Link>
            <button
              type="button"
              className="action action-plain"
              onClick={() => (waiting ? remove('waitlist', waiting.id) : put('waitlist', { id: newId(), petId: pet.id, kind: 'groom', note: '', at: new Date().toISOString() }))}
            >
              <Clock aria-hidden="true" />
              {waiting ? t('대기 명단에서 빼기') : t('대기 명단에 넣기')}
            </button>
          </div>
        </div>
      </div>

      {pet.caution && (
        <section className="caution" role="note">
          <TriangleAlert size={20} aria-hidden="true" />
          <p className="pre">
            <strong>{t('주의점')}</strong> {pet.caution}
          </p>
        </section>
      )}

      <Tabs
        label={t('고객 정보')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'overview', label: t('요약') },
          { value: 'history', label: t('기록'), count: visits.length },
          { value: 'health', label: t('건강') },
          { value: 'photos', label: t('사진첩') },
          { value: 'docs', label: t('동의서'), count: signatures.length },
          { value: 'pay', label: t('결제'), count: unpaid.length },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid-2">
          <div>
            <Card title={t('가족')}>
              {contacts.length === 0 && <p className="muted">{t('등록한 번호가 없어요.')}</p>}
              <ul className="contacts">
                {contacts.map((c) => (
                  <li key={c.id}>
                    <span className="contact-who">
                      <strong>
                        {c.label || c.name || '—'}
                        {c.emergency && <span className="tag tag-warn">{t('비상')}</span>}
                        {!c.pickupOk && <span className="tag">{t('데려가기 불가')}</span>}
                      </strong>
                      <span className="contact-phone">{c.phone}</span>
                    </span>
                    {digits(c.phone) && (
                      <span className="contact-actions">
                        <a className="round-btn" href={`tel:${c.phone}`} aria-label={`${c.label} ${t('전화')}`}>
                          <Phone size={20} aria-hidden="true" />
                        </a>
                        <a className="round-btn" href={`sms:${c.phone}`} aria-label={`${c.label} ${t('문자')}`}>
                          <MessageCircle size={20} aria-hidden="true" />
                        </a>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {siblings.length > 0 && (
                <p className="siblings">
                  <span className="muted">{t('같은 가족')}</span>
                  {siblings.map((s) => (
                    <Link key={s.id} className="chip" to={`/pets/${s.id}`}>
                      {s.name}
                    </Link>
                  ))}
                </p>
              )}
              {family?.referral && <p className="muted">{t('알게 된 경로')}: {family.referral}</p>}
            </Card>

            <Card title={<><Link2 size={18} aria-hidden="true" /> {t('가족 링크')}</>}>
              <div className="btn-row">
                <button type="button" className="btn btn-soft" onClick={copy}>
                  {copied ? <Check size={18} aria-hidden="true" /> : <Link2 size={18} aria-hidden="true" />}
                  {copied ? t('복사했어요') : t('링크 복사')}
                </button>
                <a className="btn btn-soft" href={link} target="_blank" rel="noreferrer">
                  <ExternalLink size={18} aria-hidden="true" />
                  {t('열어 보기')}
                </a>
              </div>
            </Card>
          </div>

          <div>
            <Card title={t('다가오는 일정')}>
              {upcoming.length === 0 && <p className="muted">{t('잡힌 예약이 없어요.')}</p>}
              <ul className="list">
                {upcoming.map((v) => (
                  <li key={v.id}>
                    <VisitRow visit={v} />
                  </li>
                ))}
              </ul>
            </Card>

            <Card title={<><Gift size={18} aria-hidden="true" /> {t('적립·이용권')}</>}>
              <div className="stamps" aria-label={t('적립 {a}/{b}', { a: stamps.stamps, b: stamps.every })}>
                {Array.from({ length: stamps.every }, (_, i) => (
                  <i key={i} className={i < stamps.stamps ? 'on' : ''} />
                ))}
              </div>
              <p className="muted">
                {t('{n}번 오면 보상 한 번', { n: stamps.every })} · {t('지금까지 보상 {n}번', { n: stamps.rewards })}
              </p>
              {packs.map(({ sale, left }) => (
                <p key={sale.id} className="line">
                  <span>{sale.name}</span>
                  <strong>{t('{n}회 남음', { n: left })}</strong>
                </p>
              ))}
              {members.map((m) => (
                <p key={m.id} className="line">
                  <span>{m.name}</span>
                  <strong>{t('회원')}</strong>
                </p>
              ))}
            </Card>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <>
          {past.length === 0 && <Empty title={t('아직 기록이 없어요')} />}
          <ul className="list">
            {past.map((v) => (
              <li key={v.id}>
                <VisitRow visit={v} sub={[fmtDateTime(v.startAt), v.note].filter(Boolean).join(' · ')} right={<span className="row-meta">{money(visitTotal(db, v))}</span>} />
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === 'health' && (
        <div className="grid-2">
          <Card title={t('예방접종')} action={<Link className="link" to={`/pets/${pet.id}/edit`}>{t('수정')}</Link>}>
            {pet.vaccines.length === 0 && <p className="muted">{t('등록한 백신이 없어요.')}</p>}
            {pet.vaccines.map((v) => {
              const left = v.expires ? daysBetween(today, v.expires) : null;
              return (
                <p key={v.id} className="line">
                  <span>{v.name || '—'}</span>
                  <span className={`pill ${left === null ? '' : left < 0 ? 'pill-noshow' : left <= 30 ? 'pill-planned' : 'pill-done'}`}>
                    {left === null ? t('만료일 없음') : left < 0 ? t('만료됨') : t('{date}까지', { date: fmtDate(v.expires) })}
                  </span>
                </p>
              );
            })}
          </Card>
          <Card title={t('건강·돌봄')}>
            {(
              [
                [t('알레르기'), pet.allergies],
                [t('건강 메모'), pet.health],
                [t('먹이는 법'), pet.feeding],
                [t('먹는 약'), pet.medication],
                [t('다니는 병원'), pet.vet],
                [t('메모'), pet.memo],
              ] as const
            )
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="kv">
                  <span className="muted">{k}</span>
                  <p className="pre">{v}</p>
                </div>
              ))}
          </Card>
          <Card title={t('사고·특이사항 기록')}>
            <div className="inline-add">
              <input placeholder={t('무슨 일이 있었나요')} aria-label={t('무슨 일이 있었나요')} value={incident} onChange={(e) => setIncident(e.target.value)} />
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (!incident.trim()) return;
                  put('incidents', { id: newId(), petId: pet.id, visitId: '', at: new Date().toISOString(), text: incident.trim() });
                  setIncident('');
                }}
              >
                {t('기록')}
              </button>
            </div>
            {incidents.map((i) => (
              <div key={i.id} className="kv">
                <span className="muted">{fmtDate(i.at.slice(0, 10))}</span>
                <p className="pre">{i.text}</p>
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'photos' && <PhotoAlbum petId={pet.id} />}

      {tab === 'docs' && (
        <Card
          title={t('받은 서명')}
          action={
            <button type="button" className="btn btn-primary btn-small" onClick={() => setSigning(true)} disabled={db.agreements.length === 0}>
              {t('서명 받기')}
            </button>
          }
        >
          {signatures.length === 0 && <p className="muted">{t('아직 받은 서명이 없어요.')}</p>}
          {signatures.map((s) => (
            <div key={s.id} className="signature">
              <div>
                <strong>{s.agreementName}</strong>
                <p className="muted">
                  {s.signerName} · {fmtDate(s.at.slice(0, 10))}
                </p>
              </div>
              <img src={s.dataUrl} alt={t('서명')} />
            </div>
          ))}
        </Card>
      )}

      {tab === 'pay' && (
        <>
          {unpaid.length > 0 && (
            <Card title={t('못 받은 돈')}>
              <ul className="list">
                {unpaid.map((v) => (
                  <li key={v.id}>
                    <VisitRow visit={v} right={<strong className="row-meta bad">{money(visitBalance(db, v))}</strong>} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title={t('받은 내역')}>
            {db.payments.filter((p) => p.familyId === pet.familyId).length === 0 && <p className="muted">{t('아직 받은 돈이 없어요.')}</p>}
            {db.payments
              .filter((p) => p.familyId === pet.familyId)
              .sort((a, b) => b.at.localeCompare(a.at))
              .map((p) => (
                <p key={p.id} className="line">
                  <span>
                    {fmtDate(p.at.slice(0, 10))} · {t({ cash: '현금', card: '카드', transfer: '계좌이체' }[p.method])}
                    {p.kind === 'deposit' && ` · ${t('예약금')}`}
                    {p.kind === 'refund' && ` · ${t('환불')}`}
                  </span>
                  <strong>{money(p.kind === 'refund' ? -p.amount : p.amount)}</strong>
                </p>
              ))}
          </Card>
        </>
      )}

      {signing && <SignDialog petId={pet.id} agreements={db.agreements} onClose={() => setSigning(false)} />}
    </Page>
  );
}
