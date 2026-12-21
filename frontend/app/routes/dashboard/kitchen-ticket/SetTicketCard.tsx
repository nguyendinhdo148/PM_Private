import { useState, type ReactNode } from "react";
import { ChevronDown, NotebookPen, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { Dish } from "./DishManagerDialog";
import type { TicketLine } from "./print-ticket";
import type { SetMenu } from "./SetManagerDialog";
import { SwapDishPopover } from "./SwapDishPopover";

interface Props {
  title: string;
  /** Đã xuất / chưa xuất */
  status?: ReactNode;
  lines: TicketLine[];
  isOpen: boolean;
  onToggle: () => void;
  sets: SetMenu[];
  dishById: Map<string, Dish>;
  onSwap: (line: TicketLine, dish: Dish) => void;
  onNote: (line: TicketLine, note: string) => void;
  onRemoveLine: (line: TicketLine) => void;
  onRemove: () => void;
}

/** Một set khách gọi = một phiếu in riêng. */
export const SetTicketCard = ({ title, status, lines, isOpen, onToggle, sets, dishById, onSwap, onNote, onRemoveLine, onRemove }: Props) => {
  const [noteLineId, setNoteLineId] = useState<string | null>(null);
  const swappedCount = lines.filter((l) => l.swappedFrom).length;

  return (
    <div className="border-b border-slate-200">
      <div className="flex items-center gap-1 bg-slate-50 pr-3">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={onToggle}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-2.5 pl-4 text-left"
        >
          <ChevronDown className={cn("size-4 shrink-0 text-slate-400 transition-transform", !isOpen && "-rotate-90")} />
          <span className="min-w-0 flex-1 break-words text-sm font-bold text-slate-900">{title}</span>
          {status}
          <span className="shrink-0 text-xs text-slate-500">
            {lines.length} món
            {swappedCount > 0 && <span className="font-semibold text-blue-700"> · đổi {swappedCount}</span>}
          </span>
        </button>
        <Button size="icon" variant="ghost" className="size-8" onClick={onRemove} aria-label={`Bỏ ${title}`}>
          <Trash2 className="size-4 text-red-500" />
        </Button>
      </div>

      {isOpen && (
        <ul className="divide-y divide-slate-100">
          {lines.map((line, index) => (
            <li key={line.id} className="px-4 py-1.5">
              <div className="flex items-center gap-1">
                <span className="w-5 shrink-0 text-xs tabular-nums text-slate-500">{index + 1}.</span>
                <span className={cn("min-w-0 flex-1 break-words text-sm font-medium", line.swappedFrom ? "text-blue-700" : "text-slate-900")}>
                  {line.name}
                  {!line.printedAt && lines.some((l) => l.printedAt) && <span className="ml-1.5 text-xs font-normal text-red-600">· mới</span>}
                </span>
                <SwapDishPopover line={line} sets={sets} dishById={dishById} onSwap={(dish) => onSwap(line, dish)} />
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  onClick={() => setNoteLineId(noteLineId === line.id ? null : line.id)}
                  aria-label={`Ghi chú ${line.name}`}
                  title="Ghi chú"
                >
                  <NotebookPen className={cn("size-4", line.note ? "text-amber-600" : "text-slate-400")} />
                </Button>
                <Button size="icon" variant="ghost" className="size-8" onClick={() => onRemoveLine(line)} aria-label={`Bỏ ${line.name}`} title="Bỏ món">
                  <Trash2 className="size-4 text-slate-400" />
                </Button>
              </div>
              {(noteLineId === line.id || line.note) && (
                <Input
                  autoFocus={noteLineId === line.id}
                  value={line.note}
                  maxLength={200}
                  onChange={(e) => onNote(line, e.target.value)}
                  onFocus={() => setNoteLineId(line.id)}
                  placeholder="Ghi chú"
                  aria-label={`Ghi chú cho ${line.name}`}
                  className="mb-1 mt-1 h-8 text-sm"
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
