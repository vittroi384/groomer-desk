import { copyText } from '../data/clip';
import { Copy, Download, ExternalLink, ImagePlus, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { canHideBrand } from '../admin/logic';
import { LOCAL_TENANT } from '../admin/model';
import { usePlatform } from '../admin/store';
import { pickPhoto } from '../data/photo';
import { saveSettings, useDb } from '../data/store';
import { useI18n } from '../i18n';
import type { Db, Visit } from '../types';
import { toast } from '../ui/feedback';
import { Card, Field, Fields } from '../ui/kit';
import { Soon } from './Soon';

/* 손님이 보는 예약 페이지를 "가게의 페이지"로 만드는 것들: 가게 주소, 로고·색, 미용 사진, 링크·QR */

/** 가게 이름을 주소에 쓸 수 있게 바꾼다. 한글은 그대로 두고 띄어쓰기는 -로. */
export const slugify = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9가-힣-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

/** 가게 주소(정해 둔 것이 없으면 가게 이름에서 만든다) */
export const shopSlug = (s: Db['settings']): string => s.slug || slugify(s.shopName);

/** 예약 페이지 주소. 가게 주소가 없으면 기본 주소(/book). */
export const bookingPath = (s: Db['settings']): string => (shopSlug(s) ? `/s/${shopSlug(s)}` : '/book');

/** 흰 글자가 잘 보이는 대표 색들 */
export const BRAND_COLORS = ['', '#be185d', '#7c3aed', '#2563eb', '#0f766e', '#15803d', '#1f2937'];

/** 예약 페이지에 걸 미용 사진: 올리기로 표시한 방문 중 사진이 있는 것, 최근 것부터 */
export function showcase(db: Db, limit = 9): Visit[] {
  return db.visits
    .filter((v) => v.showcase && v.photos.length > 0)
    .sort((a, b) => b.startAt.localeCompare(a.startAt))
    .slice(0, limit);
}

/** 설정: 예약 페이지 꾸미기 */
export function BookingLookCard() {
  const db = useDb();
  const { t } = useI18n();
  const s = db.settings;
  const shown = showcase(db, 99).length;
  const platform = usePlatform();
  const allowed = canHideBrand(platform, LOCAL_TENANT);

  return (
    <Card title={t('손님용 예약 페이지')}>
      <Field label={t('가게 주소')}>
        <div className="slug-input">
          <span aria-hidden="true">/s/</span>
          <input value={s.slug} placeholder={slugify(s.shopName)} onChange={(e) => saveSettings({ slug: slugify(e.target.value) })} autoCapitalize="none" spellCheck={false} />
        </div>
      </Field>
      <span className="field-label">{t('로고')}</span>
      <div className="logo-pick">
        {s.logoUrl && <img src={s.logoUrl} alt="" />}
        <label className="btn btn-small">
          <ImagePlus size={16} aria-hidden="true" /> {s.logoUrl ? t('바꾸기') : t('로고 올리기')}
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const url = e.target.files?.[0] ? await pickPhoto(e.target.files[0]) : '';
              if (url) saveSettings({ logoUrl: url });
            }}
          />
        </label>
        {s.logoUrl && (
          <button type="button" className="icon-btn" aria-label={t('로고 빼기')} onClick={() => saveSettings({ logoUrl: '' })}>
            <X aria-hidden="true" />
          </button>
        )}
      </div>
      <span className="field-label">{t('대표 색')}</span>
      <div className="swatches" role="radiogroup" aria-label={t('대표 색')}>
        {BRAND_COLORS.map((c) => (
          <button key={c || 'default'} type="button" role="radio" aria-checked={s.brandColor === c} aria-label={c || t('기본')} className={`swatch${s.brandColor === c ? ' on' : ''}`} style={c ? { background: c } : undefined} onClick={() => saveSettings({ brandColor: c })} />
        ))}
      </div>
      <Fields
        value={s}
        onChange={saveSettings}
        fields={[
          { key: 'shopIntro', label: t('가게 소개'), type: 'textarea' },
          { key: 'showPrices', label: t('가격표 보이기'), type: 'checkbox' },
          { key: 'showPortfolio', label: t('미용 사진 보이기 ({n}건)', { n: shown }), type: 'checkbox' },
        ]}
      />
      <label className={`check${allowed ? '' : ' locked'}`}>
        <input type="checkbox" checked={allowed && s.hideBrand} disabled={!allowed} onChange={(e) => saveSettings({ hideBrand: e.target.checked })} />
        {t('{name} 표시 숨기기', { name: platform.settings.serviceName })}
        {!allowed && <span className="pill">{t('상위 요금제')}</span>}
      </label>
    </Card>
  );
}

/** 설정: 예약 페이지를 알릴 링크와 QR */
export function BookingShareCard() {
  const db = useDb();
  const { t } = useI18n();
  const s = db.settings;
  const path = bookingPath(s);
  const url = `${window.location.origin}${path}`;
  const [qr, setQr] = useState('');

  useEffect(() => {
    let alive = true;
    void QRCode.toDataURL(url, { width: 640, margin: 2 }).then((data) => alive && setQr(data));
    return () => {
      alive = false;
    };
  }, [url]);

  const copy = async () => {
    try {
      await copyText(url);
      toast(t('링크를 복사했어요'));
    } catch {
      toast(t('복사하지 못했어요. 주소를 길게 눌러 복사해 주세요.'));
    }
  };

  return (
    <Card title={t('예약 링크 알리기')} action={<Soon />}>
      <p className="share-url">{decodeURI(url)}</p>
      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={copy}>
          <Copy size={18} aria-hidden="true" /> {t('링크 복사')}
        </button>
        <a className="btn" href={path} target="_blank" rel="noreferrer">
          <ExternalLink size={18} aria-hidden="true" /> {t('열어 보기')}
        </a>
      </div>
      {qr && (
        <div className="qr-box">
          <img src={qr} alt={t('예약 페이지 QR')} width={160} height={160} />
          <div>
            <ul className="share-places">
              <li>{t('인스타그램 프로필')}</li>
              <li>{t('카카오톡 채널')}</li>
              <li>{t('지도의 가게 정보')}</li>
              <li>{t('매장 계산대·문 앞')}</li>
            </ul>
            <a className="btn btn-small" href={qr} download={`${shopSlug(s) || 'booking'}-qr.png`}>
              <Download size={16} aria-hidden="true" /> {t('QR 내려받기')}
            </a>
          </div>
        </div>
      )}
    </Card>
  );
}

/** 예약 페이지에 거는 미용 사진 */
export function Portfolio({ visits }: { visits: Visit[] }) {
  const { t } = useI18n();
  const db = useDb();
  if (visits.length === 0) return null;
  return (
    <section className="card">
      <div className="card-head">
        <h2>{t('미용 사진')}</h2>
      </div>
      <ul className="portfolio">
        {visits.map((v) => {
          const before = v.beforePhotos[0];
          return (
            <li key={v.id} className={before ? 'pair' : ''}>
              {before && (
                <figure>
                  <img src={before} alt="" loading="lazy" />
                  <figcaption>{t('전')}</figcaption>
                </figure>
              )}
              <figure>
                <img src={v.photos[0]} alt={db.pets.find((p) => p.id === v.petId)?.breed ?? ''} loading="lazy" />
                {before && <figcaption>{t('후')}</figcaption>}
              </figure>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
