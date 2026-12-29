import { AccessGate } from "@/components/layout/access-gate";
import { AppShell } from "@/components/layout/app-shell";
import { HR_NAV } from "@/components/layout/nav-items";
import { fetchData } from "@/lib/fetch-util";
import { useAuth } from "@/provider/auth-context";
import { PresenceProvider } from "@/provider/presence-context";
import { Loader } from "lucide-react";
import { Navigate, Outlet } from "react-router";

export const clientLoader = async () => {
  try {
    const [workspaces] = await Promise.all([fetchData("/workspaces")]);
    return { workspaces: workspaces ?? [] };
  } catch (error) {
    console.error("HR loader error:", error);
    return { workspaces: [] };
  }
};

// Hệ thống Nhân sự dùng chung khung (dock + menu con + giao diện soft) với Hệ thống quản lý
const HRLayout = () => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) return <Loader />;
  if (!isAuthenticated) return <Navigate to="/sign-in" replace />;

  return (
    <AccessGate>
      <PresenceProvider>
        <AppShell groups={HR_NAV} collapseKey="hr-submenu-collapsed" defaultCollapsed>
          <div className="px-1 py-1 sm:px-2 sm:py-2">
            <Outlet />
          </div>
        </AppShell>
      </PresenceProvider>
    </AccessGate>
  );
};

export default HRLayout;
