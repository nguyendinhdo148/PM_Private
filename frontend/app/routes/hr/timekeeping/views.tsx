import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Camera, ChevronRight, Pencil } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { AwayHint } from "./away-hint";
import { captureTable } from "./capture";
import {
  addDays,
  anchor,
  dow,
  fmtDate,
  fmtMin,
  fmtNeg,
  fmtTime,
  hm,
  isNightIn,
  kName,
  type EmployeeSummary,
  type Punch,
  todayKey,
  type Shift,
} from "./shifts";
import { DEPT_ORDER, DEPT_STYLE, GRID_VARS, gridMinWidth, HALF_SLASH, scheduledPlan, type ScheduleDay, type TimeEmployeeInfo } from "./schedule";
import { CellPicker, PlanLabel } from "./schedule-view";
import { ledgerRow, type OtLedger } from "./ot-carry";
import { DeptPicker } from "./dept-picker";
import { RowDragHandle } from "./row-drag";

const TH = "whitespace-nowrap px-3 py-2 text-left text-xs font-semibold text-slate-700";
const TD = "whitespace-nowrap px-3 py-1.5 text-[13px] text-slate-800";
/** Chiều cao vùng bảng: chừa chỗ cho tiêu đề, tab, thẻ số liệu, thanh lọc */
const SCROLL = "max-h-[70dvh] min-h-[320px] overflow-auto overscroll-contain lg:max-h-[calc(100dvh-180px)]";
const MONO = "font-mono tabular-nums";

const COLORS = ["bg-blue-600", "bg-teal-600", "bg-violet-600", "bg-pink-600", "bg-orange-600", "bg-green-600", "bg-cyan-600", "bg-purple-600", "bg-yellow-600", "bg-red-600"];

export const Who = ({ ma, ten }: { ma: number; ten: string }) => {
  const parts = String(ten || "?").trim().split(/\s+/);
  const ini = ((parts.length > 1 ? parts[parts.length - 2][0] : "") + parts[parts.length - 1][0]).toUpperCase();
  return (
    <div className="flex items-center gap-2">
      <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-[10px] font-bold text-white", COLORS[ma % COLORS.length])}>{ini}</span>
      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold leading-tight text-slate-900">{ten || "(chưa có tên)"}</p>
        <p className="text-[11px] leading-tight text-slate-500">Mã {ma}</p>
      </div>
    </div>
  );
};

const Empty = ({ colSpan, text = "Không có dữ liệu trong kỳ này" }: { colSpan: number; text?: string }) => (
  <tr>
    <td colSpan={colSpan} className="px-4 py-16 text-center text-[15px] text-slate-500">
      {text}
    </td>
  </tr>
);

/** OT ròng của ca (+OT − (−OT)) */
const net = (s: Shift) => (s.ot ? s.ot.plus - s.ot.minus : 0);
const OtValue = ({ s }: { s: Shift }) =>
  s.ot ? (
    <span className={cn("font-semibold", net(s) >= 0 ? "text-emerald-700" : "text-rose-600")} title={`+OT ${fmtMin(s.ot.plus)} · −OT ${fmtMin(s.ot.minus)}`}>
      {fmtMin(net(s), true)}
    </span>
  ) : null;

const NextDay = ({ s }: { s: Shift }) =>
  s.out && s.out.gioCham.slice(0, 10) !== s.day ? (
    <span className="ml-1.5 rounded bg-violet-100 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-violet-700" title={`Ra ngày ${fmtDate(s.out.gioCham)}`}>
      +1
    </span>
  ) : null;

const Missing = ({ what }: { what: "vào" | "ra" }) => (
  <span className="rounded-md bg-amber-400 px-2 py-0.5 font-sans text-xs font-bold text-white">Thiếu giờ {what}</span>
);

/** Gạch chân xanh cho giờ bổ sung tay */
const manualCls = (p: Punch | null) => (p?.manual ? "underline decoration-blue-500 decoration-2 underline-offset-2" : "");

/** Chú thích các phần sửa tay của ca (cho tooltip) */
const editNote = (s: Shift) =>
  [
    ...[s.in, s.out].filter((p): p is Punch => Boolean(p?.manual)).map(
      (p) =>
        `✎ Giờ ${p === s.in ? "vào" : "ra"} ${p.manual!.original ? `sửa từ ${fmtTime(p.manual!.original).slice(0, 5)}` : "bổ sung"}: ${p.manual!.reason} (${p.manual!.byName})`,
    ),
    ...s.adj.map((a) => `✎ OT ${fmtMin(a.minutes, true)}: ${a.reason} (${a.byName})`),
  ].join("\n");

/** Ca dùng để tính OT + vào sớm / ra muộn bao nhiêu (cho tooltip) */
const planNote = (s: Shift) => {
  if (!s.plan) return "";
  const head = `Ca: ${s.plan.label}${s.plan.detail ? ` ${s.plan.detail}` : ""}${s.plan.auto && s.plan.start ? " (chưa xếp lịch, tự nhận)" : ""}`;
  if (!s.ot || !s.plan.start) return head;
  return `${head}\nVào ${s.ot.early >= 0 ? "sớm" : "trễ"} ${fmtMin(Math.abs(s.ot.early))}${s.ot.early > 0 && s.ot.early < 30 ? " (dưới 30p, không tính)" : ""} · ra ${s.ot.late >= 0 ? "muộn" : "sớm"} ${fmtMin(Math.abs(s.ot.late))}`;
};

/** Giải thích vì sao đoán lần chấm lẻ là giờ vào hay giờ ra */
const guessNote = (s: Shift) =>
  s.missing && s.usual
    ? `Chỉ có 1 lần chấm → đoán là giờ ${s.missing === "in" ? "RA" : "VÀO"} (giờ vào quen thuộc ~${s.usual.in}, giờ ra ~${s.usual.out})`
    : "";

export const Legend = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-200 bg-slate-50/60 px-3 py-1.5 text-xs text-slate-600">{children}</div>
);

// ===== Bảng công tháng =====
/** "09:45" → "9:45" cho gọn */
const hmShort = (iso: string) => hm(iso).replace(/^0/, "");

export function MonthView({
  emp,
  from,
  to,
  onEdit,
  deptOfMa,
  overrides,
  empByMa,
  holidays,
  ledger,
}: {
  emp: EmployeeSummary[];
  from: string;
  to: string;
  onEdit: (s: Shift) => void;
  /** Phòng ban của nhân viên, để xếp nhóm */
  deptOfMa: (ma: number) => string;
  /** Lịch đã xếp (tab Lịch làm việc), hiện thẳng trên bảng */
  overrides: Map<string, ScheduleDay>;
  empByMa: Map<number, TimeEmployeeInfo>;
  /** Ngày lễ chung (date → hệ số) */
  holidays: Map<string, { name: string; multiplier: number }>;
  /** Sổ tồn OT (null = kỳ trước mốc) */
  ledger: OtLedger | null;
}) {
  const [picker, setPicker] = useState<{ ma: number; date: string; rect: DOMRect } | null>(null);
  // Cột tổng (Ca, Giờ, OT, Tồn…) mặc định ẩn để bảng rộng chỗ; nhớ lựa chọn
  const [showSums, setShowSums] = useState(false);
  useEffect(() => {
    setShowSums(localStorage.getItem("tk-month-sums") === "true");
  }, []);
  const toggleSums = () =>
    setShowSums((v) => {
      localStorage.setItem("tk-month-sums", String(!v));
      return !v;
    });
  const groups = useMemo(() => {
    const by = new Map<string, EmployeeSummary[]>();
    for (const e of emp) by.set(deptOfMa(e.ma), [...(by.get(deptOfMa(e.ma)) ?? []), e]);
    return DEPT_ORDER.filter((d) => by.has(d)).map((d) => ({ dept: d, list: by.get(d)! }));
  }, [emp, deptOfMa]);
  const days: string[] = [];
  for (let d = from; from && to && d <= to && days.length < 62; d = addDays(d, 1)) days.push(d);
  const today = todayKey();
  const nCols = days.length + (showSums ? 10 : 1);
  const captureRef = useRef<HTMLDivElement>(null);
  const [capturing, setCapturing] = useState(false);
  const capture = async () => {
    if (!captureRef.current || capturing) return;
    setCapturing(true);
    setPicker(null);
    try {
      await captureTable(captureRef.current, `bang-cong-${from}_${to}.png`);
    } catch {
      toast.error("Không chụp được hình, thử lại.");
    }
    setCapturing(false);
  };
  const SUMS: [string, string][] = [
    ["Ca", "Số ca đủ vào/ra"],
    ["Giờ", "Tổng giờ làm"],
    ["Thiếu", "Ca thiếu giờ vào / ra"],
    ["+OT", "Tổng +OT"],
    ["−OT", "Tổng −OT"],
    ["Clear", "Clear OT = +OT − (−OT)"],
    ["OFF", "Trong +OT: phần làm ngày OFF / AL / PH (cả ca là +OT)"],
    ["Chỉnh", "Chỉnh chênh lệch (chỉ kỳ đến 25/12/2026) = tồn đã chốt − Clear OT hệ thống tính · không sửa được"],
    ["Tồn", "Tồn OT cuối kỳ = tồn đầu kỳ + Clear OT kỳ này (cộng dồn từ 26/12/2026)"],
  ];
  const SUM = "whitespace-nowrap px-1 py-1 text-center font-mono text-[12px] font-bold tabular-nums border-b border-slate-200";
  const line = "border-b border-r border-slate-200";

  return (
    <>
      <div ref={captureRef} data-capture-root className="bg-white">
        <p className="hidden px-4 pb-1 pt-3 text-center text-lg font-bold uppercase text-slate-900" data-only-capture>
          Bảng công · {fmtDate(from)} – {fmtDate(to)}
        </p>
      <div className={SCROLL} data-capture-scroll>
        <table style={gridMinWidth(days.length, showSums ? 474 : 0)} className={cn("w-full table-fixed border-separate border-spacing-0", GRID_VARS)}>
          <colgroup>
            <col className="w-[var(--name-w)]" />
            {days.map((d) => (
              <col key={d} />
            ))}
            {showSums && (
              <>
                <col className="w-[34px]" />
                <col className="w-[58px]" />
                <col className="w-[42px]" />
                <col className="w-[54px]" />
                <col className="w-[54px]" />
                <col className="w-[58px]" />
                <col className="w-[54px]" />
                <col className="w-[58px]" />
                <col className="w-[62px]" />
              </>
            )}
          </colgroup>
          <thead>
            <tr>
              <th className={cn(line, "sticky left-0 top-0 z-30 bg-slate-100 px-2 text-left text-xs font-semibold text-slate-700")}>
                <span className="flex items-center justify-between gap-1">
                  Nhân viên
                  <span className="flex items-center gap-1" data-no-capture>
                  <button
                    type="button"
                    onClick={capture}
                    disabled={capturing}
                    title="Chụp ảnh bảng công (tải về PNG)"
                    className="grid size-6 place-items-center rounded-md bg-white text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    <Camera className={cn("size-3.5", capturing && "animate-pulse")} />
                  </button>
                  <button
                    type="button"
                    onClick={toggleSums}
                    title={showSums ? "Ẩn cột tổng" : "Hiện cột tổng (Ca, Giờ, OT, Clear, Tồn…)"}
                    className={cn(
                      "inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
                      showSums ? "bg-blue-600 text-white" : "bg-white text-blue-700 ring-1 ring-blue-200 hover:bg-blue-50",
                    )}
                  >
                    Σ Tổng
                  </button>
                  </span>
                </span>
              </th>
              {days.map((d) => (
                <th
                  key={d}
                  className={cn(
                    line,
                    "sticky top-0 z-20 px-0 py-1 text-center leading-none",
                    d === today ? "bg-blue-600 text-white" : holidays.has(d) ? "bg-violet-200 text-violet-800" : dow(d) === "CN" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-700",
                  )}
                  title={holidays.has(d) ? `Lễ ${holidays.get(d)!.name} — đi làm được cộng ${holidays.get(d)!.multiplier} ngày phép` : undefined}
                >
                  <b className="block text-[13px]">{+d.slice(8)}</b>
                  <span className="text-[10px] font-medium">{holidays.has(d) ? `Lễ×${holidays.get(d)!.multiplier}` : dow(d)}</span>
                </th>
              ))}
              {showSums && SUMS.map(([h, title], i) => (
                <th
                  key={h}
                  title={title}
                  className={cn("sticky top-0 z-20 border-b border-slate-200 bg-slate-200 px-0 py-1 text-center text-[11px] font-semibold text-slate-700", i === 0 && "border-l-2 border-l-slate-300")}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {emp.length === 0 && <Empty colSpan={nCols} />}
            {groups.map(({ dept, list }) => (
              <Fragment key={dept}>
                <tr>
                  <td colSpan={nCols} className={cn("sticky left-0 border-y px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide", DEPT_STYLE[dept]?.head)}>
                    <span className={cn("mr-1.5 inline-block size-2 rounded-full", DEPT_STYLE[dept]?.dot)} />
                    {dept} · {list.length} người
                    <AwayHint dept={dept} />
                  </td>
                </tr>
            {list.map((e, row) => {
              const byDay: Record<string, Shift[]> = {};
              for (const s of e.shifts) (byDay[s.day] ??= []).push(s);
              const absentOn = new Map(e.absent.map((a) => [a.day, a]));
              const clear = e.plus - e.minus;
              const zebra = row % 2 ? "bg-slate-50" : "bg-white";
              return (
                <tr key={e.ma} data-emp-row={e.ma} data-emp-dept={dept} className="group">
                  <td className={cn(line, "sticky left-0 z-10 px-2 py-0.5 group-hover:bg-blue-50", zebra)} title={`${e.ten} · Mã ${e.ma}`}>
                    <div className="flex items-center gap-1">
                      <RowDragHandle ma={e.ma} name={e.ten} dept={dept} />
                      <p className="text-[12.5px] font-semibold leading-tight text-slate-900 [overflow-wrap:anywhere]">{e.ten || "(chưa có tên)"}</p>
                      <DeptPicker ma={e.ma} name={e.ten} dept={deptOfMa(e.ma)} />
                    </div>
                    <p className="text-[10px] leading-tight text-slate-400">Mã {e.ma}</p>
                  </td>
                  {days.map((d) => {
                    const plan = scheduledPlan(e.ma, d, overrides);
                    const label = plan && (
                      <div
                        className={cn(
                          "leading-none [&>span]:px-0.5 [&>span]:text-[9.5px]",
                          plan.halfOff === "END" && "mt-auto text-right",
                          plan.halfOff === "START" && "text-left",
                        )}
                      >
                        <PlanLabel plan={plan} />
                      </div>
                    );
                    return (
                    <td
                      key={d}
                      style={plan?.halfOff ? HALF_SLASH : undefined}
                      onClick={(ev) => setPicker({ ma: e.ma, date: d, rect: ev.currentTarget.getBoundingClientRect() })}
                      title="Bấm chỗ trống để xếp ca"
                      className={cn(
                        line,
                        "cursor-pointer px-px py-px text-center align-top group-hover:bg-blue-50",
                        dow(d) === "CN" ? "bg-rose-50/70" : zebra,
                        picker?.ma === e.ma && picker.date === d && "shadow-[inset_0_0_0_2px_#2563eb]",
                      )}
                    >
                      {/* Nghỉ ½ ngày: nhãn nằm trên (nghỉ đầu giờ) hoặc dưới (nghỉ cuối giờ) */}
                      <div className={plan?.halfOff ? "flex min-h-9 flex-col" : undefined}>
                      {plan?.halfOff !== "END" && label}
                      {absentOn.has(d) && (
                        <div
                          className="mx-auto mt-0.5 w-fit rounded bg-rose-600 px-px font-mono text-[9px] min-[1600px]:text-[10px] font-bold leading-[14px] text-white"
                          title={`Có lịch ${absentOn.get(d)!.label} mà không chấm công → −OT ${fmtMin(absentOn.get(d)!.minutes)}`}
                        >
                          −{fmtMin(absentOn.get(d)!.minutes)}
                        </div>
                      )}
                      {(byDay[d] ?? []).map((s) => {
                        const at = (p: Shift["in"]) => (p ? `${fmtDate(p.gioCham)} ${fmtTime(p.gioCham)}` : "thiếu");
                        const tip =
                          `Vào ${at(s.in)}\nRa ${at(s.out)}` +
                          (planNote(s) ? `\n${planNote(s)}` : "") +
                          (s.ot ? `\nSố giờ ${fmtMin(s.mins)}\nOT ${fmtMin(net(s), true)} (+${fmtMin(s.ot.plus)} / −${fmtMin(s.ot.minus)})` : "") +
                          (s.missing ? `\n${guessNote(s)}` : "") +
                          (editNote(s) ? `\n${editNote(s)}` : "") +
                          "\n(Bấm để sửa)";
                        const missTag = <div className="font-sans text-[9.5px] font-bold text-amber-800 min-[1600px]:text-[10px]">thiếu</div>;
                        const edited = Boolean(s.in?.manual || s.out?.manual || s.adj.length);
                        return (
                          <div
                            key={anchor(s).id}
                            title={tip}
                            role="button"
                            tabIndex={0}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              onEdit(s);
                            }}
                            onKeyDown={(ev) => ev.key === "Enter" && onEdit(s)}
                            className={cn(
                              "relative cursor-pointer rounded py-0.5 font-mono text-[10px] font-semibold leading-[1.15] min-[1600px]:text-[11px] tracking-tight tabular-nums transition hover:ring-2 hover:ring-blue-400",
                              edited
                                ? "z-[1] -translate-y-px bg-blue-50 ring-2 ring-blue-500 shadow-md shadow-blue-300/60"
                                : s.missing
                                ? "bg-amber-200/80"
                                : net(s) > 0
                                  ? "shadow-[inset_0_-2px_0_#10b981]"
                                  : net(s) < 0
                                    ? "shadow-[inset_0_-2px_0_#fb7185]"
                                    : "",
                            )}
                          >
                            {s.in ? <div className="text-emerald-700">{hmShort(s.in.gioCham)}</div> : missTag}
                            {s.out ? <div className="text-rose-600">{hmShort(s.out.gioCham)}</div> : missTag}
                          </div>
                        );
                      })}
                      {plan?.halfOff === "END" && label}
                      </div>
                    </td>
                    );
                  })}
                  {showSums && (
                  <>
                  <td className={cn(SUM, zebra, "border-l-2 border-l-slate-300 text-slate-900")}>{e.ca}</td>
                  <td className={cn(SUM, zebra, "text-slate-900")}>{fmtMin(e.mins)}</td>
                  <td className={cn(SUM, zebra, e.miss ? "text-amber-600" : "text-slate-300")} title={`Thiếu giờ vào ${e.missIn} · thiếu giờ ra ${e.missOut}`}>
                    {e.miss || "–"}
                  </td>
                  <td className={cn(SUM, zebra, "text-emerald-700")}>{fmtMin(e.plus, true)}</td>
                  <td className={cn(SUM, zebra, "text-rose-600")}>{fmtNeg(e.minus)}</td>
                  <td className={cn(SUM, clear < 0 ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700")}>{fmtMin(clear, true)}</td>
                  <td className={cn(SUM, zebra, e.off ? "text-violet-700" : "text-slate-300")}>{e.off ? fmtMin(e.off, true) : "–"}</td>
                  {(() => {
                    const r = ledgerRow(ledger, e.ma, clear);
                    if (!r)
                      return (
                        <>
                          <td className={cn(SUM, zebra, "text-slate-300")}>–</td>
                          <td className={cn(SUM, zebra, "text-slate-300")} title="Sổ OT tính từ kỳ 26/12/2026">–</td>
                        </>
                      );
                    return (
                      <>
                        <td className={cn(SUM, zebra, r.adj === null || !Math.round(r.adj) ? "text-slate-300" : "text-amber-700")} title="Chỉnh chênh lệch: tồn đã chốt − Clear OT (không sửa được)">
                          {r.adj === null || !Math.round(r.adj) ? "–" : fmtMin(r.adj, true)}
                        </td>
                        <td
                          className={cn(SUM, r.end < 0 ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800")}
                          title={r.start === null ? `Tồn đã chốt đến 25/12/2026` : `Tồn đầu kỳ ${fmtMin(r.start, true)} + Clear ${fmtMin(clear, true)}`}
                        >
                          {fmtMin(r.end, true)}
                        </td>
                      </>
                    );
                  })()}
                  </>
                  )}
                </tr>
              );
            })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      </div>
      <Legend>
        <span>
          Trên <b className="text-emerald-700">giờ vào</b> · dưới <b className="text-rose-600">giờ ra</b>
        </span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 rounded-sm bg-white shadow-[inset_0_-2px_0_#10b981] ring-1 ring-slate-200" />+OT</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 rounded-sm bg-white shadow-[inset_0_-2px_0_#fb7185] ring-1 ring-slate-200" />−OT</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 rounded-sm bg-amber-200" />Thiếu vào / ra (đoán theo giờ quen thuộc)</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 rounded-sm bg-rose-100" />Chủ nhật</span>
        <span className="flex items-center gap-1.5"><span className="inline-block rounded bg-rose-600 px-1 font-mono text-[10px] font-bold text-white">−8:00</span>Có lịch mà không đi làm (−OT)</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 rounded-sm bg-violet-200" />Ngày lễ (×hệ số phép)</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 rounded-sm bg-blue-600" />Hôm nay</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 rounded-sm bg-blue-50 ring-2 ring-blue-500" />đã sửa tay (giờ chấm / OT)</span>
        <span>
          Nhãn trên cùng = ca đã xếp (<b>Thẳng</b> / <b>Gãy</b> / <b>HC</b> / <b>Chiều</b> / OFF / AL / PH / UP) · <b>ô gạch chéo</b> = nghỉ ½ ngày, không tính OT (nhãn dưới: nghỉ cuối giờ, nhãn trên: nghỉ đầu giờ)
        </span>
        <span className="text-slate-400">Bấm giờ để sửa giờ / OT · bấm chỗ trống hoặc nhãn ca để xếp ca · kéo ⠿ cạnh tên để đổi vị trí</span>
      </Legend>
      {picker && empByMa.get(picker.ma) && (
        <CellPicker
          key={`${picker.ma}:${picker.date}`}
          emp={empByMa.get(picker.ma)!}
          date={picker.date}
          plan={scheduledPlan(picker.ma, picker.date, overrides)}
          rect={picker.rect}
          onClose={() => setPicker(null)}
        />
      )}
    </>
  );
}

// ===== OT / Clear OT =====
export function OtView({
  emp,
  otAt,
  onEdit,
  ledger,
}: {
  emp: EmployeeSummary[];
  otAt: string;
  onEdit: (s: Shift) => void;
  ledger: OtLedger | null;
}) {
  const [open, setOpen] = useState<Set<number>>(new Set());
  const toggle = (ma: number) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(ma)) next.add(ma);
      return next;
    });
  const maxAbs = Math.max(1, ...emp.map((e) => Math.max(e.plus, e.minus)));
  const tp = emp.reduce((a, e) => a + e.plus, 0);
  const tm = emp.reduce((a, e) => a + e.minus, 0);

  return (
    <>
      <div className={SCROLL}>
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-slate-100">
            <tr>
              <th className={cn(TH, "w-8")} />
              <th className={TH}>Nhân viên</th>
              <th className={cn(TH, "text-right")}>Ca tính OT</th>
              <th className={cn(TH, "text-right")}>Thiếu chấm</th>
              <th className={cn(TH, "text-right")}>Tổng +OT</th>
              <th className={cn(TH, "text-right")}>Tổng −OT</th>
              <th className={cn(TH, "text-right")}>Clear OT</th>
              <th className={cn(TH, "text-right")} title="Tồn OT đầu kỳ = OT tồn ban đầu + Clear OT các kỳ trước (từ 26/12/2026)">Tồn đầu kỳ</th>
              <th className={cn(TH, "text-right")} title="Chỉ kỳ đến 25/12/2026: tồn đã chốt − Clear OT hệ thống tính. Không sửa được">Chỉnh chênh lệch</th>
              <th className={cn(TH, "text-right")} title="Tồn đầu kỳ + Clear OT kỳ này">Tồn cuối kỳ</th>
              <th className={cn(TH, "text-right")} title="Trong +OT: phần làm ngày OFF / AL / PH (cả ca là +OT)">Trong đó OT ngày OFF</th>
              <th className={TH}>Cân bằng OT</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {emp.length === 0 && <Empty colSpan={12} />}
            {emp.map((e) => {
              const clear = e.plus - e.minus;
              const isOpen = open.has(e.ma);
              const wp = (e.plus / maxAbs) * 50;
              const wm = (e.minus / maxAbs) * 50;
              return (
                <Fragment key={e.ma}>
                  <tr onClick={() => toggle(e.ma)} className={cn("cursor-pointer hover:bg-blue-50", isOpen && "bg-blue-50/60")}>
                    <td className={TD}>
                      <ChevronRight className={cn("size-5 text-slate-500 transition-transform", isOpen && "rotate-90 text-blue-600")} />
                    </td>
                    <td className={TD}>
                      <Who ma={e.ma} ten={e.ten} />
                    </td>
                    <td className={cn(TD, "text-right")}>{e.ca}</td>
                    <td className={cn(TD, "text-right font-semibold", e.miss ? "text-amber-600" : "text-slate-400")} title={`Thiếu giờ vào ${e.missIn} · thiếu giờ ra ${e.missOut}`}>
                      {e.miss || "–"}
                    </td>
                    <td className={cn(TD, MONO, "text-right font-semibold text-emerald-700")}>{fmtMin(e.plus, true)}</td>
                    <td className={cn(TD, MONO, "text-right font-semibold text-rose-600")}>{fmtNeg(e.minus)}</td>
                    <td className={cn(TD, MONO, "text-right")}>
                      <span className={cn("rounded-md px-1.5 py-0.5 text-[13px] font-bold", clear < 0 ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700")}>{fmtMin(clear, true)}</span>
                    </td>
                    {(() => {
                      const r = ledgerRow(ledger, e.ma, clear);
                      if (!r) return <td colSpan={3} className={cn(TD, "text-center text-xs text-slate-400")}>Sổ OT tính từ 26/12/2026</td>;
                      return (
                        <>
                          <td className={cn(TD, MONO, "text-right", r.start === null ? "text-slate-300" : r.start < 0 ? "text-rose-600" : "text-slate-700")}>
                            {r.start === null ? "–" : fmtMin(r.start, true)}
                          </td>
                          <td className={cn(TD, MONO, "text-right", r.adj === null || !Math.round(r.adj) ? "text-slate-300" : "font-semibold text-amber-700")} title="Không sửa được">
                            {r.adj === null || !Math.round(r.adj) ? "–" : fmtMin(r.adj, true)}
                          </td>
                          <td className={cn(TD, MONO, "text-right")}>
                            <span className={cn("rounded-md px-1.5 py-0.5 text-[13px] font-bold", r.end < 0 ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800")}>{fmtMin(r.end, true)}</span>
                          </td>
                        </>
                      );
                    })()}
                    <td className={cn(TD, MONO, "text-right font-semibold", e.off ? "text-violet-700" : "text-slate-400")}>{e.off ? fmtMin(e.off, true) : "–"}</td>
                    <td className={TD}>
                      <div className="relative h-2.5 w-40 rounded-full bg-slate-200" title={`+OT ${fmtMin(e.plus)} / −OT ${fmtMin(e.minus)}`}>
                        <span className="absolute inset-y-0 rounded-full bg-rose-500" style={{ left: `${50 - wm}%`, width: `${wm}%` }} />
                        <span className="absolute inset-y-0 rounded-full bg-emerald-500" style={{ left: "50%", width: `${wp}%` }} />
                        <span className="absolute -inset-y-1 left-1/2 w-0.5 bg-slate-500" />
                      </div>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-blue-50/40">
                      <td colSpan={12} className="py-2 pl-12 pr-4">
                        <table className="min-w-[680px] overflow-hidden rounded-lg border border-slate-200 bg-white text-[13px]">
                          <thead className="bg-slate-50">
                            <tr>
                              {["Ngày", "Thứ", "Ca", "Giờ vào", "Giờ ra", "Số giờ", "+OT", "−OT", "Sửa tay", ""].map((h, i) => (
                                <th key={h} className={cn("px-3 py-1 text-left text-[13px] font-semibold text-slate-700", i >= 5 && "text-right")}>
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {e.shifts.map((s) => (
                              <tr
                                key={anchor(s).id}
                                title={[guessNote(s), editNote(s)].filter(Boolean).join("\n")}
                                onClick={() => onEdit(s)}
                                className={cn("cursor-pointer hover:bg-blue-50", s.missing && "bg-amber-50", dow(s.day) === "CN" && !s.missing && "bg-rose-50/50")}
                              >
                                <td className="px-3 py-1">{fmtDate(s.day)}</td>
                                <td className="px-3 py-1">{dow(s.day)}</td>
                                <td className="px-3 py-1 text-xs" title={planNote(s)}>
                                  {s.plan ? (
                                    <span className={cn(s.plan.auto ? "text-slate-400 italic" : "font-semibold text-slate-700")}>
                                      {s.plan.label}
                                      {s.plan.auto && s.plan.start && " (tự)"}
                                    </span>
                                  ) : (
                                    ""
                                  )}
                                </td>
                                <td className={cn("px-3 py-1", MONO)}>{s.in ? <span className={manualCls(s.in)}>{fmtTime(s.in.gioCham)}</span> : <Missing what="vào" />}</td>
                                <td className={cn("px-3 py-1", MONO)}>
                                  {s.out ? <span className={manualCls(s.out)}>{fmtTime(s.out.gioCham)}</span> : <Missing what="ra" />}
                                  <NextDay s={s} />
                                </td>
                                <td className={cn("px-3 py-1 text-right", MONO)}>{s.missing ? "" : fmtMin(s.mins)}</td>
                                <td className={cn("px-3 py-1 text-right font-semibold text-emerald-700", MONO)}>{s.ot && Math.round(s.ot.plus) ? fmtMin(s.ot.plus, true) : ""}</td>
                                <td className={cn("px-3 py-1 text-right font-semibold text-rose-600", MONO)}>{s.ot && Math.round(s.ot.minus) ? fmtNeg(s.ot.minus) : ""}</td>
                                <td className={cn("px-3 py-1 text-right font-semibold text-blue-700", MONO)}>{s.adjMin ? fmtMin(s.adjMin, true) : ""}</td>
                                <td className="px-2 py-1 text-slate-400">
                                  <Pencil className="size-3.5" />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          {emp.length > 0 && (
            <tfoot className="sticky bottom-0 border-t-2 border-blue-200 bg-blue-50 font-bold">
              <tr>
                <td className={TD} />
                <td className={TD}>Tổng cộng ({emp.length} nhân viên)</td>
                <td className={cn(TD, "text-right")}>{emp.reduce((a, e) => a + e.ca, 0)}</td>
                <td className={TD} />
                <td className={cn(TD, MONO, "text-right text-emerald-700")}>{fmtMin(tp, true)}</td>
                <td className={cn(TD, MONO, "text-right text-rose-600")}>{fmtNeg(tm)}</td>
                <td className={cn(TD, MONO, "text-right", tp - tm < 0 ? "text-rose-700" : "text-emerald-700")}>{fmtMin(tp - tm, true)}</td>
                <td className={TD} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Legend>
        <span>
          OT theo ca: vào sớm từ 30 phút / ra muộn = <b className="text-emerald-700">+OT</b>, vào trễ / ra sớm = <b className="text-rose-600">−OT</b>
        </span>
        <span>Ca thẳng 14:00–22:00 · Ca gãy xét 10:00 và 22:00 (bỏ giờ giữa)</span>
        <span>
          Ngày chưa xếp lịch: <i>(tự)</i> nhận ca theo giờ vào · không có ca nào: so giờ ra với mốc <b>{otAt}</b>
        </span>
        <span><b>Clear OT</b> = +OT − (−OT)</span>
        <span>
          <b>Tồn OT</b> chốt đến 25/12/2026 (cột <b className="text-amber-700">Chỉnh chênh lệch</b> bù cho khớp, không sửa được), từ 26/12 cộng dồn: tồn cuối kỳ = tồn đầu kỳ + Clear OT
        </span>
        <span>Làm ngày xếp <b>OFF / AL / PH</b> → cả ca là <b className="text-emerald-700">+OT</b></span>
        <span>
          Có lịch đi làm mà không chấm công → <b className="text-rose-600">−OT cả ca</b> (Thẳng / Gãy / HC = 8 tiếng, ca riêng = giờ ra − giờ vào)
        </span>
        <span>Ca thiếu giờ vào / ra không tính OT · Không làm tròn</span>
        <span>Bấm vào dòng để xem từng ca · bấm vào ca để bổ sung giờ / điều chỉnh OT</span>
        <span><b className="text-blue-700">Sửa tay</b> = điều chỉnh OT có lý do, đã cộng vào tổng</span>
      </Legend>
    </>
  );
}

// ===== Giờ vào / ra theo ca =====
export function DayView({ shifts, onEdit }: { shifts: Shift[]; onEdit: (s: Shift) => void }) {
  const perMa = new Map<number, number>();
  for (const s of shifts) perMa.set(s.ma, (perMa.get(s.ma) ?? 0) + 1);
  const sorted = [...shifts].sort((a, b) => a.ma - b.ma || anchor(a).gioCham.localeCompare(anchor(b).gioCham));

  return (
    <>
      <div className={SCROLL}>
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-20 bg-slate-100">
            <tr>
              {["Ngày", "Thứ", "Giờ vào", "Giờ ra", "Số giờ", "OT", "Các lần chấm", ""].map((h, i) => (
                <th key={h} className={cn(TH, (i === 4 || i === 5) && "text-right")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && <Empty colSpan={8} text="Không có ca nào" />}
            {sorted.map((s, i) => {
              const chips = [...(s.in ? [{ x: s.in, c: "in" }] : []), ...(s.out ? [{ x: s.out, c: "out" }] : []), ...s.extra.map((x) => ({ x, c: "dup" }))].sort((a, b) =>
                a.x.gioCham.localeCompare(b.x.gioCham),
              );
              return (
                <Fragment key={anchor(s).id}>
                  {sorted[i - 1]?.ma !== s.ma && (
                    <tr>
                      <td colSpan={8} className="sticky top-[33px] z-10 border-y border-blue-200 bg-blue-50 px-3 py-1">
                        <div className="flex items-center gap-3">
                          <Who ma={s.ma} ten={s.ten} />
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-blue-700 ring-1 ring-blue-200">{perMa.get(s.ma)} ca</span>
                        </div>
                      </td>
                    </tr>
                  )}
                  <tr title={[guessNote(s), editNote(s)].filter(Boolean).join("\n")} className={cn("border-b border-slate-200 hover:bg-slate-50", s.missing && "bg-amber-50 hover:bg-amber-100/70")}>
                    <td className={cn(TD, "font-medium")}>{fmtDate(s.day)}</td>
                    <td className={cn(TD, dow(s.day) === "CN" && "font-semibold text-rose-600")}>{dow(s.day)}</td>
                    <td className={cn(TD, MONO, "font-semibold text-emerald-700")}>
                      {s.in ? <span className={manualCls(s.in)}>{fmtTime(s.in.gioCham)}</span> : <Missing what="vào" />}
                      {isNightIn(s) && (
                        <span
                          className="ml-2 rounded-md bg-orange-500 px-2 py-0.5 font-sans text-[11px] font-bold text-white"
                          title="Giờ vào lúc 21h–6h: thường là giờ ra của ca trước bị thiếu giờ vào"
                        >
                          vào lúc đêm?
                        </span>
                      )}
                    </td>
                    <td className={cn(TD, MONO, "font-semibold text-rose-600")}>
                      {s.out ? <span className={manualCls(s.out)}>{fmtTime(s.out.gioCham)}</span> : <Missing what="ra" />}
                      <NextDay s={s} />
                    </td>
                    <td className={cn(TD, MONO, "text-right font-semibold")}>{s.missing ? "" : fmtMin(s.mins)}</td>
                    <td className={cn(TD, MONO, "text-right")}>
                      <OtValue s={s} />
                      {s.adjMin !== 0 && <span className="ml-1.5 text-blue-700" title={editNote(s)}>{fmtMin(s.adjMin, true)}✎</span>}
                    </td>
                    <td className="px-3 py-1">
                      {chips.map(({ x, c }) => (
                        <span
                          key={x.id}
                          title={x.manual ? `Sửa tay: ${x.manual.reason} (${x.manual.byName})` : `${fmtDate(x.gioCham)} · máy ghi: ${kName(x.kieuCham)}`}
                          className={cn(
                            "m-0.5 inline-block rounded px-1.5 font-mono text-[12px] font-semibold",
                            c === "in" && "bg-emerald-100 text-emerald-800",
                            c === "out" && "bg-rose-100 text-rose-700",
                            c === "dup" && "bg-slate-100 font-normal text-slate-400 line-through",
                            manualCls(x),
                          )}
                        >
                          {fmtTime(x.gioCham)}
                        </span>
                      ))}
                    </td>
                    <td className="px-2 py-1 text-right">
                      <button
                        type="button"
                        onClick={() => onEdit(s)}
                        className={cn(
                          "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-semibold",
                          s.missing ? "bg-amber-500 text-white hover:bg-amber-600" : "text-slate-500 hover:bg-slate-100 hover:text-blue-700",
                        )}
                      >
                        <Pencil className="size-3" /> {s.missing ? "Bổ sung" : "Sửa"}
                      </button>
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <Legend>
        <span>
          <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">giờ vào</span> <span className="rounded-md bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">giờ ra</span>{" "}
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-400 line-through">chấm trùng</span> (chấm lại trong vòng 30 phút)
        </span>
        <span><span className="rounded bg-violet-100 px-1.5 py-0.5 font-semibold text-violet-700">+1</span> giờ ra sang ngày hôm sau</span>
        <span><span className="rounded-md bg-amber-400 px-2 py-0.5 text-xs font-bold text-white">Thiếu giờ vào / ra</span> chỉ chấm 1 lần: gần giờ ra quen thuộc của người đó thì tính là giờ ra (rê chuột để xem)</span>
        <span><span className="rounded-md bg-orange-500 px-2 py-0.5 text-xs font-bold text-white">vào lúc đêm?</span> giờ vào 21h–6h, nên kiểm tra lại</span>
      </Legend>
    </>
  );
}

// ===== Log chấm công =====
export function LogView({ punches }: { punches: Punch[] }) {
  return (
    <>
      <div className={SCROLL}>
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-slate-100">
            <tr>
              {["ID", "Nhân viên", "Ngày", "Thứ", "Giờ chấm", "Máy ghi", "Nguồn", "Máy"].map((h) => (
                <th key={h} className={TH}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {punches.length === 0 && <Empty colSpan={8} text="Không có dữ liệu" />}
            {punches.map((x) => (
              <tr key={x.id} className="hover:bg-slate-50">
                <td className={cn(TD, "text-slate-400")}>{x.manual ? <span className="font-semibold text-blue-700" title={`${x.manual.reason} (${x.manual.byName})`}>sửa tay</span> : x.id}</td>
                <td className={TD}>
                  <Who ma={x.maChamCong} ten={x.tenNhanVien} />
                </td>
                <td className={TD}>{fmtDate(x.gioCham)}</td>
                <td className={cn(TD, dow(x.gioCham) === "CN" && "font-semibold text-rose-600")}>{dow(x.gioCham)}</td>
                <td className={cn(TD, MONO, "font-bold text-slate-900")}>{fmtTime(x.gioCham)}</td>
                <td className={TD}>
                  <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", x.kieuCham === "0" ? "bg-blue-50 text-blue-700" : "bg-violet-50 text-violet-700")}>
                    {kName(x.kieuCham)}
                  </span>
                </td>
                <td className={TD}>{x.nguonCham}</td>
                <td className={TD}>{x.tenMay}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Legend>
        <span>Cột "Máy ghi" là trạng thái máy chấm công tự ghi (Vào/Ra), thường không chính xác nên không dùng để ghép ca.</span>
      </Legend>
    </>
  );
}
