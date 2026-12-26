// Logic chấm công lấy từ chamcong-web (người dùng đã chốt quy tắc):
//  - KHÔNG tin KieuCham (máy ghi Vào/Ra sai): ghép ca chỉ theo thời gian, ca được qua 0h, ngày của ca = ngày giờ vào.
//  - Các lần chấm cách nhau <= 30 phút là chấm trùng: giờ vào lấy lần ĐẦU, giờ ra lấy lần SAU CÙNG.
//  - Giờ vào trong khoảng 21h-6h là bất thường (thường là giờ ra của ca trước).
//  - Ca qua 0h phải ra trước 6h sáng hôm sau: lần chấm buổi sáng hôm sau là giờ vào ca mới,
//    không phải giờ ra (vd. 18:14 → 08:51 hôm sau là ca thiếu giờ ra + ca sáng mới).
//  - OT theo lịch ca của ngày đó (xem schedule.ts): vào sớm hơn giờ bắt đầu ca + ra muộn hơn giờ kết thúc ca;
//    vào trễ / ra sớm là −OT. Làm vào ngày được xếp nghỉ: cả ca là +OT; nghỉ ½ ngày: không tính +OT / −OT. Không có lịch nào: so giờ ra với mốc OT
//    (mặc định 22:00). Clear OT = +OT − (−OT). Ca thiếu giờ vào / ra không tính OT. Không làm tròn.
//  - Kỳ công tháng M: từ ngày 26 tháng M-1 đến ngày 25 tháng M.
//  - Lần chấm lẻ (không ghép được cặp) có thể là quên chấm giờ ra HOẶC quên chấm giờ vào. Đoán bằng cách so
//    với giờ vào / giờ ra quen thuộc (trung vị) của chính nhân viên đó, lấy từ các ca đủ vào/ra. Lần chấm lẻ
//    gần giờ ra quen thuộc hơn → ca thiếu giờ vào. Nhân viên có ít ca đủ thì dùng giờ quen thuộc của cả công ty.
// Giờ là "giờ đồng hồ" của máy chấm công ghi dạng UTC, nên đọc thẳng chuỗi ISO, không đổi múi giờ.

import { shiftRange, statusLabel, type Plan, type PlanStatus } from "./schedule";

export interface Punch {
  /** ID bên SQL; lần chấm bổ sung tay có dạng "m:<id>" */
  id: number | string;
  maChamCong: number;
  tenNhanVien: string;
  /** ISO, giờ máy chấm công */
  gioCham: string;
  kieuCham: string;
  nguonCham: string;
  tenMay: string;
  /** Có nếu là lần chấm bổ sung tay */
  /** original: giờ máy chấm gốc nếu đây là sửa giờ (không phải bổ sung giờ thiếu) */
  manual?: { adjId: string; reason: string; byName: string; at: string; original?: string | null };
}

/** Điều chỉnh OT (phút, có dấu) cho 1 ngày công của 1 nhân viên */
export interface OtAdjust {
  id: string;
  maChamCong: number;
  day: string;
  minutes: number;
  reason: string;
  byName: string;
  at: string;
}

export interface Shift {
  ma: number;
  ten: string;
  /** null nếu quên chấm giờ vào */
  in: Punch | null;
  /** null nếu quên chấm giờ ra */
  out: Punch | null;
  /** Ca chỉ có 1 lần chấm: thiếu giờ vào hay thiếu giờ ra (đoán theo giờ quen thuộc) */
  missing: "in" | "out" | null;
  /** Giờ vào / ra quen thuộc ("HH:mm") của nhân viên: dùng để đoán ca thiếu chấm, gợi ý OT */
  usual: { in: string; out: string };
  /** Điều chỉnh OT tay của ngày này (gắn vào ca đầu tiên trong ngày) */
  adj: OtAdjust[];
  /** Tổng phút điều chỉnh OT (có dấu) */
  adjMin: number;
  /** Các lần chấm trùng bị bỏ qua */
  extra: Punch[];
  /** Ngày của ca, YYYY-MM-DD: ngày giờ vào (ca thiếu giờ vào: ngày giờ ra, giờ ra trước 6h tính cho hôm trước) */
  day: string;
  /** Số phút làm (0 nếu thiếu chấm) */
  mins: number;
  /** early: vào sớm (+) / trễ (−) so với giờ bắt đầu ca; late: ra muộn (+) / sớm (−) so với giờ kết thúc ca */
  /** off = làm vào ngày xếp OFF / AL / PH: cả ca là OT riêng, không bị trừ (clear) với −OT */
  ot: { plus: number; minus: number; early: number; late: number; off?: boolean } | null;
  /** Ca dùng để tính OT */
  plan: { status: PlanStatus; label: string; detail: string; start: string | null; end: string | null; auto: boolean } | null;
}

export interface EmployeeSummary {
  ma: number;
  ten: string;
  shifts: Shift[];
  ca: number;
  /** Số ca thiếu chấm (thiếu vào + thiếu ra) */
  miss: number;
  missIn: number;
  missOut: number;
  /** Tổng điều chỉnh OT tay (phút, có dấu), đã cộng vào plus / minus */
  adj: number;
  mins: number;
  plus: number;
  minus: number;
  /** Trong +OT: phần OT làm ngày OFF / AL / PH (phút) */
  off: number;
  /** Ngày có lịch đi làm mà không có lần chấm nào → −OT cả ca */
  absent: Absence[];
}

export interface Absence {
  ma: number;
  ten: string;
  day: string;
  minutes: number;
  label: string;
}

/**
 * Ngày có lịch đi làm (đã xếp, không phải tự nhận) mà không có ca nào (kể cả ca thiếu giờ) → vắng.
 * Chỉ xét ngày trước `before` (hôm nay chưa hết ngày thì chưa tính).
 */
export function findAbsences(
  emps: { ma: number; ten: string }[],
  days: string[],
  shifts: Shift[],
  planOf: (ma: number, day: string) => Plan | null,
  before: string,
): Absence[] {
  const worked = new Set(shifts.map((s) => `${s.ma}:${s.day}`));
  const out: Absence[] = [];
  for (const e of emps)
    for (const d of days) {
      if (d >= before || worked.has(`${e.ma}:${d}`)) continue;
      const p = planOf(e.ma, d);
      if (p?.status !== "WORK") continue;
      const r = shiftRange(p.shiftTime);
      out.push({ ma: e.ma, ten: e.ten, day: d, minutes: r?.paid ?? 480, label: r?.label ?? "Đi làm" });
    }
  return out;
}

const DUP_MIN = 30;
/** Vào sớm hơn giờ bắt đầu ca từ chừng này phút trở lên mới tính +OT */
export const EARLY_OT_MIN = 30;
const NORMAL_HOURS = 9;
const NIGHT_FROM = 21;
const NIGHT_TO = 6;

const t = (p: Punch) => new Date(p.gioCham).getTime();

/** Lần chấm đại diện của ca (giờ vào, hoặc giờ ra nếu thiếu giờ vào) */
export const anchor = (s: Shift) => (s.in ?? s.out)!;

/** Phút trong "ngày làm việc" bắt đầu từ 6h sáng: 06:00 → 0, 22:00 → 960, 01:00 hôm sau → 1140 */
const workMin = (iso: string) => (Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16)) - NIGHT_TO * 60 + 1440) % 1440;
const workMinToHm = (m: number) => {
  const x = (Math.round(m) + NIGHT_TO * 60) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};
const median = (a: number[]) => {
  const b = [...a].sort((x, y) => x - y);
  const m = b.length >> 1;
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};
/** Số ca đủ vào/ra tối thiểu để tin giờ quen thuộc của riêng nhân viên */
const MIN_OWN = 3;

/** Ghép các lần chấm của 1 nhân viên thành ca. Quy hoạch động: ít lần chấm lẻ nhất, ưu tiên giờ vào ban ngày, ca không quá dài. */
export function pairShifts(punches: Punch[], maxHours = 16) {
  const list = [...punches].sort((a, b) => t(a) - t(b));

  const groups: Punch[][] = [];
  for (const x of list) {
    const g = groups[groups.length - 1];
    if (g && t(x) - t(g[g.length - 1]) <= DUP_MIN * 60000) g.push(x);
    else groups.push([x]);
  }
  const first = (g: Punch[]) => g[0];
  const last = (g: Punch[]) => g[g.length - 1];

  // Mỗi ca = các nhóm chấm liên tiếp trong vòng maxHours: lấy lần đầu làm giờ vào, lần cuối làm giờ ra,
  // các lần chấm ở giữa bỏ qua (vd. ca gãy chấm cả lúc nghỉ giữa ca, hay chấm thêm 1 lần lúc sáng).
  // Chi phí: mỗi ca 0.2, lần chấm lẻ 1.2 → ưu tiên gộp thành ít ca nhất, không để lần chấm lẻ.
  const n = groups.length;
  const cost = new Array<number>(n + 1).fill(0);
  const pick = new Array<number>(n).fill(1);
  for (let i = n - 1; i >= 0; i--) {
    cost[i] = 1.2 + cost[i + 1];
    pick[i] = 1;
    const inAt = first(groups[i]).gioCham;
    const hr = Number(inAt.slice(11, 13));
    const nightIn = hr >= NIGHT_FROM || hr < NIGHT_TO ? 0.8 : 0;
    for (let k = 2; i + k <= n; k++) {
      const outAt = last(groups[i + k - 1]).gioCham;
      const h = (t(last(groups[i + k - 1])) - t(first(groups[i]))) / 3600000;
      if (h > maxHours) break;
      const endsNextMorning = outAt.slice(0, 10) > inAt.slice(0, 10) && Number(outAt.slice(11, 13)) >= NIGHT_TO;
      if (endsNextMorning) break;
      const c = 0.2 + nightIn + 0.01 * Math.max(0, h - NORMAL_HOURS) + 0.05 * (k - 2) + cost[i + k];
      if (c < cost[i]) {
        cost[i] = c;
        pick[i] = k;
      }
    }
  }

  const shifts: { in: Punch; out: Punch | null; extra: Punch[] }[] = [];
  for (let i = 0; i < n; ) {
    const k = pick[i];
    if (k >= 2) {
      const gs = groups.slice(i, i + k);
      const all = gs.flat();
      shifts.push({ in: all[0], out: all[all.length - 1], extra: all.slice(1, -1) });
      i += k;
    } else {
      shifts.push({ in: first(groups[i]), out: null, extra: groups[i].slice(1) });
      i += 1;
    }
  }
  return shifts;
}

/** Giờ "HH:mm" của ngày day → ms */
const at = (day: string, hm: string) => new Date(`${day}T${hm}:00Z`).getTime();

/** OT của một ca (phút). Có ca làm: so giờ vào / ra với giờ bắt đầu / kết thúc ca. Không có: so giờ ra với mốc otAt. */
function calcOT(inP: Punch, out: Punch, day: string, plan: Plan | null, otAt: string): Shift["ot"] {
  const mins = (t(out) - t(inP)) / 60000;
  // Nghỉ ½ ngày: không cộng, không trừ OT
  if (plan?.half) return { plus: 0, minus: 0, early: 0, late: 0 };
  if (plan && plan.status !== "WORK") return { plus: mins, minus: 0, early: 0, late: 0, off: true };
  const r = shiftRange(plan?.shiftTime);
  if (r) {
    const start = at(day, r.start);
    let end = at(day, r.end);
    if (end <= start) end += 86400000; // ca qua đêm
    const early = (start - t(inP)) / 60000;
    const late = (t(out) - end) / 60000;
    // Vào sớm chỉ tính OT khi sớm từ EARLY_OT_MIN phút trở lên (tính cả khoảng sớm); dưới mức đó bỏ qua
    const earlyOt = early >= EARLY_OT_MIN ? early : 0;
    return { plus: earlyOt + Math.max(0, late), minus: Math.max(0, -early) + Math.max(0, -late), early, late };
  }
  const diff = (t(out) - at(day, otAt || "22:00")) / 60000;
  return { plus: Math.max(0, diff), minus: Math.max(0, -diff), early: 0, late: diff };
}

const planInfo = (plan: Plan | null, otAt: string): Shift["plan"] => {
  if (!plan) return { status: "WORK", label: `Chưa có ca (so với mốc ${otAt})`, detail: "", start: null, end: otAt, auto: true };
  if (plan.status !== "WORK") return { status: plan.status, label: statusLabel(plan), detail: plan.half ? "(không tính OT)" : "", start: null, end: null, auto: plan.auto };
  const r = shiftRange(plan.shiftTime);
  return r ? { status: "WORK", label: r.label, detail: r.detail, start: r.start, end: r.end, auto: plan.auto } : null;
};

/** Lịch ca để tính OT: hàm nhận (mã, ngày, giờ vào "HH:mm") */
export type PlanLookup = (ma: number, day: string, inHm: string | null) => Plan | null;

/** Các ca có ngày trong [from, to]. */
export function buildShifts(
  punches: Punch[],
  from: string,
  to: string,
  maxHours: number,
  otAt: string,
  adjusts: OtAdjust[] = [],
  planLookup: PlanLookup = () => null,
): Shift[] {
  const by = new Map<number, Punch[]>();
  for (const p of punches) by.set(p.maChamCong, [...(by.get(p.maChamCong) ?? []), p]);

  // Ghép cặp, rồi học giờ vào / ra quen thuộc từ các ca đủ vào/ra
  const paired = [...by].map(([ma, list]) => ({ ma, ten: list[0].tenNhanVien, shifts: pairShifts(list, maxHours) }));
  const allIn: number[] = [];
  const allOut: number[] = [];
  for (const e of paired)
    for (const sh of e.shifts)
      if (sh.out) {
        allIn.push(workMin(sh.in.gioCham));
        allOut.push(workMin(sh.out.gioCham));
      }
  // Chưa có ca đủ nào: mặc định vào 8h, ra 20h
  const globalIn = allIn.length ? median(allIn) : 120;
  const globalOut = allOut.length ? median(allOut) : 840;

  const out: Shift[] = [];
  for (const { ma, ten, shifts } of paired) {
    const full = shifts.filter((sh) => sh.out);
    const own = full.length >= MIN_OWN;
    const usualIn = own ? median(full.map((sh) => workMin(sh.in.gioCham))) : globalIn;
    const usualOut = own ? median(full.map((sh) => workMin(sh.out!.gioCham))) : globalOut;
    const usual = { in: workMinToHm(usualIn), out: workMinToHm(usualOut) };

    for (const sh of shifts) {
      if (sh.out) {
        const day = sh.in.gioCham.slice(0, 10);
        if (day < from || day > to) continue;
        out.push({
          ma,
          ten,
          ...sh,
          missing: null,
          usual,
          adj: [],
          adjMin: 0,
          day,
          mins: (t(sh.out) - t(sh.in)) / 60000,
          ...(() => {
            const plan = planLookup(ma, day, sh.in.gioCham.slice(11, 16));
            return { ot: calcOT(sh.in, sh.out, day, plan, otAt), plan: planInfo(plan, otAt) };
          })(),
        });
        continue;
      }
      // Lần chấm lẻ: gần giờ ra quen thuộc hơn thì là giờ ra (quên chấm giờ vào)
      const p = sh.in;
      const x = workMin(p.gioCham);
      const isOut = Math.abs(x - usualOut) < Math.abs(x - usualIn);
      const date = p.gioCham.slice(0, 10);
      const day = isOut && Number(p.gioCham.slice(11, 13)) < NIGHT_TO ? addDays(date, -1) : date;
      if (day < from || day > to) continue;
      out.push({
        ma,
        ten,
        in: isOut ? null : p,
        out: isOut ? p : null,
        missing: isOut ? "in" : "out",
        usual,
        adj: [],
        adjMin: 0,
        extra: sh.extra,
        day,
        mins: 0,
        ot: null,
        plan: planInfo(planLookup(ma, day, isOut ? null : p.gioCham.slice(11, 16)), otAt),
      });
    }
  }

  // Gắn điều chỉnh OT vào ca đầu tiên của ngày đó
  out.sort((a, b) => a.ma - b.ma || anchor(a).gioCham.localeCompare(anchor(b).gioCham));
  for (const a of adjusts) {
    const s = out.find((x) => x.ma === a.maChamCong && x.day === a.day);
    if (!s) continue;
    s.adj.push(a);
    s.adjMin += a.minutes;
  }
  return out;
}

export const blankSummary = (ma: number, ten: string): EmployeeSummary => ({
  ma,
  ten,
  shifts: [],
  ca: 0,
  miss: 0,
  missIn: 0,
  missOut: 0,
  adj: 0,
  mins: 0,
  plus: 0,
  minus: 0,
  off: 0,
  absent: [],
});

/**
 * Tổng hợp theo nhân viên. adjusts: điều chỉnh OT trong kỳ (tính cả khi ngày đó không còn ca nào).
 * absences: ngày có lịch mà không đi làm → cộng vào −OT.
 */
export function summarize(shifts: Shift[], adjusts: OtAdjust[] = [], absences: Absence[] = []): EmployeeSummary[] {
  const map = new Map<number, EmployeeSummary>();
  for (const s of shifts) {
    let e = map.get(s.ma);
    if (!e) {
      e = blankSummary(s.ma, s.ten);
      map.set(s.ma, e);
    }
    e.shifts.push(s);
    if (!s.missing && s.ot) {
      e.ca++;
      e.mins += s.mins;
      // Làm ngày OFF / AL / PH: cả ca là +OT (ghi riêng phần này vào off để xem)
      e.plus += s.ot.plus;
      e.minus += s.ot.minus;
      if (s.ot.off) e.off += s.ot.plus;
    } else {
      e.miss++;
      if (s.missing === "in") e.missIn++;
      else e.missOut++;
    }
  }
  for (const a of absences) {
    let e = map.get(a.ma);
    if (!e) {
      e = blankSummary(a.ma, a.ten);
      map.set(a.ma, e);
    }
    e.absent.push(a);
    e.minus += a.minutes;
  }
  // Điều chỉnh tay: dương cộng vào +OT, âm cộng vào −OT
  for (const a of adjusts) {
    const e = map.get(a.maChamCong);
    if (!e) continue;
    if (a.minutes > 0) e.plus += a.minutes;
    else e.minus -= a.minutes;
    e.adj += a.minutes;
  }
  return [...map.values()].sort((a, b) => a.ma - b.ma);
}

// ===== Hiển thị =====

/** Phút → "h:mm"; sign = true thì thêm dấu + */
export function fmtMin(m: number, sign = false) {
  const r = Math.round(m);
  const a = Math.abs(r);
  const s = `${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
  return r < 0 ? `−${s}` : sign && r > 0 ? `+${s}` : s;
}
export const fmtNeg = (m: number) => (Math.round(m) ? `−${fmtMin(m)}` : "0:00");
export const fmtDate = (s: string) => s.slice(0, 10).split("-").reverse().join("/");
export const fmtTime = (s: string) => s.slice(11, 19);
export const hm = (s: string) => s.slice(11, 16);
const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
export const dow = (s: string) => DOW[new Date(`${s.slice(0, 10)}T00:00:00Z`).getUTCDay()];
/** Giờ vào 21h-6h: thường là giờ ra của ca trước bị thiếu giờ vào. */
export const isNightIn = (s: Shift) => {
  if (!s.in) return false;
  const hr = Number(s.in.gioCham.slice(11, 13));
  return hr >= NIGHT_FROM || hr < NIGHT_TO;
};
export const kName = (k: string) => (k === "0" ? "Vào" : k === "1" ? "Ra" : k);

export const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  if (Number.isNaN(x.getTime())) return d;
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

// ===== Kỳ công =====

/** Kỳ công tháng m ("YYYY-MM") với ngày bắt đầu kỳ startDay. */
export function periodOf(m: string, startDay: number) {
  const [y, mo] = m.split("-").map(Number);
  if (startDay === 1) return { from: `${m}-01`, to: new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10) };
  return {
    from: new Date(Date.UTC(y, mo - 2, startDay)).toISOString().slice(0, 10),
    to: new Date(Date.UTC(y, mo - 1, startDay - 1)).toISOString().slice(0, 10),
  };
}

/** Ngày d thuộc kỳ công tháng nào. */
export function monthOfDate(d: string, startDay: number) {
  let [y, mo] = d.split("-").map(Number);
  const dd = Number(d.slice(8, 10));
  if (startDay > 1 && dd >= startDay) {
    mo++;
    if (mo > 12) {
      mo = 1;
      y++;
    }
  }
  return `${y}-${String(mo).padStart(2, "0")}`;
}

export function shiftMonth(m: string, n: number) {
  let [y, mo] = m.split("-").map(Number);
  mo += n;
  while (mo > 12) {
    mo -= 12;
    y++;
  }
  while (mo < 1) {
    mo += 12;
    y--;
  }
  return `${y}-${String(mo).padStart(2, "0")}`;
}

/** Hôm nay theo giờ máy, YYYY-MM-DD. */
export const todayKey = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export const isManual = (p: Punch | null) => Boolean(p?.manual);
