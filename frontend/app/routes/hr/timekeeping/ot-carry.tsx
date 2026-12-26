import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { fetchData } from "@/lib/fetch-util";
import { addDays, buildShifts, findAbsences, monthOfDate, todayKey, periodOf, shiftMonth, summarize, type OtAdjust, type Punch } from "./shifts";
import { planForOt, scheduledPlan, type ScheduleDay, type TimeEmployeeInfo } from "./schedule";

/** Sổ OT / phép bắt đầu từ kỳ chứa ngày này (kỳ 26/12/2026 → 25/01/2027) */
export const LEDGER_START_DATE = "2026-12-26";
export const ledgerStartMonth = (startDay: number) => monthOfDate(LEDGER_START_DATE, startDay);

/**
 * Sổ tồn OT của kỳ đang xem.
 *  - seed: kỳ kết thúc 25/12/2026, base = tồn đã chốt (số liệu cũ, không sửa trên giao diện)
 *  - carry: từ 26/12/2026, base = tồn đầu kỳ
 */
export interface OtLedger {
  mode: "seed" | "carry";
  base: Map<number, number>;
}

/** Tồn đầu kỳ / chỉnh chênh lệch / tồn cuối kỳ của 1 người (null = không áp dụng) */
export function ledgerRow(l: OtLedger | null, ma: number, clear: number) {
  if (!l) return null;
  const base = l.base.get(ma) ?? 0;
  return l.mode === "seed" ? { start: null, adj: base - clear, end: base } : { start: base, adj: null, end: base + clear };
}

/** Clear OT (phút) theo nhân viên của 1 kỳ — cùng cách tính với bảng chính */
async function clearOfPeriod(
  month: string,
  startDay: number,
  otAt: string,
  maxH: number,
  deptOfMa: (ma: number) => string,
  employees: TimeEmployeeInfo[],
) {
  const { from, to } = periodOf(month, startDay);
  const [punches, adjusts, schedule] = await Promise.all([
    fetchData<Punch[]>(`/timekeeping/punches?${new URLSearchParams({ from: addDays(from, -1), to: addDays(to, 1), q: "" })}`),
    fetchData<OtAdjust[]>(`/timekeeping/adjustments?${new URLSearchParams({ from, to })}`),
    fetchData<ScheduleDay[]>(`/timekeeping/schedule?${new URLSearchParams({ from, to })}`),
  ]);
  const overrides = new Map(schedule.map((d) => [`${d.maChamCong}:${d.date}`, d]));
  const shifts = buildShifts(punches, from, to, maxH, otAt, adjusts, (ma, day, inHm) => planForOt(ma, day, overrides, deptOfMa(ma), inHm));
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 62; d = addDays(d, 1)) days.push(d);
  const absences = findAbsences(
    employees.map((e) => ({ ma: e.maChamCong, ten: e.tenNhanVien })),
    days,
    shifts,
    (ma, d) => scheduledPlan(ma, d, overrides),
    todayKey(),
  );
  const out: Record<number, number> = {};
  for (const e of summarize(shifts, adjusts, absences)) out[e.ma] = e.plus - e.minus;
  return out;
}

/**
 * Tồn OT đầu kỳ `month` của từng nhân viên = OT tồn ban đầu + Clear OT các kỳ từ 26/12/2026 đến trước kỳ này.
 * null = kỳ trước mốc bắt đầu (không tính tồn).
 */
export function useOtCarry({
  month,
  startDay,
  otAt,
  maxH,
  employees,
  deptOfMa,
}: {
  month: string;
  startDay: number;
  otAt: string;
  maxH: number;
  employees: TimeEmployeeInfo[];
  deptOfMa: (ma: number) => string;
}) {
  const start = ledgerStartMonth(startDay);
  const months = useMemo(() => {
    const out: string[] = [];
    if (!month || month < start) return out;
    for (let m = start; m < month && out.length < 240; m = shiftMonth(m, 1)) out.push(m);
    return out;
  }, [month, start]);
  // Phòng ban ảnh hưởng ca tự nhận (Văn phòng → HC) nên đưa vào key; sort để đổi vị trí nhân viên không phải tính lại
  const deptKey = useMemo(() => employees.map((e) => `${e.maChamCong}${deptOfMa(e.maChamCong)}`).sort().join(","), [employees, deptOfMa]);
  const results = useQueries({
    queries: months.map((m) => ({
      queryKey: ["timekeeping-carry", m, startDay, otAt, maxH, deptKey, todayKey()],
      queryFn: () => clearOfPeriod(m, startDay, otAt, maxH, deptOfMa, employees),
      staleTime: 5 * 60 * 1000,
    })),
  });
  const loading = results.some((r) => r.isLoading);
  const dataKey = results.map((r) => r.dataUpdatedAt).join(",");

  const seedMonth = shiftMonth(start, -1);
  const ledger = useMemo<OtLedger | null>(() => {
    // Kỳ ngay trước mốc (đến 25/12/2026): tồn cuối kỳ = số tồn đã chốt, chênh lệch = tồn − clear OT hệ thống tính
    if (month === seedMonth) return { mode: "seed", base: new Map(employees.map((e) => [e.maChamCong, e.otOpening?.minutes ?? 0])) };
    if (!month || month < start) return null;
    const map = new Map<number, number>();
    for (const e of employees) map.set(e.maChamCong, e.otOpening?.minutes ?? 0);
    for (const r of results)
      for (const [ma, v] of Object.entries(r.data ?? {})) map.set(Number(ma), (map.get(Number(ma)) ?? 0) + v);
    return { mode: "carry", base: map };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, start, seedMonth, employees, dataKey]);

  return { ledger, loading, start };
}

