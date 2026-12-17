import { useState } from "react";
import { Check, ChevronDown, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { splitTickets, type TicketItem } from "./print-ticket";
import { todayKey, useKitchenTickets, type KitchenTicketRecord } from "./use-kitchen-tickets";

interface Props {
  onClose: () => void;
  onPrint: (ticket: KitchenTicketRecord) => void;
  /** In lại riêng một phiếu (một set) */
  onPrintOne: (tableName: string, items: TicketItem[]) => void;
  onMarkSent: (ticket: KitchenTicketRecord) => void;
}

const FILTERS = [
  { value: "all", label: "Tất cả" },
  { value: "unsent", label: "Chưa gửi" },
  { value: "sent", label: "Đã gửi" },
] as const;

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

export const TicketHistoryDialog = ({ onClose, onPrint, onPrintOne, onMarkSent }: Props) => {
  const [date, setDate] = useState(todayKey);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["value"]>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const { data: tickets = [], isLoading, isError, refetch } = useKitchenTickets(date);

  const visible = filter === "all" ? tickets : tickets.filter((t) => t.status === filter);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[85vh] flex-col">
        <DialogHeader>
          <DialogTitle>Lịch sử phiếu bếp</DialogTitle>
          <DialogDescription>Bấm vào phiếu để xem chi tiết món.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            value={date}
            max={todayKey()}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Ngày"
            className="w-40"
          />
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={filter === f.value}
                onClick={() => setFilter(f.value)}
                className={cn(
                  "cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition",
                  filter === f.value ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-200">
          {isLoading ? (
            <Loader2 className="mx-auto my-16 size-6 animate-spin text-slate-400" />
          ) : isError ? (
            <div className="py-12 text-center text-sm text-slate-500">
              <p className="mb-3">Không tải được lịch sử.</p>
              <Button variant="outline" onClick={() => refetch()}>Thử lại</Button>
            </div>
          ) : visible.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">Không có phiếu nào</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {visible.map((ticket) => {
                const isOpen = openId === ticket._id;
                const isSent = ticket.status === "sent";
                const parts = splitTickets(ticket.items);
                return (
                  <li key={ticket._id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenId(isOpen ? null : ticket._id)}
                      className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-slate-900">Bàn {ticket.tableName}</span>
                        <span className="block text-xs text-slate-500">
                          {formatTime(ticket.createdAt)} · {parts.length} phiếu
                          {ticket.createdBy?.name && ` · ${ticket.createdBy.name}`}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
                          isSent ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900",
                        )}
                      >
                        {isSent ? "Đã gửi" : "Chưa gửi"}
                      </span>
                      <ChevronDown className={cn("size-4 shrink-0 text-slate-400 transition-transform", isOpen && "rotate-180")} />
                    </button>

                    {isOpen && (
                      <div className="bg-slate-50 px-4 pb-4 pt-1">
                        {parts.map((part) => (
                          <div key={part.title}>
                            <div className="flex items-center gap-2 border-b border-slate-300 pb-1 pt-3">
                              <p className="min-w-0 flex-1 break-words text-sm font-bold text-slate-900">{part.title}</p>
                              {isSent && parts.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => onPrintOne(ticket.tableName, part.items)}
                                  className="flex shrink-0 cursor-pointer items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                                >
                                  <Printer className="size-3.5" /> In riêng
                                </button>
                              )}
                            </div>
                            <ul className="divide-y divide-slate-200">
                              {part.items.map((item, index) => (
                                <li key={index} className="flex gap-2 py-2 text-sm">
                                  <span className="w-6 shrink-0 tabular-nums text-slate-500">{index + 1}.</span>
                                  <span className="min-w-0 flex-1 break-words text-slate-900">
                                    {item.name}
                                    {item.note && <span className="block text-xs text-slate-600">Ghi chú: {item.note}</span>}
                                  </span>
                                  <span className="shrink-0 font-bold tabular-nums">{item.quantity}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button size="sm" variant={isSent ? "outline" : "default"} onClick={() => onPrint(ticket)}>
                            <Printer className="size-4" /> {isSent ? "In lại" : "In"} {parts.length > 1 ? `cả ${parts.length} phiếu` : "phiếu"}
                          </Button>
                          {!isSent && (
                            <Button size="sm" variant="outline" onClick={() => onMarkSent(ticket)}>
                              <Check className="size-4" /> Đánh dấu đã gửi
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
