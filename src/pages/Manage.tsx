import { LogIn, LogOut, Plus } from 'lucide-react';
import { useState } from 'react';
import { nowKey, todayKey } from '../data/calendar';
import { lowStock, shiftHours } from '../data/logic';
import { put, remove, useDb } from '../data/store';
import { useI18n } from '../i18n';
import { withUndo } from '../ui/feedback';
import { newId, SIZES, type Agreement, type Product, type Service, type Size, type Staff } from '../types';
import { Card, EditDialog, Empty, Field, Page, useMoney } from '../ui/kit';
import { StaffAccess } from './Soon';

/* 서비스 메뉴, 상품·재고, 직원, 동의서: 목록 + 고치는 창으로 된 단순한 관리 화면들 */

export function Services() {
  const db = useDb();
  const { t } = useI18n();
  const money = useMoney();
  const [editing, setEditing] = useState<Service | null>(null);
  const kindName = { groom: t('미용'), board: t('호텔 (1박 가격)'), addon: t('추가 서비스') };

  return (
    <Page
      title={t('서비스 메뉴')}
      actions={
        <button type="button" className="btn btn-primary" onClick={() => setEditing({ id: newId(), name: '', kind: 'groom', durationMin: 60, prices: { S: 0, M: 0, L: 0, XL: 0 }, active: true })}>
          <Plus size={18} aria-hidden="true" /> {t('서비스 추가')}
        </button>
      }
    >
      {(['groom', 'board', 'addon'] as const).map((kind) => (
        <Card key={kind} title={kindName[kind]}>
          <div className="table">
            {db.services
              .filter((s) => s.kind === kind)
              .map((s) => (
                <button key={s.id} type="button" className={`tr tr-btn${s.active ? '' : ' off'}`} onClick={() => setEditing(s)}>
                  <span className="grow">
                    <strong>{s.name}</strong>
                    {!s.active && <span className="tag">{t('숨김')}</span>}
                  </span>
                  {s.durationMin > 0 && <span className="muted">{t('{n}분', { n: s.durationMin })}</span>}
                  <span className="price-range">
                    {money(s.prices.S)} – {money(s.prices.XL)}
                  </span>
                </button>
              ))}
          </div>
        </Card>
      ))}

      {editing && (
        <EditDialog
          title={t('서비스')}
          initial={editing}
          fields={[
            { key: 'name', label: t('이름') },
            {
              key: 'kind',
              label: t('종류'),
              type: 'select',
              half: true,
              options: [
                { value: 'groom', label: t('미용') },
                { value: 'board', label: t('호텔') },
                { value: 'addon', label: t('추가 서비스') },
              ],
            },
            { key: 'durationMin', label: t('걸리는 시간(분)'), type: 'number', half: true },
            { key: 'active', label: t('예약 화면에 보이기'), type: 'checkbox' },
          ]}
          extra={(value, set) => (
            <div className="fields">
              {SIZES.map((size: Size) => (
                <Field key={size} label={t('{size} 가격', { size })} className="half">
                  <input type="number" inputMode="decimal" min="0" value={value.prices[size] || ''} onChange={(e) => set({ ...value, prices: { ...value.prices, [size]: Number(e.target.value) || 0 } })} />
                </Field>
              ))}
            </div>
          )}
          onSave={(v) => put('services', v)}
          onDelete={db.services.some((s) => s.id === editing.id) ? () => withUndo(t('지웠어요'), () => remove('services', editing.id)) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </Page>
  );
}

export function Products() {
  const db = useDb();
  const { t } = useI18n();
  const money = useMoney();
  const [editing, setEditing] = useState<Product | null>(null);
  const low = new Set(lowStock(db).map((p) => p.id));

  return (
    <Page
      title={t('상품·재고')}
      actions={
        <button type="button" className="btn btn-primary" onClick={() => setEditing({ id: newId(), name: '', price: 0, stock: 0, lowAt: 2 })}>
          <Plus size={18} aria-hidden="true" /> {t('상품 추가')}
        </button>
      }
    >
      {db.products.length === 0 && <Empty title={t('등록한 상품이 없어요')} />}
      {db.products.length > 0 && (
        <Card>
          <div className="table">
            {db.products.map((p) => (
              <div key={p.id} className="tr">
                <button type="button" className="link-row grow" onClick={() => setEditing(p)}>
                  <strong>{p.name}</strong>
                  <span className="muted">{money(p.price)}</span>
                </button>
                {low.has(p.id) && <span className="pill pill-noshow">{t('재고 부족')}</span>}
                <span className="stepper">
                  <button type="button" className="icon-btn" aria-label={`${p.name} −1`} onClick={() => put('products', { ...p, stock: Math.max(0, p.stock - 1) })}>
                    −
                  </button>
                  <strong>{p.stock}</strong>
                  <button type="button" className="icon-btn" aria-label={`${p.name} +1`} onClick={() => put('products', { ...p, stock: p.stock + 1 })}>
                    +
                  </button>
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
      {editing && (
        <EditDialog
          title={t('상품')}
          initial={editing}
          fields={[
            { key: 'name', label: t('이름') },
            { key: 'price', label: t('가격'), type: 'number', half: true },
            { key: 'stock', label: t('재고'), type: 'number', half: true },
            { key: 'lowAt', label: t('이 수량 이하면 알림'), type: 'number', half: true },
          ]}
          onSave={(v) => put('products', v)}
          onDelete={db.products.some((p) => p.id === editing.id) ? () => withUndo(t('지웠어요'), () => remove('products', editing.id)) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </Page>
  );
}

export function StaffPage() {
  const db = useDb();
  const { t, fmtTime } = useI18n();
  const [editing, setEditing] = useState<Staff | null>(null);
  const today = todayKey();
  const monthStart = `${today.slice(0, 8)}01`;
  const roleName = { owner: t('원장'), groomer: t('미용사'), helper: t('보조') };

  return (
    <Page
      title={t('직원')}
      actions={
        <button type="button" className="btn btn-primary" onClick={() => setEditing({ id: newId(), name: '', role: 'groomer', commissionPct: 0, active: true })}>
          <Plus size={18} aria-hidden="true" /> {t('직원 추가')}
        </button>
      }
    >
      {db.staff.length === 0 && <Empty title={t('등록한 직원이 없어요')} />}
      <ul className="list">
        {db.staff.map((s) => {
          const open = db.shifts.find((x) => x.staffId === s.id && !x.outAt);
          return (
            <li key={s.id}>
              <div className="row">
                <button type="button" className="row-body link-row" onClick={() => setEditing(s)}>
                  <strong>
                    {s.name}
                    {!s.active && <span className="tag">{t('쉬는 중')}</span>}
                  </strong>
                  <span className="muted">
                    {roleName[s.role]}
                    {s.commissionPct > 0 && ` · ${t('수당 {n}%', { n: s.commissionPct })}`} · {t('이번 달 {h}시간', { h: shiftHours(db, s.id, monthStart, today) })}
                  </span>
                </button>
                <button
                  type="button"
                  className={`btn btn-small ${open ? 'btn-primary' : 'btn-soft'}`}
                  onClick={() => (open ? put('shifts', { ...open, outAt: nowKey() }) : put('shifts', { id: newId(), staffId: s.id, inAt: nowKey(), outAt: '' }))}
                >
                  {open ? <LogOut size={16} aria-hidden="true" /> : <LogIn size={16} aria-hidden="true" />}
                  {open ? t('퇴근 ({time} 출근)', { time: fmtTime(open.inAt) }) : t('출근')}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <StaffAccess />
      {editing && (
        <EditDialog
          title={t('직원')}
          initial={editing}
          fields={[
            { key: 'name', label: t('이름') },
            {
              key: 'role',
              label: t('역할'),
              type: 'select',
              half: true,
              options: [
                { value: 'owner', label: t('원장') },
                { value: 'groomer', label: t('미용사') },
                { value: 'helper', label: t('보조') },
              ],
            },
            { key: 'commissionPct', label: t('수당 비율(%)'), type: 'number', half: true },
            { key: 'active', label: t('일하는 중'), type: 'checkbox' },
          ]}
          onSave={(v) => put('staff', v)}
          onDelete={db.staff.some((s) => s.id === editing.id) ? () => withUndo(t('지웠어요'), () => remove('staff', editing.id)) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </Page>
  );
}

export function Forms() {
  const db = useDb();
  const { t } = useI18n();
  const [editing, setEditing] = useState<Agreement | null>(null);

  return (
    <Page
      title={t('동의서')}
      actions={
        <button type="button" className="btn btn-primary" onClick={() => setEditing({ id: newId(), name: '', body: '' })}>
          <Plus size={18} aria-hidden="true" /> {t('동의서 추가')}
        </button>
      }
    >
      {db.agreements.length === 0 && <Empty title={t('등록한 동의서가 없어요')} />}
      {db.agreements.map((a) => (
        <Card
          key={a.id}
          title={a.name}
          action={
            <button type="button" className="link" onClick={() => setEditing(a)}>
              {t('수정')}
            </button>
          }
        >
          <p className="pre muted">{a.body}</p>
          <p className="field-hint">{t('받은 서명 {n}건', { n: db.signatures.filter((s) => s.agreementId === a.id).length })}</p>
        </Card>
      ))}
      {editing && (
        <EditDialog
          title={t('동의서')}
          initial={editing}
          fields={[
            { key: 'name', label: t('이름') },
            { key: 'body', label: t('내용'), type: 'textarea' },
          ]}
          onSave={(v) => put('agreements', v)}
          onDelete={db.agreements.some((a) => a.id === editing.id) ? () => withUndo(t('지웠어요'), () => remove('agreements', editing.id)) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </Page>
  );
}
