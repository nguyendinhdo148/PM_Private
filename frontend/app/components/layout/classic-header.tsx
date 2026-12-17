import { useAuth } from "@/provider/auth-context";
import { useUserProfileQuery } from "@/hooks/use-User";
import { useLayoutEffect } from "react";
import { useNavigate } from "react-router";
import { LogOut, Menu, UserRound } from "lucide-react";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { NotificationDropdown } from "@/routes/dashboard/components/notification/NotificationDropdown";

// Nhân sự và Đào tạo giữ giao diện cũ. Gắn lên <body> để hộp thoại, menu xổ xuống cũng theo.
export const useClassicTheme = () => {
  useLayoutEffect(() => {
    document.body.classList.add("classic-theme");
    return () => document.body.classList.remove("classic-theme");
  }, []);
};

// Thanh đầu trang cũ, dùng cho Nhân sự và Đào tạo.
export const ClassicHeader = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { data: profile } = useUserProfileQuery() as { data?: any };
  const currentUser = profile || user;

  return (
    <div className="sticky top-0 z-40 border-b border-slate-200 bg-white/80 backdrop-blur supports-[backdrop-filter]:bg-white/70">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon" className="md:hidden">
            <Menu className="h-5 w-5" />
          </Button>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <NotificationDropdown classic />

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
