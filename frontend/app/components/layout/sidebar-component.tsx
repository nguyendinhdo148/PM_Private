import { cn } from "@/lib/utils";
import { useAuth } from "@/provider/auth-context";
import { useChatUnreadCount } from "@/hooks/use-chat";
import type { Workspace } from "@/types";
import { ChevronsLeft, ChevronsRight, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ScrollArea } from "../ui/scroll-area";
import { MAIN_NAV_ITEMS, SidebarNav } from "./sidebar-nav";

const STORAGE_KEY = "main-sidebar-collapsed";

export const SidebarComponent = ({
  currentWorkspace,
  onMobileMenuClose,
}: {
  currentWorkspace: Workspace | null;
  onMobileMenuClose?: () => void;
}) => {
  const { user, logout } = useAuth();
  const { totalUnreadCount } = useChatUnreadCount();
  const [isCollapsed, setIsCollapsed] = useState(false);

  /* Load trạng thái từ localStorage */
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "true") setIsCollapsed(true);
    } catch {
      /* ignore */
    }
  }, []);

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const navItems = MAIN_NAV_ITEMS;
  const initial = user?.name?.charAt(0).toUpperCase() || "?";

  return (
    <div
      className={cn(
        "flex h-full flex-col border-r border-slate-200 bg-white transition-[width] duration-300 ease-in-out",
        isCollapsed ? "w-19" : "w-64",
      )}
    >
      {/* ================= LOGO ================= */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-slate-200",
          isCollapsed ? "justify-center px-2" : "gap-2 px-4",
        )}
      >
        <Link
          to="/portal"
          title="Về trang chủ hệ thống"
          className={cn(
            "flex min-w-0 items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
            !isCollapsed && "flex-1",
          )}
        >
          <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
            <img src="/logo/logotab2.jpg" alt="MaximSaigon" className="h-full w-full object-contain" />
          </div>
          {!isCollapsed && (
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[15px] font-bold tracking-tight text-slate-900">MaximSaigon</p>
              <p className="truncate text-xs text-slate-500">Hệ thống quản lý</p>
            </div>
          )}
        </Link>

        {!isCollapsed && (
          <button
            type="button"
            onClick={toggleCollapse}
            title="Thu gọn menu"
            className="hidden size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 md:flex"
          >
            <ChevronsLeft className="size-4" />
          </button>
        )}
      </div>

      {/* Nút mở rộng — hiện khi thu gọn */}
      {isCollapsed && (
        <div className="hidden justify-center pt-3 md:flex">
          <button
            type="button"
            onClick={toggleCollapse}
            title="Mở rộng menu"
            className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <ChevronsRight className="size-4" />
          </button>
        </div>
      )}

      {/* ================= MENU ================= */}
      <ScrollArea className="flex-1 overflow-y-auto">
        <div className="px-3 py-4">
          {!isCollapsed && (
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Menu
            </p>
          )}
          <SidebarNav
            items={navItems}
            isCollapsed={isCollapsed}
            currentWorkspace={currentWorkspace}
            onNavigate={onMobileMenuClose}
            unreadMessageCount={totalUnreadCount}
          />
        </div>
      </ScrollArea>

      {/* ================= FOOTER ================= */}
      <div className="shrink-0 border-t border-slate-200 p-3">
        <div
          className={cn(
            "flex items-center gap-3 rounded-xl",
            isCollapsed ? "flex-col" : "bg-slate-50 p-2",
          )}
        >
          {user && (
            <div
              title={isCollapsed ? user.name : undefined}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white"
            >
              {initial}
            </div>
          )}
          {!isCollapsed && user && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900">{user.name}</p>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
            </div>
          )}
          <button
            type="button"
            onClick={logout}
            title="Đăng xuất"
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
