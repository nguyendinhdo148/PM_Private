// Ghi & so sánh lịch sử thay đổi của báo cáo tháng.
import ReportHistory from "../models/reportHistory.js";

const SESSION_FIELDS = {
  cash: "Tiền mặt",
  transfer: "Chuyển khoản",
  card: "Cà thẻ",
  debt: "Công nợ",
  founderPoints: "Điểm Founder",
  foodRevenue: "DT đồ ăn",
  drinkRevenue: "DT nước uống",
  otherRevenue: "DT khác",
  guestCount: "Số khách",
  billCount: "Số bill",
  note: "Ghi chú",
};

const TOTAL_FIELDS = {
  ...SESSION_FIELDS,
  preTaxRevenue: "DT trước thuế",
  totalGross: "Tổng doanh thu",
};

export const EXPENSE_FIELDS = {
  rent: "Mặt bằng",
  electricity: "Điện",
  water: "Nước",
  internet: "Internet",
  telephone: "Điện thoại",
  garbage: "Rác",
  employeeSalary: "Lương nhân viên",
  otherExpense: "Chi phí khác",
  additionalRevenue: "Thu khác",
};

const SESSIONS = { lunch: "Trưa", dinner: "Tối" };

// Bỏ các trường kỹ thuật, trả về object thuần để lưu làm ảnh chụp
export const toSnapshot = (doc) => {
  if (!doc) return null;
  const obj = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  delete obj.__v;
  delete obj.createdAt;
  delete obj.updatedAt;
  return JSON.parse(JSON.stringify(obj)); // ObjectId/Date → chuỗi, tách khỏi mongoose
};

const norm = (v, field) => {
  if (field === "note") return String(v ?? "").trim();
  return Number(v) || 0;
};

const same = (a, b, field) => norm(a, field) === norm(b, field);

// So sánh 1 dòng doanh thu ngày: ưu tiên chi tiết Trưa/Tối,
// các trường tổng chỉ hiện khi không có thay đổi theo buổi (dữ liệu cũ).
export const diffDaily = (before, after) => {
  const b = before || {};
  const a = after || {};
  const changes = [];

  for (const [s, sLabel] of Object.entries(SESSIONS)) {
    for (const [f, label] of Object.entries(SESSION_FIELDS)) {
      const from = b[s]?.[f];
      const to = a[s]?.[f];
      if (!same(from, to, f)) {
        changes.push({ field: `${s}.${f}`, label: `${sLabel} · ${label}`, from: norm(from, f), to: norm(to, f) });
      }
    }
  }

  if (changes.length === 0) {
    for (const [f, label] of Object.entries(TOTAL_FIELDS)) {
      if (!same(b[f], a[f], f)) {
        changes.push({ field: f, label, from: norm(b[f], f), to: norm(a[f], f) });
      }
    }
  }

  if ((b.date || "") !== (a.date || "") && before && after) {
    changes.unshift({ field: "date", label: "Ngày", from: b.date, to: a.date });
  }
  return changes;
};

export const diffExpense = (before, after) => {
  const changes = [];
  for (const [f, label] of Object.entries(EXPENSE_FIELDS)) {
    if (!same(before?.[f], after?.[f], f)) {
      changes.push({ field: f, label, from: norm(before?.[f], f), to: norm(after?.[f], f) });
    }
  }
  return changes;
};

export const pickExpense = (obj) =>
  Object.fromEntries(Object.keys(EXPENSE_FIELDS).map((f) => [f, Number(obj?.[f]) || 0]));

// Ghi 1 mục lịch sử. Không bao giờ làm hỏng request chính nếu ghi lỗi.
export const logHistory = async (req, entry) => {
  try {
    await ReportHistory.create({
      ...entry,
      user: { id: req.user?._id, name: req.user?.name || "Không rõ" },
    });
  } catch (err) {
    console.error("Không ghi được lịch sử báo cáo:", err.message);
  }
};
