import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, CalendarCheck, ChevronLeft, ChevronRight, Clock, CloudDownload, RefreshCw, Search, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { fetchData } from "@/lib/fetch-util";
import { cn } from "@/lib/utils";
import { EditShiftDialog, isHm, TimeInput } from "./edit-dialog";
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
import { AGENT_URL_KEY, AgentUnreachableError, getAgentUrl, syncTimekeeping, type TimekeepingStatus } from "./sync";
import { DayView, LogView, MonthView, OtView } from "./views";
import { ScheduleView } from "./schedule-view";
import { LeaveView, type Holiday } from "./leave-view";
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
  const [startDay, setStartDay] = useState(26);
  const [month, setMonth] = useState("");
  const [range, setRange] = useState({ from: "", to: "" });
  const [otAt, setOtAt] = useState("22:00");
  const [otInput, setOtInput] = useState("22:00");
  const [maxH, setMaxH] = useState(16);
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [onlyWarn, setOnlyWarn] = useState(false);
  /** Lọc phòng ban: "" = tất cả */
  const [dept, setDept] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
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
  const [agentUrl, setAgentUrl] = useState(getAgentUrl);
  const [syncing, setSyncing] = useState(false);
  /** Ca đang sửa: nhớ theo nhân viên + ngày + lần chấm, để dữ liệu tải lại vẫn tìm lại được */
  const [editing, setEditing] = useState<{ ma: number; day: string; id: Punch["id"] } | null>(null);
  const settingsRef = useRef<HTMLDivElement>(null);

  const status = useQuery({
    queryKey: ["timekeeping-status"],
    queryFn: () => fetchData<TimekeepingStatus>("/timekeeping/status"),
  });

  const sd = Math.min(28, Math.max(1, startDay || 1));
  const goMonth = (m: string) => {
    setMonth(m);
    setRange(periodOf(m, sd));
  };

  // Mặc định: kỳ công chứa ngày có dữ liệu mới nhất
  useEffect(() => {
    if (month || status.isLoading) return;
    goMonth(monthOfDate(status.data?.maxDate || todayKey(), sd));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.isLoading]);

  useEffect(() => {
    if (!settingsOpen) return;
    const close = (e: MouseEvent) => !settingsRef.current?.contains(e.target as Node) && setSettingsOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [settingsOpen]);

  const { from, to } = range;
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
  const shifts = useMemo(() => (dept ? allShifts.filter((s) => deptOfMa(s.ma) === dept) : allShifts), [allShifts, dept, deptOfMa]);
  const deptCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of employees) m.set(deptOf(e), (m.get(deptOf(e)) ?? 0) + 1);
    return m;
  }, [employees]);
  // Lịch làm việc: mọi nhân viên (kể cả chưa có lần chấm), lọc theo phòng ban + ô tìm kiếm
  const scheduleEmployees = useMemo(() => {
    const k = fold(q.trim());
    return employees.filter(
      (e) => (!dept || deptOf(e) === dept) && (!k || fold(e.tenNhanVien).includes(k) || String(e.maChamCong).includes(k)),
    );
  }, [employees, dept, q]);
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
        scheduleEmployees.map((e) => ({ ma: e.maChamCong, ten: e.tenNhanVien })),
        days,
        shifts,
        (ma, d) => scheduledPlan(ma, d, overrides),
        todayKey(),
      ),
    [scheduleEmployees, days, shifts, overrides],
  );
  const emp = useMemo(() => summarize(shifts, adjusts, absences), [shifts, adjusts, absences]);
  // Tồn OT cộng dồn qua các kỳ (từ 26/12/2026); chỉ tính khi đang xem đúng 1 kỳ công
  const isPeriodView = Boolean(month) && periodOf(month, sd).from === from && periodOf(month, sd).to === to;
  const otCarry = useOtCarry({ month: isPeriodView ? month : "", startDay: sd, otAt, maxH: maxH || 16, employees, deptOfMa });
  const ledger = otCarry.ledger;
  const carryEnd = ledger ? emp.reduce((a, e) => a + (ledgerRow(ledger, e.ma, e.plus - e.minus)?.end ?? 0), 0) : null;
  // Bảng công tháng: hiện mọi nhân viên (kể cả kỳ chưa có lần chấm) để thấy lịch đã xếp
  const monthEmp = useMemo(() => {
    const have = new Set(emp.map((e) => e.ma));
    const blank: EmployeeSummary[] = scheduleEmployees
      .filter((e) => !have.has(e.maChamCong))
      .map((e) => blankSummary(e.maChamCong, e.tenNhanVien));
    return [...emp, ...blank].sort((a, b) => a.ma - b.ma);
  }, [emp, scheduleEmployees]);
  const totals = emp.reduce(
    (a, e) => ({ ca: a.ca + e.ca, miss: a.miss + e.miss, mins: a.mins + e.mins, plus: a.plus + e.plus, minus: a.minus + e.minus, off: a.off + e.off }),
    { ca: 0, miss: 0, mins: 0, plus: 0, minus: 0, off: 0 },
  );
  const clear = totals.plus - totals.minus;
  const logPunches = useMemo(
    () => punches.filter((p) => p.gioCham.slice(0, 10) >= from && p.gioCham.slice(0, 10) <= to && (!dept || deptOfMa(p.maChamCong) === dept)),
    [punches, from, to, dept, deptOfMa],
  );

  const period = month ? periodOf(month, sd) : null;
  const isPeriod = period && period.from === from && period.to === to;
  const periodName = isPeriod ? `Kỳ công tháng ${month.slice(5)}/${month.slice(0, 4)}` : "Khoảng ngày tùy chọn";
  const baseMonth = month || monthOfDate(status.data?.maxDate || todayKey(), sd);

  const info =
    view === "month"
      ? `${monthEmp.length} nhân viên`
      : view === "schedule" || view === "leave"
        ? `${scheduleEmployees.length} nhân viên`
      : view === "ot"
        ? `${emp.length} nhân viên`
        : view === "day"
          ? `${shifts.length} ca · ${totals.miss} ca thiếu chấm`
          : `${logPunches.length} lần chấm`;

  const handleSync = async () => {
    setSyncing(true);
    try {
      const r = await syncTimekeeping(agentUrl);
      toast.success(r.punchNew ? `Đã đồng bộ ${r.punchNew} lần chấm mới.` : "Không có lần chấm mới.");
      queryClient.invalidateQueries({ queryKey: ["timekeeping-status"] });
      queryClient.invalidateQueries({ queryKey: ["timekeeping-punches"] });
    } catch (error) {
      if (error instanceof AgentUnreachableError) {
        toast.error("Không đọc được dữ liệu máy chấm công", {
          description: `${error.sqlReason ? `${error.sqlReason} ` : ""}Chạy hệ thống (backend) trên máy có SQL Server của máy chấm công, hoặc bật chamcong-web (${agentUrl}).`,
          duration: 10000,
        });
      } else {
        toast.error(error instanceof Error ? `Đồng bộ lỗi: ${error.message}` : "Đồng bộ lỗi, vui lòng thử lại.");
      }
    }
    setSyncing(false);
  };

  const last = status.data?.lastSync;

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
          <div className="relative" ref={settingsRef}>
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-slate-900 px-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 2xl:px-4"
            >
              <Settings2 className="h-4 w-4" /> <span className="hidden 2xl:inline">Tùy chỉnh</span>
            </button>
            {settingsOpen && (
              <div className="absolute right-0 top-12 z-40 max-h-[75vh] w-[min(340px,calc(100vw-24px))] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
                <h4 className="mb-3 text-sm font-semibold text-slate-900">Tùy chỉnh</h4>
                <div className="grid grid-cols-2 gap-3 text-xs text-slate-500">
                  <label className="space-y-1">
                    Kỳ công (tháng)
                    <input type="month" value={month} onChange={(e) => e.target.value && goMonth(e.target.value)} className={FIELD} />
                  </label>
                  <label className="space-y-1">
                    Ngày bắt đầu kỳ
                    <input
                      type="number"
                      min={1}
                      max={28}
                      value={startDay}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setStartDay(v);
                        if (month && v >= 1 && v <= 28) setRange(periodOf(month, v));
                      }}
                      className={FIELD}
                    />
                  </label>
                  <label className="space-y-1">
                    Từ ngày
                    <input type="date" value={from} max={to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} className={FIELD} />
                  </label>
                  <label className="space-y-1">
                    Đến ngày
                    <input type="date" value={to} min={from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} className={FIELD} />
                  </label>
                  <label className="space-y-1">
                    Mốc OT (ngày không có ca)
                    <TimeInput
                      value={otInput}
                      onChange={(v) => {
                        setOtInput(v);
                        if (isHm(v)) setOtAt(v);
                      }}
                      className={cn(FIELD, "font-mono")}
                    />
                  </label>
                  <label className="space-y-1">
                    Ca dài tối đa (giờ)
                    <input type="number" min={4} max={24} value={maxH} onChange={(e) => setMaxH(Number(e.target.value))} className={FIELD} />
                  </label>
                  <label className="col-span-2 space-y-1">
                    Địa chỉ chamcong-web (chỉ cần khi backend không đọc được SQL)
                    <input
                      value={agentUrl}
                      onChange={(e) => {
                        setAgentUrl(e.target.value);
                        localStorage.setItem(AGENT_URL_KEY, e.target.value.trim());
                      }}
                      placeholder="http://localhost:3000"
                      className={FIELD}
                    />
                  </label>
                </div>
                {status.data?.minDate && status.data.maxDate && (
                  <button
                    type="button"
                    onClick={() => {
                      setRange({ from: status.data!.minDate!, to: status.data!.maxDate! });
                      setSettingsOpen(false);
                    }}
                    className="mt-3 h-9 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Toàn bộ dữ liệu ({fmtDate(status.data.minDate)} → {fmtDate(status.data.maxDate)})
                  </button>
                )}
                <p className="mt-3 text-xs leading-relaxed text-slate-500">
                  Kỳ công tháng M: từ ngày 26 tháng M-1 đến 25 tháng M. Ca ghép theo thời gian, được qua 0h nhưng phải ra trước 6h sáng hôm sau.
                  Chấm lại trong vòng 30 phút là chấm trùng: giờ vào lấy lần đầu, giờ ra lấy lần sau cùng. Ca chỉ chấm 1 lần: so với giờ vào / ra
                  quen thuộc của chính nhân viên đó để biết là quên chấm giờ vào hay giờ ra.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Phòng ban</span>
        {[["", "Tất cả", employees.length] as const, ...DEPT_ORDER.filter((d) => d !== NO_DEPT || deptCount.has(NO_DEPT)).map((d) => [d, d, deptCount.get(d) ?? 0] as const)].map(
          ([value, label, n]) => (
            <button
              key={value || "all"}
              type="button"
              onClick={() => setDept(value)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition",
                dept === value ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400",
              )}
            >
              {value && <span className={cn("size-2 rounded-full", DEPT_STYLE[value]?.dot)} />}
              {label}
              <span className={cn("tabular-nums", dept === value ? "text-white/70" : "text-slate-400")}>{n}</span>
            </button>
          ),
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
          </p>
        <div className="grid grid-cols-3 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:grid-cols-5 xl:grid-cols-9">
          <Stat label="Nhân viên" value={emp.length} />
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
            <p className="mt-1">Mở trang này trên máy I7 (đang chạy chamcong-web) rồi bấm "Đồng bộ máy chấm công".</p>
          </div>
        ) : view === "month" ? (
          <MonthView emp={monthEmp} from={from} to={to} onEdit={openEdit} deptOfMa={deptOfMa} overrides={overrides} empByMa={empByMa} holidays={holidays} ledger={ledger} />
        ) : view === "schedule" ? (
          <ScheduleView employees={scheduleEmployees} days={days} overrides={overrides} shifts={shifts} periodLabel={`${periodName}: ${fmtDate(from)} – ${fmtDate(to)}`} />
        ) : view === "leave" ? (
          <LeaveView month={baseMonth} startDay={sd} employees={scheduleEmployees} />
        ) : view === "ot" ? (
          <OtView emp={emp} otAt={otAt} onEdit={openEdit} ledger={ledger} />
        ) : view === "day" ? (
          <DayView shifts={onlyWarn ? shifts.filter((s) => s.missing) : shifts} onEdit={openEdit} />
        ) : (
          <LogView punches={logPunches} />
        )}
      </div>
      <EditShiftDialog shift={editShift} maxHours={maxH || 16} onClose={() => setEditing(null)} />
    </div>
  );
}
