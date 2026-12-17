import { useQuery } from "@tanstack/react-query";
import { fetchData } from "@/lib/fetch-util";
import type { TicketItem } from "./print-ticket";

export interface KitchenTicketRecord {
  _id: string;
  tableName: string;
  items: TicketItem[];
  status: "unsent" | "sent";
  sentAt: string | null;
  createdBy?: { name?: string };
  createdAt: string;
}

/** Ngày hôm nay theo giờ máy, dạng YYYY-MM-DD. */
export const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const useKitchenTickets = (date: string) =>
  useQuery({
    queryKey: ["kitchen-tickets", date],
    enabled: Boolean(date),
    queryFn: () => {
      const from = new Date(`${date}T00:00:00`);
      const to = new Date(from);
      to.setDate(to.getDate() + 1);
      return fetchData<KitchenTicketRecord[]>(`/kitchen-tickets?from=${from.toISOString()}&to=${to.toISOString()}`);
    },
  });
