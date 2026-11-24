import { copyText } from '../data/clip';
import { Check, Copy, ExternalLink, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { approveRequest } from '../data/actions';
import { mutate, put, remove, saveSettings, useDb, getDb, setDb } from '../data/store';
import { useI18n } from '../i18n';
import { Avatar, Card, Empty, KindIcon, Page, Tabs } from '../ui/kit';

type Tab = 'new' | 'wait' | 'done';

/** 손님이 예약 페이지로 보낸 요청과 대기 명단 */
export function Requests() {
  const db = useDb();
  const nav = useNavigate();
  const { t, fmtDateTime, fmtDate } = useI18n();
  const [tab, setTab] = useState<Tab>('new');
  const [copied, setCopied] = useState('');
  const fresh = db.requests.filter((r) => r.status === 'new').sort((a, b) => b.at.localeCompare(a.at));
  const handled = db.requests.filter((r) => r.status !== 'new').sort((a, b) => b.at.localeCompare(a.at));

  const copy = async (path: string) => {
    await copyText(`${location.origin}${path}`);
    setCopied(path);
    setTimeout(() => setCopied(''), 2000);
  };

  const approve = (id: string) => {
    const req = getDb().requests.find((r) => r.id === id);
    if (!req) return;
    const result = approveRequest(getDb(), req, t('{name}네', { name: req.petName }));
    setDb(result.db);
    nav(`/visits/${result.visitId}`);
  };

  return (
    <Page title={t('예약 요청')}>
      <Card title={t('손님에게 줄 링크')}>
        <label className="check">
          <input type="checkbox" checked={db.settings.bookingOpen} onChange={(e) => saveSettings({ bookingOpen: e.target.checked })} />
          {t('온라인 예약 요청 받기')}
        </label>
        {(
          [
            ['/book', t('예약 요청 페이지')],
            ['/intake', t('새 손님 등록 양식')],
          ] as const
        ).map(([path, label]) => (
          <div key={path} className="line share-line">
            <span>{label}</span>
            <span className="btn-row tight">
              <button type="button" className="btn btn-small" onClick={() => copy(path)}>
                {copied === path ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                {copied === path ? t('복사했어요') : t('링크 복사')}
              </button>
              <a className="btn btn-small" href={path} target="_blank" rel="noreferrer">
                <ExternalLink size={16} aria-hidden="true" />
                {t('열어 보기')}
              </a>
            </span>
          </div>
        ))}
      </Card>

      <Tabs
        label={t('예약 요청')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'new', label: t('새 요청'), count: fresh.length },
          { value: 'wait', label: t('대기 명단'), count: db.waitlist.length },
          { value: 'done', label: t('처리한 요청') },
        ]}
      />

      {tab === 'new' && (
        <>
          {fresh.length === 0 && <Empty title={t('새 요청이 없어요')} />}
          <ul className="list">
            {fresh.map((r) => (
              <li key={r.id}>
                <div className="request">
                  <div className="request-head">
                    <KindIcon kind={r.kind} />
                    <span className="row-body">
                      <strong>
                        {r.petName} {r.breed && <span className="muted">{r.breed}</span>}
                        {r.intake && <span className="tag">{t('새 손님')}</span>}
                      </strong>
                      <span className="muted">
                        {r.ownerName} · {r.phone}
                      </span>
                    </span>
                  </div>
                  <p>
                    <strong>{t('희망')}</strong> {fmtDateTime(r.wish)}
                  </p>
                  {r.note && <p className="pre muted">{r.note}</p>}
                  <div className="btn-row">
                    <button type="button" className="btn" onClick={() => put('requests', { ...r, status: 'declined' })}>
                      <X size={18} aria-hidden="true" /> {t('거절')}
                    </button>
                    <button type="button" className="btn btn-primary" onClick={() => approve(r.id)}>
                      <Check size={18} aria-hidden="true" /> {t('받아서 예약 잡기')}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === 'wait' && (
        <>
          {db.waitlist.length === 0 && <Empty title={t('대기 중인 손님이 없어요')} />}
          <ul className="list">
            {db.waitlist.map((w) => {
              const pet = db.pets.find((p) => p.id === w.petId);
              if (!pet) return null;
              return (
                <li key={w.id}>
                  <div className="row">
                    <Avatar url={pet.photoUrl} name={pet.name} />
                    <span className="row-body">
                      <strong>{pet.name}</strong>
                      <span className="muted">{t('{date}부터 대기', { date: fmtDate(w.at.slice(0, 10)) })}</span>
                    </span>
                    <Link className="btn btn-small btn-primary" to={`/visits/new?pet=${pet.id}&kind=${w.kind}`} onClick={() => remove('waitlist', w.id)}>
                      {t('예약 잡기')}
                    </Link>
                    <button type="button" className="icon-btn" aria-label={t('빼기')} onClick={() => remove('waitlist', w.id)}>
                      <X aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {tab === 'done' && (
        <Card>
          {handled.length === 0 && <p className="muted">{t('처리한 요청이 없어요.')}</p>}
          <ul className="plain-list">
            {handled.map((r) => (
              <li key={r.id}>
                <div>
                  <strong>
                    {r.petName} · {r.ownerName}
                  </strong>
                  <p className="muted">{fmtDateTime(r.wish)}</p>
                </div>
                <span className={`pill ${r.status === 'approved' ? 'pill-done' : 'pill-cancelled'}`}>{r.status === 'approved' ? t('받음') : t('거절')}</span>
                <button type="button" className="link" onClick={() => mutate((d) => ({ ...d, requests: d.requests.filter((x) => x.id !== r.id) }))}>
                  {t('지우기')}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </Page>
  );
}
