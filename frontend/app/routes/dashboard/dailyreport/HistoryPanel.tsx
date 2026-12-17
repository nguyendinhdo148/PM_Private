// Bảng "Lịch sử chỉnh sửa" của báo cáo tháng: ai sửa gì, từ giá trị nào thành giá trị nào,
// và nút khôi phục về đúng trạng thái trước lần sửa đó.
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight, CheckCircle2, FilePlus2, Lock, Redo2, FileSpreadsheet, History, Loader2, Pencil, RotateCcw, Trash2, Undo2, Wallet, X,
} from "lucide-react";
import { fetchData, postData } from "@/lib/fetch-util";
import { formatDateDisplay } from "./utils";

interface HistoryChange {
  field: string;
  label: string;
  from: number | string | null;
  to: number | string | null;
}

interface HistoryEntry {
  _id: string;
  entity: "daily" | "expense";
  action: "create" | "update" | "delete" | "import" | "restore";
  date?: string;
  targetId?: string;
  user?: { id?: string; name?: string };
  changes: HistoryChange[];
  summary?: string;
  restoredFrom?: string;
  mode?: "before" | "after";
  createdAt: string;
}

type Filter = "all" | "daily" | "expense";

const ACTION_META: Record<HistoryEntry["action"], { verb: string; icon: typeof Pencil; tone: string }> = {
  update: { verb: "đã sửa", icon: Pencil, tone: "bg-blue-50 text-blue-600 ring-blue-100" },
  create: { verb: "đã thêm", icon: FilePlus2, tone: "bg-emerald-50 text-emerald-600 ring-emerald-100" },
  delete: { verb: "đã xoá", icon: Trash2, tone: "bg-rose-50 text-rose-600 ring-rose-100" },
  import: { verb: "đã nhập Excel", icon: FileSpreadsheet, tone: "bg-violet-50 text-violet-600 ring-violet-100" },
  restore: { verb: "đã khôi phục", icon: RotateCcw, tone: "bg-amber-50 text-amber-600 ring-amber-100" },
};

const RESTORE_LABEL: Record<HistoryEntry["action"], string> = {
  update: "Khôi phục bản trước khi sửa",
  create: "Hoàn tác (xoá ngày vừa thêm)",
  delete: "Khôi phục ngày đã xoá",
  restore: "",
  import: "",
};

const formatValue = (field: string, v: HistoryChange["from"]) => {
  if (field.endsWith("note")) {
    const s = String(v ?? "").trim();
    return s ? `“${s}”` : "(trống)";
  }
  if (field === "date") return formatDateDisplay(String(v ?? ""));
  const n = Number(v) || 0;
  if (/guestCount|billCount/.test(field)) return n.toLocaleString("vi-VN");
  return n === 0 ? "0" : `${n.toLocaleString("vi-VN")} ₫`;
};

const timeAgo = (iso: string) => {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "vừa xong";
  if (min < 60) return `${min} phút trước`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} giờ trước`;
  return new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
};

const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Hôm nay";
  if (d.toDateString() === y.toDateString()) return "Hôm qua";
  return d.toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
};

const AVATAR_COLORS = ["bg-blue-500", "bg-emerald-500", "bg-amber-500", "bg-rose-500", "bg-violet-500", "bg-cyan-500"];
const colorFor = (seed = "") => {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
};

export default function HistoryPanel({
  reportId,
  open,
  onClose,
  onRestored,
}: {
  reportId?: string;
  open: boolean;
  onClose: () => void;
  onRestored: () => void;
}) {
  const [items, setItems] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!reportId) return;
    setLoading(true);
    try {
      const res = await fetchData<{ success: boolean; data: HistoryEntry[] }>(`/report-history?reportId=${reportId}`);
      setItems(res?.data || []);
    } catch (err) {
      console.error("Lỗi tải lịch sử:", err);
    } finally {
      setLoading(false);
    }
  }, [reportId]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  type RestoreMode = "before" | "after";

  const handleRestore = async (entry: HistoryEntry, mode: RestoreMode) => {
    const target = entry.entity === "expense" ? "định phí tháng" : `ngày ${formatDateDisplay(entry.date || "")}`;
    const when = `${new Date(entry.createdAt).toLocaleString("vi-VN")} của ${entry.user?.name || "Không rõ"}`;
    const ok = window.confirm(
      mode === "before"
        ? `${RESTORE_LABEL[entry.action]}?\n\nDữ liệu ${target} sẽ quay về ĐÚNG trạng thái trước lần thay đổi lúc ${when}.\nBạn vẫn có thể bấm "Hoàn tác" ngay trên mục này nếu đổi ý.`
        : `Hoàn tác khôi phục?\n\nDữ liệu ${target} sẽ được áp lại ĐÚNG như sau lần thay đổi lúc ${when}.`,
    );
    if (!ok) return;
    setRestoringId(entry._id);
    try {
      const res = await postData<{ success: boolean; message?: string }>(`/report-history/${entry._id}/restore`, { mode });
      setToast({ ok: true, text: res?.message || "Đã khôi phục" });
      onRestored();
      await load();
    } catch (err: any) {
      setToast({ ok: false, text: err?.response?.data?.message || "Thao tác thất bại" });
    } finally {
      setRestoringId(null);
    }
  };

  // Trạng thái từng lần sửa (cùng quy tắc với backend):
  //  editable = thay đổi mới nhất, chưa khôi phục → nút "Khôi phục"
  //  restored = đang ở trạng thái đã khôi phục      → nút "Hoàn tác"
  //  locked   = đã có thay đổi khác mới hơn         → khoá
  const { stateOf, byId, latestIds } = useMemo(() => {
    const map = new Map<string, HistoryEntry>();
    const newerByKey = new Map<string, HistoryEntry[]>(); // items đã sắp xếp mới → cũ
    const states = new Map<string, "editable" | "restored" | "locked">();
    for (const it of items) {
      map.set(it._id, it);
      const key = `${it.entity}:${it.targetId || ""}`;
      const newer = newerByKey.get(key) || [];
      if (it.action !== "import" && it.action !== "restore") {
        if (newer.length === 0) states.set(it._id, "editable");
        else if (newer.every((h) => h.action === "restore" && h.restoredFrom === it._id)) {
          states.set(it._id, (newer[0].mode || "before") === "before" ? "restored" : "editable");
        } else states.set(it._id, "locked");
      }
      if (it.action !== "import") newerByKey.set(key, [...newer, it]);
    }
    // Mục MỚI NHẤT của mỗi ngày / định phí là nơi duy nhất có nút thao tác
    const latestIds = new Set<string>();
    const seenKeys = new Set<string>();
    for (const it of items) {
      if (it.action === "import") continue;
      const key = `${it.entity}:${it.targetId || ""}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        latestIds.add(it._id);
      }
    }
    return { stateOf: (id: string) => states.get(id), byId: map, latestIds };
  }, [items]);

  // Nút trên mục mới nhất: thao tác luôn áp lên lần SỬA GỐC (backend kiểm tra cùng quy tắc)
  const actionFor = (it: HistoryEntry): { source: HistoryEntry; mode: RestoreMode; label: string } | null => {
    if (!latestIds.has(it._id) || it.action === "import") return null;
    if (it.action !== "restore") {
      return stateOf(it._id) === "editable" ? { source: it, mode: "before", label: RESTORE_LABEL[it.action] } : null;
    }
    const source = it.restoredFrom ? byId.get(it.restoredFrom) : undefined;
    if (!source) return null;
    const st = stateOf(source._id);
    if (st === "restored") return { source, mode: "after", label: "Hoàn tác" };
    if (st === "editable") return { source, mode: "before", label: "Khôi phục lại" };
    return null;
  };

  const filtered = useMemo(() => items.filter((i) => filter === "all" || i.entity === filter), [items, filter]);

  const groups = useMemo(() => {
    const map = new Map<string, HistoryEntry[]>();
    for (const it of filtered) {
      const key = new Date(it.createdAt).toDateString();
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(it);
    }
    return [...map.values()];
  }, [filtered]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="classic-theme fixed inset-0 z-[60] flex justify-end">
      <div className="absolute inset-0 bg-slate-900/30 backdrop-blur-[2px] animate-in fade-in" onClick={onClose} />

      <aside className="relative flex h-full w-full max-w-[480px] flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-300">
        {/* Header */}
        <div className="border-b border-slate-200 px-5 pb-4 pt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
                <History className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Lịch sử chỉnh sửa</h2>
                <p className="text-xs text-slate-500">Ai sửa gì, sửa từ đâu thành gì — có thể khôi phục</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              title="Đóng (Esc)"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
            {([
              { k: "all", label: "Tất cả" },
              { k: "daily", label: "Doanh thu ngày" },
              { k: "expense", label: "Định phí" },
            ] as const).map(({ k, label }) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={`cursor-pointer rounded-lg py-1.5 text-xs font-semibold transition ${
                  filter === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto bg-slate-50/60 px-4 py-4">
          {loading && items.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Đang tải lịch sử...
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center py-16 text-center">
              <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-slate-300 shadow-sm">
                <History className="h-7 w-7" />
              </span>
              <p className="text-sm font-medium text-slate-600">Chưa có thay đổi nào</p>
              <p className="mt-1 text-xs text-slate-400">Mỗi lần ai đó sửa báo cáo sẽ được ghi lại ở đây</p>
            </div>
          ) : (
            groups.map((group) => (
              <div key={group[0].createdAt} className="mb-5">
                <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400 first-letter:uppercase">
                  {dayLabel(group[0].createdAt)}
                </p>
                <ol className="relative space-y-3 border-l-2 border-slate-200 pl-5">
                  {group.map((it) => {
                    const meta = ACTION_META[it.action];
                    const Icon = it.entity === "expense" && it.action === "update" ? Wallet : meta.icon;
                    const target =
                      it.entity === "expense"
                        ? "định phí tháng"
                        : it.action === "import"
                          ? ""
                          : `ngày ${formatDateDisplay(it.date || "")}`;
                    const name = it.user?.name || "Không rõ";
                    return (
                      <li key={it._id} className="relative">
                        <span className={`absolute -left-[33px] top-3 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-slate-50 ${meta.tone}`}>
                          <Icon className="h-3 w-3" />
                        </span>

                        <div
                          className={`rounded-xl border bg-white p-3.5 shadow-sm transition ${
                            actionFor(it)
                              ? actionFor(it)!.mode === "after"
                                ? "border-blue-200 ring-1 ring-blue-100"
                                : "border-amber-200 ring-1 ring-amber-100"
                              : latestIds.has(it._id) || it.action === "import"
                                ? "border-slate-200"
                                : "border-slate-200 opacity-75"
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white ${colorFor(name)}`}>
                              {name.charAt(0).toUpperCase()}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm leading-snug text-slate-700">
                                <span className="font-semibold text-slate-900">{name}</span> {meta.verb}{" "}
                                {target && <span className="font-medium text-slate-900">{target}</span>}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-400" title={new Date(it.createdAt).toLocaleString("vi-VN")}>
                                {timeAgo(it.createdAt)} · {new Date(it.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
                              </p>
                            </div>
                          </div>

                          {it.summary && <p className="mt-2.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{it.summary}</p>}

                          {it.changes.length > 0 && (
                            <ul className="mt-3 space-y-1.5">
                              {it.changes.map((c) => (
                                <li key={c.field} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                                  <p className="mb-1 font-medium text-slate-500">{c.label}</p>
                                  <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                                    <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-rose-700 line-through decoration-rose-300">
                                      {formatValue(c.field, c.from)}
                                    </span>
                                    <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
                                    <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">
                                      {formatValue(c.field, c.to)}
                                    </span>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}

                          {it.action === "restore" && (() => {
                            const src = it.restoredFrom ? byId.get(it.restoredFrom) : undefined;
                            return (
                              <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-amber-700">
                                <RotateCcw className="h-3 w-3" />
                                {src
                                  ? `${(it.mode || "before") === "before" ? "Đưa về trạng thái trước" : "Hoàn tác khôi phục, áp lại"} lần ${ACTION_META[src.action].verb.replace("đã ", "")} lúc ${new Date(src.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} của ${src.user?.name || "Không rõ"}`
                                  : "Bản khôi phục"}
                              </p>
                            );
                          })()}

                          {(() => {
                            const act = actionFor(it);
                            if (act) {
                              const isUndo = act.mode === "after";
                              return (
                                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                                  <span className="px-1 text-[11px] text-slate-400">Thay đổi mới nhất</span>
                                  <button
                                    onClick={() => handleRestore(act.source, act.mode)}
                                    disabled={restoringId !== null}
                                    className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 transition disabled:cursor-default disabled:opacity-50 ${
                                      isUndo
                                        ? "bg-blue-50 text-blue-700 ring-blue-200 hover:bg-blue-100"
                                        : "bg-amber-50 text-amber-700 ring-amber-200 hover:bg-amber-100"
                                    }`}
                                    title={isUndo ? "Áp lại đúng bản sau khi sửa" : "Đưa về đúng bản trước khi sửa"}
                                  >
                                    {restoringId === act.source._id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : isUndo ? (
                                      <Redo2 className="h-3.5 w-3.5" />
                                    ) : (
                                      <Undo2 className="h-3.5 w-3.5" />
                                    )}
                                    {act.label}
                                  </button>
                                </div>
                              );
                            }
                            // Lần sửa gốc cũ hơn: chỉ hiện trạng thái, không có nút
                            if (it.action === "import" || it.action === "restore" || latestIds.has(it._id)) return null;
                            return (
                              <div className="mt-3 flex items-center border-t border-slate-100 pt-2.5">
                                {stateOf(it._id) === "restored" ? (
                                  <span className="flex items-center gap-1.5 px-1 text-xs font-medium text-emerald-600">
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Đã khôi phục
                                  </span>
                                ) : (
                                  <span className="flex items-center gap-1.5 px-1 text-xs text-slate-400">
                                    <Lock className="h-3.5 w-3.5" /> Đã có thay đổi mới hơn
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))
          )}
        </div>

        {toast && (
          <div
            className={`absolute bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-medium text-white shadow-lg animate-in fade-in slide-in-from-bottom-2 ${
              toast.ok ? "bg-emerald-600" : "bg-rose-600"
            }`}
          >
            {toast.text}
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
}
