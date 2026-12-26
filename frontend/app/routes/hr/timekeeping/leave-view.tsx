import { Fragment, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, PartyPopper, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteData, fetchData, patchData, updateData } from "@/lib/fetch-util";
import { cn } from "@/lib/utils";
import { AwayHint } from "./away-hint";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errMsg } from "./edit-dialog";
import { fmtDate } from "./shifts";
import { DEPT_ORDER, DEPT_STYLE, deptOf, type TimeEmployeeInfo } from "./schedule";
import { Legend, Who } from "./views";
import { DeptPicker } from "./dept-picker";
import { RowDragHandle } from "./row-drag";

export interface Holiday {
  date: string;
  name: string;
  multiplier: number;
  byName?: string;
}

interface LeaveRow {
  maChamCong: number;
  /** days = phép năm (AL), phDays = phép lễ (PH) */
  opening: { days: number; phDays: number; month: string; note: string } | null;
  started: boolean;
  /** Phép năm: +1 mỗi kỳ, − ngày AL */
  al: { start: number; accrue: number; used: number; end: number } | null;
  /** Phép lễ: + đi làm ngày lễ × hệ số, − ngày PH */
  ph: { start: number; earned: number; earnedList: Holiday[]; used: number; end: number } | null;
}

interface LeaveData {
  month: string;
  from: string;
  to: string;
  leaveQuota: number;
  startMonth: string;
  holidays: (Holiday & { workers: number[] })[];
  rows: LeaveRow[];
}

const FIELD =
  "h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100";
const TH = "whitespace-nowrap border-b border-slate-200 bg-slate-100 px-2 py-2 text-center text-xs font-semibold text-slate-700";
const TD = "whitespace-nowrap border-b border-slate-100 px-2 py-1.5 text-center font-mono text-[13px] tabular-nums";
const num = (n: number | null) => (n === null ? "–" : Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ""));
const monthName = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;

/** Ngày lễ trong kỳ: thêm / xóa. Ai đi làm ngày lễ được cộng (hệ số) ngày vào phép tồn. */
function HolidayBar({ data, from, to }: { data: LeaveData | undefined; from: string; to: string }) {
  const queryClient = useQueryClient();
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [mult, setMult] = useState("3");
  const [busy, setBusy] = useState(false);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["timekeeping-holidays"] });
    queryClient.invalidateQueries({ queryKey: ["timekeeping-leave"] });
  };
  const add = async () => {
    const m = Number(mult.replace(",", "."));
    if (!date) return toast.error("Chọn ngày lễ");
    if (!(m >= 0 && m <= 10)) return toast.error("Hệ số từ 0 đến 10");
    setBusy(true);
    try {
      await updateData("/timekeeping/holidays", { date, name: name.trim(), multiplier: m });
      toast.success(`Đã đặt ngày lễ ${fmtDate(date)} ×${m}`);
      setDate("");
      setName("");
      refresh();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (h: Holiday) => {
    if (!window.confirm(`Bỏ ngày lễ ${fmtDate(h.date)}${h.name ? ` (${h.name})` : ""}? Người đi làm ngày đó sẽ không còn được cộng phép.`)) return;
    try {
      await deleteData(`/timekeeping/holidays/${h.date}`);
      refresh();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-violet-50/50 px-3 py-2">
      <span className="flex items-center gap-1.5 text-sm font-semibold text-violet-800">
        <PartyPopper className="size-4" /> Ngày lễ trong kỳ:
      </span>
      {(data?.holidays ?? []).length === 0 && <span className="text-sm text-slate-500">chưa có</span>}
      {(data?.holidays ?? []).map((h) => (
        <span key={h.date} className="flex items-center gap-1.5 rounded-lg bg-white px-2 py-1 text-sm shadow-sm ring-1 ring-violet-200">
          <b className="text-violet-700">{fmtDate(h.date)}</b>
          {h.name && <span className="text-slate-700">{h.name}</span>}
          <span className="rounded bg-violet-600 px-1.5 text-xs font-bold text-white">×{num(h.multiplier)}</span>
          <span className="text-xs text-slate-500">{h.workers.length} người đi làm</span>
          <button type="button" onClick={() => remove(h)} title="Bỏ ngày lễ" className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
            <Trash2 className="size-3.5" />
          </button>
        </span>
      ))}
      <span className="ml-auto flex flex-wrap items-center gap-1.5">
        <input type="date" value={date} min={from} max={to} onChange={(e) => setDate(e.target.value)} className={cn(FIELD, "w-36")} />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên lễ (vd. Tết Dương lịch)" className={cn(FIELD, "w-48")} />
        <label className="flex items-center gap-1 text-sm text-slate-600">
          ×
          <input value={mult} onChange={(e) => setMult(e.target.value)} inputMode="decimal" className={cn(FIELD, "w-14 text-center")} title="Đi làm ngày này được cộng bao nhiêu ngày phép" />
        </label>
        <button
          type="button"
          onClick={add}
          disabled={busy}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
        >
          <CalendarPlus className="size-4" /> Đặt ngày lễ
        </button>
      </span>
    </div>
  );
}

/** Nhập số phép tồn ban đầu (tổ chức đã có phép dồn trước khi dùng hệ thống). Hiện đã khóa, không dùng trên giao diện. */
export function OpeningDialog({ emp, row, startMonth, onClose }: { emp: TimeEmployeeInfo; row: LeaveRow; startMonth: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [days, setDays] = useState(row.opening ? String(row.opening.days) : "");
  const [phDays, setPhDays] = useState(row.opening ? String(row.opening.phDays ?? 0) : "");
  const m = startMonth;
  const [note, setNote] = useState(row.opening?.note ?? "");
  const [busy, setBusy] = useState(false);
  const save = async (clear = false) => {
    const d = Number((days.trim() || "0").replace(",", "."));
    const ph = Number((phDays.trim() || "0").replace(",", "."));
    if (!clear && (!Number.isFinite(d) || !Number.isFinite(ph))) return toast.error("Số ngày không hợp lệ");
    if (!clear && days.trim() === "" && phDays.trim() === "") return toast.error("Nhập số phép năm hoặc phép lễ đang còn");
    if (!clear && !/^\d{4}-\d{2}$/.test(m)) return toast.error("Chọn kỳ công");
    setBusy(true);
    try {
      await patchData(`/timekeeping/employees/${emp.maChamCong}`, { leaveOpening: clear ? null : { days: d, phDays: ph, month: m, note: note.trim() } });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["timekeeping-leave"] }),
        queryClient.invalidateQueries({ queryKey: ["timekeeping-employees"] }),
      ]);
      toast.success(clear ? "Đã xóa số dư ban đầu" : "Đã lưu số phép tồn");
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Số phép tồn · {emp.tenNhanVien}</DialogTitle>
          <DialogDescription>
            Nhập số ngày người này <b>đang còn trước kỳ {monthName(startMonth)}</b> (bắt đầu 26/12). Phép năm và phép lễ là 2 sổ riêng, các kỳ sau hệ thống tự cộng
            dồn.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium text-blue-800">
            Phép năm (AL) còn
            <input autoFocus value={days} onChange={(e) => setDays(e.target.value)} inputMode="decimal" placeholder="vd. 6 hoặc 2.5" className={cn(FIELD, "mt-1 w-full")} />
          </label>
          <label className="text-sm font-medium text-violet-800">
            Phép lễ (PH) còn
            <input value={phDays} onChange={(e) => setPhDays(e.target.value)} inputMode="decimal" placeholder="vd. 3" className={cn(FIELD, "mt-1 w-full")} />
          </label>
          <label className="col-span-2 text-sm font-medium text-slate-700">
            Ghi chú
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="vd. theo sổ phép cũ" className={cn(FIELD, "mt-1 w-full")} />
          </label>
        </div>
        <div className="mt-2 flex items-center gap-2">
          {row.opening && (
            <button type="button" disabled={busy} onClick={() => save(true)} className="rounded-lg px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50">
              Xóa số dư ban đầu
            </button>
          )}
          <button type="button" onClick={onClose} className="ml-auto rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">
            Hủy
          </button>
          <button type="button" disabled={busy} onClick={() => save()} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
            Lưu
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Cột "Số dư ban đầu": đang ẩn. Cần xem / sửa lại thì đổi thành true (muốn sửa: mở thêm các phần "Đã khóa" bên dưới và ở backend) */
const SHOW_OPENING: boolean = false;
const COLS = SHOW_OPENING ? 10 : 9;

export function LeaveView({ month, startDay, employees }: { month: string; startDay: number; employees: TimeEmployeeInfo[] }) {
  const leave = useQuery({
    queryKey: ["timekeeping-leave", month, startDay],
    enabled: Boolean(month),
    queryFn: () => fetchData<LeaveData>(`/timekeeping/leave?${new URLSearchParams({ month, startDay: String(startDay) })}`),
    placeholderData: (prev) => prev,
  });
  // Đã khóa sửa số tồn ban đầu
  // const [editing, setEditing] = useState<number | null>(null);
  const rowOf = useMemo(() => new Map((leave.data?.rows ?? []).map((r) => [r.maChamCong, r])), [leave.data]);
  const groups = useMemo(() => {
    const by = new Map<string, TimeEmployeeInfo[]>();
    for (const e of employees) {
      const d = deptOf(e);
      if (!by.has(d)) by.set(d, []);
      by.get(d)!.push(e);
    }
    return DEPT_ORDER.filter((d) => by.has(d)).map((dept) => ({ dept, list: by.get(dept)! }));
  }, [employees]);
  // const editEmp = editing !== null ? employees.find((e) => e.maChamCong === editing) : undefined;
  // const editRow = editing !== null ? rowOf.get(editing) : undefined;

  return (
    <>
      <HolidayBar data={leave.data} from={leave.data?.from ?? ""} to={leave.data?.to ?? ""} />
      <div className={cn("max-h-[70dvh] min-h-[320px] overflow-auto overscroll-contain lg:max-h-[calc(100dvh-235px)]", leave.isFetching && "opacity-70 transition-opacity")}>
        <table className="w-full min-w-[860px] border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-10">
            <tr>
              <th rowSpan={2} className={cn(TH, "text-left")}>Nhân viên</th>
              <th colSpan={4} className={cn(TH, "border-l-2 border-l-slate-300 bg-blue-50 text-blue-800")}>Phép năm · AL (cộng dồn)</th>
              <th colSpan={4} className={cn(TH, "border-l-2 border-l-slate-300 bg-violet-50 text-violet-800")}>Phép lễ · PH (cộng dồn)</th>
              {SHOW_OPENING && <th rowSpan={2} className={cn(TH, "border-l-2 border-l-slate-300")}>Số dư ban đầu</th>}
            </tr>
            <tr>
              <th className={cn(TH, "border-l-2 border-l-slate-300")} title="Phép năm còn đầu kỳ (dồn từ các kỳ trước)">Đầu kỳ</th>
              <th className={TH} title="Mỗi kỳ được 1 ngày phép năm">+ Kỳ này</th>
              <th className={TH} title="Số ngày đã xếp AL trong kỳ">− Nghỉ AL</th>
              <th className={TH}>Còn lại</th>
              <th className={cn(TH, "border-l-2 border-l-slate-300")} title="Phép lễ còn đầu kỳ (dồn từ các kỳ trước)">Đầu kỳ</th>
              <th className={TH} title="Đi làm ngày lễ × hệ số">+ Đi làm lễ</th>
              <th className={TH} title="Số ngày đã xếp PH trong kỳ">− Nghỉ PH</th>
              <th className={TH}>Còn lại</th>
            </tr>
          </thead>
          <tbody>
            {groups.length === 0 && (
              <tr>
                <td colSpan={COLS} className="py-12 text-center text-slate-500">
                  Không có nhân viên
                </td>
              </tr>
            )}
            {groups.map(({ dept, list }) => (
              <Fragment key={dept}>
                <tr>
                  <td colSpan={COLS} className={cn("border-y px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide", DEPT_STYLE[dept]?.head)}>
                    <span className={cn("mr-1.5 inline-block size-2 rounded-full", DEPT_STYLE[dept]?.dot)} />
                    {dept} · {list.length} người
                    <AwayHint dept={dept} />
                  </td>
                </tr>
                {list.map((e) => {
                  const r = rowOf.get(e.maChamCong);
                  return (
                    <tr key={e.maChamCong} data-emp-row={e.maChamCong} data-emp-dept={dept} className="hover:bg-blue-50/60">
                      <td className="border-b border-slate-100 px-2 py-1">
                        <span className="flex items-center gap-1">
                          <RowDragHandle ma={e.maChamCong} name={e.tenNhanVien} dept={dept} />
                          <Who ma={e.maChamCong} ten={e.tenNhanVien} />
                          <DeptPicker ma={e.maChamCong} name={e.tenNhanVien} dept={e.department} />
                        </span>
                      </td>
                      {r && !r.started ? (
                        <td colSpan={8} className={cn(TD, "border-l-2 border-l-slate-200 font-sans text-xs text-slate-400")}>
                          Sổ phép tính từ kỳ {monthName(leave.data?.startMonth ?? "")} (26/12)
                        </td>
                      ) : (
                        <>
                          <td className={cn(TD, "border-l-2 border-l-slate-200 text-slate-700")}>{r?.al ? num(r.al.start) : "–"}</td>
                          <td className={cn(TD, "text-blue-700")}>{r?.al ? `+${num(r.al.accrue)}` : "–"}</td>
                          <td className={cn(TD, r?.al?.used ? "text-rose-600" : "text-slate-300")}>{r?.al?.used ? `−${num(r.al.used)}` : "–"}</td>
                          <td className={cn(TD, "text-[14px] font-bold", r?.al && r.al.end < 0 ? "bg-rose-50 text-rose-700" : "bg-blue-50/70 text-blue-800")}>
                            {r?.al ? num(r.al.end) : "–"}
                          </td>
                          <td className={cn(TD, "border-l-2 border-l-slate-200 text-slate-700")}>{r?.ph ? num(r.ph.start) : "–"}</td>
                          <td
                            className={cn(TD, r?.ph?.earned ? "font-semibold text-violet-700" : "text-slate-300")}
                            title={r?.ph?.earnedList.map((h) => `${fmtDate(h.date)} ${h.name} ×${num(h.multiplier)}`).join("\n")}
                          >
                            {r?.ph?.earned ? `+${num(r.ph.earned)}` : "–"}
                          </td>
                          <td className={cn(TD, r?.ph?.used ? "text-rose-600" : "text-slate-300")}>{r?.ph?.used ? `−${num(r.ph.used)}` : "–"}</td>
                          <td className={cn(TD, "text-[14px] font-bold", r?.ph && r.ph.end < 0 ? "bg-rose-50 text-rose-700" : "bg-violet-50/70 text-violet-800")}>
                            {r?.ph ? num(r.ph.end) : "–"}
                          </td>
                        </>
                      )}
                      {SHOW_OPENING && (
                      <td className={cn(TD, "border-l-2 border-l-slate-200 font-sans")}>
                        {/* Đã khóa: số tồn ban đầu đã nhập đủ, không cho sửa trên giao diện (mở lại: bỏ comment nút Nhập phép tồn + OpeningDialog, và leaveOpening ở backend) */}
                        <span className="text-xs text-slate-600" title={r?.opening?.note || undefined}>
                          {r?.opening ? `AL ${num(r.opening.days)} · PH ${num(r.opening.phDays ?? 0)}` : "–"}
                        </span>
                        {/*
                        <button
                          type="button"
                          disabled={!r}
                          onClick={() => setEditing(e.maChamCong)}
                          title={r?.opening?.note || "Nhập số phép đang còn (phép dồn từ trước)"}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium",
                            r?.opening ? "bg-slate-100 text-slate-700 hover:bg-slate-200" : "text-blue-600 hover:bg-blue-50",
                          )}
                        >
                          <Pencil className="size-3" />
                          {r?.opening ? `AL ${num(r.opening.days)} · PH ${num(r.opening.phDays ?? 0)}` : "Nhập phép tồn"}
                        </button>
                        */}
                      </td>
                      )}
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <Legend>
        <span>
          Mỗi kỳ: +<b className="text-blue-700">{leave.data?.leaveQuota ?? 1} phép năm AL</b> (cộng dồn)
        </span>
        <span>
          <b className="text-violet-700">Phép lễ PH</b> (sổ riêng): đi làm ngày lễ → cộng (hệ số) ngày, vd. ×3 = +3 · xếp PH thì trừ
        </span>
        <span>Đã xếp AL / PH lấy từ Lịch làm việc (nghỉ ½ ngày trừ 0,5) · đi làm ngày lễ = có chấm công ngày đó</span>
        <span>Sổ phép bắt đầu từ kỳ 26/12/2026</span>
      </Legend>
      {/* Đã khóa sửa số tồn ban đầu
      {editEmp && editRow && <OpeningDialog emp={editEmp} row={editRow} startMonth={leave.data?.startMonth ?? month} onClose={() => setEditing(null)} />}
      */}
    </>
  );
}
