import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { Camera, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { updateData } from "@/lib/fetch-util";
import { cn } from "@/lib/utils";
import { AwayHint } from "./away-hint";
import { captureTable } from "./capture";
import { DeptPicker } from "./dept-picker";
import { RowDragHandle } from "./row-drag";
import { isHm, TimeInput } from "./edit-dialog";
import {
  DEPT_ORDER,
  DEPT_STYLE,
  GRID_VARS,
  gridMinWidth,
  HALF_OFF,
  HALF_OFFS,
  HALF_SLASH,
  LEAVE_STATUSES,
  SHIFT_CODES,
  SHIFT_TYPES,
  STATUS,
  deptOf,
  scheduledPlan,
  shiftRange,
  shiftsOf,
  statusLabel,
  type HalfOff,
  type Plan,
  type PlanStatus,
  type ScheduleDay,
  type TimeEmployeeInfo,
} from "./schedule";
import { dow, fmtDate, todayKey, type Shift } from "./shifts";

const errMsg = (e: unknown) => (axios.isAxiosError(e) && e.response?.data?.message) || "Lưu không được, thử lại.";
/** Vào trễ quá số phút này thì tô đỏ */
const LATE_MIN = 5;
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

/** Màu nhãn ca trên bảng lịch */
export const SHIFT_CLS: Record<string, string> = {
  THANG: "bg-sky-100 text-sky-800",
  GAY: "bg-amber-100 text-amber-800",
  HC: "bg-slate-200 text-slate-700",
  CHIEU: "bg-violet-100 text-violet-800",
};

export function PlanLabel({ plan }: { plan: Plan | null }) {
  if (!plan) return null;
  if (plan.status === "WORK") {
    const r = shiftRange(plan.shiftTime);
    return (
      <span className={cn("inline-block whitespace-nowrap rounded px-1 font-sans text-[11px] font-bold leading-tight", SHIFT_CLS[plan.shiftTime ?? ""] ?? "bg-blue-100 text-blue-800")}>
        {/* Ca riêng "9:00-18:00": xuống dòng sau dấu "-" để vừa ô hẹp */}
        {r?.label === "Ca riêng" ? r.short.split("-").map((x, i) => <span key={i} className="block whitespace-nowrap">{i ? x : `${x}-`}</span>) : (r?.short ?? "X")}
      </span>
    );
  }
  const s = STATUS[plan.status];
  return <span className={cn("rounded px-1 font-sans text-[11px] font-bold", s.cls)}>{plan.half && !plan.halfOff && "½"}{s.short}</span>;
}

// ===== Chọn ca cho 1 ô =====
export function CellPicker({ emp, date, plan, rect, onClose }: { emp: TimeEmployeeInfo; date: string; plan: Plan | null; rect: DOMRect; onClose: () => void }) {
  const queryClient = useQueryClient();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: rect.bottom + 6, left: rect.left });
  const range = plan?.status === "WORK" && plan.shiftTime && !(plan.shiftTime in SHIFT_TYPES) ? shiftRange(plan.shiftTime) : null;
  const [start, setStart] = useState(range?.start ?? "");
  const [end, setEnd] = useState(range?.end ?? "");
  const [note, setNote] = useState(plan?.note ?? "");
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let top = rect.bottom + 6;
    if (top + h > window.innerHeight - 12) top = Math.max(12, rect.top - h - 6);
    const left = Math.min(Math.max(12, rect.left + rect.width / 2 - w / 2), window.innerWidth - w - 12);
    setPos({ top, left });
  }, [rect]);

  useEffect(() => {
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [onClose]);

  const save = async (body: { status?: PlanStatus; half?: boolean; halfOff?: HalfOff; shiftTime?: string | null; reset?: boolean }) => {
    setBusy(true);
    try {
      await updateData("/timekeeping/schedule", { items: [{ maChamCong: emp.maChamCong, date }], note: note.trim(), ...body });
      queryClient.invalidateQueries({ queryKey: ["timekeeping-schedule"] });
      queryClient.invalidateQueries({ queryKey: ["timekeeping-leave"] });
      queryClient.invalidateQueries({ queryKey: ["timekeeping-carry"] });
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
      setBusy(false);
    }
  };

  const current = plan?.status === "WORK" ? plan.shiftTime : null;
  const customOk = isHm(start) && isHm(end) && start !== end;
  return createPortal(
    <div ref={ref} style={pos} className="fixed z-[60] max-h-[calc(100dvh-24px)] w-72 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-xl">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold leading-tight text-slate-900">{emp.tenNhanVien}</p>
          <p className="text-xs text-slate-500">
            {dow(date)} {fmtDate(date)}
          </p>
        </div>
        <button type="button" onClick={onClose} className="rounded p-0.5 text-slate-400 hover:bg-slate-100" aria-label="Đóng">
          <X className="size-4" />
        </button>
      </div>

      <p className="mb-1 text-xs font-medium text-slate-500">Đi làm</p>
      <div className="mb-2 space-y-1">
        {shiftsOf(deptOf(emp), date).map((code) => {
          const t = SHIFT_TYPES[code];
          return (
            <button
              key={code}
              type="button"
              disabled={busy}
              onClick={() => save({ status: "WORK", shiftTime: code })}
              className={cn(
                "flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left",
                current === code ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 hover:border-blue-400 hover:bg-blue-50",
              )}
            >
              <span className="font-semibold">{t.label}</span>
              <span className={cn("font-mono text-[11px]", current === code ? "text-white/80" : "text-slate-500")}>{t.detail}</span>
            </button>
          );
        })}
      </div>
      <div className="mb-3 flex items-center gap-1">
        <TimeInput value={start} onChange={setStart} className="h-8 w-[68px] rounded-md border border-slate-200 px-2 font-mono text-xs font-bold outline-none focus:border-blue-400" aria-label="Giờ bắt đầu ca" />
        <span className="text-slate-400">–</span>
        <TimeInput value={end} onChange={setEnd} className="h-8 w-[68px] rounded-md border border-slate-200 px-2 font-mono text-xs font-bold outline-none focus:border-blue-400" aria-label="Giờ kết thúc ca" />
        <button
          type="button"
          disabled={busy || !customOk}
          onClick={() => save({ status: "WORK", shiftTime: `${start}-${end}` })}
          className={cn("h-8 flex-1 rounded-md text-xs font-semibold text-white disabled:opacity-40", range ? "bg-blue-600" : "bg-slate-900")}
        >
          Ca khác
        </button>
      </div>

      <p className="mb-1 text-xs font-medium text-slate-500">Nghỉ nguyên ngày</p>
      <div className="mb-2 grid grid-cols-4 gap-1">
        {LEAVE_STATUSES.map((st) => (
          <button
            key={st}
            type="button"
            disabled={busy}
            title={STATUS[st].label}
            onClick={() => save({ status: st })}
            className={cn("h-8 rounded-md text-xs font-bold", STATUS[st].cls, plan?.status === st && !plan.half && "ring-2 ring-slate-900")}
          >
            {STATUS[st].short}
          </button>
        ))}
      </div>
      <p className="mb-1 text-xs font-medium text-slate-500">Nghỉ ½ ngày (không tính OT)</p>
      {HALF_OFFS.map((part) => (
        <div key={part} className="mb-2">
          <p className="mb-0.5 text-[11px] text-slate-500">{HALF_OFF[part]}</p>
          <div className="grid grid-cols-4 gap-1">
            {LEAVE_STATUSES.map((st) => {
              const label = statusLabel({ status: st, half: true, halfOff: part });
              return (
                <button
                  key={st}
                  type="button"
                  disabled={busy}
                  title={label}
                  aria-label={label}
                  onClick={() => save({ status: st, half: true, halfOff: part })}
                  style={HALF_SLASH}
                  className={cn(
                    "flex h-9 rounded-md px-1.5 py-0.5 text-[11px] font-bold leading-tight",
                    part === "END" ? "items-end justify-end" : "items-start justify-start",
                    STATUS[st].cls,
                    plan?.status === st && plan.half && plan.halfOff === part && "ring-2 ring-slate-900",
                  )}
                >
                  {STATUS[st].short}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú (không bắt buộc)" className="mb-2 h-8 w-full rounded-md border border-slate-200 px-2 text-xs outline-none focus:border-blue-400" />
      {plan && (
        <button type="button" disabled={busy} onClick={() => save({ reset: true })} className="flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-600">
          <Trash2 className="size-3" /> Xóa lịch ngày này
        </button>
      )}
    </div>,
    document.body,
  );
}

// ===== Bảng lịch làm việc =====
export function ScheduleView({
  employees,
  days,
  overrides,
  shifts,
  periodLabel,
}: {
  employees: TimeEmployeeInfo[];
  days: string[];
  overrides: Map<string, ScheduleDay>;
  shifts: Shift[];
  periodLabel: string;
}) {
  const [week, setWeek] = useState<"all" | "custom" | number>("all");
  const [rf, setRf] = useState("");
  const [rt, setRt] = useState("");
  const [picker, setPicker] = useState<{ ma: number; date: string; rect: DOMRect } | null>(null);
  const [capturing, setCapturing] = useState(false);
  const captureRef = useRef<HTMLDivElement>(null);
  const today = todayKey();

  // Tuần bắt đầu Thứ 2
  const weeks = useMemo(() => {
    const out: string[][] = [];
    for (const d of days) {
      if (!out.length || (dow(d) === "T2" && out[out.length - 1].length)) out.push([]);
      out[out.length - 1].push(d);
    }
    return out;
  }, [days]);
  const custom = days.filter((d) => (!rf || d >= rf) && (!rt || d <= rt));
  const visible = week === "all" ? days : week === "custom" ? (custom.length ? custom : days) : (weeks[week] ?? days);
  const pickWeek = (v: string) => {
    if (v === "all" || v === "custom") {
      setWeek(v);
      if (v === "all") {
        setRf("");
        setRt("");
      }
      return;
    }
    const i = Number(v);
    setWeek(i);
    setRf(weeks[i]?.[0] ?? "");
    setRt(weeks[i]?.[weeks[i].length - 1] ?? "");
  };
  const setRange = (f: string, t: string) => {
    setRf(f);
    setRt(t);
    setWeek("custom");
  };
  const rangeLabel = visible.length ? `${fmtDate(visible[0])} – ${fmtDate(visible[visible.length - 1])}` : "";

  // Giờ vào thực tế đầu tiên của mỗi ngày
  const actual = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of shifts) {
      if (!s.in) continue;
      const k = `${s.ma}:${s.day}`;
      const hm = s.in.gioCham.slice(11, 16);
      if (!m.has(k) || hm < m.get(k)!) m.set(k, hm);
    }
    return m;
  }, [shifts]);

  const groups = useMemo(() => {
    const by = new Map<string, TimeEmployeeInfo[]>();
    for (const e of employees) by.set(deptOf(e), [...(by.get(deptOf(e)) ?? []), e]);
    return DEPT_ORDER.filter((d) => by.has(d)).map((d) => ({ dept: d, list: by.get(d)! }));
  }, [employees]);

  const unscheduled = useMemo(() => {
    let n = 0;
    for (const e of employees) for (const d of visible) if (!overrides.has(`${e.maChamCong}:${d}`)) n++;
    return n;
  }, [employees, visible, overrides]);

  const capture = async () => {
    const el = captureRef.current;
    if (!el) return;
    setCapturing(true);
    try {
      await captureTable(el, `lich-lam-viec-${visible[0]}_${visible[visible.length - 1]}.png`);
    } catch {
      toast.error("Không chụp được hình, thử lại.");
    }
    setCapturing(false);
  };

  const pickerEmp = picker ? employees.find((e) => e.maChamCong === picker.ma) : undefined;
  const line = "border-b border-r border-slate-200";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
        <select
          value={String(week)}
          onChange={(e) => pickWeek(e.target.value)}
          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-blue-400"
        >
          <option value="all">Cả kỳ công</option>
          <option value="custom">Tùy chọn ngày</option>
          {weeks.map((w, i) => (
            <option key={w[0]} value={i}>
              Tuần {i + 1} ({fmtDate(w[0]).slice(0, 5)} – {fmtDate(w[w.length - 1]).slice(0, 5)})
            </option>
          ))}
        </select>
        <span className="flex items-center gap-1 text-sm text-slate-600">
          Từ
          <input
            type="date"
            value={rf || visible[0] || ""}
            min={days[0]}
            max={days[days.length - 1]}
            onChange={(e) => e.target.value && setRange(e.target.value, rt && rt < e.target.value ? e.target.value : rt || days[days.length - 1])}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-blue-400"
          />
          đến
          <input
            type="date"
            value={rt || visible[visible.length - 1] || ""}
            min={rf || days[0]}
            max={days[days.length - 1]}
            onChange={(e) => e.target.value && setRange(rf && rf > e.target.value ? e.target.value : rf || days[0], e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-blue-400"
          />
        </span>
        <button
          type="button"
          onClick={capture}
          disabled={capturing}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <Camera className="size-4" /> {capturing ? "Đang chụp..." : "Chụp ảnh lịch"}
        </button>
        {unscheduled > 0 && <span className="text-xs text-amber-700">{unscheduled} ô chưa xếp lịch</span>}
        <span className="ml-auto hidden text-xs text-slate-500 lg:inline">Bấm vào ô để chọn ca / OFF · kéo ⠿ cạnh tên để đổi vị trí · số nhỏ là giờ vào thực tế</span>
      </div>

      <div ref={captureRef} data-capture-root className="bg-white">
        <p className="hidden px-4 pt-3 text-center text-lg font-bold uppercase text-slate-900" data-only-capture>
          Lịch làm việc · {week === "all" ? periodLabel : typeof week === "number" ? `Tuần ${week + 1}: ${rangeLabel}` : rangeLabel}
        </p>
        <div data-capture-scroll className="max-h-[70dvh] min-h-[320px] overflow-auto overscroll-contain lg:max-h-[calc(100dvh-225px)]">
          <table
            style={visible.length > 10 ? gridMinWidth(visible.length) : { minWidth: Math.min(700, 160 + visible.length * 60) }}
            className={cn(
              "w-full table-fixed border-separate border-spacing-0",
              GRID_VARS,
              visible.length > 10 && "[&_[data-plan]>span]:px-0.5 [&_[data-plan]>span]:text-[9.5px] min-[1600px]:[&_[data-plan]>span]:text-[10px]",
            )}
          >
            <colgroup>
              <col className="w-[var(--name-w)]" />
              {visible.map((d) => (
                <col key={d} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th className={cn(line, "sticky left-0 top-0 z-30 bg-slate-100 px-2 text-left text-xs font-semibold text-slate-700")}>Nhân viên</th>
                {visible.map((d) => (
                  <th
                    key={d}
                    className={cn(
                      line,
                      "sticky top-0 z-20 px-0 py-1 text-center leading-none",
                      d === today ? "bg-blue-600 text-white" : dow(d) === "CN" ? "bg-rose-100 text-rose-700" : dow(d) === "T7" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700",
                    )}
                  >
                    <b className="block text-[13px]">{+d.slice(8)}</b>
                    <span className="text-[10px] font-medium">{dow(d)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.length === 0 && (
                <tr>
                  <td colSpan={visible.length + 1} className="py-16 text-center text-slate-500">
                    Chưa có nhân viên
                  </td>
                </tr>
              )}
              {groups.map(({ dept, list }) => (
                <Fragment key={dept}>
                  <tr>
                    <td colSpan={visible.length + 1} className={cn("sticky left-0 border-y px-2 py-1 text-xs font-bold uppercase tracking-wide", DEPT_STYLE[dept]?.head)}>
                      <span className={cn("mr-1.5 inline-block size-2 rounded-full", DEPT_STYLE[dept]?.dot)} />
                      {dept} · {list.length} người
                    <AwayHint dept={dept} />
                    </td>
                  </tr>
                  {list.map((e, row) => {
                    const zebra = row % 2 ? "bg-slate-50" : "bg-white";
                    return (
                      <tr key={e.maChamCong} data-emp-row={e.maChamCong} data-emp-dept={dept} className="group">
                        <td className={cn(line, "sticky left-0 z-10 px-2 py-0.5 group-hover:bg-blue-50", zebra)}>
                          <div className="flex items-center gap-1">
                            <RowDragHandle ma={e.maChamCong} name={e.tenNhanVien} dept={dept} />
                            <p className="text-[12.5px] font-semibold leading-tight text-slate-900 [overflow-wrap:anywhere]" title={e.tenNhanVien}>
                              {e.tenNhanVien}
                            </p>
                            <DeptPicker ma={e.maChamCong} name={e.tenNhanVien} dept={deptOf(e)} />
                          </div>
                          <p className="text-[10px] leading-tight text-slate-400">Mã {e.maChamCong}</p>
                        </td>
                        {visible.map((d) => {
                          const plan = scheduledPlan(e.maChamCong, d, overrides);
                          const r = plan?.status === "WORK" ? shiftRange(plan.shiftTime) : null;
                          const act = actual.get(`${e.maChamCong}:${d}`);
                          const late = r && act && toMin(act) - toMin(r.start) > LATE_MIN;
                          const workedOnOff = plan && plan.status !== "WORK" && !plan.half && act;
                          return (
                            <td
                              key={d}
                              onClick={(ev) => setPicker({ ma: e.maChamCong, date: d, rect: ev.currentTarget.getBoundingClientRect() })}
                              title={[
                                plan ? (r ? `${r.label} ${r.detail}` : statusLabel(plan)) : "Chưa xếp lịch",
                                plan?.note,
                                act ? `Vào thực tế ${act}${late ? " (trễ)" : ""}` : "",
                              ]
                                .filter(Boolean)
                                .join("\n")}
                              style={plan?.halfOff ? HALF_SLASH : undefined}
                              className={cn(
                                line,
                                "cursor-pointer px-0 py-1 text-center align-middle font-mono text-[12px] leading-tight hover:bg-blue-50",
                                dow(d) === "CN" ? "bg-rose-50/60" : zebra,
                                picker?.ma === e.maChamCong && picker.date === d && "shadow-[inset_0_0_0_2px_#2563eb]",
                              )}
                            >
                              {/* Nghỉ ½ ngày: nhãn nằm ở nửa nghỉ, giờ vào nằm ở nửa đi làm */}
                              {plan?.halfOff && (
                                <div className={cn("flex min-h-9 justify-between px-0.5", plan.halfOff === "END" ? "flex-col" : "flex-col-reverse")}>
                                  <div className={cn("text-[10px] text-slate-500", plan.halfOff === "END" ? "text-left" : "text-right")}>{act}</div>
                                  <div data-plan className={plan.halfOff === "END" ? "text-right" : "text-left"}>
                                    <PlanLabel plan={plan} />
                                  </div>
                                </div>
                              )}
                              {plan && !plan.halfOff && (
                                <div data-plan>
                                  <PlanLabel plan={plan} />
                                </div>
                              )}
                              {act && !plan?.halfOff && (
                                <div className={cn("text-[10px]", late ? "font-bold text-rose-600" : workedOnOff ? "font-bold text-amber-600" : "text-slate-400")}>{act}</div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-200 bg-slate-50/60 px-3 py-1.5 text-xs text-slate-600">
        {SHIFT_CODES.map((c) => (
          <span key={c}>
            <span className={cn("rounded px-1 font-bold", SHIFT_CLS[c])}>{SHIFT_TYPES[c].short}</span> {SHIFT_TYPES[c].detail}
            {c === "CHIEU" && " (T7, CN)"}
          </span>
        ))}
        {LEAVE_STATUSES.map((st) => (
          <span key={st}>
            <span className={cn("rounded px-1 font-bold", STATUS[st].cls)}>{STATUS[st].short}</span> {STATUS[st].label}
          </span>
        ))}
        <span>
          <b>Ô gạch chéo</b> nghỉ ½ ngày, không tính OT: nhãn ở dưới = nghỉ cuối giờ, ở trên = nghỉ đầu giờ
        </span>
        <span>
          Số nhỏ: giờ vào thực tế · <b className="text-rose-600">đỏ</b> trễ hơn {LATE_MIN} phút · <b className="text-amber-600">vàng</b> đi làm ngày nghỉ
        </span>
      </div>

      {picker && pickerEmp && (
        <CellPicker
          key={`${picker.ma}:${picker.date}`}
          emp={pickerEmp}
          date={picker.date}
          plan={scheduledPlan(picker.ma, picker.date, overrides)}
          rect={picker.rect}
          onClose={() => setPicker(null)}
        />
      )}
    </>
  );
}
