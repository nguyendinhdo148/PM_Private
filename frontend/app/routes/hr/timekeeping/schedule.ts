// Phòng ban & lịch làm việc:
//  - Người xếp lịch bấm từng ô (nhân viên + ngày) để chọn ca hoặc OFF / phép / vắng / lễ. Không có lịch mặc định.
//  - Ca: Ca thẳng 14:00–22:00; Ca gãy 10:00–14:00 + 18:00–22:00 (máy chỉ chấm 2 lần nên chỉ xét giờ đầu 10:00
//    và giờ cuối 22:00, giờ giữa bỏ qua); Hành chính (văn phòng); Ca chiều 15:30–24:00 (chỉ T7 / CN); hoặc tự nhập "HH:mm-HH:mm".
//  - OT tính theo ca: vào sớm hơn giờ bắt đầu + ra muộn hơn giờ kết thúc (vào trễ / ra sớm là −OT).
//  - Nghỉ ½ ngày (OFF / AL / UP / PH): trừ 0,5 ngày, ngày đó không tính +OT / −OT.
//  - Ngày chưa xếp lịch: chỉ để tính OT, tự nhận ca theo giờ vào — Văn phòng là hành chính; phòng khác gần 10:00 là
//    ca gãy, gần 14:00 là ca thẳng. Không hiện lên bảng lịch.

export const DEPARTMENTS = ["Văn phòng", "Bar", "FOH", "BOH"] as const;
export type Department = (typeof DEPARTMENTS)[number];
export const NO_DEPT = "Chưa phân phòng";

export const DEPT_STYLE: Record<string, { dot: string; head: string }> = {
  "Văn phòng": { dot: "bg-sky-500", head: "bg-sky-50 text-sky-900 border-sky-200" },
  Bar: { dot: "bg-violet-500", head: "bg-violet-50 text-violet-900 border-violet-200" },
  FOH: { dot: "bg-emerald-500", head: "bg-emerald-50 text-emerald-900 border-emerald-200" },
  BOH: { dot: "bg-orange-500", head: "bg-orange-50 text-orange-900 border-orange-200" },
  [NO_DEPT]: { dot: "bg-slate-400", head: "bg-slate-100 text-slate-700 border-slate-200" },
};

/** Loại ca có sẵn. shiftTime lưu mã ca ("THANG" | "GAY" | "HC" | "CHIEU") hoặc khoảng giờ "HH:mm-HH:mm". */
export const SHIFT_TYPES = {
  // paid = số phút công của ca (có lịch mà không đi làm → trừ OT đúng số này)
  THANG: { label: "Ca thẳng", short: "Thẳng", start: "14:00", end: "22:00", detail: "14:00 – 22:00", paid: 480 },
  GAY: { label: "Ca gãy", short: "Gãy", start: "10:00", end: "22:00", detail: "10:00 – 14:00 + 18:00 – 22:00", paid: 480 },
  HC: { label: "Hành chính", short: "HC", start: "08:30", end: "17:30", detail: "08:30 – 17:30 (nghỉ trưa 1 tiếng)", paid: 480 },
  // end "00:00" = 24:00 (nửa đêm, sang ngày hôm sau)
  CHIEU: { label: "Ca chiều", short: "Chiều", start: "15:30", end: "00:00", detail: "15:30 – 24:00", paid: 510 },
} as const;
export type ShiftCode = keyof typeof SHIFT_TYPES;
export const SHIFT_CODES = Object.keys(SHIFT_TYPES) as ShiftCode[];

export interface ShiftRange {
  start: string;
  end: string;
  label: string;
  short: string;
  detail: string;
  paid: number;
}
/** Mã ca / khoảng giờ → giờ bắt đầu, kết thúc */
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
export function shiftRange(code: string | null | undefined): ShiftRange | null {
  if (!code) return null;
  if (code in SHIFT_TYPES) return { ...SHIFT_TYPES[code as ShiftCode] };
  const m = code.match(/^(\d{2}:\d{2})-(\d{2}:\d{2})$/);
  if (!m) return null;
  let paid = toMin(m[2]) - toMin(m[1]);
  if (paid <= 0) paid += 1440;
  return { start: m[1], end: m[2], paid, label: "Ca riêng", short: `${m[1].replace(/^0/, "")}-${m[2].replace(/^0/, "")}`, detail: `${m[1]} – ${m[2]}` };
}

/** Thứ tự nút chọn ca theo phòng ban; Ca chiều chỉ có Thứ 7 / Chủ nhật */
export const shiftsOf = (dept: string, date: string): ShiftCode[] => {
  const list: ShiftCode[] = dept === "Văn phòng" ? ["HC", "THANG", "GAY"] : ["THANG", "GAY", "HC"];
  const wd = new Date(`${date}T00:00:00Z`).getUTCDay();
  return wd === 0 || wd === 6 ? [...list, "CHIEU"] : list;
};

/** Tự nhận ca thẳng / ca gãy theo giờ vào thực tế: gần giờ bắt đầu ca nào hơn thì là ca đó */
export function autoShift(inHm: string, dept?: string): ShiftCode {
  if (dept === "Văn phòng") return "HC";
  const x = toMin(inHm);
  return Math.abs(x - toMin(SHIFT_TYPES.GAY.start)) < Math.abs(x - toMin(SHIFT_TYPES.THANG.start)) ? "GAY" : "THANG";
}

export type PlanStatus = "WORK" | "OFF" | "P" | "ABSENT" | "HOLIDAY";
export const STATUS: Record<PlanStatus, { label: string; short: string; cls: string }> = {
  WORK: { label: "Đi làm", short: "X", cls: "text-slate-900" },
  OFF: { label: "Nghỉ tuần", short: "OFF", cls: "bg-emerald-100 text-emerald-700" },
  P: { label: "Nghỉ phép năm", short: "AL", cls: "bg-blue-100 text-blue-700" },
  ABSENT: { label: "Nghỉ không lương", short: "UP", cls: "bg-rose-100 text-rose-700" },
  HOLIDAY: { label: "Nghỉ lễ", short: "PH", cls: "bg-violet-100 text-violet-700" },
};

/**
 * Độ rộng cột của bảng nhiều ngày: đủ chỗ cho "22:10" và nhãn ca, không để chữ đè sang ô bên cạnh.
 * Font số trên Mac (Menlo) rộng hơn Windows (Consolas) nên chừa theo Mac. Thiếu chỗ thì bảng cuộn ngang.
 */
export const GRID_VARS = "[--name-w:132px] sm:[--name-w:160px] min-[1600px]:[--name-w:200px] [--day-w:32px] min-[1600px]:[--day-w:36px]";
export const gridMinWidth = (days: number, extra = 0) => ({ minWidth: `calc(var(--name-w) + ${days} * var(--day-w) + ${extra}px)` });

/** Các loại nghỉ, theo thứ tự nút chọn */
export const LEAVE_STATUSES = ["OFF", "P", "ABSENT", "HOLIDAY"] as const;
/** Nghỉ nửa nào của ngày: START = nghỉ đầu giờ (OFF ghi góc trên), END = nghỉ cuối giờ (OFF ghi góc dưới) */
export type HalfOff = "START" | "END";
export const HALF_OFF: Record<HalfOff, string> = { END: "Đầu giờ làm, cuối giờ nghỉ", START: "Đầu giờ nghỉ, cuối giờ làm" };
export const HALF_OFFS = ["END", "START"] as const;
/** Gạch chéo ô nghỉ ½ ngày, từ góc dưới trái lên góc trên phải */
export const HALF_SLASH = {
  // Dùng % chứ không dùng calc(): html2canvas (Chụp ảnh lịch) không đọc được calc() trong gradient
  backgroundImage: "linear-gradient(to bottom right, transparent 48.5%, #c4b8a3 48.5%, #c4b8a3 51.5%, transparent 51.5%)",
};
/** Tên trạng thái, kèm "½ ngày" và nửa nào nếu nghỉ nửa ngày */
export const statusLabel = (p: { status: PlanStatus; half?: boolean; halfOff?: HalfOff | null }) =>
  STATUS[p.status].label + (p.half ? ` ½ ngày${p.halfOff ? ` (${HALF_OFF[p.halfOff].toLowerCase()})` : ""}` : "");

export interface TimeEmployeeInfo {
  maChamCong: number;
  maNhanVien: string;
  tenNhanVien: string;
  department: "" | Department;
  position: string;
  /** Thứ tự xếp tay trong phòng ban; null = chưa xếp, nằm cuối */
  sortOrder?: number | null;
  leaveOpening?: { days: number; month: string; note: string } | null;
  otOpening?: { minutes: number; note: string } | null;
  /** Tạm nghỉ dài hạn (vd. tai nạn) từ ngày since; null = đang đi làm */
  onLeave?: { since: string; note: string } | null;
}

export interface ScheduleDay {
  maChamCong: number;
  date: string;
  status: PlanStatus;
  /** Nghỉ nửa ngày */
  half?: boolean;
  halfOff?: HalfOff | null;
  shiftTime: string | null;
  note: string;
  byName: string;
  /** Lần sửa gần nhất */
  at?: string;
}

export interface Plan {
  status: PlanStatus;
  /** Nghỉ nửa ngày: không tính OT */
  half?: boolean;
  halfOff?: HalfOff | null;
  /** Mã ca hoặc "HH:mm-HH:mm" */
  shiftTime: string | null;
  note?: string;
  /** Ai xếp / sửa lần cuối, lúc nào */
  byName?: string;
  at?: string;
  /** Chưa xếp lịch, hệ thống tự nhận ca theo giờ vào (chỉ để tính OT) */
  auto: boolean;
}

/** Phòng ban dùng để xếp nhóm */
/** Phòng ban lạ (tên cũ, dữ liệu cache) → coi như chưa phân phòng */
export const deptOf = (e?: TimeEmployeeInfo): string => ((DEPARTMENTS as readonly string[]).includes(e?.department ?? "") ? e!.department : NO_DEPT);

/** Lịch của 1 ngày đã xếp (null = chưa xếp) */
export function scheduledPlan(ma: number, date: string, overrides: Map<string, ScheduleDay>): Plan | null {
  const o = overrides.get(`${ma}:${date}`);
  const half = o ? o.status !== "WORK" && Boolean(o.half) : false;
  return o ? { status: o.status, half, halfOff: half ? (o.halfOff ?? null) : null, shiftTime: o.shiftTime, note: o.note, byName: o.byName, at: o.at, auto: false } : null;
}

/** Lịch để tính OT: đã xếp, hoặc tự nhận theo giờ vào thực tế (inHm) nếu chưa xếp */
export function planForOt(ma: number, date: string, overrides: Map<string, ScheduleDay>, dept: string, inHm: string | null): Plan | null {
  const p = scheduledPlan(ma, date, overrides);
  if (p) return p;
  return inHm ? { status: "WORK", shiftTime: autoShift(inHm, dept), auto: true } : null;
}

/** Thứ tự xếp tay, chưa xếp thì theo mã chấm công (giống backend) */
export const sortEmployees = (list: TimeEmployeeInfo[]) =>
  [...list].sort((a, b) => (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER) || a.maChamCong - b.maChamCong);

/** Thứ tự nhóm phòng ban */
export const DEPT_ORDER = [...DEPARTMENTS, NO_DEPT];
