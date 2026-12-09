// components/header/Header.tsx
import { useAuth } from "@/provider/auth-context";
import { useUserProfileQuery } from "@/hooks/use-User";
import type { Workspace } from "@/types";
import { Button } from "../ui/button";
import { PlusCircle, Menu, UserRound, LogOut } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { useLoaderData, useLocation, useNavigate } from "react-router";
import { WorkspaceAvatar } from "../workspace/workspace-avatar";
import { NotificationDropdown } from "@/routes/dashboard/components/notification/NotificationDropdown";
import { MAIN_NAV_ITEMS, isNavItemActive } from "./sidebar-nav";
import { OnlineUsers } from "./online-users";

interface HeaderProps {
  onWorkspaceSelected: (workspace: Workspace) => void;
  selectedWorkspace: Workspace | null;
  onCreateWorkspace: () => void;
  onMobileMenuToggle?: () => void;
}

export const Header = ({
  onWorkspaceSelected,
  selectedWorkspace,
  onCreateWorkspace,
  onMobileMenuToggle,
}: HeaderProps) => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { data: profile } = useUserProfileQuery() as { data?: any };
  const { workspaces } = useLoaderData() as { workspaces: Workspace[] };
  const { pathname } = useLocation();
  const isOnWorkspacePage = pathname.includes("/workspaces");
  const currentUser = profile || user;

  // Tiêu đề trang hiện tại, lấy theo menu đang active
  const currentPage = MAIN_NAV_ITEMS.find((item) => isNavItemActive(pathname, item.href));

  const handleOnClick = (workspace: Workspace) => {
    onWorkspaceSelected(workspace);
    const location = window.location;

    if (isOnWorkspacePage) {
      navigate(`/workspaces/${workspace._id}`);
    } else {
      const basePath = location.pathname;
      navigate(`${basePath}?workspaceId=${workspace._id}`);
    }
  };

  return (
    <div className="sticky top-0 z-40 border-b border-slate-200 bg-white/80 backdrop-blur supports-[backdrop-filter]:bg-white/70">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2">
          {/* Mobile Menu Button */}
          <Button
            variant="ghost"
            size="icon"
            onClick={onMobileMenuToggle}
            className="md:hidden"
          >
            <Menu className="h-5 w-5" />
          </Button>

          {currentPage && (
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 sm:flex">
                <currentPage.icon className="size-4" />
              </span>
              <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg">
                {currentPage.title}
              </h1>
            </div>
          )}

          <DropdownMenu>
            {selectedWorkspace && (
              <div className="ml-2 hidden min-w-0 items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pl-1 pr-3 sm:flex">
                {selectedWorkspace.color && (
                  <WorkspaceAvatar
                    color={selectedWorkspace.color}
                    name={selectedWorkspace.name}
                  />
                )}
                <span className="truncate text-sm font-medium text-slate-700">
                  {selectedWorkspace.name}
                </span>
              </div>
            )}

            <DropdownMenuContent>
              <DropdownMenuLabel>Công nợ</DropdownMenuLabel>
              <DropdownMenuSeparator />

              <DropdownMenuGroup>
                {workspaces.map((ws) => (
                  <DropdownMenuItem key={ws._id} onClick={() => handleOnClick(ws)}>
                    {ws.color && <WorkspaceAvatar color={ws.color} name={ws.name} />}
                    <span className="ml-2">{ws.name}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>

              <DropdownMenuGroup>
                <DropdownMenuItem onClick={onCreateWorkspace}>
                  <PlusCircle className="mr-2 size-4" />
                  Tạo tháng công nợ
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {/* Ai đang hoạt động — hiện trên mọi trang */}
          <OnlineUsers />

          {/* Notification Dropdown */}
          <NotificationDropdown />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex cursor-pointer items-center gap-2 rounded-full p-0.5 outline-none ring-offset-2 transition hover:ring-2 hover:ring-slate-200 focus-visible:ring-2 focus-visible:ring-ring/50">
                <Avatar className="size-9">
                  <AvatarImage
                    src={currentUser?.profilePicture}
                    alt={currentUser?.name}
                    className="object-cover"
                  />
                  <AvatarFallback className="bg-blue-600 text-sm font-semibold text-white">
                    {currentUser?.name?.charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-56">
              {currentUser && (
                <DropdownMenuLabel className="font-normal">
                  <p className="truncate text-sm font-medium text-slate-900">{currentUser.name}</p>
                  <p className="truncate text-xs text-slate-500">{currentUser.email}</p>
                </DropdownMenuLabel>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate("/settings")} className="cursor-pointer">
                <UserRound className="mr-2 size-4" />
                My Account
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={logout}
                className="cursor-pointer text-red-600 focus:bg-red-50 focus:text-red-600"
              >
                <LogOut className="mr-2 size-4" />
                Logout
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
};
