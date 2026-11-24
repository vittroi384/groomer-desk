import { BedDouble, Camera, ChevronLeft, Scissors, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { petBadge } from '../data/assist';
import { nowKey, visitState, type VisitState } from '../data/calendar';
import { pickPhoto } from '../data/photo';
import { deleteVisits } from '../data/actions';
import { mutate, useDb } from '../data/store';
import { useI18n } from '../i18n';
import type { Visit, VisitKind } from '../types';
import { peekTo } from './peekLink';
import { withUndo } from './toast';

/**
 * 뒤로 가기. 앱 안에서 넘어온 화면이면 한 단계 뒤로 가고,
 * 주소로 바로 들어온 화면(새로고침·즐겨찾기)이면 앱 밖으로 나가지 않게 정해 둔 화면으로 간다.
 */
export function useBack(fallback = '/'): () => void {
  const nav = useNavigate();
  return () => {
    const inApp = ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;
    if (inApp) nav(-1);
    else nav(fallback, { replace: true });
  };
}

/* ───────── 틀 ───────── */

export function Page({ title, sub, back, actions, children }: { title: string; sub?: string; back?: boolean; actions?: ReactNode; children: ReactNode }) {
  const goBack = useBack();
  const { t } = useI18n();
  return (
    <div className="page">
      <header className="page-head">
        {back && (
          <button type="button" className="icon-btn" onClick={goBack} aria-label={t('뒤로')}>
            <ChevronLeft aria-hidden="true" />
          </button>
        )}
        <div className="page-title">
          <h1>{title}</h1>
          {sub && <p className="muted">{sub}</p>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Card({ title, action, children, className = '' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="card-head">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone = '', delta, spark }: { label: string; value: ReactNode; hint?: string; tone?: '' | 'good' | 'warn' | 'bad'; delta?: number | null; spark?: number[] }) {
  return (
    <div className={`stat ${tone}`}>
      <span className="stat-label">
        {label}
        {delta != null && <Delta value={delta} />}
      </span>
      <strong className="stat-value">{value}</strong>
      {hint && <span className="stat-hint">{hint}</span>}
      {spark && <Sparkline data={spark} />}
    </div>
  );
}

/** 지난 기간 대비 증감(비율). 0.12 → ▲ 12% */
export function Delta({ value }: { value: number }) {
  if (!Number.isFinite(value)) return null;
  const pct = Math.round(Math.abs(value) * 100);
  return <span className={`delta ${value > 0 ? 'up' : value < 0 ? 'down' : ''}`}>{value > 0 ? '▲' : value < 0 ? '▼' : '–'} {pct}%</span>;
}

/** 작은 추세선 */
export function Sparkline({ data }: { data: number[] }) {
  if (data.length < 2) return null;
  const max = Math.max(1, ...data);
  const points = data.map((v, i) => `${(i / (data.length - 1)) * 100},${28 - (v / max) * 24}`).join(' ');
  return (
    <svg className="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,30 ${points} 100,30`} />
      <polyline points={points} />
    </svg>
  );
}

export function Empty({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {hint && <p className="muted">{hint}</p>}
      {children}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; label: string }) {
  // 탭이 화면보다 길면: 고른 탭을 보이는 자리로 옮기고, 더 있는 쪽 끝을 흐리게 해서 넘길 수 있음을 알린다.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mark = () => {
      const start = el.scrollLeft > 4;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      el.dataset.more = start && end ? 'both' : start ? 'start' : end ? 'end' : '';
    };
    const on = el.querySelector<HTMLElement>('.on');
    if (on) {
      const left = on.offsetLeft - el.offsetLeft;
      if (left < el.scrollLeft + 24) el.scrollLeft = left - 24;
      else if (left + on.offsetWidth > el.scrollLeft + el.clientWidth - 24) el.scrollLeft = left + on.offsetWidth - el.clientWidth + 24;
    }
    mark();
    el.addEventListener('scroll', mark, { passive: true });
    window.addEventListener('resize', mark);
    return () => {
      el.removeEventListener('scroll', mark);
      window.removeEventListener('resize', mark);
    };
  }, [value, options.length]);
  return (
    <div className="tabs" role="tablist" aria-label={label} ref={ref}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
          {o.count ? <span className="count">{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/* ───────── 길어지는 내용 ───────── */

/** 긴 목록을 처음 몇 줄만 보여 주고 "더 보기"로 늘린다. [보일 줄들, 더 보기 버튼(남은 게 없으면 null)] */
export function useMore<T>(list: T[], step = 20): [T[], ReactNode] {
  const { t } = useI18n();
  const [shown, setShown] = useState(step);
  const rest = list.length - shown;
  const button =
    rest > 0 ? (
      <button type="button" className="btn btn-block more-btn" onClick={() => setShown(shown + step)}>
        {t('{n}개 더 보기', { n: Math.min(step, rest) })}
        <span className="muted">{t('전체 {n}개', { n: list.length })}</span>
      </button>
    ) : null;
  return [list.slice(0, shown), button];
}

/** 긴 글은 몇 줄만 보여 주고, 넘칠 때만 "더 보기"를 붙인다. */
export function LongText({ text, lines = 4 }: { text: string; lines?: number }) {
  const { t } = useI18n();
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (el && !open) setOver(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);
  return (
    <>
      <p ref={ref} className={`pre long-text${open ? '' : ' folded'}`} style={open ? undefined : { WebkitLineClamp: lines }}>
        {text}
      </p>
      {(over || open) && (
        <button type="button" className="link long-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t('접기') : t('더 보기')}
        </button>
      )}
    </>
  );
}

/* ───────── 작은 부품 ───────── */

/** 이름마다 같은 색이 나오게 한다(사진이 없을 때 구분용). */
const tone = (name: string): number => [...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 6;

export function Avatar({ url, name, size = 44 }: { url: string; name: string; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.42 };
  return url ? (
    <img className="avatar" src={url} alt="" style={style} />
  ) : (
    <span className={`avatar avatar-empty tone-${tone(name)}`} style={style} aria-hidden="true">
      {name.slice(0, 1) || '?'}
    </span>
  );
}

export function KindIcon({ kind, size = 40 }: { kind: VisitKind; size?: number }) {
  return (
    <span className={`kind-icon kind-${kind}`} style={{ width: size, height: size }} aria-hidden="true">
      {kind === 'board' ? <BedDouble size={size * 0.5} /> : <Scissors size={size * 0.5} />}
    </span>
  );
}

export function useStateLabel() {
  const { t } = useI18n();
  return (state: VisitState, kind: VisitKind) =>
    ({ planned: t('예정'), active: kind === 'board' ? t('숙박 중') : t('진행 중'), done: t('완료'), cancelled: t('취소'), noshow: t('노쇼') })[state];
}

/** 첫 방문·단골·노쇼 횟수 표시 */
export function PetBadges({ petId }: { petId: string }) {
  const db = useDb();
  const { t } = useI18n();
  const b = petBadge(db, petId, nowKey());
  return (
    <>
      {b.kind === 'new' && <span className="tag tag-new">{t('첫 방문')}</span>}
      {b.kind === 'regular' && <span className="tag tag-good">{t('단골')}</span>}
      {b.noShows > 0 && <span className="tag tag-bad">{t('노쇼 {n}번', { n: b.noShows })}</span>}
    </>
  );
}

export function StatePill({ visit }: { visit: Visit }) {
  const label = useStateLabel();
  const state = visitState(visit, nowKey());
  return <span className={`pill pill-${state}`}>{label(state, visit.kind)}</span>;
}

export function useMoney() {
  const { currency } = useDb().settings;
  const { lang } = useI18n();
  return (n: number) =>
    currency === 'KRW'
      ? lang === 'ko'
        ? `${Math.round(n).toLocaleString('ko-KR')}원`
        : `₩${Math.round(n).toLocaleString('en-US')}`
      : `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** 방문 한 줄에 쓰는 날짜 글자. 호텔은 입실~퇴실. */
export function useVisitWhen() {
  const { fmtDate, fmtDateTime } = useI18n();
  return (v: Pick<Visit, 'kind' | 'startAt' | 'endAt'>) => (v.kind === 'board' && v.endAt ? `${fmtDate(v.startAt)} – ${fmtDate(v.endAt)}` : fmtDateTime(v.startAt));
}

export function VisitRow({ visit, title, sub, right, noState }: { visit: Visit; title?: string; sub?: string; right?: ReactNode; noState?: boolean }) {
  const { t } = useI18n();
  const when = useVisitWhen();
  return (
    <Link className={`row state-${visitState(visit, nowKey())}`} to={peekTo('v', visit.id)}>
      <KindIcon kind={visit.kind} />
      <span className="row-body">
        <strong>{title ?? (visit.kind === 'board' ? t('호텔') : t('미용'))}</strong>
        <span className="muted clamp">{sub ?? when(visit)}</span>
      </span>
      {right}
      {!noState && <StatePill visit={visit} />}
      <button
        type="button"
        className="icon-btn danger row-hover"
        aria-label={`${title ?? ''} ${t('삭제')}`}
        title={t('삭제')}
        onClick={(e) => {
          e.preventDefault();
          withUndo(t('예약을 지웠어요'), () => mutate((d) => deleteVisits(d, new Set([visit.id]))));
        }}
      >
        <Trash2 size={18} aria-hidden="true" />
      </button>
    </Link>
  );
}

/* ───────── 입력 ───────── */

export function Field({ label, hint, children, className = '' }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`field ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export type FieldDef<T> = {
  key: keyof T & string;
  label: string;
  type?: 'text' | 'number' | 'textarea' | 'select' | 'checkbox' | 'date' | 'time' | 'tel';
  options?: { value: string; label: string }[];
  hint?: string;
  half?: boolean;
};

/** 설정으로 그리는 입력 칸 묶음. 서비스·상품·직원처럼 단순한 편집에 쓴다. */
export function Fields<T extends object>({ value, onChange, fields }: { value: T; onChange: (next: T) => void; fields: FieldDef<T>[] }) {
  const set = (key: string, v: unknown) => onChange({ ...value, [key]: v });
  const rec = value as Record<string, unknown>;
  return (
    <div className="fields">
      {fields.map((f) => {
        const v = rec[f.key];
        if (f.type === 'checkbox')
          return (
            <label key={f.key} className="check">
              <input type="checkbox" checked={Boolean(v)} onChange={(e) => set(f.key, e.target.checked)} />
              {f.label}
            </label>
          );
        return (
          <Field key={f.key} label={f.label} hint={f.hint} className={f.half ? 'half' : ''}>
            {f.type === 'textarea' ? (
              <textarea rows={3} value={String(v ?? '')} onChange={(e) => set(f.key, e.target.value)} />
            ) : f.type === 'select' ? (
              <select value={String(v ?? '')} onChange={(e) => set(f.key, e.target.value)}>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.type === 'number' ? (
              <input type="number" inputMode="decimal" step="any" value={v == null ? '' : String(v)} onChange={(e) => set(f.key, e.target.value === '' ? 0 : Number(e.target.value))} />
            ) : (
              <input type={f.type ?? 'text'} value={String(v ?? '')} onChange={(e) => set(f.key, e.target.value)} />
            )}
          </Field>
        );
      })}
    </div>
  );
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);
  /** 폰에서는 창 머리를 아래로 끌어내려 닫는다. 닫기 버튼도 그대로 있다. */
  const dragDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || window.innerWidth > 560 || (e.target as HTMLElement).closest('button')) return;
    const head = e.currentTarget;
    const start = e.clientY;
    let dy = 0;
    head.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      dy = Math.max(0, ev.clientY - start);
      el.style.transition = 'none';
      el.style.transform = `translateY(${dy}px)`;
    };
    const up = () => {
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', up);
      head.removeEventListener('pointercancel', up);
      el.style.transition = 'transform 200ms ease-out';
      el.style.transform = '';
      if (dy > 90) el.close();
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
  };

  return (
    <dialog ref={ref} className="modal" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="modal-head" onPointerDown={dragDown}>
        <h2>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('닫기')}>
          <X aria-hidden="true" />
        </button>
      </div>
      <div className="modal-body">{children}</div>
      {footer && <div className="modal-foot">{footer}</div>}
    </dialog>
  );
}

/** 한 건을 고치는 창 */
export function EditDialog<T extends object>({ title, initial, fields, onSave, onDelete, onClose, extra }: { title: string; initial: T; fields: FieldDef<T>[]; onSave: (value: T) => void; onDelete?: () => void; onClose: () => void; extra?: (value: T, set: (next: T) => void) => ReactNode }) {
  const { t } = useI18n();
  const [value, setValue] = useState(initial);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          {onDelete && (
            <button type="button" className="btn btn-danger" onClick={() => (onDelete(), onClose())}>
              {t('삭제')}
            </button>
          )}
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>
            {t('취소')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => (onSave(value), onClose())}>
            {t('저장')}
          </button>
        </>
      }
    >
      <Fields value={value} onChange={setValue} fields={fields} />
      {extra?.(value, setValue)}
    </Modal>
  );
}

export function Chips<T extends string>({ value, onChange, options, label, multi }: { value: T[]; onChange: (v: T[]) => void; options: { value: T; label: string; hint?: string }[]; label: string; multi?: boolean }) {
  const toggle = (v: T) => {
    if (multi) onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
    else onChange(value.includes(v) ? [] : [v]);
  };
  return (
    <div className="chips-pick" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" className={`chip-btn${value.includes(o.value) ? ' on' : ''}`} aria-pressed={value.includes(o.value)} onClick={() => toggle(o.value)}>
          {o.label}
          {o.hint && <span className="chip-hint">{o.hint}</span>}
        </button>
      ))}
    </div>
  );
}

export function PhotoGrid({ photos, onChange, label }: { photos: string[]; onChange?: (next: string[]) => void; label: string }) {
  const { t } = useI18n();
  const add = async (files: FileList | null) => {
    if (!files?.length || !onChange) return;
    const urls = (await Promise.all([...files].map(pickPhoto))).filter(Boolean);
    if (urls.length > 0) onChange([...photos, ...urls]);
  };
  return (
    <div className="photo-grid" aria-label={label}>
      {photos.map((url) => (
        <span key={url.slice(-32)} className="photo-cell">
          <img src={url} alt="" loading="lazy" />
          {onChange && (
            <button type="button" aria-label={t('빼기')} onClick={() => onChange(photos.filter((p) => p !== url))}>
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </span>
      ))}
      {onChange && (
        <label className="photo-add">
          <Camera aria-hidden="true" />
          {label}
          <input type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
        </label>
      )}
    </div>
  );
}

/** 손가락이나 마우스로 서명 받기 */
export function SignaturePad({ onChange }: { onChange: (dataUrl: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const { t } = useI18n();

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * e.currentTarget.width, y: ((e.clientY - r.top) / r.height) * e.currentTarget.height };
  };
  const ctx = () => ref.current!.getContext('2d')!;

  return (
    <div className="sign">
      <canvas
        ref={ref}
        width={600}
        height={200}
        aria-label={t('서명')}
        onPointerDown={(e) => {
          drawing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const c = ctx();
          c.lineWidth = 3;
          c.lineCap = 'round';
          c.strokeStyle = '#1f1612';
          c.beginPath();
          const p = pos(e);
          c.moveTo(p.x, p.y);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const p = pos(e);
          ctx().lineTo(p.x, p.y);
          ctx().stroke();
        }}
        onPointerUp={() => {
          drawing.current = false;
          onChange(ref.current!.toDataURL('image/png'));
        }}
      />
      <button
        type="button"
        className="btn btn-small"
        onClick={() => {
          ctx().clearRect(0, 0, 600, 200);
          onChange('');
        }}
      >
        {t('다시 쓰기')}
      </button>
    </div>
  );
}

/** 막대 그래프(가로 스크롤 없이 칸 수에 맞춰 줄어든다) */
export function Bars({ data, format, labels }: { data: { label: string; value: number }[]; format: (n: number) => string; labels?: boolean }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className={labels ? 'bars labelled' : 'bars'} role="img" aria-label={data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}>
      {data.map((d) => (
        <div key={d.label} className="bar" title={`${d.label} · ${format(d.value)}`}>
          {labels && <span className="bar-value">{d.value > 0 ? format(d.value) : ''}</span>}
          <i style={{ height: `${(d.value / max) * 100}%` }} />
          {labels && <span className="bar-label">{d.label}</span>}
        </div>
      ))}
    </div>
  );
}
