import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Check } from "lucide-react";
import { toast } from "sonner";
import { patchData } from "@/lib/fetch-util";
import { cn } from "@/lib/utils";
import { DEPARTMENTS, DEPT_STYLE, NO_DEPT } from "./schedule";

/** Icon nhỏ cạnh tên nhân viên: bấm để chuyển phòng ban */
export function DeptPicker({ ma, name, dept }: { ma: number; name: string; dept: string }) {
  const queryClient = useQueryClient();
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (!open || !btnRef.current || !menuRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const h = menuRef.current.offsetHeight;
    const top = r.bottom + 4 + h > window.innerHeight - 8 ? r.top - h - 4 : r.bottom + 4;
    setPos({ top, left: Math.min(r.left, window.innerWidth - 200) });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node) && !btnRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const scroll = () => setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, true);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", scroll, true);
    };
  }, [open]);

  const move = async (department: string) => {
    setOpen(false);
    if (department === (dept === NO_DEPT ? "" : dept)) return;
    try {
      await patchData(`/timekeeping/employees/${ma}`, { department });
      await queryClient.invalidateQueries({ queryKey: ["timekeeping-employees"] });
      toast.success(department ? `Đã chuyển ${name} sang ${department}` : `Đã bỏ phòng ban của ${name}`);
    } catch {
      toast.error("Không chuyển được phòng ban, thử lại.");
    }
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-no-capture
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={`Chuyển phòng ban (đang: ${dept})`}
        aria-label="Chuyển phòng ban"
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded text-slate-400 transition hover:bg-blue-100 hover:text-blue-700",
          open && "bg-blue-100 text-blue-700",
          dept === NO_DEPT && "text-amber-500",
        )}
      >
        <ArrowRightLeft className="size-3.5" />
      </button>
      {open &&
        createPortal(
          <div ref={menuRef} style={pos} className="fixed z-[60] w-48 rounded-lg border border-slate-200 bg-white p-1 text-sm shadow-xl">
            <p className="truncate px-2 py-1 text-xs text-slate-500">Chuyển {name} sang</p>
            {DEPARTMENTS.map((d) => (
              <button key={d} type="button" onClick={() => move(d)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-slate-100">
                <span className={cn("size-2 rounded-full", DEPT_STYLE[d]?.dot)} />
                <span className="flex-1">{d}</span>
                {dept === d && <Check className="size-4 text-blue-600" />}
              </button>
            ))}
            {dept !== NO_DEPT && (
              <button type="button" onClick={() => move("")} className="mt-1 w-full rounded-md border-t border-slate-100 px-2 py-1.5 text-left text-xs text-slate-500 hover:bg-slate-100">
                Bỏ phòng ban
              </button>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
