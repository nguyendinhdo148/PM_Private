import { useAuth } from "@/provider/auth-context";
import { useAccess } from "@/hooks/use-access";
import { useUserProfileQuery } from "@/hooks/use-User";
import { ChevronDown, DoorOpen, UserRound, LogOut, ShieldCheck } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { useNavigate } from "react-router";
import { NotificationDropdown } from "@/routes/dashboard/components/notification/NotificationDropdown";
import { OnlineUsers } from "./online-users";

// Cụm bên phải đầu trang: ai đang hoạt động, thông báo, tài khoản.
export const HeaderActions = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isAdmin } = useAccess();
  const { data: profile } = useUserProfileQuery() as { data?: any };
  const currentUser = profile || user;

  return (
    <div className="flex items-center gap-1.5 sm:gap-2.5">
      {/* Ai đang hoạt động — hiện trên mọi trang */}
      <OnlineUsers />
      <NotificationDropdown />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Tài khoản"
            className="soft-raised-sm soft-press flex cursor-pointer items-center gap-2 rounded-full p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 xl:pr-3"
          >
            <Avatar className="size-8">
              <AvatarImage src={currentUser?.profilePicture} alt={currentUser?.name} className="object-cover" />
              <AvatarFallback className="soft-primary text-sm font-bold">
                {currentUser?.name?.charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span className="hidden max-w-36 text-left leading-tight xl:block">
              <small className="block text-[11px] text-slate-500">Xin chào</small>
              <b className="block truncate text-sm font-bold text-slate-900">{currentUser?.name}</b>
            </span>
            <ChevronDown className="hidden size-3.5 text-slate-500 xl:block" />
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
          <DropdownMenuItem onClick={() => navigate("/portal")} className="cursor-pointer">
            <DoorOpen className="mr-2 size-4" />
            Sảnh chính
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigate("/settings")} className="cursor-pointer">
            <UserRound className="mr-2 size-4" />
            My Account
          </DropdownMenuItem>
          {isAdmin && (
            <DropdownMenuItem onClick={() => navigate("/permissions")} className="cursor-pointer">
              <ShieldCheck className="mr-2 size-4" />
              Phân quyền
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={logout} className="cursor-pointer text-red-600 focus:bg-red-50 focus:text-red-600">
            <LogOut className="mr-2 size-4" />
            Logout
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
