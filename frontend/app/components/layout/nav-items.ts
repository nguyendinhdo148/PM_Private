import {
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
  items: [{ title: "Settings", href: "/settings", icon: Settings }],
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

const within = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export const isNavItemActive = (pathname: string, item: NavItem) =>
  within(pathname, item.href) || !!item.also?.some((href) => within(pathname, href));
