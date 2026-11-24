import { BarChart3, BedDouble, CalendarDays, FileSignature, Inbox, LayoutDashboard, ListChecks, Megaphone, MessageCircle, Package, PawPrint, Receipt, Settings, Users, type LucideIcon } from 'lucide-react';

export type NavItem = { path: string; label: string; icon: LucideIcon; badge?: 'messages' | 'requests' };

/**
 * 메뉴. 화면을 더할 때 여기 한 줄, App.tsx의 Route 한 줄을 넣는다.
 * label은 한국어 원문이고 화면에서 t()로 바꾼다.
 */
export const navGroups: { title: string; items: NavItem[] }[] = [
  {
    title: '매일',
    items: [
      { path: '/', label: '홈', icon: LayoutDashboard },
      { path: '/calendar', label: '일정', icon: CalendarDays },
      { path: '/pets', label: '고객', icon: PawPrint },
      { path: '/boarding', label: '호텔', icon: BedDouble },
      { path: '/messages', label: '메시지', icon: MessageCircle, badge: 'messages' },
      { path: '/requests', label: '예약 요청', icon: Inbox, badge: 'requests' },
    ],
  },
  {
    title: '가게 운영',
    items: [
      { path: '/sales', label: '매출·결제', icon: Receipt },
      { path: '/reports', label: '보고서', icon: BarChart3 },
      { path: '/marketing', label: '재방문·적립', icon: Megaphone },
    ],
  },
  {
    title: '준비',
    items: [
      { path: '/services', label: '서비스 메뉴', icon: ListChecks },
      { path: '/products', label: '상품·재고', icon: Package },
      { path: '/staff', label: '직원', icon: Users },
      { path: '/forms', label: '동의서', icon: FileSignature },
      { path: '/settings', label: '설정', icon: Settings },
    ],
  },
];

export const allNav: NavItem[] = navGroups.flatMap((g) => g.items);

/** 폰 아래 탭에 올리는 메뉴(가운데에 + 버튼이 낀다). 나머지는 "더보기"에 모은다. */
export const mobileTabs: NavItem[] = ['/', '/calendar', '/pets'].map((p) => allNav.find((n) => n.path === p)!);
