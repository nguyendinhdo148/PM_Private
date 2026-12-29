// Trang nào cần quyền nào (có 1 trong các quyền là vào được). Danh mục quyền: backend/src/libs/access.js
// Trang nằm trong khung đăng nhập mà không có ở đây thì chỉ admin vào được.
const TIME = ["month", "schedule", "leave", "ot", "day", "log", "report"].map((v) => `hr.time.${v}`);
const LEARN = ["training.home", "training.zh", "training.en", "training.manage"];

const PAGES: { path: string; perms: string[]; exact?: boolean }[] = [
  { path: "/dashboard", perms: ["dashboard"] },
  { path: "/my-tasks", perms: ["revenue"] },
  { path: "/daily-report", perms: ["revenue"] },
  { path: "/workspaces", perms: ["debts"] },
  { path: "/backlog", perms: ["invoices"] },
  { path: "/fund-management", perms: ["funds"] },
  { path: "/achieved", perms: ["chat"] },
  { path: "/members", perms: ["tips"] },
  { path: "/wine-commission", perms: ["wine"] },
  { path: "/kitchen-ticket", perms: ["kitchen"] },
  { path: "/cancel-report", perms: ["cancel"] },
  { path: "/hr", perms: ["hr.home"], exact: true },
  { path: "/hr/employee", perms: ["hr.employee"] },
  { path: "/hr/attendance", perms: TIME },
  { path: "/training", perms: ["training.home"], exact: true },
  { path: "/training/chinese", perms: ["training.zh"] },
  { path: "/training/english", perms: ["training.en"] },
  { path: "/training/lesson", perms: LEARN },
  { path: "/training/quiz", perms: LEARN },
];

export const canOpenPath = (pathname: string, isAdmin: boolean, permissions: string[]) => {
  if (isAdmin) return true;
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  if (path === "/settings") return true;
  const page = PAGES.find((p) => path === p.path || (!p.exact && path.startsWith(`${p.path}/`)));
  return !!page && page.perms.some((k) => permissions.includes(k));
};
