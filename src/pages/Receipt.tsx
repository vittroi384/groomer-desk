import { ChevronLeft, Printer } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { nights } from '../data/calendar';
import { serviceTotal, visitPaid, visitTotal } from '../data/logic';
import { useDb } from '../data/store';
import { useI18n } from '../i18n';
import { useBack, useMoney } from '../ui/kit';

/** 방문 한 건의 영수증. 브라우저 인쇄로 종이나 PDF로 뽑는다. */
export function Receipt() {
  const { id = '' } = useParams();
  const back = useBack('/sales');
  const db = useDb();
  const { t, fmtDate, fmtDateTime } = useI18n();
  const money = useMoney();
  const visit = db.visits.find((v) => v.id === id);
  const pet = visit && db.pets.find((p) => p.id === visit.petId);
  if (!visit || !pet) return <p className="public-msg">{t('찾을 수 없어요')}</p>;

  const s = db.settings;
  const family = db.families.find((f) => f.id === pet.familyId);
  const n = Math.max(1, nights(visit.startAt, visit.endAt));
  const lines = visit.serviceIds
    .map((sid) => db.services.find((x) => x.id === sid))
    .filter((x) => x !== undefined)
    .map((x) => ({ name: x.kind === 'board' ? `${x.name} × ${n}` : x.name, amount: x.prices[pet.size] * (x.kind === 'board' ? n : 1) }));
  const products = visit.productLines.map((l) => ({ name: `${db.products.find((p) => p.id === l.productId)?.name ?? ''} × ${l.qty}`, amount: l.price * l.qty }));
  const total = visitTotal(db, visit);
  const paid = visitPaid(db, visit.id);
  const adjusted = visit.priceOverride != null && visit.priceOverride !== serviceTotal(db, visit);

  return (
    <div className="receipt-wrap">
      <div className="receipt-bar no-print">
        <button type="button" className="btn" onClick={back}>
          <ChevronLeft size={18} aria-hidden="true" /> {t('뒤로')}
        </button>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          <Printer size={18} aria-hidden="true" /> {t('인쇄')}
        </button>
      </div>
      <article className="receipt">
        <header>
          <h1>{s.shopName || 'Groomer Desk'}</h1>
          <p className="muted">{[s.address, s.phone].filter(Boolean).join(' · ')}</p>
        </header>
        <h2>{t('영수증')}</h2>
        <dl className="receipt-meta">
          <dt>{t('날짜')}</dt>
          <dd>{visit.kind === 'board' && visit.endAt ? `${fmtDate(visit.startAt)} – ${fmtDate(visit.endAt)}` : fmtDateTime(visit.startAt)}</dd>
          <dt>{t('고객')}</dt>
          <dd>
            {pet.name}
            {family?.name ? ` (${family.name})` : ''}
          </dd>
        </dl>
        <table>
          <tbody>
            {lines.map((l) => (
              <tr key={l.name}>
                <td>{l.name}</td>
                <td>{money(l.amount)}</td>
              </tr>
            ))}
            {products.map((l) => (
              <tr key={l.name}>
                <td>{l.name}</td>
                <td>{money(l.amount)}</td>
              </tr>
            ))}
            {adjusted && (
              <tr>
                <td>{t('서비스 금액 조정')}</td>
                <td>{money((visit.priceOverride ?? 0) - serviceTotal(db, visit))}</td>
              </tr>
            )}
            {visit.packageSaleId && (
              <tr>
                <td>{t('횟수권 사용')}</td>
                <td>{money(-(visit.priceOverride ?? serviceTotal(db, visit)))}</td>
              </tr>
            )}
            {visit.discount > 0 && (
              <tr>
                <td>{t('할인')}</td>
                <td>{money(-visit.discount)}</td>
              </tr>
            )}
            {visit.tip > 0 && (
              <tr>
                <td>{t('팁')}</td>
                <td>{money(visit.tip)}</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <th>{t('합계')}</th>
              <th>{money(total)}</th>
            </tr>
            <tr>
              <td>{t('받은 돈')}</td>
              <td>{money(paid)}</td>
            </tr>
            <tr>
              <td>{t('남은 돈')}</td>
              <td>{money(Math.max(0, total - paid))}</td>
            </tr>
          </tfoot>
        </table>
        <p className="muted receipt-foot">{t('이용해 주셔서 고맙습니다.')}</p>
      </article>
    </div>
  );
}
