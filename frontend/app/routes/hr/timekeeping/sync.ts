import axios from "axios";
import { fetchData, postData } from "@/lib/fetch-util";
import type { Punch } from "./shifts";

export interface TimekeepingStatus {
  punches: number;
  employees: number;
  maxSqlId: number;
  minDate: string | null;
  maxDate: string | null;
  lastSync: { at: string; punchNew: number; byName?: string } | null;
}

/** Máy I7 chạy chamcong-web (đọc SQL Server của MITACO). Nhớ theo từng máy. */
export const AGENT_URL_KEY = "timekeeping-agent-url";
export const DEFAULT_AGENT_URL = "http://localhost:3000";
export const getAgentUrl = () =>
  (typeof window !== "undefined" && localStorage.getItem(AGENT_URL_KEY)) || DEFAULT_AGENT_URL;

type ExportedPunch = Omit<Punch, "tenNhanVien">;
interface ExportResult {
  ok: boolean;
  error?: string;
  employees: { maChamCong: number; maNhanVien: string; tenNhanVien: string }[];
  punches: ExportedPunch[];
}

// Máy chủ nhận tối đa ~100KB mỗi lần gửi
const BATCH = 300;

export class AgentUnreachableError extends Error {
  /** Lý do backend không tự đọc được SQL (nếu có) */
  sqlReason?: string;
}

/**
 * Đồng bộ: trình duyệt hỏi máy chủ đã có đến lần chấm nào, lấy phần mới từ chamcong-web trên máy I7,
 * rồi gửi lên máy chủ theo từng đợt. Máy chủ chỉ thêm lần chấm mới, không ghi đè.
 */
export async function syncFromAgent(agentUrl: string) {
  const status = await fetchData<TimekeepingStatus>("/timekeeping/status");

  let data: ExportResult;
  try {
    const res = await fetch(`${agentUrl.replace(/\/$/, "")}/api/export?afterId=${status.maxSqlId}`);
    data = await res.json();
  } catch {
    throw new AgentUnreachableError(agentUrl);
  }
  if (!data.ok) throw new Error(data.error || "chamcong-web báo lỗi khi đọc SQL Server");

  const { employees, punches } = data;
  let totalNew = 0;
  const batches = Math.max(1, Math.ceil(punches.length / BATCH));
  for (let i = 0; i < batches; i++) {
    const chunk = punches.slice(i * BATCH, (i + 1) * BATCH);
    const done = i === batches - 1;
    const r = await postData<{ punchNew: number }>("/timekeeping/import", {
      employees: i === 0 ? employees : [],
      punches: chunk,
      done,
      // Số lần chấm mới của các đợt trước, để nhật ký ghi tổng cả lượt
      previousNew: totalNew,
    });
    totalNew += r.punchNew;
  }
  return { punchNew: totalNew, employees: employees.length };
}

/**
 * Đồng bộ máy chấm công. Ưu tiên để backend tự đọc SQL Server (khi backend chạy trên máy có SQL,
 * vd. chạy local trên máy I7). Nếu backend không đọc được SQL (vd. bản trên Render) thì dùng chamcong-web.
 */
export async function syncTimekeeping(agentUrl: string): Promise<{ punchNew: number; source: "sql" | "agent" }> {
  let sqlReason: string | undefined;
  try {
    const r = await postData<{ punchNew: number }>("/timekeeping/sync-sql", {});
    return { punchNew: r.punchNew, source: "sql" };
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    // 503: backend không đọc được SQL; 404: backend bản cũ chưa có chức năng này
    if (status !== 503 && status !== 404) throw error;
    if (axios.isAxiosError(error)) sqlReason = error.response?.data?.message;
  }
  try {
    const r = await syncFromAgent(agentUrl);
    return { punchNew: r.punchNew, source: "agent" };
  } catch (error) {
    if (error instanceof AgentUnreachableError) error.sqlReason = sqlReason;
    throw error;
  }
}
