import { cn } from "@/lib/utils";
import type { Workspace } from "@/types";
import {
  ChefHat,
  FileWarning,
  FolderTree,
  GlassWater,
  LayoutDashboard,
  ListCheck,
  MessageCircle,
  Settings,
  Users,
  Wallet,
  Wine,
  type LucideIcon,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  roles?: string[];
};

// Danh sách menu chính — dùng chung cho Sidebar và tiêu đề trang ở Header.
export const MAIN_NAV_ITEMS: NavItem[] = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { title: "Công nợ", href: "/workspaces", icon: Users },
  { title: "Báo cáo doanh thu", href: "/my-tasks", icon: ListCheck },
  { title: "Đã post & Chưa post", href: "/backlog", icon: FolderTree },
  { title: "Chia Tips", href: "/members", icon: Users },
  { title: "Hoa Hồng Rượu", href: "/wine-commission", icon: GlassWater },
  { title: "Hệ Thống Hủy Món", href: "/cancel-report", icon: FileWarning },
  { title: "GUI Rượu", href: "/gui-ruou", icon: Wine, roles: ["bar", "admin"] },
  { title: "Quản lý Quỹ", href: "/fund-management", icon: Wallet, roles: ["manager", "admin"] },
  { title: "Phiếu Bếp", href: "/kitchen-ticket", icon: ChefHat },
  { title: "Messenger", href: "/achieved", icon: MessageCircle },
  { title: "Settings", href: "/settings", icon: Settings },
];

export const isNavItemActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

interface SidebarNavProps extends React.HtmlHTMLAttributes<HTMLElement> {
  items: NavItem[];
  isCollapsed: boolean;
  currentWorkspace: Workspace | null;
  onNavigate?: () => void;
  unreadMessageCount?: number;
}

export const SidebarNav = ({
  items,
  isCollapsed,
  className,
  currentWorkspace,
  onNavigate,
  unreadMessageCount = 0,
  ...props
}: SidebarNavProps) => {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <nav className={cn("flex flex-col gap-1", className)} {...props}>
      {items.map((el) => {
        const Icon = el.icon;
        const isActive = isNavItemActive(location.pathname, el.href);
        const showUnread = el.title === "Messenger" && unreadMessageCount > 0;

        const handleClick = () => {
          if (el.href === "/workspaces") {
            navigate(el.href);
          } else if (currentWorkspace && currentWorkspace._id) {
            navigate(`${el.href}?workspaceId=${currentWorkspace._id}`);
          } else {
            navigate(el.href);
          }
          onNavigate?.();
        };

        return (
          <button
            key={el.href}
            type="button"
            onClick={handleClick}
            title={isCollapsed ? el.title : undefined}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "group relative flex h-10 w-full cursor-pointer items-center gap-3 rounded-lg text-sm font-medium transition-colors",
              "outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              isCollapsed ? "justify-center px-0" : "px-3",
              isActive
                ? "bg-blue-50 text-blue-700"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            {/* Vạch chỉ báo trang đang mở */}
            {isActive && (
              <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-blue-600" />
            )}

            <span className="relative flex shrink-0">
              <Icon
                className={cn(
                  "size-[18px] transition-colors",
                  isActive ? "text-blue-600" : "text-slate-400 group-hover:text-slate-600",
                )}
              />
              {showUnread && isCollapsed && (
                <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-red-500 ring-2 ring-white" />
              )}
            </span>

            {isCollapsed ? (
              <span className="sr-only">{el.title}</span>
            ) : (
              <>
                <span className="truncate">{el.title}</span>
                {showUnread && (
                  <span className="ml-auto min-w-5 rounded-full bg-red-500 px-1.5 py-0.5 text-center text-[11px] font-semibold leading-none text-white">
                    {unreadMessageCount > 99 ? "99+" : unreadMessageCount}
                  </span>
                )}
              </>
            )}
          </button>
        );
      })}
    </nav>
  );
};
