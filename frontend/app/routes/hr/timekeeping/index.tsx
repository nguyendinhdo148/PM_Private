import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, CalendarCheck, ChevronLeft, ChevronRight, Clock, CloudDownload, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { fetchData } from "@/lib/fetch-util";
import { cn } from "@/lib/utils";
import { EditShiftDialog } from "./edit-dialog";
import {
  addDays,
  anchor,
  blankSummary,
  buildShifts,
  findAbsences,
  fmtDate,
  fmtMin,
  fmtNeg,
  monthOfDate,
  periodOf,
  shiftMonth,
  summarize,
  todayKey,
  type EmployeeSummary,
  type OtAdjust,
  type Punch,
  type Shift,
} from "./shifts";
import { isAutoSyncAlive, syncTimekeeping, type TimekeepingStatus } from "./sync";
import { DayView, LogView, MonthView, OtView } from "./views";
import { ScheduleView } from "./schedule-view";
import { LeaveView, type Holiday } from "./leave-view";
import { AwayContext } from "./away-hint";
import { ledgerRow, useOtCarry } from "./ot-carry";
import { DEPT_ORDER, DEPT_STYLE, deptOf, NO_DEPT, planForOt, scheduledPlan, type ScheduleDay, type TimeEmployeeInfo } from "./schedule";

type View = "month" | "schedule" | "leave" | "ot" | "day" | "log";
const VIEWS: [View, string][] = [
  ["month", "Bảng công tháng"],
  ["schedule", "Lịch làm việc"],
  ["leave", "Phép năm / Phép lễ"],
  ["ot", "OT / Clear OT"],
  ["day", "Giờ vào / ra theo ca"],
  ["log", "Log chấm công"],
];

const FIELD =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100";

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className="min-w-0 border-b border-r border-slate-100 px-3 py-2 sm:px-4">
      <p className="truncate text-[11px] font-medium text-slate-500 sm:text-xs">{label}</p>
      <p className={cn("truncate text-base font-bold leading-tight tabular-nums text-slate-900 sm:text-lg", tone)}>{value}</p>
    </div>
  );
}

const NO_ADJUST: OtAdjust[] = [];
const NO_PUNCH: Punch[] = [];
const NO_EMP: TimeEmployeeInfo[] = [];
const NO_SCHEDULE: ScheduleDay[] = [];
const fold = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

const timeAgo = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });

export default function TimekeepingPage() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>("month");
  // Cố định (đã bỏ phần Tùy chỉnh): kỳ bắt đầu ngày 26, mốc OT 22:00, ca dài tối đa 16 giờ
  const startDay = 26;
  // Luôn mở ở kỳ công hiện tại (kỳ chứa ngày hôm nay)
  const [month, setMonth] = useState(() => monthOfDate(todayKey(), 26));
  const [range, setRange] = useState(() => periodOf(monthOfDate(todayKey(), 26), 26));
  const otAt = "22:00";
  const maxH = 16;
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [onlyWarn, setOnlyWarn] = useState(false);
  /** Lọc phòng ban, chọn được nhiều phòng; rỗng = tất cả */
  const [pickedDepts, setPickedDepts] = useState<string[]>([]);
  const [showAway, setShowAway] = useState(false);
  // Số liệu tổng mặc định hiện; bấm "Số liệu" để ẩn / hiện (nhớ lựa chọn)
  const [showTop, setShowTop] = useState(true);
  useEffect(() => {
    setShowTop(localStorage.getItem("tk-show-top") !== "false");
  }, []);
  const toggleTop = () =>
    setShowTop((v) => {
      localStorage.setItem("tk-show-top", String(!v));
      return !v;
    });
  const [syncing, setSyncing] = useState(false);
  /** Ca đang sửa: nhớ theo nhân viên + ngày + lần chấm, để dữ liệu tải lại vẫn tìm lại được */
  const [editing, setEditing] = useState<{ ma: number; day: string; id: Punch["id"] } | null>(null);

  const status = useQuery({
    queryKey: ["timekeeping-status"],
    queryFn: () => fetchData<TimekeepingStatus>("/timekeeping/status"),
    refetchInterval: 60_000,
  });

  const sd = Math.min(28, Math.max(1, startDay || 1));
  const goMonth = (m: string) => {
    setMonth(m);
    setRange(periodOf(m, sd));
  };

  const { from, to } = range;
  const currentMonth = monthOfDate(todayKey(), sd);
  const isCurrent = month === currentMonth && from === periodOf(currentMonth, sd).from && to === periodOf(currentMonth, sd).to;
  // Lấy rộng thêm 1 ngày mỗi đầu để ghép đúng ca qua 0h ở biên kỳ
  const punchesQuery = useQuery({
    queryKey: ["timekeeping-punches", from, to, q],
    enabled: Boolean(from && to),
    queryFn: () =>
      fetchData<Punch[]>(`/timekeeping/punches?${new URLSearchParams({ from: addDays(from, -1), to: addDays(to, 1), q })}`),
    placeholderData: (prev) => prev,
  });
  const punches = punchesQuery.data ?? NO_PUNCH;

  const adjustQuery = useQuery({
    queryKey: ["timekeeping-adjust", from, to],
    enabled: Boolean(from && to),
    queryFn: () => fetchData<OtAdjust[]>(`/timekeeping/adjustments?${new URLSearchParams({ from, to })}`),
    placeholderData: (prev) => prev,
  });
  const adjusts = adjustQuery.data ?? NO_ADJUST;

  const employeesQuery = useQuery({
    queryKey: ["timekeeping-employees"],
    queryFn: () => fetchData<TimeEmployeeInfo[]>("/timekeeping/employees"),
  });
  const employees = employeesQuery.data ?? NO_EMP;
  const empByMa = useMemo(() => new Map(employees.map((e) => [e.maChamCong, e])), [employees]);
  const deptOfMa = useCallback((ma: number) => deptOf(empByMa.get(ma)), [empByMa]);

  const scheduleQuery = useQuery({
    queryKey: ["timekeeping-schedule", from, to],
    enabled: Boolean(from && to),
    queryFn: () => fetchData<ScheduleDay[]>(`/timekeeping/schedule?${new URLSearchParams({ from, to })}`),
    placeholderData: (prev) => prev,
  });
  const holidaysQuery = useQuery({
    queryKey: ["timekeeping-holidays"],
    queryFn: () => fetchData<Holiday[]>("/timekeeping/holidays"),
  });
  const holidays = useMemo(() => new Map((holidaysQuery.data ?? []).map((h) => [h.date, h])), [holidaysQuery.data]);
  const overrides = useMemo(
    () => new Map((scheduleQuery.data ?? NO_SCHEDULE).map((d) => [`${d.maChamCong}:${d.date}`, d])),
    [scheduleQuery.data],
  );

  // OT theo lịch ca: ca đã xếp, chưa xếp thì tự nhận theo giờ vào
  const allShifts = useMemo(
    () =>
      from
        ? buildShifts(punches, from, to, maxH || 16, otAt, adjusts, (ma, day, inHm) => planForOt(ma, day, overrides, deptOfMa(ma), inHm))
        : [],
    [punches, from, to, maxH, otAt, adjusts, overrides, deptOfMa],
  );
  const deptCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of employees) m.set(deptOf(e), (m.get(deptOf(e)) ?? 0) + 1);
    return m;
  }, [employees]);
  const deptOptions = useMemo(() => DEPT_ORDER.filter((d) => d !== NO_DEPT || deptCount.has(NO_DEPT)) as string[], [deptCount]);
  // Bỏ phòng không còn hiện nút (vd. "Chưa phân phòng" khi đã phân hết) để không lọc ngầm
  const depts = useMemo(() => new Set(pickedDepts.filter((d) => deptOptions.includes(d))), [pickedDepts, deptOptions]);
  const inDepts = useCallback((d: string) => depts.size === 0 || depts.has(d), [depts]);
  const toggleDept = (d: string) => {
    const next = deptOptions.filter((x) => (x === d ? !depts.has(x) : depts.has(x)));
    // Chọn đủ mọi phòng = Tất cả
    setPickedDepts(next.length === deptOptions.length ? [] : next);
  };
  const shifts = useMemo(() => allShifts.filter((s) => inDepts(deptOfMa(s.ma))), [allShifts, inDepts, deptOfMa]);
  // Lịch làm việc: mọi nhân viên (kể cả chưa có lần chấm), lọc theo phòng ban + ô tìm kiếm
  const filteredEmployees = useMemo(() => {
    const k = fold(q.trim());
    return employees.filter(
      (e) => inDepts(deptOf(e)) && (!k || fold(e.tenNhanVien).includes(k) || String(e.maChamCong).includes(k)),
    );
  }, [employees, inDepts, q]);
  // Người tạm nghỉ dài hạn: ẩn khỏi lịch / bảng công (trừ khi bấm xem "Tạm nghỉ")
  const awayCount = useMemo(() => employees.filter((e) => e.onLeave).length, [employees]);
  const away = useMemo(() => {
    const byDept = new Map<string, number>();
    for (const e of filteredEmployees) if (e.onLeave) byDept.set(deptOf(e), (byDept.get(deptOf(e)) ?? 0) + 1);
    return { byDept, show: showAway, toggle: () => setShowAway((v) => !v) };
  }, [filteredEmployees, showAway]);
  const scheduleEmployees = useMemo(
    () => (showAway ? filteredEmployees : filteredEmployees.filter((e) => !e.onLeave)),
    [filteredEmployees, showAway],
  );
  const days = useMemo(() => {
    const out: string[] = [];
    for (let d = from; from && to && d <= to && out.length < 62; d = addDays(d, 1)) out.push(d);
    return out;
  }, [from, to]);
  const editShift = editing
    ? (shifts.find((s) => s.ma === editing.ma && anchor(s).id === editing.id) ?? shifts.find((s) => s.ma === editing.ma && s.day === editing.day) ?? null)
    : null;
  const openEdit = (s: Shift) => setEditing({ ma: s.ma, day: s.day, id: anchor(s).id });
  // Có lịch đi làm mà không có lần chấm nào → −OT cả ca (chỉ ngày đã qua)
  const absences = useMemo(
    () =>
      findAbsences(
        filteredEmployees.map((e) => ({ ma: e.maChamCong, ten: e.tenNhanVien })),
        days,
        shifts,
        // Từ ngày tạm nghỉ trở đi không tính vắng
        (ma, d) => {
          const since = empByMa.get(ma)?.onLeave?.since;
          return since && d >= since ? null : scheduledPlan(ma, d, overrides);
        },
        todayKey(),
      ),
    [filteredEmployees, days, shifts, overrides, empByMa],
  );
  const emp = useMemo(() => summarize(shifts, adjusts, absences), [shifts, adjusts, absences]);
  // Tồn OT cộng dồn qua các kỳ (từ 26/12/2026); chỉ tính khi đang xem đúng 1 kỳ công
  const isPeriodView = Boolean(month) && periodOf(month, sd).from === from && periodOf(month, sd).to === to;
  const otCarry = useOtCarry({ month: isPeriodView ? month : "", startDay: sd, otAt, maxH: maxH || 16, employees, deptOfMa });
  const ledger = otCarry.ledger;
  // Bảng công tháng: hiện mọi nhân viên (kể cả kỳ chưa có lần chấm) để thấy lịch đã xếp
  const monthEmp = useMemo(() => {
    const have = new Set(emp.map((e) => e.ma));
    const blank: EmployeeSummary[] = scheduleEmployees
      .filter((e) => !have.has(e.maChamCong))
      .map((e) => blankSummary(e.maChamCong, e.tenNhanVien));
    // Theo phòng ban, rồi thứ tự xếp tay (employees đã xếp sẵn)
    const rank = new Map(employees.map((e, i) => [e.maChamCong, DEPT_ORDER.indexOf(deptOf(e) as (typeof DEPT_ORDER)[number]) * 100000 + i]));
    const rankOf = (ma: number) => rank.get(ma) ?? Number.MAX_SAFE_INTEGER;
    return [...emp, ...blank].sort((a, b) => rankOf(a.ma) - rankOf(b.ma) || a.ma - b.ma);
  }, [emp, scheduleEmployees, employees]);
  // Tồn OT cuối kỳ: tính cho mọi nhân viên, kể cả kỳ mới chưa có lần chấm (tồn chuyển sang từ kỳ trước)
  const carryEnd = ledger ? monthEmp.reduce((a, e) => a + (ledgerRow(ledger, e.ma, e.plus - e.minus)?.end ?? 0), 0) : null;
  const totals = emp.reduce(
    (a, e) => ({ ca: a.ca + e.ca, miss: a.miss + e.miss, mins: a.mins + e.mins, plus: a.plus + e.plus, minus: a.minus + e.minus, off: a.off + e.off }),
    { ca: 0, miss: 0, mins: 0, plus: 0, minus: 0, off: 0 },
  );
  const clear = totals.plus - totals.minus;
  const logPunches = useMemo(
    () => punches.filter((p) => p.gioCham.slice(0, 10) >= from && p.gioCham.slice(0, 10) <= to && inDepts(deptOfMa(p.maChamCong))),
    [punches, from, to, inDepts, deptOfMa],
  );

  const period = month ? periodOf(month, sd) : null;
  const isPeriod = period && period.from === from && period.to === to;
  const periodName = isPeriod ? `Kỳ công tháng ${month.slice(5)}/${month.slice(0, 4)}` : "Khoảng ngày tùy chọn";
  const baseMonth = month || monthOfDate(todayKey(), sd);

  const info =
    view === "month"
      ? `${monthEmp.length} nhân viên`
      : view === "schedule" || view === "leave"
        ? `${scheduleEmployees.length} nhân viên`
      : view === "ot"
        ? `${monthEmp.length} nhân viên`
        : view === "day"
          ? `${shifts.length} ca · ${totals.miss} ca thiếu chấm`
          : `${logPunches.length} lần chấm`;

  const handleSync = async () => {
    setSyncing(true);
    try {
      const r = await syncTimekeeping();
      if (r.source === "sql") {
        toast.success(r.punchNew ? `Đã đồng bộ ${r.punchNew} lần chấm mới.` : "Không có lần chấm mới.");
      } else if (isAutoSyncAlive(r.status)) {
        toast.success("Dữ liệu đã mới nhất", { description: `Máy chấm công tự đồng bộ mỗi phút · kiểm tra lần cuối ${timeAgo(r.status.autoSync!.checkedAt)}` });
      } else {
        const auto = r.status.autoSync;
        toast.error("Máy có SQL Server chưa đồng bộ", {
          description: `${auto ? `Lần cuối ${timeAgo(auto.checkedAt)}${auto.error ? ` · ${auto.error}` : ""}. ` : ""}Kiểm tra máy đó có đang bật và có mạng không.`,
          duration: 10000,
        });
      }
      queryClient.invalidateQueries({ queryKey: ["timekeeping-status"] });
      queryClient.invalidateQueries({ queryKey: ["timekeeping-punches"] });
    } catch (error) {
      toast.error(error instanceof Error ? `Đồng bộ lỗi: ${error.message}` : "Đồng bộ lỗi, vui lòng thử lại.");
    }
    setSyncing(false);
  };

  const last = status.data?.lastSync;
  // Máy có SQL vừa đẩy lần chấm mới lên → tải lại bảng
  const lastAt = last?.at;
  useEffect(() => {
    if (lastAt) queryClient.invalidateQueries({ queryKey: ["timekeeping-punches"] });
  }, [lastAt, queryClient]);

  return (
    <div className="space-y-3">

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <div className="flex w-full overflow-x-auto rounded-lg bg-slate-100 p-1 [scrollbar-width:none] xl:w-auto">
          {VIEWS.map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-semibold transition sm:px-3 sm:text-sm",
                view === v ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-800",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex w-full items-center justify-between rounded-lg border border-blue-100 bg-blue-50 sm:w-auto sm:justify-start">
          <button
            type="button"
            onClick={() => goMonth(shiftMonth(baseMonth, -1))}
            aria-label="Kỳ trước"
            className="grid size-9 place-items-center rounded-md text-blue-700 hover:bg-white"
          >
            <ChevronLeft className="size-5" />
          </button>
          <div className="px-1 text-center leading-tight">
            <p className="text-sm font-bold text-blue-900">{periodName}</p>
            <p className="text-[11px] font-medium text-blue-700/80">{from && `${fmtDate(from)} → ${fmtDate(to)}`}</p>
          </div>
          <button
            type="button"
            onClick={() => goMonth(shiftMonth(baseMonth, 1))}
            aria-label="Kỳ sau"
            className="grid size-9 place-items-center rounded-md text-blue-700 hover:bg-white"
          >
            <ChevronRight className="size-5" />
          </button>
        </div>
        {!isCurrent && (
          <button
            type="button"
            onClick={() => goMonth(currentMonth)}
            className="h-9 rounded-lg border border-blue-200 bg-white px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50"
          >
            Về kỳ hiện tại
          </button>
        )}

        <form
          className="relative min-w-[160px] flex-1 lg:max-w-xs"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(qInput.trim());
          }}
        >
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Tìm mã / tên, Enter..." className={cn(FIELD, "h-9 pl-9")} />
        </form>

        {q && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              setQInput("");
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Xóa lọc
          </button>
        )}

        {view === "day" && (
          <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 text-sm font-medium text-amber-800">
            <input type="checkbox" checked={onlyWarn} onChange={(e) => setOnlyWarn(e.target.checked)} className="size-4 accent-amber-500" />
            Chỉ ca thiếu vào / ra
          </label>
        )}

        <span className="hidden items-center gap-1.5 px-1 text-[13px] font-medium text-slate-500 2xl:flex">
          <Clock className="size-4" /> {info}
        </span>
        <button
          type="button"
          onClick={() => toggleTop()}
          title={showTop ? "Ẩn số liệu tổng" : "Hiện số liệu tổng (giờ làm, OT, tồn…)"}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium shadow-sm transition",
            showTop ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
          )}
        >
          <BarChart3 className="h-4 w-4" />
          <span className="hidden 2xl:inline">Số liệu</span>
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              status.refetch();
              punchesQuery.refetch();
            }}
            disabled={punchesQuery.isFetching}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-medium text-slate-700 shadow-sm 2xl:px-4 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={cn("h-4 w-4", punchesQuery.isFetching && "animate-spin")} />
            <span className="hidden 2xl:inline">Làm mới</span>
          </button>
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            title={`Đồng bộ máy chấm công MITACO${last ? ` · lần cuối ${timeAgo(last.at)}${last.byName ? ` (${last.byName})` : ""}` : ""}`}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-sm 2xl:px-4 font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
          >
            {syncing ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CloudDownload className="h-4 w-4" />}
            {syncing ? "Đang đồng bộ..." : (
              <>
                <span className="hidden 2xl:inline">Đồng bộ</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Phòng ban</span>
        {[["", "Tất cả", employees.length] as const, ...deptOptions.map((d) => [d, d, deptCount.get(d) ?? 0] as const)].map(
          ([value, label, n]) => {
            const on = value ? depts.has(value) : depts.size === 0;
            return (
            <button
              key={value || "all"}
              type="button"
              aria-pressed={on}
              title={value ? "Bấm để chọn / bỏ chọn, chọn được nhiều phòng ban" : "Hiện tất cả phòng ban"}
              onClick={() => (value ? toggleDept(value) : setPickedDepts([]))}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition",
                on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400",
              )}
            >
              {value && <span className={cn("size-2 rounded-full", DEPT_STYLE[value]?.dot)} />}
              {label}
              <span className={cn("tabular-nums", on ? "text-white/70" : "text-slate-400")}>{n}</span>
            </button>
            );
          },
        )}
        {awayCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAway((v) => !v)}
            title={showAway ? "Ẩn người tạm nghỉ dài hạn" : "Hiện cả người tạm nghỉ dài hạn (để cho đi làm lại: bấm ⇄ cạnh tên)"}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-full border border-dashed px-3 text-xs font-semibold transition",
              showAway ? "border-slate-600 bg-slate-600 text-white" : "border-slate-300 bg-white text-slate-500 hover:border-slate-500",
            )}
          >
            Tạm nghỉ <span className={cn("tabular-nums", showAway ? "text-white/70" : "text-slate-400")}>{awayCount}</span>
          </button>
        )}
        {deptCount.has(NO_DEPT) && (
          <span className="ml-1 text-xs text-amber-700">· {deptCount.get(NO_DEPT)} người chưa phân phòng: bấm icon ⇄ cạnh tên để chọn</span>
        )}
      </div>

      {showTop && (
        <div className="space-y-1.5">
          <p className="text-xs text-slate-500 [overflow-wrap:anywhere]">
            Dữ liệu máy chấm công MITACO
            {last && ` · đồng bộ lần cuối ${timeAgo(last.at)}${last.byName ? ` (${last.byName})` : ""}`}
            {isAutoSyncAlive(status.data) && " · đang tự đồng bộ mỗi phút"}
          </p>
        <div className="grid grid-cols-3 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:grid-cols-5 xl:grid-cols-9">
          <Stat label="Nhân viên" value={monthEmp.length} />
          <Stat label="Ca đủ vào/ra" value={totals.ca} />
          <Stat label="Ca thiếu vào / ra" value={totals.miss} tone={totals.miss ? "text-amber-600" : undefined} />
          <Stat label="Tổng giờ làm" value={fmtMin(totals.mins)} />
          <Stat label="Tổng +OT" value={fmtMin(totals.plus, true)} tone="text-emerald-700" />
          <Stat label="Tổng −OT" value={fmtNeg(totals.minus)} tone="text-rose-600" />
          <Stat label="Clear OT" value={fmtMin(clear, true)} tone={clear < 0 ? "text-rose-600" : "text-emerald-700"} />
          <Stat
            label={otCarry.loading ? "Tồn OT cuối kỳ (đang tính…)" : "Tồn OT cuối kỳ"}
            value={carryEnd === null ? "–" : fmtMin(carryEnd, true)}
            tone={carryEnd !== null && carryEnd < 0 ? "text-rose-600" : "text-emerald-700"}
          />
          <Stat label="OT ngày OFF" value={totals.off ? fmtMin(totals.off, true) : "–"} tone="text-violet-700" />
        </div>
        </div>
      )}

      <AwayContext.Provider value={away}>
      <div className={cn("overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm", punchesQuery.isFetching && "opacity-60 transition-opacity")}>
        {!from || !to ? (
          <div className="py-16 text-center text-sm text-slate-500">Đang tải…</div>
        ) : punchesQuery.isError ? (
          <div className="py-16 text-center text-sm text-slate-500">
            <p className="mb-3">Không tải được dữ liệu chấm công.</p>
            <button type="button" onClick={() => punchesQuery.refetch()} className="h-9 rounded-lg border border-slate-200 px-4 text-sm font-medium hover:bg-slate-50">
              Thử lại
            </button>
          </div>
        ) : status.data && status.data.punches === 0 ? (
          <div className="px-6 py-16 text-center text-sm text-slate-500">
            <CloudDownload className="mx-auto mb-3 size-8 text-slate-300" />
            <p className="font-medium text-slate-700">Chưa có dữ liệu chấm công trên hệ thống.</p>
            <p className="mt-1">Bật máy có SQL Server của máy chấm công, dữ liệu sẽ tự lên sau khoảng 1 phút.</p>
          </div>
        ) : view === "month" ? (
          <MonthView emp={monthEmp} from={from} to={to} onEdit={openEdit} deptOfMa={deptOfMa} overrides={overrides} empByMa={empByMa} holidays={holidays} ledger={ledger} />
        ) : view === "schedule" ? (
          <ScheduleView employees={scheduleEmployees} days={days} overrides={overrides} periodLabel={`${periodName}: ${fmtDate(from)} – ${fmtDate(to)}`} />
        ) : view === "leave" ? (
          <LeaveView month={baseMonth} startDay={sd} employees={scheduleEmployees} />
        ) : view === "ot" ? (
          <OtView emp={monthEmp} otAt={otAt} onEdit={openEdit} ledger={ledger} />
        ) : view === "day" ? (
          <DayView shifts={onlyWarn ? shifts.filter((s) => s.missing) : shifts} onEdit={openEdit} />
        ) : (
          <LogView punches={logPunches} />
        )}
      </div>
      </AwayContext.Provider>
      <EditShiftDialog shift={editShift} maxHours={maxH || 16} onClose={() => setEditing(null)} />
    </div>
  );
}
