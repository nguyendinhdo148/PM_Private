import { HeaderActions } from "@/components/layout/header-actions";
import { HR_NAV, MAIN_NAV, type NavGroup } from "@/components/layout/nav-items";
import { Loader } from "@/components/loader";
import { useAccess } from "@/hooks/use-access";
import { useAuth } from "@/provider/auth-context";
import { fetchData } from "@/lib/fetch-util";
import {
  ArrowRight,
  BarChart3,
  Building2,
  Users,
  GraduationCap,
} from "lucide-react";
import { Link, Navigate } from "react-router";

export const clientLoader = async () => {
  try {
    const [workspaces] = await Promise.all([fetchData("/workspaces")]);
    return { workspaces: workspaces ?? [] };
  } catch (error) {
    console.error("Portal loader error:", error);
    return { workspaces: [] };
  }
};

const pages = (nav: NavGroup[]) => nav.filter((g) => !g.profile).flatMap((g) => g.items.map((i) => i.href));

// paths: các trang của hệ thống, vào trang đầu tiên được cấp quyền
const modules = [
  {
    title: "Hệ thống quản lý",
    description:
      "Quản lý công nợ, doanh thu, tips, hoa hồng rượu, quỹ và các nghiệp vụ vận hành.",
    icon: BarChart3,
    paths: pages(MAIN_NAV),
    ctaLabel: "Truy cập hệ thống",
  },
  {
    title: "Hệ thống Nhân sự",
    description:
      "Quản lý phòng ban, hồ sơ nhân sự, hợp đồng và các nghiệp vụ quản lý nhân sự.",
    icon: Users,
    paths: pages(HR_NAV),
    ctaLabel: "Truy cập hệ thống",
  },
  {
    title: "Đào tạo",
    description:
      "Học ngoại ngữ, quản lý bài học, luyện nghe, phát âm và theo dõi tiến độ học tập.",
    icon: GraduationCap,
    paths: ["/training", "/training/chinese", "/training/english"],
    ctaLabel: "Vào trung tâm đào tạo",
  },
];

export default function Portal() {
  const { isAuthenticated, isLoading } = useAuth();
  const { canOpen, ready, error, retry } = useAccess();
  if (!isLoading && !isAuthenticated) return <Navigate to="/sign-in" replace />;
  const allowed = modules.flatMap((m) => {
    const path = m.paths.find(canOpen);
    return path ? [{ ...m, path }] : [];
  });

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 pt-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="soft-raised-sm flex size-12 shrink-0 overflow-hidden rounded-full p-1">
            <img
              src="/logo/logotab2.jpg"
              alt=""
              className="h-full w-full rounded-full object-contain mix-blend-multiply"
            />
          </span>
          <span className="truncate font-serif text-2xl font-bold text-slate-900">MaximSaigon</span>
        </div>
        <HeaderActions />
      </header>

      <main className="mx-auto max-w-7xl px-6 py-12">
        {/* Welcome */}
        <section className="mb-10">
          <div className="lux-eyebrow mb-4 flex items-center gap-2">
            <Building2 className="h-4 w-4" />
            <span>TRUNG TÂM HỆ THỐNG</span>
          </div>

          <h1 className="font-serif text-4xl font-bold text-slate-900 sm:text-5xl">
            Chào mừng bạn trở lại
            <span className="ml-2">👋</span>
          </h1>

          <p className="mt-3 max-w-2xl text-base leading-7 text-slate-500">
            Chọn hệ thống bạn muốn làm việc để tiếp tục.
          </p>
        </section>

        {/* Modules */}
        <section>
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-slate-900">Hệ thống</h2>
            <p className="mt-1 text-sm text-slate-500">
              Các hệ thống quản lý và đào tạo của MaximSaigon.
            </p>
          </div>

          {!ready &&
            (error ? (
              <button type="button" onClick={retry} className="soft-raised rounded-3xl p-7 text-sm font-semibold text-slate-700">
                Không tải được quyền của tài khoản. Bấm để thử lại.
              </button>
            ) : (
              <Loader text="Đang tải..." />
            ))}
          {ready && allowed.length === 0 && (
            <p className="soft-raised rounded-3xl p-7 text-sm leading-6 text-slate-600">
              Tài khoản của bạn chưa được cấp quyền vào trang nào. Hãy nhờ quản trị viên phân quyền.
            </p>
          )}
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {allowed.map((module) => {
              const Icon = module.icon;

              return (
                // 👇 Cả card là 1 Link → bấm chỗ nào cũng đi
                <Link
                  key={module.title}
                  to={module.path}
                  className="soft-raised group relative overflow-hidden rounded-3xl p-7 transition-transform duration-300 hover:-translate-y-1"
                >
                  <div className="relative">
                    <div className="soft-inset mb-6 flex h-14 w-14 items-center justify-center rounded-full text-blue-600">
                      <Icon className="h-7 w-7" />
                    </div>

                    <h3 className="text-xl font-bold text-slate-900">
                      {module.title}
                    </h3>

                    <p className="mt-3 min-h-[72px] max-w-xl text-sm leading-6 text-slate-500">
                      {module.description}
                    </p>

                    {/* Không dùng <Link> nữa, chỉ hiện "nút giả" để giữ giao diện */}
                    <div className="mt-7">
                      <span className="soft-primary inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold">
                        {module.ctaLabel}
                        <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}