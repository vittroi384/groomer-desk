import { collect } from '../services/flows';
import { useService } from '../services/registry';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { nowKey, todayKey, visitState } from '../data/calendar';
import { packageLeft, visitBalance } from '../data/logic';
import { put, remove, useDb } from '../data/store';
import { useI18n } from '../i18n';
import { toast, withUndo } from '../ui/feedback';
import { newId, type Membership, type PackageDef, type PayMethod, type Visit } from '../types';
import { Card, Chips, EditDialog, Empty, Field, Modal, Page, Stat, Tabs, useMoney, VisitRow } from '../ui/kit';
import { ClosingTab } from './Extras';
import { PayConnectTab } from './Soon';

type Tab = 'closing' | 'unpaid' | 'payments' | 'packages' | 'members' | 'connect';

function FamilyPicker({ title, onPick, onClose }: { title: string; onPick: (familyId: string) => void; onClose: () => void }) {
  const db = useDb();
  const { t } = useI18n();
  const [familyId, setFamilyId] = useState(db.families[0]?.id ?? '');
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>
            {t('취소')}
          </button>
          <button type="button" className="btn btn-primary" disabled={!familyId} onClick={() => (onPick(familyId), onClose())}>
            {t('확인')}
          </button>
        </>
      }
    >
      <Field label={t('누구에게')}>
        <select value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
          {db.families.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name} ({db.pets.filter((p) => p.familyId === f.id).map((p) => p.name).join(', ')})
            </option>
          ))}
        </select>
      </Field>
    </Modal>
  );
}

/** 못 받은 돈을 그 자리에서 받는다: 금액(기본은 남은 돈 전부)과 수단만 고르면 끝 */
function PayDialog({ visit, onClose }: { visit: Visit; onClose: () => void }) {
  const db = useDb();
  const { t } = useI18n();
  const money = useMoney();
  const balance = visitBalance(db, visit);
  const pet = db.pets.find((p) => p.id === visit.petId);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('card');
  const cardPay = useService('cardPay');
  const [busy, setBusy] = useState(false);
  const take = async () => {
    const value = Number(amount) || balance;
    if (!pet || value <= 0 || busy) return;
    setBusy(true);
    const res = await collect(cardPay, { id: newId(), visitId: visit.id, familyId: pet.familyId, amount: value, method, kind: 'payment', at: nowKey(), memo: '', title: pet.name, currency: db.settings.currency });
    setBusy(false);
    if (!res.ok) {
      toast(res.reason === 'cancelled' ? t('결제를 취소했어요') : t('결제하지 못했어요. {detail}', { detail: res.detail }));
      return;
    }
    put('payments', res.payment);
    toast(t('{name} {amount} 받았어요', { name: pet.name, amount: money(value) }));
    onClose();
  };
  return (
    <Modal title={t('{name} 결제 받기', { name: pet?.name ?? '' })} onClose={onClose}>
      <p className="line bad">
        <span>{t('남은 돈')}</span>
        <strong>{money(balance)}</strong>
      </p>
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
      <Field label={t('받은 금액')}>
        <input type="number" inputMode="decimal" min="0" placeholder={money(balance)} value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <button type="button" className="btn btn-primary btn-block btn-big" onClick={take}>
        {t('받음')}
      </button>
    </Modal>
  );
}

/** 매출·결제: 못 받은 돈, 받은 내역, 횟수권, 회원권 */
export function Sales() {
  const db = useDb();
  const { t, fmtDate } = useI18n();
  const money = useMoney();
  const [tab, setTab] = useState<Tab>('unpaid');
  const cardPay = useService('cardPay');
  const [editPack, setEditPack] = useState<PackageDef | null>(null);
  const [selling, setSelling] = useState<PackageDef | null>(null);
  const [editMember, setEditMember] = useState<Membership | null>(null);
  const [newMember, setNewMember] = useState(false);
  const [paying, setPaying] = useState<Visit | null>(null);
  const now = nowKey();
  const today = todayKey();

  const unpaid = db.visits.filter((v) => (visitState(v, now) === 'done' || v.status === 'noshow') && visitBalance(db, v) > 0).sort((a, b) => b.startAt.localeCompare(a.startAt));
  const unpaidSum = unpaid.reduce((s, v) => s + visitBalance(db, v), 0);
  const payments = [...db.payments].sort((a, b) => b.at.localeCompare(a.at));
  const todaySum = payments.filter((p) => p.at.slice(0, 10) === today).reduce((s, p) => s + (p.kind === 'refund' ? -p.amount : p.amount), 0);
  const pet = (id: string) => db.pets.find((p) => p.id === id);
  const family = (id: string) => db.families.find((f) => f.id === id);
  const groomServices = db.services.filter((s) => s.kind !== 'addon');
  const method = (m: string) => t({ cash: '현금', card: '카드', transfer: '계좌이체' }[m] ?? m);

  return (
    <Page title={t('매출·결제')}>
      <div className="stats">
        <Stat label={t('오늘 받은 돈')} value={money(todaySum)} />
        <Stat label={t('못 받은 돈')} value={money(unpaidSum)} tone={unpaidSum > 0 ? 'bad' : 'good'} hint={t('{n}건', { n: unpaid.length })} />
        <Stat label={t('팔린 횟수권')} value={db.packageSales.length} />
        <Stat label={t('회원')} value={db.memberships.filter((m) => m.active).length} />
      </div>

      <Tabs
        label={t('매출·결제')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'closing', label: t('하루 마감') },
          { value: 'unpaid', label: t('못 받은 돈'), count: unpaid.length },
          { value: 'payments', label: t('받은 내역') },
          { value: 'packages', label: t('횟수권') },
          { value: 'members', label: t('회원권') },
          { value: 'connect', label: t('결제 연동') },
        ]}
      />

      {tab === 'unpaid' && (
        <>
          {unpaid.length === 0 && <Empty title={t('못 받은 돈이 없어요')} />}
          <ul className="list">
            {unpaid.map((v) => (
              <li key={v.id}>
                <VisitRow visit={v} title={pet(v.petId)?.name ?? ''} noState
                  right={
                    <>
                      <strong className="row-meta bad">{money(visitBalance(db, v))}</strong>
                      <button type="button" className="btn btn-primary btn-small" onClick={(e) => (e.preventDefault(), setPaying(v))}>
                        {t('받기')}
                      </button>
                    </>
                  }
                />
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === 'payments' && (
        <Card>
          {payments.length === 0 && <p className="muted">{t('아직 받은 돈이 없어요.')}</p>}
          <div className="table">
            {payments.map((p) => (
              <div key={p.id} className="tr">
                <span>{fmtDate(p.at.slice(0, 10))}</span>
                <span className="grow">{family(p.familyId)?.name}</span>
                <span className="muted">
                  {method(p.method)}
                  {p.kind === 'deposit' && ` · ${t('예약금')}`}
                  {p.kind === 'refund' && ` · ${t('환불')}`}
                </span>
                <strong>{money(p.kind === 'refund' ? -p.amount : p.amount)}</strong>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'packages' && (
        <div className="grid-2">
          <Card
            title={t('횟수권 종류')}
            action={
              <button type="button" className="btn btn-small btn-primary" onClick={() => setEditPack({ id: newId(), name: '', serviceId: groomServices[0]?.id ?? '', count: 5, price: 0 })}>
                <Plus size={16} aria-hidden="true" /> {t('추가')}
              </button>
            }
          >
            {db.packages.length === 0 && <p className="muted">{t('등록한 횟수권이 없어요.')}</p>}
            <ul className="plain-list">
              {db.packages.map((p) => (
                <li key={p.id}>
                  <button type="button" className="link-row" onClick={() => setEditPack(p)}>
                    <strong>{p.name}</strong>
                    <span className="muted">
                      {t('{n}회', { n: p.count })} · {money(p.price)}
                    </span>
                  </button>
                  <button type="button" className="btn btn-small" disabled={db.families.length === 0} onClick={() => setSelling(p)}>
                    {t('팔기')}
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          <Card title={t('팔린 횟수권')}>
            {db.packageSales.length === 0 && <p className="muted">{t('아직 판 횟수권이 없어요.')}</p>}
            <ul className="plain-list">
              {db.packageSales.map((s) => (
                <li key={s.id}>
                  <div>
                    <strong>{family(s.familyId)?.name}</strong>
                    <p className="muted">
                      {s.name} · {fmtDate(s.soldAt.slice(0, 10))}
                    </p>
                  </div>
                  <span className="pill pill-done">{t('{n}회 남음', { n: packageLeft(db, s.id) })}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {paying && <PayDialog visit={paying} onClose={() => setPaying(null)} />}

      {tab === 'closing' && <ClosingTab />}

      {tab === 'connect' && <PayConnectTab />}

      {tab === 'members' && (
        <Card
          title={t('회원권')}
          action={
            <button type="button" className="btn btn-small btn-primary" disabled={db.families.length === 0} onClick={() => setNewMember(true)}>
              <Plus size={16} aria-hidden="true" /> {t('회원 추가')}
            </button>
          }
        >
          {db.memberships.length === 0 && <p className="muted">{t('등록한 회원이 없어요.')}</p>}
          <ul className="plain-list">
            {db.memberships.map((m) => (
              <li key={m.id}>
                <button type="button" className="link-row" onClick={() => setEditMember(m)}>
                  <strong>{family(m.familyId)?.name}</strong>
                  <span className="muted">
                    {m.name} · {t('월 {price}', { price: money(m.monthlyPrice) })}
                  </span>
                </button>
                <span className={`pill ${m.active ? 'pill-done' : 'pill-cancelled'}`}>{m.active ? t('이용 중') : t('끝남')}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {editPack && (
        <EditDialog
          title={t('횟수권')}
          initial={editPack}
          fields={[
            { key: 'name', label: t('이름') },
            { key: 'serviceId', label: t('서비스'), type: 'select', options: groomServices.map((s) => ({ value: s.id, label: s.name })) },
            { key: 'count', label: t('횟수'), type: 'number', half: true },
            { key: 'price', label: t('가격'), type: 'number', half: true },
          ]}
          onSave={(v) => put('packages', v)}
          onDelete={db.packages.some((p) => p.id === editPack.id) ? () => withUndo(t('지웠어요'), () => remove('packages', editPack.id)) : undefined}
          onClose={() => setEditPack(null)}
        />
      )}
      {selling && (
        <FamilyPicker
          title={t('{name} 팔기', { name: selling.name })}
          onClose={() => setSelling(null)}
          onPick={async (familyId) => {
            const res = await collect(cardPay, { id: newId(), visitId: '', familyId, amount: selling.price, method: 'card', kind: 'payment', at: now, memo: selling.name, title: selling.name, currency: db.settings.currency });
            if (!res.ok) {
              toast(res.reason === 'cancelled' ? t('결제를 취소했어요') : t('결제하지 못했어요. {detail}', { detail: res.detail }));
              return;
            }
            put('packageSales', { id: newId(), packageId: selling.id, familyId, soldAt: now, count: selling.count, price: selling.price, name: selling.name, serviceId: selling.serviceId });
            put('payments', res.payment);
          }}
        />
      )}
      {newMember && <FamilyPicker title={t('회원 추가')} onClose={() => setNewMember(false)} onPick={(familyId) => setEditMember({ id: newId(), familyId, name: t('월 회원'), monthlyPrice: 0, startAt: today, active: true })} />}
      {editMember && (
        <EditDialog
          title={`${t('회원권')} · ${family(editMember.familyId)?.name ?? ''}`}
          initial={editMember}
          fields={[
            { key: 'name', label: t('이름') },
            { key: 'monthlyPrice', label: t('한 달 금액'), type: 'number', half: true },
            { key: 'startAt', label: t('시작일'), type: 'date', half: true },
            { key: 'active', label: t('이용 중'), type: 'checkbox' },
          ]}
          onSave={(v) => put('memberships', v)}
          onDelete={db.memberships.some((m) => m.id === editMember.id) ? () => withUndo(t('지웠어요'), () => remove('memberships', editMember.id)) : undefined}
          onClose={() => setEditMember(null)}
        />
      )}
    </Page>
  );
}
