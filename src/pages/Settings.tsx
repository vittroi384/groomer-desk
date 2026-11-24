import { buySmsPack } from '../services/flows';
import { useService } from '../services/registry';
import { Download, Upload } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { planOf, smsBalance } from '../admin/logic';
import { LOCAL_TENANT } from '../admin/model';
import { getPlatform, setPlatform, upsert, usePlatform } from '../admin/store';
import { demoData, savePet } from '../data/actions';
import { todayKey } from '../data/calendar';
import { blankPet, emptyDb } from '../data/defaults';
import { mutate, normalize, saveSettings, setDb, useDb } from '../data/store';
import { useI18n, type Lang } from '../i18n';
import { newId, type Db, type Settings } from '../types';
import { applyTheme, getTheme, type Theme } from '../ui/feedback';
import { Card, Fields, Page, Tabs } from '../ui/kit';
import { InstallCard } from './Extras';
import { ContactImportCard } from './Import';
import { LegalLinks } from './Legal';
import { BookingLookCard, BookingShareCard } from './ShopPage';
import { AccountCard, CloudCard, Soon } from './Soon';

/** "이름,품종,관계,전화번호" 줄들을 고객으로 바꾼다. 같은 번호는 같은 가족으로 묶는다. */
export function importLines(db: Db, text: string, familyName: (pet: string) => string): { db: Db; added: number } {
  let next = db;
  let added = 0;
  for (const line of text.split('\n')) {
    const [name, breed = '', label = '', phone = ''] = line.split(',').map((x) => x.trim());
    if (!name) continue;
    const digits = phone.replace(/\D/g, '');
    const known = digits ? next.contacts.find((c) => c.phone.replace(/\D/g, '') === digits) : undefined;
    const familyId = known?.familyId ?? newId();
    const family = next.families.find((f) => f.id === familyId) ?? { id: familyId, name: familyName(name), note: '', referral: '' };
    const contacts = known ? next.contacts.filter((c) => c.familyId === familyId) : phone ? [{ id: newId(), familyId, label, name: '', phone, emergency: false, pickupOk: true }] : [];
    next = savePet(next, family, contacts, { ...blankPet(familyId), name, breed });
    added++;
  }
  return { db: next, added };
}

const TABS = ['shop', 'booking', 'look', 'data', 'plan'] as const;
type SettingsTab = (typeof TABS)[number];

export function SettingsPage() {
  const db = useDb();
  const { t, lang, setLang } = useI18n();
  const platform = usePlatform();
  const billing = useService('billing');
  const me = platform.tenants.find((x) => x.id === LOCAL_TENANT);
  const myPlan = me ? planOf(platform, me) : undefined;
  const myTickets = platform.tickets.filter((x) => x.tenantId === LOCAL_TENANT).sort((a, b) => b.at.localeCompare(a.at));
  const [ask, setAsk] = useState({ subject: '', body: '' });
  const sendTicket = () => {
    if (!ask.subject.trim()) return;
    setPlatform(upsert(getPlatform(), 'tickets', { id: newId(), tenantId: LOCAL_TENANT, subject: ask.subject.trim(), body: ask.body.trim(), status: 'open', at: new Date().toISOString(), reply: '' }));
    setAsk({ subject: '', body: '' });
    setMessage(t('문의를 보냈어요.'));
  };
  const [params, setParams] = useSearchParams();
  const tab: SettingsTab = TABS.find((x) => x === params.get('tab')) ?? 'shop';
  const [bulk, setBulk] = useState('');
  const [message, setMessage] = useState('');
  const [theme, setTheme] = useState<Theme>(getTheme);
  const s = db.settings;
  const save = (next: Settings) => saveSettings(next);

  const exportAll = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' }));
    a.download = `groomer-desk-${todayKey()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const restore = async (file: File | undefined) => {
    if (!file || !confirm(t('지금 자료를 이 파일 내용으로 바꿀까요? 되돌릴 수 없어요.'))) return;
    try {
      setDb(normalize(JSON.parse(await file.text()) as Partial<Db>, lang === 'ko'));
      setMessage(t('불러왔어요.'));
    } catch {
      setMessage(t('파일을 읽지 못했어요.'));
    }
  };

  return (
    <Page title={t('설정')}>
      <Tabs
        label={t('설정')}
        value={tab}
        onChange={(v: SettingsTab) => setParams({ tab: v }, { replace: true })}
        options={[
          { value: 'shop', label: t('가게 정보') },
          { value: 'booking', label: t('예약·돈') },
          { value: 'look', label: t('화면') },
          { value: 'data', label: t('자료·계정') },
          { value: 'plan', label: t('요금제·문의') },
        ]}
      />
      {tab === 'shop' && (
        <div className="grid-2">
          <div>
          <Card title={t('가게 정보')}>
            <Fields
              value={s}
              onChange={save}
              fields={[
                { key: 'shopName', label: t('가게 이름') },
                { key: 'phone', label: t('전화번호'), type: 'tel', half: true },
                { key: 'address', label: t('주소'), half: true },
              ]}
            />
          </Card>
          </div>
          <div>
          <BookingLookCard />
          <BookingShareCard />
          </div>
        </div>
      )}
      {tab === 'booking' && (
        <div className="grid-2">
          <div>
          <Card title={t('예약')}>
            <Fields
              value={s}
              onChange={save}
              fields={[
                { key: 'openTime', label: t('여는 시간'), type: 'time', half: true },
                { key: 'closeTime', label: t('닫는 시간'), type: 'time', half: true },
                { key: 'bufferMin', label: t('예약 사이 여유(분)'), type: 'number', half: true },
                { key: 'boardCapacity', label: t('호텔 정원(마리)'), type: 'number', half: true },
                { key: 'rebookWeeks', label: t('재방문 권장 간격(주)'), type: 'number', half: true },
                { key: 'loyaltyEvery', label: t('적립 보상 기준(회)'), type: 'number', half: true },
                { key: 'bookingOpen', label: t('온라인 예약 요청 받기'), type: 'checkbox' },
              ]}
            />
          </Card>
          </div>
          <div>
          <Card title={t('돈')}>
            <Fields
              value={s}
              onChange={save}
              fields={[
                {
                  key: 'currency',
                  label: t('통화'),
                  type: 'select',
                  half: true,
                  options: [
                    { value: 'KRW', label: t('원 (KRW)') },
                    { value: 'USD', label: t('달러 (USD)') },
                  ],
                },
                { key: 'noShowFee', label: t('노쇼 요금'), type: 'number', half: true },
                { key: 'depositDefault', label: t('기본 예약금'), type: 'number', half: true },
              ]}
            />
          </Card>
          </div>
        </div>
      )}
      {tab === 'look' && (
        <div className="grid-2">
          <div>
          <Card title={t('화면')}>
            <Tabs
              label={t('화면')}
              value={theme}
              onChange={(v: Theme) => (applyTheme(v), setTheme(v))}
              options={[
                { value: 'system', label: t('기기 설정 따름') },
                { value: 'light', label: t('밝게') },
                { value: 'dark', label: t('어둡게') },
              ]}
            />
          </Card>

          <Card title={t('언어')}>
            <Tabs
              label={t('언어')}
              value={lang}
              onChange={(v: Lang) => setLang(v)}
              options={[
                { value: 'ko', label: '한국어' },
                { value: 'en', label: 'English' },
              ]}
            />
          </Card>

          </div>
          <div>
          <InstallCard />
          </div>
        </div>
      )}
      {tab === 'data' && (
        <div className="grid-2">
          <div>
          <Card title={t('자료')}>
            <p className="notice">{t('자료는 이 기기에만 저장돼요.')}</p>
            <div className="btn-row">
              <button type="button" className="btn" onClick={exportAll}>
                <Download size={18} aria-hidden="true" /> {t('전체 내보내기')}
              </button>
              <label className="btn">
                <Upload size={18} aria-hidden="true" /> {t('파일에서 불러오기')}
                <input type="file" accept="application/json" hidden onChange={(e) => restore(e.target.files?.[0])} />
              </label>
            </div>
            <div className="btn-row">
              <button type="button" className="btn" onClick={() => (mutate((d) => demoData(d, lang === 'ko')), setMessage(t('시연용 자료를 넣었어요.')))}>
                {t('시연용 자료 넣기')}
              </button>
              <button type="button" className="btn btn-danger" onClick={() => confirm(t('모든 자료를 지울까요? 되돌릴 수 없어요.')) && (setDb(emptyDb(lang === 'ko')), setMessage(t('모두 지웠어요.')))}>
                {t('모두 지우기')}
              </button>
            </div>
            {message && (
              <p className="notice" role="status">
                {message}
              </p>
            )}
          </Card>

          <ContactImportCard />
          <Card title={t('고객 한꺼번에 넣기')}>
            <textarea rows={5} aria-label={t('고객 한꺼번에 넣기')} placeholder={t('초코,푸들,엄마,010-1234-5678')} value={bulk} onChange={(e) => setBulk(e.target.value)} />
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => {
                const result = importLines(db, bulk, (name) => t('{name}네', { name }));
                setDb(result.db);
                setBulk('');
                setMessage(t('{n}마리를 넣었어요.', { n: result.added }));
              }}
            >
              {t('넣기')}
            </button>
          </Card>
          </div>
          <div>
          <AccountCard />
          <CloudCard />
          </div>
        </div>
      )}
      {tab === 'plan' && (
        <div className="grid-2">
          <div>
          <Card title={t('이용 중인 요금제')}>
            <p className="line">
              <span>{myPlan?.name ?? '—'}</span>
              <strong>{me ? t({ trial: '체험 중', active: '이용 중', past_due: '미납', paused: '정지', cancelled: '해지' }[me.status]) : ''}</strong>
            </p>
            {me?.status === 'trial' && <p className="muted">{t('체험은 {date}까지예요.', { date: me.trialEndsAt.slice(0, 10) })}</p>}
          </Card>
          {me && (
            <Card title={t('문자')} action={billing ? undefined : <Soon />}>
              <p className="line">
                <span className="muted">{t('이번 달 보낸 건수')}</span>
                <strong>
                  {smsBalance(platform, me).used} / {smsBalance(platform, me).included}
                </strong>
              </p>
              <p className="line">
                <span className="muted">{t('충전해 둔 건수')}</span>
                <strong>{me.smsCredits}</strong>
              </p>
              <button
                type="button"
                className="btn btn-block"
                onClick={async () => {
                  const res = await buySmsPack(billing, platform, me.id, newId(), new Date().toISOString());
                  if (res.status === 'paid') {
                    setPlatform(res.platform);
                    setMessage(t('충전했어요.'));
                  } else if (res.status === 'unavailable') setMessage(t('문자 충전 결제는 준비 중이에요.'));
                  else if (res.status === 'failed') setMessage(t('결제하지 못했어요. {detail}', { detail: res.detail }));
                }}
              >
                {t('{n}건 충전 · {price}', { n: platform.settings.smsPackSize, price: `$${platform.settings.smsPackPrice}` })}
              </button>
              {message && (
                <p className="notice" role="status">
                  {message}
                </p>
              )}
            </Card>
          )}

          </div>
          <div>
          <Card title={t('문의하기')}>
            <Fields
              value={ask}
              onChange={setAsk}
              fields={[
                { key: 'subject', label: t('제목') },
                { key: 'body', label: t('내용'), type: 'textarea' },
              ]}
            />
            <button type="button" className="btn btn-primary btn-block" disabled={!ask.subject.trim()} onClick={sendTicket}>
              {t('문의 보내기')}
            </button>
            {myTickets.map((x) => (
              <div key={x.id} className="kv">
                <strong>{x.subject}</strong>
                <p className="muted">{x.status === 'open' ? t('답을 기다리는 중') : x.reply || t('닫힌 문의')}</p>
              </div>
            ))}
          </Card>

          </div>
        </div>
      )}
      <LegalLinks />
      <p className="center muted">
        <Link className="link" to="/admin">
          {t('통합 관리자 (판매자용)')}
        </Link>
      </p>
    </Page>
  );
}
