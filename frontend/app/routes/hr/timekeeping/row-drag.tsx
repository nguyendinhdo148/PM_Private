import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { GripVertical } from "lucide-react";
import { toast } from "sonner";
import { updateData } from "@/lib/fetch-util";
import { cn } from "@/lib/utils";
import { deptOf, sortEmployees, type TimeEmployeeInfo } from "./schedule";

const KEY = ["timekeeping-employees"];
/** Cách mép khung bảng chừng này px thì tự cuộn khi đang kéo */
const EDGE = 60;

interface Drop {
  /** Thả vào trước người này; null = xuống sau `after` */
  before: number | null;
  after: number | null;
  y: number;
}

const scrollerOf = (el: HTMLElement): HTMLElement | null => {
  for (let p = el.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p;
  return null;
};

/**
 * Tay nắm kéo để sắp xếp nhân viên trong phòng ban (chuột, cảm ứng, hoặc phím ↑ ↓).
 * Dòng <tr> phải có data-emp-row={mã} và data-emp-dept={phòng ban}. Thứ tự lưu trong DB, dùng chung cho mọi người.
 */
export function RowDragHandle({ ma, name, dept }: { ma: number; name: string; dept: string }) {
  const queryClient = useQueryClient();
  const btnRef = useRef<HTMLButtonElement>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number; line: { top: number; left: number; width: number } | null } | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  const rows = () =>
    [...(btnRef.current?.closest("tbody")?.querySelectorAll<HTMLElement>("tr[data-emp-row]") ?? [])].filter((r) => r.dataset.empDept === dept);
  const maOf = (r: HTMLElement) => Number(r.dataset.empRow);

  const move = async (before: number | null, after: number | null) => {
    const all = queryClient.getQueryData<TimeEmployeeInfo[]>(KEY);
    if (!all) return;
    // Cả phòng ban, kể cả người đang bị ẩn (tạm nghỉ, không khớp ô tìm kiếm)
    const old = all.filter((e) => deptOf(e) === dept).map((e) => e.maChamCong);
    const ids = old.filter((x) => x !== ma);
    const at = before !== null ? ids.indexOf(before) : after !== null ? ids.indexOf(after) + 1 : -1;
    if (at < 0) return;
    ids.splice(at, 0, ma);
    if (ids.every((x, i) => x === old[i])) return;
    const rank = new Map(ids.map((x, i) => [x, i]));
    await queryClient.cancelQueries({ queryKey: KEY });
    queryClient.setQueryData<TimeEmployeeInfo[]>(KEY, (list) =>
      list && sortEmployees(list.map((e) => (rank.has(e.maChamCong) ? { ...e, sortOrder: rank.get(e.maChamCong)! } : e))),
    );
    try {
      await updateData("/timekeeping/employees/order", { ids });
    } catch {
      toast.error("Không lưu được thứ tự, thử lại.");
      queryClient.invalidateQueries({ queryKey: KEY });
    }
  };

  const start = (ev: React.PointerEvent) => {
    if (ev.button !== 0 || stopRef.current) return;
    ev.preventDefault();
    ev.stopPropagation();
    const box = scrollerOf(btnRef.current!);
    let { clientX: x, clientY: y } = ev;
    let drop: Drop | null = null;
    let raf = 0;

    const update = () => {
      const list = rows();
      const others = list.filter((r) => maOf(r) !== ma);
      const next = others.find((r) => {
        const b = r.getBoundingClientRect();
        return y < b.top + b.height / 2;
      });
      const last = others[others.length - 1];
      drop = next
        ? { before: maOf(next), after: null, y: next.getBoundingClientRect().top }
        : last
          ? { before: null, after: maOf(last), y: last.getBoundingClientRect().bottom }
          : null;
      const b = box?.getBoundingClientRect();
      const visible = drop && b && drop.y >= b.top && drop.y <= b.bottom;
      setDrag({ x, y, line: visible ? { top: drop!.y - 1, left: b!.left, width: b!.width } : null });
    };
    const tick = () => {
      const b = box?.getBoundingClientRect();
      if (box && b) {
        const top = Math.max(b.top, 0) + EDGE;
        const bottom = Math.min(b.bottom, window.innerHeight) - EDGE;
        const old = box.scrollTop;
        if (y < top) box.scrollTop -= 10;
        else if (y > bottom) box.scrollTop += 10;
        if (box.scrollTop !== old) update();
      }
      raf = requestAnimationFrame(tick);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== ev.pointerId) return;
      x = e.clientX;
      y = e.clientY;
      update();
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", onKey);
      stopRef.current = null;
      setDrag(null);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== ev.pointerId) return;
      const d = drop;
      stop();
      if (d) move(d.before, d.after);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && stop();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", onKey);
    stopRef.current = stop;
    raf = requestAnimationFrame(tick);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const list = rows().map(maOf);
    const target = list[list.indexOf(ma) + (e.key === "ArrowUp" ? -1 : 1)];
    if (target === undefined) return;
    if (e.key === "ArrowUp") move(target, null);
    else move(null, target);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-no-capture
        onPointerDown={start}
        onKeyDown={onKeyDown}
        onClick={(e) => e.stopPropagation()}
        title="Kéo để đổi vị trí trong phòng ban"
        aria-label={`Kéo để đổi vị trí ${name}`}
        className={cn(
          "-ml-1.5 grid h-6 w-4 shrink-0 touch-none cursor-grab place-items-center rounded text-slate-400 hover:bg-blue-100 hover:text-blue-700",
          drag && "cursor-grabbing bg-blue-100 text-blue-700",
        )}
      >
        <GripVertical className="size-3.5" />
      </button>
      {drag &&
        createPortal(
          <div className="fixed inset-0 z-[70] cursor-grabbing select-none">
            {drag.line && <div style={drag.line} className="fixed h-[3px] rounded-full bg-blue-600" />}
            <div style={{ top: drag.y + 8, left: drag.x + 12 }} className="fixed rounded-md bg-blue-600 px-2 py-1 text-xs font-semibold text-white shadow-lg">
              {name}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
