import axios from "axios";
import { fetchData, postData } from "@/lib/fetch-util";

export interface TimekeepingStatus {
  punches: number;
  employees: number;
  maxSqlId: number;
  minDate: string | null;
  maxDate: string | null;
  lastSync: { at: string; punchNew: number; byName?: string } | null;
  /** Chương trình tự đồng bộ (mỗi phút) trên máy có SQL Server: lần kiểm tra gần nhất */
  autoSync?: { checkedAt: string; error: string } | null;
}

/** Quá chừng này chưa thấy máy có SQL Server báo về → coi như đang tắt */
const AUTO_ALIVE_MS = 5 * 60 * 1000;
export const isAutoSyncAlive = (s?: TimekeepingStatus | null) =>
  Boolean(s?.autoSync && !s.autoSync.error && Date.now() - new Date(s.autoSync.checkedAt).getTime() < AUTO_ALIVE_MS);

/**
 * Đồng bộ máy chấm công.
 *  - Backend chạy trên máy có SQL Server (local): đọc SQL ngay.
 *  - Bản chính trên Render không thấy SQL Server (503): máy có SQL tự đẩy dữ liệu lên MongoDB mỗi phút
 *    (backend: npm run sync:timekeeping), ở đây chỉ kiểm tra máy đó còn chạy không.
 */
export async function syncTimekeeping(): Promise<{ source: "sql"; punchNew: number } | { source: "auto"; status: TimekeepingStatus }> {
  try {
    const r = await postData<{ punchNew: number }>("/timekeeping/sync-sql", {});
    return { source: "sql", punchNew: r.punchNew };
  } catch (error) {
    if (!axios.isAxiosError(error) || error.response?.status !== 503) throw error;
  }
  return { source: "auto", status: await fetchData<TimekeepingStatus>("/timekeeping/status") };
}
