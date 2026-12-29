import { RoleAccess } from "../models/roleAccess.js";

// Danh mục trang / tab phân quyền được. Trang nào ứng với quyền nào ở frontend: frontend/app/lib/access.ts
export const CATALOG = [
  {
    title: "Hệ thống quản lý",
    items: [
      { key: "dashboard", label: "Dashboard" },
      { key: "revenue", label: "Báo cáo doanh thu" },
      { key: "debts", label: "Công nợ" },
      { key: "invoices", label: "Đã post & Chưa post" },
      { key: "funds", label: "Quản lý Quỹ" },
      { key: "chat", label: "Messenger" },
      { key: "tips", label: "Chia Tips" },
      { key: "wine", label: "Hoa Hồng Rượu" },
      { key: "kitchen", label: "Phiếu Bếp" },
      { key: "cancel", label: "Hệ Thống Hủy Món" },
    ],
  },
  {
    title: "Quản lý nhân sự",
    items: [
      { key: "hr.home", label: "Dashboard nhân sự" },
      { key: "hr.employee", label: "Hồ sơ Nhân sự" },
      { key: "hr.time.month", label: "Chấm công: Bảng công tháng" },
      { key: "hr.time.schedule", label: "Chấm công: Lịch làm việc" },
      { key: "hr.time.leave", label: "Chấm công: Phép năm / Phép lễ" },
      { key: "hr.time.ot", label: "Chấm công: OT / Clear OT" },
      { key: "hr.time.day", label: "Chấm công: Giờ vào / ra theo ca" },
      { key: "hr.time.log", label: "Chấm công: Log chấm công" },
      { key: "hr.time.report", label: "Chấm công: Báo cáo" },
    ],
  },
  {
    title: "Đào tạo",
    items: [
      { key: "training.home", label: "Tổng quan" },
      { key: "training.zh", label: "Tiếng Trung" },
      { key: "training.en", label: "Tiếng Anh" },
      { key: "training.manage", label: "Tạo / sửa bài học" },
    ],
  },
];

export const ALL_KEYS = CATALOG.flatMap((g) => g.items.map((i) => i.key));
const keysOf = (prefix) => ALL_KEYS.filter((k) => k.startsWith(prefix));
export const TIME_KEYS = keysOf("hr.time.");
export const TRAINING_KEYS = keysOf("training.");

export const GROUPS = ["foh", "boh", "user"];
export const ROLES = ["admin", ...GROUPS];

const LEARN = ["training.home", "training.zh", "training.en"];
const DEFAULT_GROUPS = {
  foh: ["kitchen", "cancel", "chat", ...LEARN],
  boh: ["kitchen", "cancel", "chat", ...LEARN],
  user: [],
};

const clean = (keys) => ALL_KEYS.filter((k) => keys.includes(k));

export const groupPermissions = async (role) => {
  const saved = await RoleAccess.findById(role).lean();
  return clean(saved ? saved.permissions : DEFAULT_GROUPS[role]);
};

/** Quyền thực tế của 1 tài khoản: admin = tất cả; có quyền riêng thì theo quyền riêng, không thì theo nhóm. */
export const accessOf = async (user) => {
  if (user.role === "admin") return { isAdmin: true, permissions: ALL_KEYS };
  if (Array.isArray(user.permissions)) return { isAdmin: false, permissions: clean(user.permissions) };
  if (GROUPS.includes(user.role)) return { isAdmin: false, permissions: await groupPermissions(user.role) };
  // Tài khoản cũ (cashier / bar) chưa xếp nhóm: giữ như trước khi có phân quyền, để không ai bị khóa giữa chừng
  return { isAdmin: false, permissions: user.role === "cashier" ? ALL_KEYS : ALL_KEYS.filter((k) => k !== "training.manage") };
};
