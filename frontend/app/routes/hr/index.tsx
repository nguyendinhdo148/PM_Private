import { useCallback, useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import {
  AlarmClockOff,
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  CalendarX2,
  Clock,
  PartyPopper,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import { useAccess } from "@/hooks/use-access";
import { fetchData } from "@/lib/fetch-util";
import { cn } from "@/lib/utils";
import {
  addDays,
  anchor,
  buildShifts,
  dow,
  findAbsences,
  fmtDate,
  fmtMin,
  hm,
  monthOfDate,
  periodOf,
  summarize,
  todayKey,
  type OtAdjust,
  type Punch,
} from "./timekeeping/shifts";
import {
  DEPT_ORDER,
  DEPT_STYLE,
  deptOf,
  planForOt,
  scheduledPlan,
  shiftRange,
  STATUS,
  type ScheduleDay,
  type TimeEmployeeInfo,
} from "./timekeeping/schedule";
import { ledgerRow, useOtCarry } from "./timekeeping/ot-carry";
import type { Holiday } from "./timekeeping/leave-view";

const START_DAY = 26;
const OT_AT = "22:00";
const MAX_H = 16;

interface LeaveRow {
  maChamCong: number;
  al: { end: number } | null;
  ph: { end: number } | null;
}

const NO_EMP: TimeEmployeeInfo[] = [];
const NO_PUNCH: Punch[] = [];
const NO_ADJ: OtAdjust[] = [];
const NO_SCHED: ScheduleDay[] = [];
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ""));
const nowHm = () => new Date().toTimeString().slice(0, 5);

function Card({ title, icon, action, children, className }: { title: string; icon?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm", className)}>
      <header className="mb-3 flex items-center gap-2">
        {icon && <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600">{icon}</span>}
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-bold text-slate-900">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function Kpi({ label, value, sub, tone, icon }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string; icon: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600", tone && "bg-white ring-1 ring-slate-200")}>{icon}</span>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-slate-500">{label}</p>
        <p className={cn("truncate text-2xl font-bold leading-tight tabular-nums text-slate-900", tone)}>{value}</p>
        {sub && <p className="mt-0.5 truncate text-xs text-slate-500">{sub}</p>}
      </div>
    </div>
  );
}

const Person = ({ ten, ma, right, dept }: { ten: string; ma: number; right?: ReactNode; dept?: string }) => (
  <li className="flex items-center gap-2 py-1.5 text-sm">
    <span className={cn("size-2 shrink-0 rounded-full", DEPT_STYLE[dept ?? ""]?.dot ?? "bg-slate-300")} />
    <span className="min-w-0 flex-1 truncate font-medium text-slate-800" title={`${ten} · Mã ${ma}`}>
      {ten}
    </span>
    {right}
  </li>
);

const Empty = ({ children }: { children: ReactNode }) => <p className="py-4 text-center text-sm text-slate-400">{children}</p>;

const HRPage = () => {
  const canTime = useAccess().canOpen("/hr/attendance");
  const today = todayKey();
  const month = monthOfDate(today, START_DAY);
  const { from, to } = periodOf(month, START_DAY);

  const employeesQ = useQuery({ queryKey: ["timekeeping-employees"], queryFn: () => fetchData<TimeEmployeeInfo[]>("/timekeeping/employees") });
  const punchesQ = useQuery({
    queryKey: ["timekeeping-punches", from, to, ""],
    queryFn: () => fetchData<Punch[]>(`/timekeeping/punches?${new URLSearchParams({ from: addDays(from, -1), to: addDays(to, 1), q: "" })}`),
  });
  const adjustQ = useQuery({
    queryKey: ["timekeeping-adjust", from, to],
    queryFn: () => fetchData<OtAdjust[]>(`/timekeeping/adjustments?${new URLSearchParams({ from, to })}`),
  });
  const scheduleQ = useQuery({
    queryKey: ["timekeeping-schedule", from, to],
    queryFn: () => fetchData<ScheduleDay[]>(`/timekeeping/schedule?${new URLSearchParams({ from, to })}`),
  });
  const weekEnd = addDays(today, 6);
  const weekQ = useQuery({
    queryKey: ["timekeeping-schedule", today, weekEnd],
    queryFn: () => fetchData<ScheduleDay[]>(`/timekeeping/schedule?${new URLSearchParams({ from: today, to: weekEnd })}`),
  });
  const holidaysQ = useQuery({ queryKey: ["timekeeping-holidays"], queryFn: () => fetchData<Holiday[]>("/timekeeping/holidays") });
  const leaveQ = useQuery({
    queryKey: ["timekeeping-leave", month, START_DAY],
    queryFn: () => fetchData<{ rows: LeaveRow[] }>(`/timekeeping/leave?${new URLSearchParams({ month, startDay: String(START_DAY) })}`),
  });

  const allEmployees = employeesQ.data ?? NO_EMP;
  // Người tạm nghỉ dài hạn không tính vào lịch / vắng / chưa xếp lịch
  const employees = useMemo(() => allEmployees.filter((e) => !e.onLeave), [allEmployees]);
  const awayList = allEmployees.filter((e) => e.onLeave);
  const empByMa = useMemo(() => new Map(allEmployees.map((e) => [e.maChamCong, e])), [allEmployees]);
  const deptOfMa = useCallback((ma: number) => deptOf(empByMa.get(ma)), [empByMa]);
  const overrides = useMemo(() => new Map((scheduleQ.data ?? NO_SCHED).map((d) => [`${d.maChamCong}:${d.date}`, d])), [scheduleQ.data]);
  const weekOverrides = useMemo(() => new Map((weekQ.data ?? NO_SCHED).map((d) => [`${d.maChamCong}:${d.date}`, d])), [weekQ.data]);
  const adjusts = adjustQ.data ?? NO_ADJ;

  const shifts = useMemo(
    () => buildShifts(punchesQ.data ?? NO_PUNCH, from, to, MAX_H, OT_AT, adjusts, (ma, d, inHm) => planForOt(ma, d, overrides, deptOfMa(ma), inHm)),
    [punchesQ.data, from, to, adjusts, overrides, deptOfMa],
  );
  const days = useMemo(() => {
    const out: string[] = [];
    for (let d = from; d <= to && out.length < 62; d = addDays(d, 1)) out.push(d);
    return out;
  }, [from, to]);
  const absences = useMemo(
    () =>
      findAbsences(
        employees.map((e) => ({ ma: e.maChamCong, ten: e.tenNhanVien })),
        days,
        shifts,
        (ma, d) => scheduledPlan(ma, d, overrides),
        today,
      ),
    [employees, days, shifts, overrides, today],
  );
  const emp = useMemo(() => summarize(shifts, adjusts, absences), [shifts, adjusts, absences]);
  const { ledger, loading: carryLoading } = useOtCarry({ month, startDay: START_DAY, otAt: OT_AT, maxH: MAX_H, employees, deptOfMa });

  const nameOf = (ma: number) => empByMa.get(ma)?.tenNhanVien ?? emp.find((e) => e.ma === ma)?.ten ?? `Mã ${ma}`;

  // ===== Hôm nay =====
  const now = nowHm();
  const todayShifts = shifts.filter((s) => s.day === today);
  const working = todayShifts.filter((s) => s.in && !s.out);
  const done = todayShifts.filter((s) => s.in && s.out);
  const workedToday = new Set(todayShifts.map((s) => s.ma));
  const notIn = employees
    .map((e) => ({ e, plan: scheduledPlan(e.maChamCong, today, overrides) }))
    .filter(({ e, plan }) => plan?.status === "WORK" && !workedToday.has(e.maChamCong))
    .map(({ e, plan }) => ({ e, r: shiftRange(plan!.shiftTime) }))
    .filter(({ r }) => !r || r.start <= now);
  const offToday = employees
    .map((e) => ({ e, plan: scheduledPlan(e.maChamCong, today, overrides) }))
    .filter(({ plan }) => plan && plan.status !== "WORK");

  // ===== Kỳ này =====
  const totals = emp.reduce((a, e) => ({ mins: a.mins + e.mins, plus: a.plus + e.plus, minus: a.minus + e.minus, miss: a.miss + e.miss }), {
    mins: 0,
    plus: 0,
    minus: 0,
    miss: 0,
  });
  const clear = totals.plus - totals.minus;
  // Tồn OT của mọi nhân viên (kỳ mới chưa có lần chấm thì tồn = chuyển sang từ kỳ trước)
  const empSum = new Map(emp.map((e) => [e.ma, e]));
  const balances = allEmployees
    .map((x) => {
      const e = empSum.get(x.maChamCong);
      return { ma: x.maChamCong, ten: x.tenNhanVien, end: ledgerRow(ledger, x.maChamCong, e ? e.plus - e.minus : 0)?.end ?? null };
    })
    .filter((b): b is { ma: number; ten: string; end: number } => b.end !== null);
  const carryEnd = ledger ? balances.reduce((a, b) => a + b.end, 0) : null;
  const topPlus = [...balances].sort((a, b) => b.end - a.end).filter((b) => b.end > 0).slice(0, 5);
  const topMinus = [...balances].sort((a, b) => a.end - b.end).filter((b) => b.end < 0).slice(0, 5);

  const byDept = DEPT_ORDER.map((d) => {
    const list = emp.filter((e) => deptOfMa(e.ma) === d);
    return {
      dept: d,
      people: employees.filter((e) => deptOf(e) === d).length,
      mins: list.reduce((a, e) => a + e.mins, 0),
      plus: list.reduce((a, e) => a + e.plus, 0),
      minus: list.reduce((a, e) => a + e.minus, 0),
    };
  }).filter((d) => d.people > 0);
  const maxAbs = Math.max(1, ...byDept.map((d) => Math.max(d.plus, d.minus)));

  // ===== Việc cần xử lý =====
  const missing = shifts.filter((s) => s.missing && s.day < today).sort((a, b) => (a.day < b.day ? 1 : -1));
  const pastAbsences = [...absences].sort((a, b) => (a.day < b.day ? 1 : -1));
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const unscheduled = employees.length * 7 - employees.reduce((a, e) => a + weekDays.filter((d) => weekOverrides.has(`${e.maChamCong}:${d}`)).length, 0);
  const unschedByDay = weekDays.map((d) => ({ d, n: employees.filter((e) => !weekOverrides.has(`${e.maChamCong}:${d}`)).length }));

  // ===== Phép =====
  const leaveRows = leaveQ.data?.rows ?? [];
  const alTop = [...leaveRows].filter((r) => r.al).sort((a, b) => b.al!.end - a.al!.end).slice(0, 5);
  const phTop = [...leaveRows].filter((r) => r.ph && r.ph.end !== 0).sort((a, b) => b.ph!.end - a.ph!.end).slice(0, 5);
  const negLeave = leaveRows.filter((r) => (r.al?.end ?? 0) < 0 || (r.ph?.end ?? 0) < 0).length;
  const upcoming = (holidaysQ.data ?? []).filter((h) => h.date >= today).slice(0, 4);

  const loading = employeesQ.isLoading || punchesQ.isLoading;
  const link = (label = "Mở bảng chấm công") => canTime && (
    <Link to="/hr/attendance" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">
      {label} <ArrowRight className="size-3.5" />
    </Link>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Tổng quan nhân sự</h1>
          <p className="text-sm text-slate-500">
            Hôm nay {dow(today)} {fmtDate(today)} · Kỳ công tháng {month.slice(5)}/{month.slice(0, 4)} ({fmtDate(from)} – {fmtDate(to)})
          </p>
        </div>
        {canTime && (
        <Link
          to="/hr/attendance"
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
        >
          <CalendarCheck className="size-4" /> Quản lý chấm công
        </Link>
        )}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-500">Đang tải số liệu…</div>
      ) : (
        <>
          {/* ===== KPI ===== */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi
              label="Nhân viên"
              value={employees.length}
              icon={<Users className="size-5" />}
              sub={`${byDept.map((d) => `${d.dept} ${d.people}`).join(" · ")}${awayList.length ? ` · ${awayList.length} tạm nghỉ` : ""}`}
            />
            <Kpi label="Đang làm" value={working.length} icon={<UserCheck className="size-5" />} tone="text-emerald-700" sub={`${done.length} người đã xong ca hôm nay`} />
            <Kpi
              label="Có lịch, chưa chấm"
              value={notIn.length}
              icon={<AlarmClockOff className="size-5" />}
              tone={notIn.length ? "text-rose-600" : undefined}
              sub="đã quá giờ vào ca"
            />
            <Kpi
              label="Ca thiếu vào / ra"
              value={missing.length}
              icon={<Clock className="size-5" />}
              tone={missing.length ? "text-amber-600" : undefined}
              sub="trong kỳ, cần bổ sung"
            />
            <Kpi
              label="Clear OT kỳ này"
              value={fmtMin(clear, true)}
              icon={clear < 0 ? <TrendingDown className="size-5" /> : <TrendingUp className="size-5" />}
              tone={clear < 0 ? "text-rose-600" : "text-emerald-700"}
              sub={`+${fmtMin(totals.plus)} / −${fmtMin(totals.minus)} · ${fmtMin(totals.mins)} giờ làm`}
            />
            <Kpi
              label="Tồn OT cuối kỳ"
              value={carryEnd === null ? "–" : fmtMin(carryEnd, true)}
              icon={<CalendarClock className="size-5" />}
              tone={carryEnd !== null && carryEnd < 0 ? "text-rose-600" : "text-emerald-700"}
              sub={carryLoading ? "đang tính…" : "cộng dồn từ 26/12/2026"}
            />
          </div>

          {/* ===== Hôm nay ===== */}
          <Card title={`Hôm nay · ${dow(today)} ${fmtDate(today)}`} icon={<UserCheck className="size-4" />} action={link()}>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="min-w-0">
                <p className="mb-1 text-xs font-bold uppercase tracking-wide text-emerald-700">Đang làm · {working.length}</p>
                {working.length ? (
                  <ul className="divide-y divide-slate-100">
                    {working
                      .sort((a, b) => (anchor(a).gioCham < anchor(b).gioCham ? -1 : 1))
                      .map((s) => (
                        <Person key={s.ma} ma={s.ma} ten={nameOf(s.ma)} dept={deptOfMa(s.ma)} right={<span className="font-mono text-xs text-emerald-700">vào {hm(s.in!.gioCham)}</span>} />
                      ))}
                  </ul>
                ) : (
                  <Empty>Chưa ai chấm vào</Empty>
                )}
                {done.length > 0 && <p className="mt-1 text-xs text-slate-400">{done.length} người đã xong ca</p>}
              </div>
              <div className="min-w-0">
                <p className="mb-1 text-xs font-bold uppercase tracking-wide text-rose-600">Có lịch, chưa chấm · {notIn.length}</p>
                {notIn.length ? (
                  <ul className="divide-y divide-slate-100">
                    {notIn.map(({ e, r }) => (
                      <Person
                        key={e.maChamCong}
                        ma={e.maChamCong}
                        ten={e.tenNhanVien}
                        dept={deptOf(e)}
                        right={<span className="font-mono text-xs text-rose-600">{r ? `ca ${r.start}` : "có lịch"}</span>}
                      />
                    ))}
                  </ul>
                ) : (
                  <Empty>Không có ai</Empty>
                )}
              </div>
              <div className="min-w-0">
                <p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-600">Nghỉ hôm nay · {offToday.length}</p>
                {offToday.length ? (
                  <ul className="divide-y divide-slate-100">
                    {offToday.map(({ e, plan }) => (
                      <Person
                        key={e.maChamCong}
                        ma={e.maChamCong}
                        ten={e.tenNhanVien}
                        dept={deptOf(e)}
                        right={<span className={cn("rounded px-1.5 text-[11px] font-bold", STATUS[plan!.status].cls)}>{STATUS[plan!.status].short}</span>}
                      />
                    ))}
                  </ul>
                ) : (
                  <Empty>Chưa xếp ai nghỉ</Empty>
                )}
              </div>
            </div>
          </Card>

          <div className="grid gap-4 xl:grid-cols-2">
            {/* ===== Phòng ban ===== */}
            <Card title="OT theo phòng ban (kỳ này)" icon={<Users className="size-4" />}>
              <div className="space-y-3">
                {byDept.map((d) => {
                  const c = d.plus - d.minus;
                  return (
                    <div key={d.dept}>
                      <div className="mb-1 flex items-center gap-2 text-sm">
                        <span className={cn("size-2.5 rounded-full", DEPT_STYLE[d.dept]?.dot)} />
                        <b className="text-slate-800">{d.dept}</b>
                        <span className="text-xs text-slate-500">
                          {d.people} người · {fmtMin(d.mins)} giờ
                        </span>
                        <span className={cn("ml-auto font-mono text-sm font-bold", c < 0 ? "text-rose-600" : "text-emerald-700")}>{fmtMin(c, true)}</span>
                      </div>
                      <div className="relative h-2.5 rounded-full bg-slate-100" title={`+OT ${fmtMin(d.plus)} / −OT ${fmtMin(d.minus)}`}>
                        <span className="absolute inset-y-0 rounded-full bg-rose-400" style={{ left: `${50 - (d.minus / maxAbs) * 50}%`, width: `${(d.minus / maxAbs) * 50}%` }} />
                        <span className="absolute inset-y-0 rounded-full bg-emerald-500" style={{ left: "50%", width: `${(d.plus / maxAbs) * 50}%` }} />
                        <span className="absolute -inset-y-0.5 left-1/2 w-0.5 bg-slate-400" />
                      </div>
                      <div className="mt-0.5 flex justify-between font-mono text-[11px]">
                        <span className="text-rose-600">−{fmtMin(d.minus)}</span>
                        <span className="text-emerald-700">+{fmtMin(d.plus)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* ===== Tồn OT ===== */}
            <Card title="Tồn OT cuối kỳ" icon={<CalendarClock className="size-4" />} action={link("Xem OT")}>
              {!ledger ? (
                <Empty>Sổ OT tính từ kỳ 26/12/2026</Empty>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="mb-1 text-xs font-bold uppercase tracking-wide text-emerald-700">Tồn nhiều nhất</p>
                    {topPlus.length ? (
                      <ul className="divide-y divide-slate-100">
                        {topPlus.map((b) => (
                          <Person key={b.ma} ma={b.ma} ten={b.ten} dept={deptOfMa(b.ma)} right={<b className="font-mono text-sm text-emerald-700">{fmtMin(b.end, true)}</b>} />
                        ))}
                      </ul>
                    ) : (
                      <Empty>Không có</Empty>
                    )}
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-bold uppercase tracking-wide text-rose-600">Đang nợ giờ</p>
                    {topMinus.length ? (
                      <ul className="divide-y divide-slate-100">
                        {topMinus.map((b) => (
                          <Person key={b.ma} ma={b.ma} ten={b.ten} dept={deptOfMa(b.ma)} right={<b className="font-mono text-sm text-rose-600">{fmtMin(b.end, true)}</b>} />
                        ))}
                      </ul>
                    ) : (
                      <Empty>Không ai nợ giờ</Empty>
                    )}
                  </div>
                </div>
              )}
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            {/* ===== Cần xử lý ===== */}
            <Card title="Cần xử lý" icon={<AlarmClockOff className="size-4" />} action={link("Xử lý")} className="xl:col-span-2">
              <div className="grid gap-4 md:grid-cols-3">
                <div className="min-w-0">
                  <p className="mb-1 text-xs font-bold uppercase tracking-wide text-amber-700">Ca thiếu giờ · {missing.length}</p>
                  {missing.length ? (
                    <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto pr-1">
                      {missing.map((s) => (
                        <Person
                          key={`${s.ma}-${anchor(s).id}`}
                          ma={s.ma}
                          ten={nameOf(s.ma)}
                          dept={deptOfMa(s.ma)}
                          right={
                            <span className="whitespace-nowrap text-xs text-amber-700">
                              {fmtDate(s.day).slice(0, 5)} · thiếu {s.missing === "in" ? "vào" : "ra"}
                            </span>
                          }
                        />
                      ))}
                    </ul>
                  ) : (
                    <Empty>Đủ hết</Empty>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="mb-1 text-xs font-bold uppercase tracking-wide text-rose-600">Có lịch mà vắng · {pastAbsences.length}</p>
                  {pastAbsences.length ? (
                    <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto pr-1">
                      {pastAbsences.map((a) => (
                        <Person
                          key={`${a.ma}-${a.day}`}
                          ma={a.ma}
                          ten={a.ten}
                          dept={deptOfMa(a.ma)}
                          right={<span className="whitespace-nowrap font-mono text-xs text-rose-600">{fmtDate(a.day).slice(0, 5)} −{fmtMin(a.minutes)}</span>}
                        />
                      ))}
                    </ul>
                  ) : (
                    <Empty>Không có</Empty>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-600">Chưa xếp lịch 7 ngày tới · {unscheduled}</p>
                  <ul className="divide-y divide-slate-100">
                    {unschedByDay.map(({ d, n }) => (
                      <li key={d} className="flex items-center gap-2 py-1.5 text-sm">
                        <span className={cn("w-9 font-semibold", dow(d) === "CN" ? "text-rose-600" : "text-slate-700")}>{dow(d)}</span>
                        <span className="text-slate-500">{fmtDate(d).slice(0, 5)}</span>
                        <span className="ml-auto h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                          <span className="block h-full rounded-full bg-amber-400" style={{ width: `${employees.length ? (n / employees.length) * 100 : 0}%` }} />
                        </span>
                        <span className={cn("w-14 text-right text-xs font-semibold", n ? "text-amber-700" : "text-emerald-700")}>{n ? `${n} người` : "đủ"}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>

            {/* ===== Phép & lễ ===== */}
            <Card title="Phép & ngày lễ" icon={<PartyPopper className="size-4" />} action={link("Sổ phép")}>
              <div className="space-y-4">
                <div>
                  <p className="mb-1 text-xs font-bold uppercase tracking-wide text-violet-700">Ngày lễ sắp tới</p>
                  {upcoming.length ? (
                    <ul className="divide-y divide-slate-100">
                      {upcoming.map((h) => (
                        <li key={h.date} className="flex items-center gap-2 py-1.5 text-sm">
                          <b className="text-violet-700">{fmtDate(h.date)}</b>
                          <span className="min-w-0 flex-1 truncate text-slate-700">{h.name || "Ngày lễ"}</span>
                          <span className="rounded bg-violet-600 px-1.5 text-xs font-bold text-white">×{num(h.multiplier)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Empty>Chưa đặt ngày lễ nào</Empty>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <p className="mb-1 text-xs font-bold uppercase tracking-wide text-blue-700">Phép năm còn</p>
                    <ul className="divide-y divide-slate-100">
                      {alTop.map((r) => (
                        <Person key={r.maChamCong} ma={r.maChamCong} ten={nameOf(r.maChamCong)} dept={deptOfMa(r.maChamCong)} right={<b className="font-mono text-xs text-blue-700">{num(r.al!.end)}</b>} />
                      ))}
                    </ul>
                  </div>
                  <div className="min-w-0">
                    <p className="mb-1 text-xs font-bold uppercase tracking-wide text-violet-700">Phép lễ còn</p>
                    {phTop.length ? (
                      <ul className="divide-y divide-slate-100">
                        {phTop.map((r) => (
                          <Person key={r.maChamCong} ma={r.maChamCong} ten={nameOf(r.maChamCong)} dept={deptOfMa(r.maChamCong)} right={<b className="font-mono text-xs text-violet-700">{num(r.ph!.end)}</b>} />
                        ))}
                      </ul>
                    ) : (
                      <Empty>Chưa có</Empty>
                    )}
                  </div>
                </div>
                {negLeave > 0 && (
                  <p className="flex items-center gap-1.5 rounded-lg bg-rose-50 px-2 py-1.5 text-xs font-medium text-rose-700">
                    <CalendarX2 className="size-3.5" /> {negLeave} người đang âm phép
                  </p>
                )}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
};

export default HRPage;
