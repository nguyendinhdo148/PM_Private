import { createContext, useContext } from "react";

/** Số người tạm nghỉ dài hạn theo phòng ban + bật / tắt hiện họ trong bảng */
export const AwayContext = createContext<{ byDept: Map<string, number>; show: boolean; toggle: () => void }>({
  byDept: new Map(),
  show: false,
  toggle: () => {},
});

/** Nút nhỏ trên dòng tiêu đề phòng ban: "+1 tạm nghỉ" → hiện ra để cho đi làm lại */
export function AwayHint({ dept }: { dept: string }) {
  const { byDept, show, toggle } = useContext(AwayContext);
  const n = byDept.get(dept) ?? 0;
  if (!n) return null;
  return (
    <button
      type="button"
      data-no-capture
      onClick={(e) => {
        e.stopPropagation();
        toggle();
      }}
      title={show ? "Ẩn người tạm nghỉ" : "Hiện người tạm nghỉ, rồi bấm ⇄ cạnh tên → Đi làm lại"}
      className="ml-2 rounded-full border border-dashed border-current px-2 py-px text-[10px] font-semibold normal-case tracking-normal opacity-80 hover:opacity-100"
    >
      {show ? `Ẩn ${n} người tạm nghỉ` : `+${n} tạm nghỉ · bấm để hiện`}
    </button>
  );
}
