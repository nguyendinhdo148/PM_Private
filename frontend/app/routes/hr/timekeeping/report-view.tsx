import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { ChartEmpty, SoftBarChart, SoftMeter } from "@/components/ui/soft-charts";
import { cn } from "@/lib/utils";
import { dow, fmtDate, fmtMin, fmtNeg, todayKey, type EmployeeSummary } from "./shifts";
import { DEPT_ORDER, DEPT_STYLE, LEAVE_STATUSES, STATUS, type ScheduleDay } from "./schedule";
import { ledgerRow, type OtLedger } from "./ot-carry";
import { Who } from "./views";

// Báo cáo thống kê của kỳ đang xem. Mọi số lấy từ cùng dữ liệu với Bảng công tháng (đã lọc phòng ban / tìm kiếm).
//  - Ngày công: ngày có ít nhất 1 lần chấm (kể cả ca thiếu giờ); ngày xếp nghỉ ½ mà có đi làm tính 0,5.
//  - Đi trễ / về sớm: theo ca đã xếp hoặc tự nhận, từ 1 phút trở lên; không xét ngày nghỉ, nghỉ ½ ngày, ca thiếu chấm.
//  - Ngày nghỉ: theo lịch đã xếp của cả kỳ (giống tab Phép), nghỉ ½ ngày = 0,5.

interface Sums {
  /** Ngày công */
  days: number;
  /** Ca đủ vào/ra */
  ca: number;
  mins: number;
  late: number;
  lateMin: number;
  early: number;
  earlyMin: number;
  absent: number;
  miss: number;
  plus: number;
  minus: number;
  /** Trong +OT: phần làm ngày OFF / AL / PH */
  offOt: number;
  /** Số ngày nghỉ theo loại */
  OFF: number;
  P: number;
  ABSENT: number;
  HOLIDAY: number;
}
interface Row extends Sums {
  ma: number;
  ten: string;
  dept: string;
  clear: number;
  /** Tồn OT cuối kỳ; null = không áp dụng */
  end: number | null;
}

const ZERO: Sums = { days: 0, ca: 0, mins: 0, late: 0, lateMin: 0, early: 0, earlyMin: 0, absent: 0, miss: 0, plus: 0, minus: 0, offOt: 0, OFF: 0, P: 0, ABSENT: 0, HOLIDAY: 0 };
const KEYS = Object.keys(ZERO) as (keyof Sums)[];
const sum = (rows: Sums[]) => rows.reduce<Sums>((a, r) => Object.fromEntries(KEYS.map((k) => [k, a[k] + r[k]])) as unknown as Sums, ZERO);

const num = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const avg = (s: Sums) => (s.ca ? s.mins / s.ca : 0);
const signTone = (n: number) => (Math.round(n) < 0 ? "text-rose-600" : Math.round(n) > 0 ? "text-emerald-700" : undefined);

const METRICS = [
  { key: "people", label: "Người đi làm", series: "Người đi làm", format: (v: number) => `${num(v)} người` },
  { key: "hours", label: "Giờ làm", series: "Giờ làm", format: (v: number) => `${num(v)} giờ` },
  { key: "late", label: "Đi trễ", series: "Lượt đi trễ", format: (v: number) => `${num(v)} lượt` },
  { key: "absent", label: "Vắng", series: "Người vắng", format: (v: number) => `${num(v)} người` },
] as const;
type Metric = (typeof METRICS)[number]["key"];

interface Col {
  key: string;
  label: string;
  title: string;
  value: (r: Row) => number;
  text: (v: number, r: Row) => string;
  tone?: (v: number) => string | undefined;
}
const count = (v: number) => (v ? num(v) : "–");
const warn = (v: number) => (v ? "text-amber-700" : undefined);
const COLS: Col[] = [
  { key: "days", label: "Ngày công", title: "Số ngày có đi làm (có lần chấm); nghỉ ½ ngày tính 0,5", value: (r) => r.days, text: count },
  { key: "mins", label: "Giờ làm", title: "Tổng giờ của các ca đủ vào/ra", value: (r) => r.mins, text: (v) => fmtMin(v) },
  { key: "late", label: "Đi trễ", title: "Số lượt vào trễ (tổng thời gian trễ)", value: (r) => r.late, text: (v, r) => (v ? `${v} (${fmtMin(r.lateMin)})` : "–"), tone: warn },
  { key: "early", label: "Về sớm", title: "Số lượt ra sớm (tổng thời gian về sớm)", value: (r) => r.early, text: (v, r) => (v ? `${v} (${fmtMin(r.earlyMin)})` : "–"), tone: warn },
  { key: "absent", label: "Vắng", title: "Có lịch đi làm mà không chấm công", value: (r) => r.absent, text: count, tone: (v) => (v ? "text-rose-600" : undefined) },
  { key: "miss", label: "Thiếu chấm", title: "Ca thiếu giờ vào hoặc giờ ra", value: (r) => r.miss, text: count, tone: warn },
  { key: "plus", label: "+OT", title: "Tổng +OT", value: (r) => r.plus, text: (v) => fmtMin(v), tone: signTone },
  { key: "minus", label: "−OT", title: "Tổng −OT", value: (r) => r.minus, text: fmtNeg, tone: (v) => signTone(-v) },
  { key: "clear", label: "Clear OT", title: "+OT − (−OT)", value: (r) => r.clear, text: (v) => fmtMin(v, true), tone: signTone },
  { key: "end", label: "Tồn OT", title: "Tồn OT cuối kỳ", value: (r) => r.end ?? 0, text: (v, r) => (r.end === null ? "–" : fmtMin(v, true)), tone: signTone },
  ...LEAVE_STATUSES.map((s) => ({ key: s, label: STATUS[s].short, title: `${STATUS[s].label} (ngày, theo lịch đã xếp)`, value: (r: Row) => r[s], text: count })),
];

const CARD = "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm";
const TH = "whitespace-nowrap border-b border-slate-200 bg-slate-100 px-2.5 py-2 text-xs font-semibold text-slate-700";
const TD = "whitespace-nowrap border-b border-slate-100 px-2.5 py-1.5 text-right text-[13px] tabular-nums";

const Stat = ({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) => (
  <div className="min-w-0 border-b border-r border-slate-100 px-4 py-2.5">
    <p className="truncate text-xs font-medium text-slate-500">{label}</p>
    <p className={cn("truncate text-lg font-bold leading-tight tabular-nums text-slate-900", tone)}>{value}</p>
    {sub && <p className="truncate text-xs text-slate-500">{sub}</p>}
  </div>
);

export function ReportView({
  emp,
  days,
  overrides,
  deptOfMa,
  ledger,
  carryLoading,
  periodLabel,
}: {
  emp: EmployeeSummary[];
  days: string[];
  overrides: Map<string, ScheduleDay>;
  deptOfMa: (ma: number) => string;
  ledger: OtLedger | null;
  carryLoading: boolean;
  periodLabel: string;
}) {
  const [metric, setMetric] = useState<Metric>("people");
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  const [exporting, setExporting] = useState(false);

  const { rows, daily } = useMemo(() => {
    const today = todayKey();
    const byDay = new Map(days.filter((d) => d <= today).map((d) => [d, { people: 0, hours: 0, late: 0, absent: 0 }]));
    const list = emp.map((e): Row => {
      const r: Sums = { ...ZERO, ca: e.ca, mins: e.mins, absent: e.absent.length, miss: e.miss, plus: e.plus, minus: e.minus, offOt: e.off };
      for (const d of new Set(e.shifts.map((s) => s.day))) {
        const o = overrides.get(`${e.ma}:${d}`);
        r.days += o && o.status !== "WORK" && o.half ? 0.5 : 1;
        const x = byDay.get(d);
        if (x) x.people++;
      }
      for (const s of e.shifts) {
        const x = byDay.get(s.day);
        if (x) x.hours += s.mins / 60;
        if (!s.ot || !s.plan?.start) continue;
        if (s.ot.early <= -1) {
          r.late++;
          r.lateMin -= s.ot.early;
          if (x) x.late++;
        }
        if (s.ot.late <= -1) {
          r.early++;
          r.earlyMin -= s.ot.late;
        }
      }
      for (const a of e.absent) {
        const x = byDay.get(a.day);
        if (x) x.absent++;
      }
      for (const d of days) {
        const o = overrides.get(`${e.ma}:${d}`);
        if (o && o.status !== "WORK") r[o.status] += o.half ? 0.5 : 1;
      }
      const clear = e.plus - e.minus;
      return { ...r, ma: e.ma, ten: e.ten, dept: deptOfMa(e.ma), clear, end: ledgerRow(ledger, e.ma, clear)?.end ?? null };
    });
    return { rows: list, daily: [...byDay] };
  }, [emp, days, overrides, deptOfMa, ledger]);

  const total = useMemo(() => sum(rows), [rows]);
  const carryEnd = ledger ? rows.reduce((a, r) => a + (r.end ?? 0), 0) : null;
  const byDept = DEPT_ORDER.map((dept) => {
    const list = rows.filter((r) => r.dept === dept);
    return { dept, people: list.length, ...sum(list) };
  }).filter((d) => d.people > 0);

  const sorted = useMemo(() => {
    const col = sort && COLS.find((c) => c.key === sort.key);
    if (!col) return rows;
    return [...rows].sort((a, b) => (col.value(a) - col.value(b)) * (sort.desc ? -1 : 1));
  }, [rows, sort]);
  // Bấm tiêu đề: nhiều → ít, ít → nhiều, rồi về thứ tự phòng ban
  const toggleSort = (key: string) => setSort((s) => (s?.key !== key ? { key, desc: true } : s.desc ? { key, desc: false } : null));

  const m = METRICS.find((x) => x.key === metric)!;
  const chart = daily.map(([d, x]) => ({ name: `${d.slice(8)}/${d.slice(5, 7)}`, value: Math.round(x[metric] * 10) / 10 }));
  const hasChart = chart.some((x) => x.value > 0);
  const leaveMax = Math.max(1, ...LEAVE_STATUSES.map((s) => total[s]));

  const exportExcel = async () => {
    setExporting(true);
    try {
      const { default: ExcelJS } = await import("exceljs");
      const wb = new ExcelJS.Workbook();
      const h = (mins: number) => Math.round((mins / 60) * 100) / 100;
      const add = (name: string, first: string[], widths: number[], heads: string[], body: (string | number | null)[][]) => {
        const ws = wb.addWorksheet(name, { views: [{ state: "frozen", xSplit: first.length, ySplit: 3 }] });
        ws.addRow([`Báo cáo chấm công · ${periodLabel}`]).font = { bold: true, size: 14 };
        ws.addRow([]);
        const head = ws.addRow([...first, ...heads]);
        head.font = { bold: true };
        head.alignment = { wrapText: true, vertical: "middle", horizontal: "center" };
        head.eachCell((c) => {
          c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEDE7DA" } };
        });
        for (const r of body) ws.addRow(r);
        ws.columns.forEach((c, i) => {
          c.width = widths[i] ?? 12;
        });
      };
      const heads = [
        "Ngày công", "Ca đủ vào/ra", "Giờ làm (giờ)", "Đi trễ (lượt)", "Đi trễ (phút)", "Về sớm (lượt)", "Về sớm (phút)", "Vắng (ngày)", "Thiếu chấm (ca)",
        "+OT (giờ)", "−OT (giờ)", "Clear OT (giờ)", "OT ngày OFF (giờ)", ...LEAVE_STATUSES.map((s) => `${STATUS[s].label} (ngày)`),
      ];
      const cells = (r: Sums) => [
        r.days, r.ca, h(r.mins), r.late, Math.round(r.lateMin), r.early, Math.round(r.earlyMin), r.absent, r.miss,
        h(r.plus), h(r.minus), h(r.plus - r.minus), h(r.offOt), ...LEAVE_STATUSES.map((s) => r[s]),
      ];
      add("Nhân viên", ["Mã", "Họ tên", "Phòng ban"], [8, 28, 14], [...heads, "Tồn OT cuối kỳ (giờ)"], [
        ...sorted.map((r) => [r.ma, r.ten, r.dept, ...cells(r), r.end === null ? null : h(r.end)]),
        ["", "Tổng", "", ...cells(total), carryEnd === null ? null : h(carryEnd)],
      ]);
      add("Phòng ban", ["Phòng ban", "Nhân viên"], [16, 12], heads, [
        ...byDept.map((d) => [d.dept, d.people, ...cells(d)]),
        ["Tổng", rows.length, ...cells(total)],
      ]);
      for (const ws of wb.worksheets) if (ws.lastRow) ws.lastRow.font = { bold: true };
      const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `bao-cao-cham-cong-${days[0]}_${days[days.length - 1]}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      console.error(error);
      toast.error("Không xuất được Excel, thử lại.");
    }
    setExporting(false);
  };

  if (rows.length === 0) return <p className="py-16 text-center text-sm text-slate-500">Không có nhân viên nào khớp bộ lọc.</p>;

  return (
    <div className="space-y-3">
      <section aria-label="Tổng quan" className="grid grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:grid-cols-3 xl:grid-cols-6">
        <Stat label="Nhân viên" value={num(rows.length)} sub={`${rows.filter((r) => r.days > 0).length} người có đi làm`} />
        <Stat label="Ngày công" value={num(total.days)} sub={`${num(total.ca)} ca đủ vào / ra`} />
        <Stat label="Tổng giờ làm" value={fmtMin(total.mins)} sub={`Trung bình ${fmtMin(avg(total))} / ca`} />
        <Stat label="Đi trễ" value={`${num(total.late)} lượt`} sub={`Tổng ${fmtMin(total.lateMin)}`} tone={warn(total.late)} />
        <Stat label="Về sớm" value={`${num(total.early)} lượt`} sub={`Tổng ${fmtMin(total.earlyMin)}`} tone={warn(total.early)} />
        <Stat label="Vắng" value={`${num(total.absent)} ngày`} sub="Có lịch mà không chấm" tone={total.absent ? "text-rose-600" : undefined} />
        <Stat label="Thiếu chấm" value={`${num(total.miss)} ca`} sub="Thiếu giờ vào hoặc ra" tone={warn(total.miss)} />
        <Stat label="+OT" value={fmtMin(total.plus, true)} sub={`Ngày OFF: ${fmtMin(total.offOt)}`} tone={signTone(total.plus)} />
        <Stat label="−OT" value={fmtNeg(total.minus)} sub="Trễ, về sớm, vắng" tone={signTone(-total.minus)} />
        <Stat label="Clear OT" value={fmtMin(total.plus - total.minus, true)} sub="+OT trừ −OT" tone={signTone(total.plus - total.minus)} />
        <Stat label="Tồn OT cuối kỳ" value={carryEnd === null || carryLoading ? "–" : fmtMin(carryEnd, true)} sub={carryLoading ? "Đang tính…" : "Cộng dồn các kỳ"} tone={carryEnd === null || carryLoading ? undefined : signTone(carryEnd)} />
        <Stat label="Ngày nghỉ" value={num(LEAVE_STATUSES.reduce((a, s) => a + total[s], 0))} sub="Theo lịch cả kỳ" />
      </section>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className={CARD}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-[15px] font-bold text-slate-900">Theo ngày</h2>
            <div role="group" aria-label="Số liệu theo ngày" className="flex flex-wrap gap-1.5">
              {METRICS.map((x) => (
                <button
                  key={x.key}
                  type="button"
                  aria-pressed={metric === x.key}
                  onClick={() => setMetric(x.key)}
                  className={cn(
                    "h-8 rounded-full border px-3 text-xs font-semibold transition",
                    metric === x.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400",
                  )}
                >
                  {x.label}
                </button>
              ))}
            </div>
          </div>
          {hasChart ? (
            <SoftBarChart data={chart} seriesName={m.series} format={m.format} className="h-[240px]" />
          ) : (
            <ChartEmpty>{metric === "late" ? "Không có lượt đi trễ trong kỳ này." : metric === "absent" ? "Không có ai vắng trong kỳ này." : "Chưa có dữ liệu trong kỳ này."}</ChartEmpty>
          )}
        </section>

        <section className={CARD}>
          <h2 className="text-[15px] font-bold text-slate-900">Ngày nghỉ theo loại</h2>
          <p className="mb-4 text-xs text-slate-500">Theo lịch đã xếp cả kỳ, nghỉ ½ ngày tính 0,5</p>
          <ul className="space-y-4">
            {LEAVE_STATUSES.map((s) => (
              <li key={s}>
                <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                  <span className="text-slate-700">
                    {STATUS[s].label} <span className="text-xs text-slate-500">({STATUS[s].short})</span>
                  </span>
                  <b className="tabular-nums text-slate-900">{num(total[s])} ngày</b>
                </div>
                <SoftMeter percent={(total[s] / leaveMax) * 100} color="#b07f1f" />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <h2 className="px-4 py-3 text-[15px] font-bold text-slate-900">Theo phòng ban</h2>
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr>
                <th scope="col" className={cn(TH, "sticky left-0 text-left")}>Phòng ban</th>
                {["Nhân viên", "Ngày công", "Giờ làm", "TB / ca", "Đi trễ", "Về sớm", "Vắng", "Thiếu chấm", "+OT", "−OT", "Clear OT"].map((x) => (
                  <th key={x} scope="col" className={cn(TH, "text-right")}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...byDept, ...(byDept.length > 1 ? [{ dept: "Tổng", people: rows.length, ...total }] : [])].map((d) => (
                <tr key={d.dept} className={cn(d.dept === "Tổng" && "font-bold")}>
                  <th scope="row" className={cn(TD, "sticky left-0 bg-white text-left font-semibold text-slate-900")}>
                    <span className="flex items-center gap-2">
                      {DEPT_STYLE[d.dept] && <span className={cn("size-2 rounded-full", DEPT_STYLE[d.dept].dot)} />}
                      {d.dept}
                    </span>
                  </th>
                  <td className={TD}>{d.people}</td>
                  <td className={TD}>{num(d.days)}</td>
                  <td className={TD}>{fmtMin(d.mins)}</td>
                  <td className={TD}>{d.ca ? fmtMin(avg(d)) : "–"}</td>
                  <td className={TD}>{count(d.late)}</td>
                  <td className={TD}>{count(d.early)}</td>
                  <td className={TD}>{count(d.absent)}</td>
                  <td className={TD}>{count(d.miss)}</td>
                  <td className={cn(TD, signTone(d.plus))}>{fmtMin(d.plus)}</td>
                  <td className={cn(TD, signTone(-d.minus))}>{fmtNeg(d.minus)}</td>
                  <td className={cn(TD, signTone(d.plus - d.minus))}>{fmtMin(d.plus - d.minus, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <div className="mr-auto">
            <h2 className="text-[15px] font-bold text-slate-900">Theo nhân viên</h2>
            <p className="text-xs text-slate-500">Bấm tên cột để xếp nhiều → ít</p>
          </div>
          <button
            type="button"
            onClick={exportExcel}
            disabled={exporting}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
          >
            <FileSpreadsheet className="size-4" /> {exporting ? "Đang xuất…" : "Xuất Excel"}
          </button>
        </div>
        <div className="max-h-[70dvh] overflow-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr>
                <th scope="col" className={cn(TH, "sticky left-0 top-0 z-30 text-left")}>Nhân viên</th>
                {COLS.map((c) => {
                  const on = sort?.key === c.key;
                  return (
                    <th key={c.key} scope="col" title={c.title} aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"} className={cn(TH, "sticky top-0 z-20 p-0 text-right")}>
                      <button type="button" onClick={() => toggleSort(c.key)} className={cn("inline-flex w-full items-center justify-end gap-1 px-2.5 py-2 hover:text-blue-700", on && "text-blue-700")}>
                        {on && (sort.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
                        {c.label}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.ma} className="group">
                  <th scope="row" title={r.dept} className="sticky left-0 z-10 max-w-[170px] border-b border-slate-100 bg-white px-2.5 py-1.5 text-left font-normal sm:max-w-[240px]">
                    <Who ma={r.ma} ten={r.ten} />
                  </th>
                  {COLS.map((c) => {
                    const v = c.value(r);
                    return (
                      <td key={c.key} className={cn(TD, "group-hover:bg-slate-50", c.tone?.(v) ?? "text-slate-800")}>
                        {c.key === "end" && carryLoading ? "…" : c.text(v, r)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="px-1 text-xs text-slate-500">
        {periodLabel} ({fmtDate(days[0])} {dow(days[0])} – {fmtDate(days[days.length - 1])} {dow(days[days.length - 1])}). Đi trễ, về sớm tính từ 1 phút theo ca đã xếp; ngày chưa xếp thì theo ca tự nhận.
      </p>
    </div>
  );
}
