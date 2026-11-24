import { Download } from 'lucide-react';
import { useState } from 'react';
import { addDays, daysBetween, nowKey, todayKey } from '../data/calendar';
import { report, shiftHours, visitTotal } from '../data/logic';
import { useDb } from '../data/store';
import { useI18n } from '../i18n';
import { Bars, Card, Page, Stat, Tabs, useMoney } from '../ui/kit';

type Range = '7' | '30' | 'month' | '90';

export function Reports() {
  const db = useDb();
  const { t } = useI18n();
  const money = useMoney();
  const [range, setRange] = useState<Range>('30');
  const today = todayKey();
  const from = range === 'month' ? `${today.slice(0, 8)}01` : addDays(today, -(Number(range) - 1));
  const r = report(db, from, today, nowKey());
  // 바로 앞의 같은 길이 기간과 비교한다.
  const span = daysBetween(from, today) + 1;
  const prev = report(db, addDays(from, -span), addDays(from, -1), nowKey());
  const delta = (cur: number, before: number) => (before > 0 ? (cur - before) / before : null);
  const pct = (n: number) => `${Math.round(n * 100)}%`;

  const exportCsv = () => {
    const rows = [
      ['date', 'pet', 'kind', 'status', 'total'],
      ...db.visits
        .filter((v) => v.startAt.slice(0, 10) >= from && v.startAt.slice(0, 10) <= today)
        .sort((a, b) => a.startAt.localeCompare(b.startAt))
        .map((v) => [v.startAt, db.pets.find((p) => p.id === v.petId)?.name ?? '', v.kind, v.status, String(visitTotal(db, v))]),
    ];
    const csv = rows.map((row) => row.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv' }));
    a.download = `visits-${from}-${today}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Page
      title={t('보고서')}
      actions={
        <button type="button" className="btn" onClick={exportCsv}>
          <Download size={18} aria-hidden="true" /> {t('엑셀용 파일')}
        </button>
      }
    >
      <Tabs
        label={t('기간')}
        value={range}
        onChange={setRange}
        options={[
          { value: '7', label: t('7일') },
          { value: '30', label: t('30일') },
          { value: 'month', label: t('이번 달') },
          { value: '90', label: t('90일') },
        ]}
      />

      <div className="stats">
        <Stat label={t('매출')} value={money(r.revenue)} hint={t('방문 {n}건', { n: r.visits })} delta={delta(r.revenue, prev.revenue)} spark={r.byDay.map((d) => d.amount)} />
        <Stat label={t('받은 돈')} value={money(r.collected)} delta={delta(r.collected, prev.collected)} />
        <Stat label={t('노쇼율')} value={pct(r.noShowRate)} hint={t('노쇼 {a}건 · 취소 {b}건', { a: r.noShows, b: r.cancelled })} tone={r.noShowRate > 0.1 ? 'bad' : ''} />
        <Stat label={t('재예약률')} value={pct(r.rebookRate)} tone={r.rebookRate >= 0.6 ? 'good' : ''} />
        <Stat label={t('새 고객')} value={r.newPets} delta={delta(r.newPets, prev.newPets)} />
        <Stat label={t('못 받은 돈')} value={money(r.unpaid)} tone={r.unpaid > 0 ? 'bad' : 'good'} />
      </div>

      <Card title={t('날짜별 매출')}>
        <Bars data={r.byDay.map((d) => ({ label: d.day.slice(5), value: d.amount }))} format={money} />
        <p className="bars-axis muted">
          <span>{from.slice(5)}</span>
          <span>{today.slice(5)}</span>
        </p>
      </Card>

      <div className="grid-2">
        <Card title={t('서비스별')}>
          {r.byService.length === 0 && <p className="muted">{t('기간 안에 끝난 방문이 없어요.')}</p>}
          <div className="table">
            {r.byService.map((s) => (
              <div key={s.name} className="tr">
                <span className="grow">{s.name}</span>
                <span className="muted">{t('{n}건', { n: s.count })}</span>
                <strong>{money(s.amount)}</strong>
              </div>
            ))}
          </div>
        </Card>
        <Card title={t('많이 온 가족')}>
          <div className="table">
            {r.topFamilies.map((f) => (
              <div key={f.name} className="tr">
                <span className="grow">{f.name}</span>
                <span className="muted">{t('{n}건', { n: f.count })}</span>
                <strong>{money(f.amount)}</strong>
              </div>
            ))}
          </div>
        </Card>
        {db.staff.length > 0 && (
          <Card title={t('직원별')}>
            <div className="table">
              {r.byStaff.map((s) => {
                const staff = db.staff.find((x) => x.name === s.name);
                return (
                  <div key={s.name || '-'} className="tr">
                    <span className="grow">{s.name || t('담당 없음')}</span>
                    <span className="muted">
                      {t('{n}건', { n: s.count })}
                      {staff ? ` · ${t('{h}시간', { h: shiftHours(db, staff.id, from, today) })}` : ''}
                    </span>
                    <span className="muted">{s.commission > 0 ? t('수당 {a}', { a: money(s.commission) }) : ''}</span>
                    <strong>{money(s.amount)}</strong>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </div>
    </Page>
  );
}
