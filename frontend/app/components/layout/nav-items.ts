import {
  CalendarCheck,
  ChartNoAxesCombined,
  ChefHat,
  FileWarning,
  FolderTree,
  GlassWater,
  HandCoins,
  House,
  LayoutDashboard,
  ListCheck,
  MessageCircle,
  ReceiptText,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  /** Đường dẫn khác cũng thuộc mục này */
  also?: string[];
  /** Chỉ khớp đúng đường dẫn (không tính trang con), vd. /hr */
  exact?: boolean;
}

/** Một nhóm = một icon trên dock. Dock có 4 chỗ cho nhóm và 1 chỗ cuối (profile). */
export interface NavGroup {
  key: string;
  label: string;
  icon: LucideIcon;
  items: NavItem[];
  profile?: boolean;
}

const ACCOUNT_GROUP: NavGroup = {
  key: "account",
  label: "Tài khoản",
  icon: Settings,
  profile: true,
  items: [
    { title: "Settings", href: "/settings", icon: Settings },
    { title: "Phân quyền", href: "/permissions", icon: ShieldCheck },
  ],
};

export const MAIN_NAV: NavGroup[] = [
  {
    key: "home",
    label: "Tổng quan",
    icon: House,
    items: [
      { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
    ],
  },
  {
    key: "revenue",
    label: "Doanh thu & công nợ",
    icon: ChartNoAxesCombined,
    items: [
      { title: "Báo cáo doanh thu", href: "/my-tasks", icon: ListCheck, also: ["/daily-report"] },
      { title: "Công nợ", href: "/workspaces", icon: ReceiptText },
      { title: "Đã post & Chưa post", href: "/backlog", icon: FolderTree },
      { title: "Quản lý Quỹ", href: "/fund-management", icon: Wallet },
      { title: "Messenger", href: "/achieved", icon: MessageCircle },
    ],
  },
  {
    key: "staff",
    label: "Tips & hoa hồng",
    icon: HandCoins,
    items: [
      { title: "Chia Tips", href: "/members", icon: Users },
      { title: "Hoa Hồng Rượu", href: "/wine-commission", icon: GlassWater },
    ],
  },
  {
    key: "kitchen",
    label: "Bếp",
    icon: ChefHat,
    items: [
      { title: "Phiếu Bếp", href: "/kitchen-ticket", icon: ChefHat },
      { title: "Hệ Thống Hủy Món", href: "/cancel-report", icon: FileWarning },
    ],
  },
  ACCOUNT_GROUP,
];

// Hệ thống Nhân sự: cùng khung với Hệ thống quản lý
export const HR_NAV: NavGroup[] = [
  {
    key: "hr-home",
    label: "Tổng quan nhân sự",
    icon: House,
    items: [{ title: "Dashboard", href: "/hr", icon: LayoutDashboard, exact: true }],
  },
  {
    key: "hr-people",
    label: "Nhân sự",
    icon: Users,
    items: [{ title: "Hồ sơ Nhân sự", href: "/hr/employee", icon: UserRound }],
  },
  {
    key: "hr-time",
    label: "Chấm công",
    icon: CalendarCheck,
    items: [{ title: "Quản lý Chấm công", href: "/hr/attendance", icon: CalendarCheck }],
  },
  ACCOUNT_GROUP,
];

const within = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export const isNavItemActive = (pathname: string, item: NavItem) =>
  (item.exact ? pathname === item.href : within(pathname, item.href)) || !!item.also?.some((href) => within(pathname, href));
