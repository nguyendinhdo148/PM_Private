import { Loader } from "@/components/loader";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/hooks/use-access";
import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";

// Chặn trang chưa được cấp quyền, kể cả khi gõ thẳng link. Backend cũng chặn API tương ứng.
export const AccessGate = ({ children }: { children: ReactNode }) => {
  const { pathname } = useLocation();
  const { ready, error, retry, canOpen } = useAccess();

  if (ready && canOpen(pathname)) return children;
  if (!ready && !error) return <Loader text="Đang tải..." className="min-h-screen" />;

  return (
    <div className="grid min-h-screen place-items-center px-6">
      <div className="max-w-sm text-center">
        <Lock className="mx-auto mb-4 size-10 text-slate-400" />
        <h1 className="text-xl font-bold text-slate-900">{ready ? "Bạn chưa được cấp quyền vào trang này" : "Không tải được quyền của tài khoản"}</h1>
        <p className="mb-5 mt-2 text-sm leading-6 text-slate-500">
          {ready ? "Nếu cần dùng, hãy nhờ quản trị viên phân quyền cho tài khoản của bạn." : "Kiểm tra mạng rồi thử lại."}
        </p>
        {ready ? (
          <Button asChild>
            <Link to="/portal">Về sảnh chính</Link>
          </Button>
        ) : (
          <Button onClick={retry}>Thử lại</Button>
        )}
      </div>
    </div>
  );
};
