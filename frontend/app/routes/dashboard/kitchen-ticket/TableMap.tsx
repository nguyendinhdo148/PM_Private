import { cn } from "@/lib/utils";
import { isPrinted, splitTickets, toTicketItems } from "./print-ticket";
import type { SavedOrder } from "./use-kitchen-tickets";

export interface DiningTable {
  id: string;
  name: string;
  /** Tâm bàn trên sơ đồ, tính theo % ngang / dọc */
  x: number;
  y: number;
}

const table = (name: string, x: number, y: number): DiningTable => ({ id: name.replace(" ", ""), name, x, y });

export const TABLES: DiningTable[] = [
  // Phòng VIP
  table("VIP 2", 20, 12), table("VIP 1", 80, 12),
  // Dãy C (bên trái)
  table("C3", 20, 26), table("C2", 20, 44), table("C1", 20, 62),
  table("C4", 7, 32), table("C5", 7, 52),
  // Dãy B (quanh line decor)
  table("B7", 39, 23), table("B6", 50, 23), table("B5", 61, 23),
  table("B8", 32, 33), table("B9", 32, 45), table("B10", 32, 57),
  table("B4", 68, 32), table("B3", 68, 42), table("B2", 68, 52), table("B1", 68, 62),
  // Dãy A (bên phải)
  table("A4", 80, 26), table("A5", 80, 41), table("A6", 80, 56),
  table("A3", 93, 38), table("A2", 93, 53), table("A1", 93, 68),
  // VIP trước sân khấu
  table("VIP 3.1", 33, 76), table("VIP 3.2", 50, 76), table("VIP 3.3", 67, 76),
];

interface Props {
  /** Số phiếu đang chọn dở (chưa gửi) của từng bàn */
  pendingByTable: Map<string, number>;
  /** Bàn đang có phiếu (đã lưu), đến khi đóng bàn */
  savedByTable: Map<string, SavedOrder>;
  onSelect: (table: DiningTable) => void;
}

const LABEL = "absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-center text-[10px] font-medium text-slate-500 sm:text-xs";

export const TableMap = ({ pendingByTable, savedByTable, onSelect }: Props) => (
  <section aria-label="Sơ đồ bàn" className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:p-5">
    <div className="relative mx-auto aspect-[3/4] w-full max-w-5xl sm:aspect-[16/9]">
      {/* Nền: WC, quầy line decor, DJ, sân khấu */}
      <span className={LABEL} style={{ left: "7%", top: "12%" }}>WC Nữ</span>
      <span className={LABEL} style={{ left: "93%", top: "12%" }}>WC Nam</span>
      <div className="absolute rounded-[2rem] border-2 border-slate-300 bg-slate-100 sm:rounded-[3rem]" style={{ left: "32%", right: "32%", top: "23%", bottom: "32%" }}>
        <div className="absolute inset-3 rounded-[1.4rem] border-2 border-slate-300 bg-white sm:inset-7 sm:rounded-[1.8rem]" />
      </div>
      <span className={LABEL} style={{ left: "50%", top: "45%" }}>LINE DECOR</span>
      <div className="absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-md border border-slate-300 bg-slate-100 px-3 py-1 text-[10px] font-medium text-slate-500 sm:text-xs" style={{ left: "50%", top: "86%" }}>
        DJ
      </div>
      <div className="absolute grid h-[8%] w-[26%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[50%] border border-slate-300 bg-slate-100 text-[10px] font-medium text-slate-500 sm:text-xs" style={{ left: "50%", top: "95%" }}>
        Sân khấu
      </div>

      {TABLES.map((t) => {
        const pending = pendingByTable.get(t.id) ?? 0;
        const order = savedByTable.get(t.id);
        const saved = Boolean(order);
        // Số phiếu còn món chưa xuất xuống bếp
        const unprinted = order ? splitTickets(toTicketItems(order.lines, (l) => !isPrinted(l))).length : 0;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelect(t)}
            aria-label={`Bàn ${t.name}${saved ? ", đang có khách" : ""}${unprinted ? `, ${unprinted} phiếu chưa xuất` : ""}${pending ? `, ${pending} phiếu chưa lưu` : ""}`}
            style={{ left: `${t.x}%`, top: `${t.y}%` }}
            className={cn(
              "absolute flex h-8 min-w-8 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center whitespace-nowrap rounded-full border-2 px-1 text-[11px] font-bold shadow-sm transition",
              "outline-none hover:z-10 hover:scale-110 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 sm:h-12 sm:min-w-12 sm:px-2.5 sm:text-sm",
              pending
                ? "border-amber-500 bg-amber-100 text-amber-900"
                : saved
                  ? "border-[#6f5222] bg-[#84622a] text-white hover:bg-[#6f5222]"
                  : "border-blue-500 bg-white text-blue-700 hover:bg-blue-600 hover:text-white",
            )}
          >
            {t.name}
            {pending > 0 ? (
              <span className="absolute -right-1.5 -top-1.5 min-w-4 rounded-full bg-amber-600 px-1 text-center text-[10px] font-bold leading-4 text-white">
                {pending}
              </span>
            ) : (
              unprinted > 0 && (
                <span className="absolute -right-1.5 -top-1.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white ring-2 ring-white">
                  {unprinted}
                </span>
              )
            )}
          </button>
        );
      })}
    </div>
    {(pendingByTable.size > 0 || savedByTable.size > 0) && (
      <p className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 text-center text-xs text-slate-600">
        {savedByTable.size > 0 && (
          <span>
            <span className="mr-1.5 inline-block size-2.5 rounded-full bg-[#84622a]" />
            Đang có khách (đã lưu phiếu)
          </span>
        )}
        {[...savedByTable.values()].some((o) => o.lines.some((l) => !isPrinted(l))) && (
          <span>
            <span className="mr-1.5 inline-block size-2.5 rounded-full bg-red-600" />
            Số đỏ: phiếu chưa xuất
          </span>
        )}
        {pendingByTable.size > 0 && (
          <span>
            <span className="mr-1.5 inline-block size-2.5 rounded-full bg-amber-500" />
            Đang chọn món, chưa lưu / chưa gửi
          </span>
        )}
      </p>
    )}
  </section>
);
