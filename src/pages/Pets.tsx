import { Camera, LayoutGrid, List, Plus, Scissors, Search, Trash2, TriangleAlert, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { deletePet, demoData } from '../data/actions';
import { nowKey, todayKey, visitState } from '../data/calendar';
import { rebookDue, vaccineAlerts, visitBalance } from '../data/logic';
import { pickPhoto } from '../data/photo';
import { matchedContact, petCards, searchCards } from '../data/search';
import { mutate, put, useDb } from '../data/store';
import { useI18n } from '../i18n';
import { withUndo } from '../ui/feedback';
import { Avatar, Chips, Empty, Page, PetBadges, useMoney } from '../ui/kit';
import { peekTo } from '../ui/peekLink';

type Filter = 'unpaid' | 'vaccine' | 'rebook' | 'wait' | 'here';
type View = 'cards' | 'list';
const VIEW_KEY = 'groomer-desk:pets-view';

export function Pets() {
  const db = useDb();
  const { t, lang, fmtDate } = useI18n();
  const money = useMoney();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [view, setViewState] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'cards'));
  const setView = (v: View) => (localStorage.setItem(VIEW_KEY, v), setViewState(v));
  const now = nowKey();
  const cards = useMemo(() => petCards(db), [db]);

  // 걸러 보기에 쓰는 묶음들
  const sets = useMemo(() => {
    const done = (v: (typeof db.visits)[number]) => visitState(v, now) === 'done' || v.status === 'noshow';
    return {
      unpaid: new Set(db.visits.filter((v) => done(v) && visitBalance(db, v) > 0).map((v) => v.petId)),
      vaccine: new Set(vaccineAlerts(db, todayKey()).map((a) => a.pet.id)),
      rebook: new Set(rebookDue(db, now).map((r) => r.pet.id)),
      wait: new Set(db.waitlist.map((w) => w.petId)),
      here: new Set(db.visits.filter((v) => v.kind === 'board' && v.status === 'planned' && visitState(v, now) === 'active').map((v) => v.petId)),
    };
  }, [db, now]);

  const found = useMemo(() => {
    const base = searchCards(cards, query);
    return filter[0] ? base.filter((c) => sets[filter[0]].has(c.pet.id)) : base;
  }, [cards, query, filter, sets]);

  const visitsOf = (petId: string) => db.visits.filter((v) => v.petId === petId && v.status === 'planned');
  const lastVisit = (petId: string) =>
    visitsOf(petId)
      .filter((v) => visitState(v, now) === 'done')
      .sort((a, b) => b.startAt.localeCompare(a.startAt))[0];
  const nextVisit = (petId: string) =>
    visitsOf(petId)
      .filter((v) => visitState(v, now) === 'planned')
      .sort((a, b) => a.startAt.localeCompare(b.startAt))[0];
  const owed = (petId: string) =>
    db.visits.filter((v) => v.petId === petId && (visitState(v, now) === 'done' || v.status === 'noshow')).reduce((s, v) => s + Math.max(0, visitBalance(db, v)), 0);
  // 얼굴 사진이 없으면 가장 최근 방문 사진을 대신 쓴다.
  const latestPhoto = (petId: string) =>
    db.visits
      .filter((v) => v.petId === petId && v.photos.length > 0)
      .sort((a, b) => b.startAt.localeCompare(a.startAt))[0]?.photos[0] ?? '';

  const removeOne = (id: string, name: string) => withUndo(t('{name} 고객을 지웠어요', { name }), () => mutate((d) => deletePet(d, id)));
  const removePicked = () => {
    const ids = picked;
    setPicked([]);
    withUndo(t('{n}마리를 지웠어요', { n: ids.length }), () => mutate((d) => ids.reduce((acc, id) => deletePet(acc, id), d)));
  };
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const allPicked = found.length > 0 && found.every((c) => picked.includes(c.pet.id));

  const options = (
    [
      ['unpaid', t('못 받은 돈')],
      ['rebook', t('재방문 시기')],
      ['vaccine', t('백신 임박')],
      ['here', t('호텔 중')],
      ['wait', t('대기 명단')],
    ] as const
  )
    .filter(([key]) => sets[key].size > 0)
    .map(([key, label]) => ({ value: key as Filter, label, hint: String(sets[key].size) }));

  return (
    <Page
      title={t('고객')}
      sub={t('{n}마리', { n: cards.length })}
      actions={
        <Link className="btn btn-primary desktop-only" to="/pets/new">
          <Plus size={18} aria-hidden="true" /> {t('고객 추가')}
        </Link>
      }
    >
      <div className="search-wrap">
        <Search className="search-icon" size={20} aria-hidden="true" />
        <input className="search" type="search" placeholder={t('이름, 가족, 번호 뒷자리')} aria-label={t('이름, 가족, 번호 뒷자리')} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="pet-toolbar">
        <div className="grow">{options.length > 0 && <Chips label={t('걸러 보기')} value={filter} onChange={setFilter} options={options} />}</div>
        <div className="view-toggle" role="group" aria-label={t('보기')}>
          <button type="button" className={view === 'cards' ? 'on' : ''} aria-pressed={view === 'cards'} aria-label={t('사진 카드로 보기')} onClick={() => setView('cards')}>
            <LayoutGrid size={20} aria-hidden="true" />
          </button>
          <button type="button" className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} aria-label={t('목록으로 보기')} onClick={() => setView('list')}>
            <List size={20} aria-hidden="true" />
          </button>
        </div>
      </div>

      {cards.length === 0 && (
        <Empty title={t('아직 등록한 고객이 없어요')}>
          <div className="btn-row center-row">
            <Link className="btn btn-primary" to="/pets/new">
              <Plus size={18} aria-hidden="true" /> {t('고객 추가')}
            </Link>
            <button type="button" className="btn" onClick={() => mutate((d) => demoData(d, lang === 'ko'))}>
              {t('시연용 자료 넣어 보기')}
            </button>
          </div>
        </Empty>
      )}
      {cards.length > 0 && found.length === 0 && <Empty title={t('찾는 고객이 없어요')} />}

      {view === 'cards' ? (
        <ul className="pet-items pet-grid">
          {found.map((card) => {
            const { pet, family } = card;
            const hit = matchedContact(card, query);
            const photo = pet.photoUrl || latestPhoto(pet.id);
            const tone = [...pet.name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 6;
            return (
              <li key={pet.id} className={photo ? 'pet-card' : `pet-card tone-${tone}`}>
                {photo ? (
                  <img src={photo} alt="" loading="lazy" />
                ) : (
                  <span className="pet-card-initial" aria-hidden="true">
                    {pet.name.slice(0, 1)}
                  </span>
                )}
                <Link className="pet-card-link" to={peekTo('p', pet.id)}>
                  <span className="pet-card-text">
                    <strong>{pet.name}</strong>
                    <span className="clamp">{hit ? `${hit.label} ${hit.phone}` : [pet.breed, family.name].filter(Boolean).join(' · ')}</span>
                  </span>
                </Link>
                <span className="pet-card-tags">
                  {pet.caution && (
                    <span className="flag" title={t('주의점')}>
                      <TriangleAlert size={16} aria-label={t('주의점')} />
                    </span>
                  )}
                  <PetBadges petId={pet.id} />
                  {pet.flags.slice(0, 2).map((f) => (
                    <span key={f} className="tag tag-warn">
                      {f}
                    </span>
                  ))}
                </span>
                {!photo && (
                  <label className="pet-card-add" title={t('사진 추가')}>
                    <Camera size={16} aria-hidden="true" /> {t('사진 추가')}
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={async (e) => {
                        const url = e.target.files?.[0] ? await pickPhoto(e.target.files[0]) : '';
                        if (url) put('pets', { ...pet, photoUrl: url });
                      }}
                    />
                  </label>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card data-table">
          <div className="dt-row dt-head">
            <label className="dt-check">
              <input type="checkbox" aria-label={t('모두 고르기')} checked={allPicked} onChange={() => setPicked(allPicked ? [] : found.map((c) => c.pet.id))} />
            </label>
            <span className="dt-name">{t('이름')}</span>
            <span className="dt-col wide">{t('연락처')}</span>
            <span className="dt-col">{t('지난 방문')}</span>
            <span className="dt-col">{t('다음 예약')}</span>
            <span className="dt-col num">{t('못 받은 돈')}</span>
            <span className="dt-actions" />
          </div>
          <ul className="pet-items pet-list">
            {found.map((card) => {
              const { pet, family, contacts } = card;
              const hit = matchedContact(card, query);
              const last = lastVisit(pet.id);
              const next = nextVisit(pet.id);
              const debt = owed(pet.id);
              const first = hit ?? contacts[0];
              return (
                <li key={pet.id} className={`dt-row${picked.includes(pet.id) ? ' picked' : ''}`}>
                  <label className="dt-check">
                    <input type="checkbox" aria-label={t('{name} 고르기', { name: pet.name })} checked={picked.includes(pet.id)} onChange={() => toggle(pet.id)} />
                  </label>
                  <Link className="dt-name row-link" to={peekTo('p', pet.id)}>
                    <Avatar url={pet.photoUrl} name={pet.name} size={36} />
                    <span className="row-body">
                      <strong>
                        {pet.name}
                        {pet.caution && <TriangleAlert className="warn-ink" size={14} aria-label={t('주의점')} />}
                        <PetBadges petId={pet.id} />
                        {pet.flags.map((f) => (
                          <span key={f} className="tag tag-warn">
                            {f}
                          </span>
                        ))}
                      </strong>
                      <span className="muted clamp">{[pet.breed, family.name].filter(Boolean).join(' · ')}</span>
                    </span>
                  </Link>
                  <span className={`dt-col wide${hit ? ' hit' : ''}`}>
                    {first ? `${first.label} ${first.phone}` : '—'}
                    {contacts.length > 1 && !hit && <span className="muted"> +{contacts.length - 1}</span>}
                  </span>
                  <span className="dt-col muted">{last ? fmtDate(last.startAt) : '—'}</span>
                  <span className="dt-col muted">{next ? fmtDate(next.startAt) : '—'}</span>
                  <span className={`dt-col num${debt > 0 ? ' bad' : ' muted'}`}>{debt > 0 ? money(debt) : '—'}</span>
                  <span className="dt-actions">
                    <Link className="icon-btn" to={`/visits/new?pet=${pet.id}&kind=groom`} aria-label={`${pet.name} ${t('미용 예약')}`} title={t('미용 예약')}>
                      <Scissors size={18} aria-hidden="true" />
                    </Link>
                    <button type="button" className="icon-btn danger" onClick={() => removeOne(pet.id, pet.name)} aria-label={`${pet.name} ${t('삭제')}`} title={t('삭제')}>
                      <Trash2 size={18} aria-hidden="true" />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {picked.length > 0 && (
        <div className="bulk-bar" role="region" aria-label={t('고른 항목')}>
          <strong>{t('{n}마리 고름', { n: picked.length })}</strong>
          <span className="grow" />
          <button type="button" className="btn btn-small btn-danger" onClick={removePicked}>
            <Trash2 size={16} aria-hidden="true" /> {t('삭제')}
          </button>
          <button type="button" className="icon-btn" onClick={() => setPicked([])} aria-label={t('고르기 풀기')}>
            <X aria-hidden="true" />
          </button>
        </div>
      )}
    </Page>
  );
}
