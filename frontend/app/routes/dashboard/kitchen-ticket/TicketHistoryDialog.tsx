import { useState } from "react";
import { ChevronDown, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { splitTickets, type TicketItem } from "./print-ticket";
import { todayKey, useKitchenTickets, type KitchenTicketRecord } from "./use-kitchen-tickets";

interface Props {
  onClose: () => void;
  /** In lại cả lượt, hoặc chỉ một phiếu (một set) của lượt đó */
  onPrint: (ticket: KitchenTicketRecord, items: TicketItem[]) => void;
}

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

export const TicketHistoryDialog = ({ onClose, onPrint }: Props) => {
  const [date, setDate] = useState(todayKey);
  const [openId, setOpenId] = useState<string | null>(null);
  const { data: tickets = [], isLoading, isError, refetch } = useKitchenTickets(date);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[85vh] flex-col">
        <DialogHeader>
          <DialogTitle>Lịch sử phiếu bếp</DialogTitle>
          <DialogDescription>Bấm vào phiếu để xem chi tiết món.</DialogDescription>
        </DialogHeader>

        <Input
          type="date"
          value={date}
          max={todayKey()}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Ngày"
          className="w-40"
        />

        <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-200">
          {isLoading ? (
            <Loader2 className="mx-auto my-16 size-6 animate-spin text-slate-400" />
          ) : isError ? (
            <div className="py-12 text-center text-sm text-slate-500">
              <p className="mb-3">Không tải được lịch sử.</p>
              <Button variant="outline" onClick={() => refetch()}>Thử lại</Button>
            </div>
          ) : tickets.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">Không có phiếu nào</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {tickets.map((ticket) => {
                const isOpen = openId === ticket._id;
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
                      <ChevronDown className={cn("size-4 shrink-0 text-slate-400 transition-transform", isOpen && "rotate-180")} />
                    </button>

                    {isOpen && (
                      <div className="bg-slate-50 px-4 pb-4 pt-1">
                        {parts.map((part) => (
                          <div key={part.title}>
                            <div className="flex items-center gap-2 border-b border-slate-300 pb-1 pt-3">
                              <p className="min-w-0 flex-1 break-words text-sm font-bold text-slate-900">{part.title}</p>
                              {parts.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => onPrint(ticket, part.items)}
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
                        <Button size="sm" className="mt-3" onClick={() => onPrint(ticket, ticket.items)}>
                          <Printer className="size-4" /> In lại {parts.length > 1 ? `cả ${parts.length} phiếu` : "phiếu"}
                        </Button>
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
