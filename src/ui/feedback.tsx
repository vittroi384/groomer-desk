import { CalendarPlus, Search, UserPlus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { photoErrors } from '../data/photo';
import { petCards, searchCards } from '../data/search';
import { useDb } from '../data/store';
import { useI18n } from '../i18n';
import { allNav } from '../nav';
import { Avatar } from './kit';
import { dismiss, getToasts, subscribeToasts, toast } from './toast';

export { toast, withUndo } from './toast';

/* ───────── 테마 ───────── */

export type Theme = 'system' | 'light' | 'dark';
const THEME_KEY = 'groomer-desk:theme';

export const getTheme = (): Theme => {
  const saved = localStorage.getItem(THEME_KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
};

const systemDark = (): boolean => window.matchMedia('(prefers-color-scheme: dark)').matches;

export function applyTheme(theme: Theme): void {
  localStorage.setItem(THEME_KEY, theme);
  document.documentElement.dataset.theme = theme === 'system' ? (systemDark() ? 'dark' : 'light') : theme;
}

// 기기 설정을 따르는 중이면 기기가 바뀔 때 같이 바꾼다.
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => getTheme() === 'system' && applyTheme('system'));

/* ───────── 알림 띠(되돌리기) ───────── */

export function Toaster() {
  const { t } = useI18n();
  // 사진을 못 읽으면 조용히 넘어가지 않고 알린다.
  useEffect(() => {
    photoErrors.onFail = () => toast(t('사진을 읽지 못했어요. 다른 사진으로 해 보세요.'));
  }, [t]);
  const list = useSyncExternalStore(subscribeToasts, getToasts);
  return (
    <div className="toaster" role="status" aria-live="polite">
      {list.map((x) => (
        <div key={x.id} className="toast">
          <span>{x.text}</span>
          {x.undo && (
            <button
              type="button"
              onClick={() => {
                x.undo?.();
                dismiss(x.id);
              }}
            >
              {t('되돌리기')}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/* ───────── 빠른 찾기 (Ctrl/⌘ + K) ───────── */

type Item = { key: string; label: string; sub?: string; to: string; icon?: React.ReactNode };

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const db = useDb();
  const nav = useNavigate();
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      setQuery('');
      setActive(0);
      el.showModal();
    } else if (!open && el.open) el.close();
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase();
    const actions: Item[] = [
      { key: 'a1', label: t('새 예약'), to: '/visits/new', icon: <CalendarPlus size={18} aria-hidden="true" /> },
      { key: 'a2', label: t('고객 추가'), to: '/pets/new', icon: <UserPlus size={18} aria-hidden="true" /> },
      ...allNav.map((n) => ({ key: n.path, label: t(n.label), to: n.path, icon: <n.icon size={18} aria-hidden="true" /> })),
    ].filter((a) => !q || a.label.toLowerCase().includes(q));
    const pets: Item[] = (q ? searchCards(petCards(db), query) : [])
      .slice(0, 6)
      .map((c) => ({ key: c.pet.id, label: c.pet.name, sub: [c.pet.breed, c.family.name].filter(Boolean).join(' · '), to: `/pets/${c.pet.id}`, icon: <Avatar url={c.pet.photoUrl} name={c.pet.name} size={28} /> }));
    return [...pets, ...actions].slice(0, 12);
  }, [db, query, t]);

  const go = (item: Item | undefined) => {
    if (!item) return;
    onClose();
    nav(item.to);
  };

  return (
    <dialog ref={ref} className="palette" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="palette-input">
        <Search size={20} aria-hidden="true" />
        <input
          type="search"
          placeholder={t('고객, 번호, 메뉴 찾기')}
          aria-label={t('고객, 번호, 메뉴 찾기')}
          value={query}
          onChange={(e) => (setQuery(e.target.value), setActive(0))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(items.length - 1, a + 1)));
            if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(0, a - 1)));
            if (e.key === 'Enter') (e.preventDefault(), go(items[active]));
          }}
        />
      </div>
      <ul className="palette-list" role="listbox" aria-label={t('찾은 것')}>
        {items.map((item, i) => (
          <li key={item.key}>
            <button type="button" role="option" aria-selected={i === active} className={i === active ? 'on' : ''} onMouseEnter={() => setActive(i)} onClick={() => go(item)}>
              <span className="palette-icon">{item.icon}</span>
              <span className="grow">{item.label}</span>
              {item.sub && <span className="muted">{item.sub}</span>}
            </button>
          </li>
        ))}
        {items.length === 0 && <li className="muted palette-empty">{t('찾는 게 없어요')}</li>}
      </ul>
    </dialog>
  );
}
