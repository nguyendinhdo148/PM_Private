import { AccessGate } from "@/components/layout/access-gate";
import { AppShell } from "@/components/layout/app-shell";
import { MAIN_NAV } from "@/components/layout/nav-items";
import { fetchData } from "@/lib/fetch-util";
import { useAccess } from "@/hooks/use-access";
import { useAuth } from "@/provider/auth-context";
import { PresenceProvider } from "@/provider/presence-context";
import { KitchenSavedNotifier } from "./kitchen-ticket/KitchenSavedNotifier";
import { Loader } from "lucide-react";
import { Navigate, Outlet, useLocation } from "react-router";

export const clientLoader = async () => {
  try {
    const [workspaces] = await Promise.all([fetchData("/workspaces")]);
    return { workspaces };
  } catch (error) {
    console.log(error);
    return { workspaces: [] };
  }
};

const DashboardLayout = () => {
  const { pathname } = useLocation();
  const { isAuthenticated, isLoading } = useAuth();
  const { can } = useAccess();

  if (isLoading) {
    return <Loader />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/sign-in" />;
  }

  return (
    <AccessGate>
      <PresenceProvider>
        {can("kitchen") && <KitchenSavedNotifier />}
        <AppShell groups={MAIN_NAV} classicContent={pathname.startsWith("/daily-report/")}>
          <Outlet />
        </AppShell>
      </PresenceProvider>
    </AccessGate>
  );
};

export default DashboardLayout;
