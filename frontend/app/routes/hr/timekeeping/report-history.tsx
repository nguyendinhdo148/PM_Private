import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchData } from "@/lib/fetch-util";
import { cn } from "@/lib/utils";
import { dow, fmtDate, fmtMin, type EmployeeSummary } from "./shifts";
import { shiftRange, statusLabel, type HalfOff, type PlanStatus, type TimeEmployeeInfo } from "./schedule";
import { Who } from "./views";

// Lịch sử thao tác trên trang Quản lý Chấm công: ai làm, lúc nào, trước → sau, lý do.

/** Một lần sửa giờ / bổ sung giờ / điều chỉnh OT, kể cả lần đã sửa lại hoặc xóa */
interface Edit {
  id: string;
  type: "punch" | "ot";
  maChamCong: number;
  day: string;
  gioCham: string | null;
  /** Giờ máy chấm gốc; null = bổ sung giờ bị thiếu */
  original: string | null;
  minutes: number | null;
  reason: string;
  byName: string;
  at: string;
  removed: { at: string; byName: string; reason: string } | null;
}
/** Kèm tên và loại sửa ("Sửa giờ ra", "Bổ sung giờ vào"...) */
export type EditRow = Edit & { ten: string; kind: string };

interface ScheduleState {
  status: PlanStatus;
  half: boolean;
  halfOff: HalfOff | null;
  shiftTime: string | null;
  note: string;
}
/** before không có / { unknown } = thao tác từ trước khi có lưu vết, không biết trạng thái cũ */
type Change<K, S> = { kind: K; before?: S | { unknown: true } | null; after: S | null };
type Audit = { id: string; maChamCong: number | null; date: string | null; byName: string; at: string } & (
  | Change<"schedule", ScheduleState>
  | Change<"holiday", { name: string; multiplier: number }>
  | Change<"department" | "position", string>
  | Change<"onLeave", { since: string; note: string }>
  | Change<"order", { department: string; ids: number[] }>
  | Change<"sync", { punchNew: number }>
);

const GROUPS = ["Giờ chấm & OT", "Lịch làm việc", "Nhân viên", "Ngày lễ", "Đồng bộ"] as const;
type LogGroup = (typeof GROUPS)[number];
export interface LogRow {
  id: string;
  group: LogGroup;
  ma: number | null;
  ten: string;
  /** Ngày công / ngày lễ bị tác động */
  day: string | null;
  action: string;
  before: string;
  after: string;
  reason: string;
  byName: string;
  at: string;
  status: string;
  removed: Edit["removed"];
}

const REDO = /^Sửa lại: /;
/** Giờ kèm ngày nếu khác ngày công */
const clock = (iso: string, day: string) => iso.slice(11, 16) + (iso.slice(0, 10) !== day ? ` (${fmtDate(iso).slice(0, 5)})` : "");
export const oldValue = (e: Edit) => (e.type === "ot" ? "" : e.original ? clock(e.original, e.day) : "Thiếu");
export const newValue = (e: Edit) => (e.type === "ot" ? fmtMin(e.minutes ?? 0, true) : clock(e.gioCham!, e.day));
export const when = (iso: string) => new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });

const planText = (s: ScheduleState) => {
  if (s.status !== "WORK") return statusLabel(s);
  const r = shiftRange(s.shiftTime);
  return r ? `${r.label} ${r.start} – ${r.end === "00:00" ? "24:00" : r.end}` : "Đi làm";
};

/** Người được kéo sang chỗ khác: bỏ người đó ra thì thứ tự những người còn lại y như cũ */
function movedId(a: Audit): number | null {
  if (a.kind !== "order" || !a.before || !("ids" in a.before) || !a.after) return null;
  const from = a.before.ids;
  const to = a.after.ids;
  const rest = (list: number[], ma: number) => list.filter((x) => x !== ma).join();
  return from.find((ma) => from.indexOf(ma) !== to.indexOf(ma) && rest(from, ma) === rest(to, ma)) ?? null;
}

function auditText(a: Audit): Pick<LogRow, "group" | "action" | "before" | "after" | "reason"> {
  const unknown = a.before === undefined || (typeof a.before === "object" && a.before !== null && "unknown" in a.before);
  /** Trạng thái cũ đã biết */
  const old = <S,>(v: S | { unknown: true } | null | undefined) => (unknown ? null : (v as S | null));
  const verb = (what: string, create = "Thêm") => (unknown ? `${create} / sửa ${what}` : !a.before ? `${create} ${what}` : !a.after ? `Xóa ${what}` : `Sửa ${what}`);
  switch (a.kind) {
    case "schedule": {
      const b = old(a.before);
      return { group: "Lịch làm việc", action: verb("lịch", "Xếp"), before: b ? planText(b) : unknown ? "" : "Chưa xếp", after: a.after ? planText(a.after) : "Chưa xếp", reason: (a.after ?? b)?.note ?? "" };
    }
    case "holiday": {
      const text = (h: { name: string; multiplier: number } | null) => (h ? `${h.name || "Ngày lễ"} (hệ số ${h.multiplier})` : "");
      return { group: "Ngày lễ", action: verb("ngày lễ"), before: text(old(a.before)), after: text(a.after), reason: "" };
    }
    case "department":
      return { group: "Nhân viên", action: "Đổi phòng ban", before: old(a.before) || "Chưa phân phòng", after: a.after || "Chưa phân phòng", reason: "" };
    case "position":
      return { group: "Nhân viên", action: "Đổi chức vụ", before: old(a.before) ?? "", after: a.after ?? "", reason: "" };
    case "onLeave": {
      const b = old(a.before);
      const text = (v: { since: string } | null) => (v ? `Tạm nghỉ từ ${fmtDate(v.since)}` : "Đang đi làm");
      return { group: "Nhân viên", action: a.after ? "Cho tạm nghỉ" : "Cho đi làm lại", before: text(b), after: text(a.after), reason: (a.after ?? b)?.note ?? "" };
    }
    case "order": {
      const ids = old(a.before)?.ids ?? [];
      const ma = movedId(a);
      const place = (list: number[]) => (ma === null ? "" : `Vị trí ${list.indexOf(ma) + 1}`);
      const dept = a.after?.department || "Chưa phân phòng";
      return { group: "Nhân viên", action: `Đổi thứ tự trong phòng ${dept}`, before: place(ids), after: place(a.after?.ids ?? []) || "Xếp lại nhiều người", reason: "" };
    }
    case "sync":
      return { group: "Đồng bộ", action: "Đồng bộ máy chấm công", before: "", after: `${a.after?.punchNew ?? 0} lần chấm mới`, reason: "" };
  }
}

const NONE: { edits: Edit[]; audits: Audit[] } = { edits: [], audits: [] };

export function useHistory(from: string, to: string, emp: EmployeeSummary[], employees: TimeEmployeeInfo[]) {
  const query = useQuery({
    queryKey: ["timekeeping-history", from, to],
    queryFn: () => fetchData<typeof NONE>(`/timekeeping/history?${new URLSearchParams({ from, to })}`),
  });
  const data = query.data ?? NONE;

  const { edits, log } = useMemo(() => {
    const names = new Map(employees.map((e) => [e.maChamCong, e.tenNhanVien]));
    for (const e of emp) names.set(e.ma, e.ten);
    // Đối chiếu với ca để biết là giờ vào hay giờ ra
    const side = new Map<string, string>();
    for (const e of emp)
      for (const s of e.shifts) {
        if (s.in) side.set(String(s.in.id), " vào");
        if (s.out) side.set(String(s.out.id), " ra");
      }
    const edits = data.edits
      .filter((x) => names.has(x.maChamCong))
      .map((x): EditRow => ({ ...x, ten: names.get(x.maChamCong)!, kind: x.type === "ot" ? "Điều chỉnh OT" : `${x.original ? "Sửa" : "Bổ sung"} giờ${side.get(`m:${x.id}`) ?? ""}` }));
    const log: LogRow[] = [
      ...edits.map((x): LogRow => ({
        id: x.id,
        group: "Giờ chấm & OT",
        ma: x.maChamCong,
        ten: x.ten,
        day: x.day,
        action: x.kind,
        before: oldValue(x),
        after: newValue(x),
        reason: x.reason,
        byName: x.byName,
        at: x.at,
        status: !x.removed ? "Đang áp dụng" : REDO.test(x.removed.reason) ? "Đã sửa lại" : "Đã xóa",
        removed: x.removed && { ...x.removed, reason: x.removed.reason.replace(REDO, "") },
      })),
      ...data.audits
        .filter((a) => a.maChamCong === null || names.has(a.maChamCong))
        .map((a) => ({ a, ma: a.maChamCong ?? movedId(a) }))
        .map(({ a, ma }): LogRow => ({ id: a.id, ma, ten: ma === null ? "" : (names.get(ma) ?? ""), day: a.date, ...auditText(a), byName: a.byName, at: a.at, status: "", removed: null })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1));
    return { edits, log };
  }, [data, emp, employees]);

  return { edits, log, ready: Boolean(query.data) && !query.isFetching, loading: query.isLoading, error: query.isError };
}

/** "Nguyễn A (3), Trần B (1)": nhiều → ít */
const tally = (names: string[]) => {
  const m = new Map<string, { text: string; n: number }>();
  for (const x of names) {
    const text = x.trim() || "Không rõ";
    const k = text.toLowerCase();
    m.set(k, { text: m.get(k)?.text ?? text, n: (m.get(k)?.n ?? 0) + 1 });
  }
  return [...m.values()].sort((a, b) => b.n - a.n).map((x) => `${x.text} (${x.n})`);
};

const TH = "sticky top-0 z-20 whitespace-nowrap border-b border-slate-200 bg-slate-100 px-2.5 py-2 text-left text-xs font-semibold text-slate-700";
const TD = "border-b border-slate-100 px-2.5 py-2 text-left text-[13px] text-slate-700";
const PAGE = 100;

export function HistorySection({ history }: { history: ReturnType<typeof useHistory> }) {
  const [group, setGroup] = useState<LogGroup | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const { log } = history;
  const list = group ? log.filter((x) => x.group === group) : log;
  const reasons = list.filter((x) => x.reason);

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="space-y-2.5 px-4 py-3">
        <div>
          <h2 className="text-[15px] font-bold text-slate-900">Lịch sử thao tác</h2>
          <p className="text-xs text-slate-500">Ai đã sửa gì trên trang Quản lý Chấm công, mới nhất ở trên</p>
        </div>
        <div role="group" aria-label="Loại thao tác" className="flex flex-wrap gap-1.5">
          {[null, ...GROUPS].map((g) => (
            <button
              key={g ?? "all"}
              type="button"
              aria-pressed={group === g}
              onClick={() => {
                setGroup(g);
                setLimit(PAGE);
              }}
              className={cn(
                "h-8 rounded-full border px-3 text-xs font-semibold transition",
                group === g ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400",
              )}
            >
              {g ?? "Tất cả"} <span className="tabular-nums opacity-70">{g ? log.filter((x) => x.group === g).length : log.length}</span>
            </button>
          ))}
        </div>
        {list.length > 0 && (
          <dl className="grid gap-x-3 gap-y-0.5 text-[13px] text-slate-700 sm:grid-cols-[auto_1fr]">
            {(
              [
                ["Người làm", tally(list.map((x) => x.byName))],
                ["Lý do", tally(reasons.map((x) => x.reason))],
              ] as const
            )
              .filter(([, names]) => names.length > 0)
              .map(([label, names]) => (
                <div key={label} className="contents">
                  <dt className="font-semibold text-slate-900">{label}</dt>
                  <dd className="min-w-0 break-words">
                    {names.slice(0, 8).join(", ")}
                    {names.length > 8 && `, và ${names.length - 8} mục khác`}
                  </dd>
                </div>
              ))}
          </dl>
        )}
      </div>
      {list.length === 0 ? (
        <p className="px-4 pb-8 pt-4 text-center text-sm text-slate-500">
          {history.loading ? "Đang tải…" : history.error ? "Không tải được lịch sử, bấm Làm mới để thử lại." : "Chưa có thao tác nào trong kỳ này."}
        </p>
      ) : (
        <div className="max-h-[70dvh] overflow-auto">
          <table className="w-full min-w-[980px] border-separate border-spacing-0">
            <thead>
              <tr>
                {["Người làm", "Thao tác", "Nhân viên", "Ngày", "Trước → sau", "Lý do / ghi chú"].map((x) => (
                  <th key={x} scope="col" className={TH}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.slice(0, limit).map((x) => (
                <tr key={`${x.group}${x.id}`} className="align-top">
                  <td className={TD}>
                    <p className="font-semibold text-slate-900">{x.byName || "Không rõ"}</p>
                    <p className="whitespace-nowrap text-xs text-slate-500">{when(x.at)}</p>
                  </td>
                  <td className={TD}>
                    <p>{x.action}</p>
                    {x.removed && (
                      <p className="max-w-[240px] break-words text-xs text-rose-600">
                        {x.status}: {x.removed.byName || "Không rõ"}, {when(x.removed.at)}
                        {x.removed.reason && `, ${x.removed.reason}`}
                      </p>
                    )}
                  </td>
                  <td className={TD}>{x.ma === null ? "–" : <Who ma={x.ma} ten={x.ten} />}</td>
                  <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{x.day ? `${dow(x.day)} ${fmtDate(x.day)}` : "–"}</td>
                  <td className={cn(TD, "tabular-nums")}>
                    {x.before && <span className="text-slate-500">{x.before} → </span>}
                    <b className={cn("text-slate-900", x.removed && "font-medium text-slate-500 line-through")}>{x.after || "Đã xóa"}</b>
                  </td>
                  <td className={cn(TD, "max-w-[340px] break-words")}>{x.reason || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.length > limit && (
            <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="w-full py-3 text-sm font-semibold text-blue-700 hover:underline">
              Xem thêm ({list.length - limit})
            </button>
          )}
        </div>
      )}
    </section>
  );
}
