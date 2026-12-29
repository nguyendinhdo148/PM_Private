import { useAccess } from "@/hooks/use-access";
import { useChatUnreadCount } from "@/hooks/use-chat";
import { cn } from "@/lib/utils";
import { ChevronsLeft, ChevronsRight, Menu, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { BallToy } from "./ball-toy";
import { Battleship } from "./battleship";
import { FarmLauncher } from "./farm";
import { HeaderActions } from "./header-actions";
import { isNavItemActive, type NavGroup } from "./nav-items";
import { QuickSearch } from "./quick-search";
import { useShellEngine } from "./shell/use-shell-engine";

const STORAGE_KEY = "submenu-collapsed";
const MESSENGER = "/achieved";

interface AppShellProps {
  groups: NavGroup[];
  children: ReactNode;
  /** Giữ giao diện cũ cho phần nội dung (trang Chi Tiết Báo Cáo Tháng) */
  classicContent?: boolean;
  /** Khóa localStorage lưu trạng thái thu gọn menu con (mặc định dùng chung "submenu-collapsed") */
  collapseKey?: string;
  /** Chưa có lựa chọn nào được lưu thì menu con thu gọn sẵn */
  defaultCollapsed?: boolean;
}

// Khung của Hệ thống quản lý: dock chia nhóm → menu con → nội dung.
export const AppShell = ({ groups: allGroups, children, classicContent = false, collapseKey = STORAGE_KEY, defaultCollapsed = false }: AppShellProps) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { canOpen } = useAccess();
  // Chỉ hiện mục được cấp quyền
  const groups = allGroups
    .map((g) => ({ ...g, items: g.items.filter((item) => canOpen(item.href)) }))
    .filter((g) => g.items.length > 0);
  const { totalUnreadCount } = useChatUnreadCount();

  const group = groups.find((g) => g.items.some((item) => isNavItemActive(pathname, item))) ?? groups[0];
  const current = group.items.find((item) => isNavItemActive(pathname, item)) ?? group.items[0];

  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const itemsRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const {
    shellRef, dockRef, dockPathRef, dockSvgRef, indicatorRef, panelRef,
    panelPathRef, subRef, subPathRef, accountRef, searchRef, tabRefs,
  } = useShellEngine(group.key, hoverKey);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(collapseKey);
      setCollapsed(saved === null ? defaultCollapsed : saved === "true");
    } catch {
      /* ignore */
    }
  }, [collapseKey, defaultCollapsed]);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(collapseKey, String(next));
    } catch {
      /* ignore */
    }
  };

  // Sang trang mới: đóng menu điện thoại, cuộn về đầu
  useEffect(() => {
    setMenuOpen(false);
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [pathname]);

  // Viên nổi trượt tới mục đang mở
  useEffect(() => {
    const pill = pillRef.current;
    const active = itemsRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!pill || !active) return;
    pill.style.height = `${active.offsetHeight}px`;
    pill.style.transform = `translateY(${active.offsetTop}px)`;
  }, [pathname, group.key, collapsed]);

  // Menu điện thoại: bấm ra ngoài hoặc Escape để đóng
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!subRef.current?.contains(target) && !target.closest(".sx-sub-toggle")) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setMenuOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen, subRef]);

  const unread = totalUnreadCount > 99 ? "99+" : totalUnreadCount;

  const dockTab = (g: NavGroup) => (
    <button
      key={g.key}
      ref={(el) => {
        tabRefs.current[g.key] = el;
      }}
      type="button"
      role="tab"
      aria-label={g.label}
      title={g.label}
      aria-selected={g.key === group.key}
      className={cn("sx-tab", g.profile && "sx-profile")}
      onClick={() => navigate(g.items[0].href)}
      onPointerEnter={(event) => event.pointerType !== "touch" && setHoverKey(g.key)}
      onPointerLeave={() => setHoverKey(null)}
    >
      <g.icon />
      {totalUnreadCount > 0 && g.items.some((item) => item.href === MESSENGER) && (
        <span className="sx-tab-badge">{unread}</span>
      )}
    </button>
  );

  return (
    <div ref={shellRef} className="sx-shell" data-collapsed={collapsed || undefined}>
      {/* ================= DOCK: các nhóm ================= */}
      <div className="sx-dock-pos">
        <nav ref={dockRef} className="sx-dock" aria-label="Nhóm chức năng">
          <svg ref={dockSvgRef} className="sx-dock-outline" viewBox="0 0 134 720" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="sx-edge" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="var(--soft-edge-light)" />
                <stop offset="1" stopColor="var(--soft-edge-shade)" />
              </linearGradient>
              <linearGradient id="sx-dock-face" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="var(--soft-face-light)" />
                <stop offset="1" stopColor="var(--soft-face-shade)" />
              </linearGradient>
            </defs>
            <path ref={dockPathRef} />
          </svg>
          <span ref={indicatorRef} className="sx-indicator" aria-hidden="true" />
          <div className="sx-tabs" role="tablist" aria-orientation="vertical">
            <div className="sx-stack">{groups.filter((g) => !g.profile).map(dockTab)}</div>
            {groups.filter((g) => g.profile).map(dockTab)}
          </div>
          <button
            type="button"
            className="sx-theme"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Mở rộng menu" : "Thu gọn menu"}
            title={collapsed ? "Mở rộng menu" : "Thu gọn menu"}
          >
            {collapsed ? <ChevronsRight /> : <ChevronsLeft />}
          </button>
        </nav>
      </div>

      {/* ================= KHUNG CHÍNH ================= */}
      <main ref={panelRef} className="sx-panel" aria-labelledby="sx-title">
        <svg className="sx-panel-outline" aria-hidden="true">
          <defs>
            <linearGradient id="sx-panel-edge" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="var(--soft-edge-light)" />
              <stop offset=".52" stopColor="var(--soft-rim)" />
              <stop offset="1" stopColor="var(--soft-edge-shade)" />
            </linearGradient>
            <linearGradient id="sx-sub-edge" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="var(--soft-edge-shade)" />
              <stop offset=".56" stopColor="var(--soft-rim)" />
              <stop offset="1" stopColor="var(--soft-edge-light)" />
            </linearGradient>
          </defs>
          <path ref={panelPathRef} />
        </svg>

        <h1 id="sx-title" className="sx-title">
          <current.icon />
          <span key={current.href} className="sx-title-text">
            {current.title}
          </span>
        </h1>

        <QuickSearch searchRef={searchRef} groups={groups} onGo={navigate} />

        <div ref={accountRef} className="sx-account">
          <HeaderActions />
        </div>

        <button
          type="button"
          className="sx-sub-toggle sx-mobile-only soft-raised-sm soft-press"
          aria-label={menuOpen ? "Đóng menu" : "Mở menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>

        {/* ================= MENU CON ================= */}
        <nav ref={subRef} className="sx-sub" aria-label={group.label} data-open={menuOpen || undefined}>
          <svg className="sx-sub-outline" aria-hidden="true">
            <path ref={subPathRef} />
          </svg>
          <div className="sx-sub-content">
            <p className="sx-sub-group">{group.label}</p>
            <div ref={itemsRef} className="sx-sub-items">
              <span ref={pillRef} className="sx-sub-pill" aria-hidden="true" />
              {group.items.map((item) => (
                <Link
                  key={item.href}
                  to={item.href}
                  title={collapsed ? item.title : undefined}
                  className="sx-sub-item"
                  aria-current={item === current ? "page" : undefined}
                >
                  <item.icon />
                  <span className="sx-sub-label truncate">{item.title}</span>
                  {item.href === MESSENGER && totalUnreadCount > 0 && (
                    <span className="sx-sub-label ml-auto min-w-5 rounded-full bg-red-600 px-1.5 py-1 text-center text-[11px] font-bold leading-none text-white">
                      {unread}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          </div>
        </nav>

        <div ref={contentRef} className={cn("sx-content", classicContent && "classic-theme bg-slate-50")}>
          <div className={cn("h-full", classicContent && "px-3 py-4 sm:px-6 sm:py-5")}>{children}</div>
        </div>
      </main>

      <BallToy />
      <Battleship />
      <FarmLauncher />
    </div>
  );
};
