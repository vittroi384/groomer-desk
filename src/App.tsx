import { BedDouble, Bell, Keyboard, Menu, Moon, PanelLeftClose, PanelLeftOpen, PawPrint, Plus, Scissors, Search, Sun, UserPlus } from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { BrowserRouter, Link, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { lockedPaths } from './admin/logic';
import { LOCAL_TENANT } from './admin/model';
import { loadPlatform, usePlatform } from './admin/store';
import { nowKey } from './data/calendar';
import { dueMessages } from './data/logic';
import { loadDb, useDb } from './data/store';
import { I18nProvider, initialLang, useI18n } from './i18n';
import { allNav, mobileTabs, navGroups, type NavItem } from './nav';
import { Calendar } from './pages/Calendar';
import { Dashboard } from './pages/Dashboard';
import { PetDetail } from './pages/PetDetail';
import { PetForm } from './pages/PetForm';
import { Pets } from './pages/Pets';
import { VisitPage } from './pages/VisitPage';
import { isTyping, ShortcutHelp } from './pages/Extras';
import { applyTheme, CommandPalette, getTheme, Toaster } from './ui/feedback';
import { Empty, Modal, Page } from './ui/kit';
import { PeekPanel } from './ui/peek';
import { usePeek } from './ui/peekLink';

/*
 * 매일 쓰는 화면(홈·일정·고객·예약)은 처음에 같이 싣고, 나머지는 그 화면을 열 때 싣는다.
 * 처음 화면이 뜬 뒤 한가할 때 나머지도 미리 받아 두므로, 인터넷이 끊겨도 모든 화면이 열린다.
 */
const loaders: (() => Promise<unknown>)[] = [];
function lazyPage<M extends Record<string, unknown>, K extends keyof M>(load: () => Promise<M>, name: K) {
  if (!loaders.includes(load)) loaders.push(load);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- lazy가 받는 모양이 any다
  return lazy(async () => ({ default: (await load())[name] as ComponentType<any> })) as unknown as M[K];
}
const AdminRoutes = lazyPage(() => import('./admin/Admin'), 'AdminRoutes');
const Boarding = lazyPage(() => import('./pages/Boarding'), 'Boarding');
const Forms = lazyPage(() => import('./pages/Manage'), 'Forms');
const Products = lazyPage(() => import('./pages/Manage'), 'Products');
const Services = lazyPage(() => import('./pages/Manage'), 'Services');
const StaffPage = lazyPage(() => import('./pages/Manage'), 'StaffPage');
const Marketing = lazyPage(() => import('./pages/Marketing'), 'Marketing');
const Messages = lazyPage(() => import('./pages/Messages'), 'Messages');
const BookPage = lazyPage(() => import('./pages/Public'), 'BookPage');
const FamilyPage = lazyPage(() => import('./pages/Public'), 'FamilyPage');
const Receipt = lazyPage(() => import('./pages/Receipt'), 'Receipt');
const Reports = lazyPage(() => import('./pages/Reports'), 'Reports');
const Requests = lazyPage(() => import('./pages/Requests'), 'Requests');
const Sales = lazyPage(() => import('./pages/Sales'), 'Sales');
const SettingsPage = lazyPage(() => import('./pages/Settings'), 'SettingsPage');
const LoginPage = lazyPage(() => import('./pages/Soon'), 'LoginPage');
const LegalPage = lazyPage(() => import('./pages/Legal'), 'LegalPage');

const warmUp = () => loaders.forEach((load) => void load().catch(() => {}));

const SIDE_KEY = 'groomer-desk:side';

function useBadges(): Record<'messages' | 'requests', number> {
  const db = useDb();
  return { messages: dueMessages(db, nowKey()).length, requests: db.requests.filter((r) => r.status === 'new').length };
}

/** 아래로 내리는 중인지. 폰 아래 탭을 줄였다가 올리면 다시 키우는 데 쓴다. */
function useScrollingDown(): boolean {
  const [down, setDown] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 12) return;
      setDown(y > last && y > 80);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return down;
}

function NavEntry({ item, badges, compact }: { item: NavItem; badges: Record<string, number>; compact?: boolean }) {
  const { t } = useI18n();
  const count = item.badge ? badges[item.badge] : 0;
  return (
    <NavLink to={item.path} end={item.path === '/'} className={compact ? 'tab' : 'nav-link'} title={compact ? undefined : t(item.label)}>
      <span className="nav-icon">
        <item.icon aria-hidden="true" size={compact ? 22 : 20} />
        {count > 0 && <i className="dot-badge" />}
      </span>
      <span className="nav-label">{t(item.label)}</span>
      {count > 0 && !compact && <span className="count">{count}</span>}
    </NavLink>
  );
}

/** 폰 아래 탭 가운데의 + 를 누르면 올라오는 창 */
function AddSheet({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Modal title={t('새로 만들기')} onClose={onClose}>
      <div className="sheet-actions">
        <Link to="/visits/new?kind=groom" onClick={onClose}>
          <span className="sheet-icon kind-groom">
            <Scissors aria-hidden="true" />
          </span>
          <span>
            <strong>{t('미용 예약')}</strong>
          </span>
        </Link>
        <Link to="/visits/new?kind=board" onClick={onClose}>
          <span className="sheet-icon kind-board">
            <BedDouble aria-hidden="true" />
          </span>
          <span>
            <strong>{t('호텔 예약')}</strong>
          </span>
        </Link>
        <Link to="/pets/new" onClick={onClose}>
          <span className="sheet-icon">
            <UserPlus aria-hidden="true" />
          </span>
          <span>
            <strong>{t('고객 추가')}</strong>
          </span>
        </Link>
      </div>
    </Modal>
  );
}

function Shell() {
  const { t } = useI18n();
  const db = useDb();
  const badges = useBadges();
  const { pathname } = useLocation();
  const scrollingDown = useScrollingDown();
  const [palette, setPalette] = useState(false);
  const [adding, setAdding] = useState(false);
  const [help, setHelp] = useState(false);
  const nav = useNavigate();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDE_KEY) === 'collapsed');
  // 폰 아래 탭은 맨 위 화면에서만 보인다. 입력 화면에서는 저장 버튼이 그 자리를 쓴다.
  const topLevel = pathname === '/more' || allNav.some((n) => n.path === pathname);
  const moreCount = allNav.filter((n) => !mobileTabs.includes(n) && n.badge).reduce((sum, n) => sum + badges[n.badge!], 0);
  // 요금제에 없는 기능은 메뉴에서 빼고, 주소로 직접 들어와도 막는다.
  const locked = useLocked();
  const blocked = locked.some((p) => pathname === p);

  useEffect(() => {
    const go: Record<string, string> = { n: '/visits/new', c: '/pets/new', h: '/', s: '/calendar', p: '/pets' };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
        return;
      }
      // 글자를 치는 중이거나 창이 떠 있으면 단축키를 먹지 않는다.
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector('dialog[open]')) return;
      const key = e.key.toLowerCase();
      if (key === '/') {
        e.preventDefault();
        setPalette(true);
      } else if (e.key === '?') setHelp(true);
      else if (go[key]) nav(go[key]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav]);

  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  const toggleTheme = () => {
    applyTheme(dark ? 'light' : 'dark');
    setDark(!dark);
  };
  const peekOpen = usePeek() !== null;

  const toggleSide = () => {
    localStorage.setItem(SIDE_KEY, collapsed ? 'open' : 'collapsed');
    setCollapsed(!collapsed);
  };

  return (
    <div className={`shell${collapsed ? ' side-collapsed' : ''}${peekOpen ? ' has-peek' : ''}`}>
      <aside className="sidebar">
        <Link to="/" className="brand">
          <span className="brand-mark">
            <PawPrint size={20} aria-hidden="true" />
          </span>
          <span className="brand-name">{db.settings.shopName || 'Groomer Desk'}</span>
        </Link>
        <nav className="grow">
          {navGroups.map((g) => (
            <div key={g.title} className="nav-group">
              <p className="nav-title">{t(g.title)}</p>
              {g.items
                .filter((item) => !locked.includes(item.path))
                .map((item) => (
                  <NavEntry key={item.path} item={item} badges={badges} />
                ))}
            </div>
          ))}
        </nav>
        <button type="button" className="nav-link side-toggle" onClick={toggleSide} aria-label={collapsed ? t('메뉴 펼치기') : t('메뉴 접기')}>
          <span className="nav-icon">{collapsed ? <PanelLeftOpen size={20} aria-hidden="true" /> : <PanelLeftClose size={20} aria-hidden="true" />}</span>
          <span className="nav-label">{t('메뉴 접기')}</span>
        </button>
      </aside>
      <main className={`main${topLevel ? ' with-tabs' : ''}`}>
        <header className="topbar">
          <button type="button" className="search-trigger" onClick={() => setPalette(true)}>
            <Search size={18} aria-hidden="true" />
            <span className="grow">{t('고객, 번호, 메뉴 찾기')}</span>
            <kbd>Ctrl K</kbd>
          </button>
          <span className="grow" />
          <button type="button" className="icon-btn" onClick={() => setHelp(true)} aria-label={t('단축키')} title={t('단축키')}>
            <Keyboard size={20} aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={dark ? t('밝게') : t('어둡게')} title={dark ? t('밝게') : t('어둡게')}>
            {dark ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
          </button>
          <details className="bell">
            <summary className="icon-btn" aria-label={t('챙길 것')}>
              <span className="nav-icon">
                <Bell size={20} aria-hidden="true" />
                {badges.messages + badges.requests > 0 && <i className="dot-badge" />}
              </span>
            </summary>
            <div className="popover">
              <Link to="/requests">
                <span className="grow">{t('새 예약 요청')}</span>
                <span className="count">{badges.requests}</span>
              </Link>
              <Link to="/messages">
                <span className="grow">{t('보낼 알림')}</span>
                <span className="count">{badges.messages}</span>
              </Link>
            </div>
          </details>
          <button type="button" className="btn btn-primary btn-small" onClick={() => setAdding(true)}>
            <Plus size={18} aria-hidden="true" /> {t('새로 만들기')}
          </button>
        </header>
        {blocked ? (
          <LockedPage />
        ) : (
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        )}
      </main>
      <PeekPanel />
      {topLevel && (
        <nav className={`tabbar${scrollingDown ? ' compact' : ''}`}>
          {mobileTabs.slice(0, 2).map((item) => (
            <NavEntry key={item.path} item={item} badges={badges} compact />
          ))}
          <button type="button" className="tab tab-add" onClick={() => setAdding(true)} aria-label={t('새로 만들기')}>
            <span className="tab-add-mark">
              <Plus size={24} aria-hidden="true" />
            </span>
          </button>
          {mobileTabs.slice(2).map((item) => (
            <NavEntry key={item.path} item={item} badges={badges} compact />
          ))}
          <NavLink to="/more" className="tab">
            <span className="nav-icon">
              <Menu aria-hidden="true" size={22} />
              {moreCount > 0 && <i className="dot-badge" />}
            </span>
            <span className="nav-label">{t('더보기')}</span>
          </NavLink>
        </nav>
      )}
      {adding && <AddSheet onClose={() => setAdding(false)} />}
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      {help && <ShortcutHelp onClose={() => setHelp(false)} />}
    </div>
  );
}

/** 이 가게의 요금제로는 못 쓰는 메뉴 주소 */
function useLocked(): string[] {
  return lockedPaths(usePlatform());
}

function LockedPage() {
  const { t } = useI18n();
  const local = usePlatform().tenants.find((x) => x.id === LOCAL_TENANT);
  const stopped = local?.status === 'paused' || local?.status === 'cancelled';
  return (
    <Page title={stopped ? t('이용이 멈춰 있어요') : t('지금 요금제에는 없는 기능이에요')}>
      <Empty title={stopped ? t('구독이 정지되었거나 해지됐어요.') : t('요금제를 올리면 바로 쓸 수 있어요.')}>
        <Link className="btn btn-primary" to="/settings">
          {t('설정으로')}
        </Link>
      </Empty>
    </Page>
  );
}

/** 폰에서 탭에 못 올린 메뉴 모음 */
function More() {
  const { t } = useI18n();
  const badges = useBadges();
  const locked = useLocked();
  const rest = allNav.filter((n) => !mobileTabs.includes(n) && !locked.includes(n.path));
  return (
    <Page title={t('더보기')}>
      <div className="more-grid">
        {rest.map((item) => (
          <Link key={item.path} to={item.path} className="more-item">
            <item.icon aria-hidden="true" />
            {t(item.label)}
            {item.badge && badges[item.badge] > 0 && <span className="count">{badges[item.badge]}</span>}
          </Link>
        ))}
      </div>
    </Page>
  );
}

export function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    applyTheme(getTheme());
    Promise.all([loadDb(initialLang() === 'ko'), loadPlatform()]).then(() => {
      setReady(true);
      // 첫 화면을 그린 뒤 나머지 화면을 미리 받아 둔다.
      window.setTimeout(warmUp, 1500);
    });
  }, []);
  if (!ready) return null;

  return (
    <I18nProvider>
      <BrowserRouter>
        <Suspense fallback={null}>
        <Routes>
          <Route path="/f/:token" element={<FamilyPage />} />
          <Route path="/book" element={<BookPage />} />
          <Route path="/s/:slug" element={<BookPage />} />
          <Route path="/intake" element={<BookPage intake />} />
          <Route path="/visits/:id/receipt" element={<Receipt />} />
          <Route path="/admin/*" element={<AdminRoutes />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/terms" element={<LegalPage kind="terms" />} />
          <Route path="/privacy" element={<LegalPage kind="privacy" />} />
          <Route element={<Shell />}>
            <Route index element={<Dashboard />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="pets" element={<Pets />} />
            <Route path="pets/new" element={<PetForm />} />
            <Route path="pets/:id" element={<PetDetail />} />
            <Route path="pets/:id/edit" element={<PetForm />} />
            <Route path="visits/new" element={<VisitPage />} />
            <Route path="visits/:id" element={<VisitPage />} />
            <Route path="boarding" element={<Boarding />} />
            <Route path="messages" element={<Messages />} />
            <Route path="requests" element={<Requests />} />
            <Route path="sales" element={<Sales />} />
            <Route path="reports" element={<Reports />} />
            <Route path="marketing" element={<Marketing />} />
            <Route path="services" element={<Services />} />
            <Route path="products" element={<Products />} />
            <Route path="staff" element={<StaffPage />} />
            <Route path="forms" element={<Forms />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="more" element={<More />} />
          </Route>
        </Routes>
        </Suspense>
        <Toaster />
      </BrowserRouter>
    </I18nProvider>
  );
}
