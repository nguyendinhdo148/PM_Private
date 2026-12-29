import { canOpenPath } from "@/lib/access";
import { fetchData } from "@/lib/fetch-util";
import { useAuth } from "@/provider/auth-context";
import { useQuery } from "@tanstack/react-query";

interface Profile {
  access: { isAdmin: boolean; permissions: string[] };
}

/** Quyền của tài khoản đang đăng nhập (dùng chung dữ liệu với useUserProfileQuery). Tự cập nhật mỗi phút. */
export const useAccess = () => {
  const { isAuthenticated } = useAuth();
  const { data, isError, refetch } = useQuery({
    queryKey: ["user"],
    queryFn: () => fetchData<Profile>("/users/profile"),
    enabled: isAuthenticated,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const isAdmin = data?.access?.isAdmin ?? false;
  const permissions = data?.access?.permissions ?? [];

  return {
    ready: !!data?.access,
    error: isError,
    retry: () => void refetch(),
    isAdmin,
    can: (key: string) => isAdmin || permissions.includes(key),
    canOpen: (path: string) => canOpenPath(path, isAdmin, permissions),
  };
};
