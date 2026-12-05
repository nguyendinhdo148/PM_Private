import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import {
  Plus, Trash2, List, Download, CalendarDays,
  ChevronLeft, ChevronRight, Loader2, Send, Copy, Check, FileSpreadsheet,
  Filter, Wallet, Receipt, ReceiptText, Users, Coins, TrendingUp, TrendingDown,
  BarChart3, ArrowUpRight, ArrowDownRight, ArrowRight, CreditCard, Lightbulb,
  Sparkles, History, PieChart as PieChartIcon, type LucideIcon,
} from "lucide-react";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { fetchData, postData, deleteData } from "@/lib/fetch-util";
import * as XLSX from "xlsx";
import {
  Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
  Area, AreaChart, Legend, ComposedChart, PieChart, Pie, Cell,
} from "recharts";

// ============================================================
// TYPES
// ============================================================

export interface MonthlyReport {
  _id: string;
  monthKey: string;
  title: string;
  totalGross: number;
  preTaxRevenue: number;
  guestCount: number;
  billCount: number;
  daysCount: number;
  foodRevenue?: number;
  drinkRevenue?: number;
  otherRevenue?: number;
  cash?: number;
  transfer?: number;
  card?: number;
  debt?: number;
  founderPoints?: number;
  totalExpense?: number;
}

export interface DailyRevenue {
  _id?: string;
  reportId: string;
  date: string;
  dayOfWeek: string;
  cash: number;
  transfer: number;
  card: number;
  debt: number;
  founderPoints: number;
  foodRevenue?: number;
  drinkRevenue?: number;
  otherRevenue?: number;
  preTaxRevenue: number;
  totalGross: number;
  guestCount: number;
  billCount: number;
  note?: string;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data: T;
  message?: string;
}

// ============================================================
// HELPERS
// ============================================================

const sanitizeSheetName = (name: string) =>
  name.replace(/[:\\/?*\[\]]/g, "_");

const formatDateForExcel = (dateString: string) => {
  if (!dateString) return "";
  const parts = dateString.split("-");
  if (parts.length !== 3) return dateString;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const fmtCompact = (n: number) => {
  if (!n || isNaN(n)) return "0";
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return (n / 1_000_000_000).toFixed(2) + " tỷ";
  if (abs >= 1_000_000) return (n / 1_000_000).toFixed(2) + " tr";
  if (abs >= 1_000) return (n / 1_000).toFixed(0) + "K";
  return n.toString();
};

const formatCurrency = (val: number) => {
  if (!val) return "0";
  return new Intl.NumberFormat("vi-VN").format(val);
};

// Cache enrich trong memory — tránh refetch khi quay lại trang
const enrichCache = new Map<string, { data: MonthlyReport; ts: number }>();
const CACHE_TTL = 1000 * 60 * 5; // 5 phút

// ============================================================
// AI ANSWER RENDERER
// ============================================================

interface Section {
  emoji?: string;
  title?: string;
  lines: string[];
}

interface ChartSpec {
  type: "bar" | "line" | "pie";
  title?: string;
  data: { name: string; value: number }[];
}

const SECTION_EMOJIS = "📊|👥|🧾|💰|💸|📌|💡|⚠️|🎯|📈|📉|🔥|✅|❌|💳|🚀|🔗";

function parseAiAnswer(text: string): { intro: string[]; sections: Section[] } {
  if (!text) return { intro: [], sections: [] };

  const normalized = text.replace(
    new RegExp(`([^\\n])\\s*(${SECTION_EMOJIS})`, "g"),
    (_m, before, emoji) => `${before}\n\n${emoji}`
  );

  const lines = normalized.split("\n").map((l) => l.trimEnd());
  const intro: string[] = [];
  const sections: Section[] = [];
  let current: Section | null = null;

  const emojiLineRegex = new RegExp(`^(${SECTION_EMOJIS})\\s*(.*)$`);

  for (const line of lines) {
    const emojiMatch = line.match(emojiLineRegex);
    if (emojiMatch) {
      if (current) sections.push(current);
      current = { emoji: emojiMatch[1], title: emojiMatch[2].trim(), lines: [] };
      continue;
    }
    if (current) {
      current.lines.push(line);
    } else {
      intro.push(line);
    }
  }
  if (current) sections.push(current);

  return {
    intro: intro.filter((l) => l.trim()),
    sections,
  };
}

function extractChartBlocks(text: string): { cleanText: string; charts: ChartSpec[] } {
  const charts: ChartSpec[] = [];
  const chartRegex = /\[CHART:(\w+)\]\s*(\{[\s\S]*?\})\s*\[\/CHART\]/g;

  const cleanText = text.replace(chartRegex, (_, type, jsonStr) => {
    try {
      const spec = JSON.parse(jsonStr);
      charts.push({ type: type as ChartSpec["type"], ...spec });
    } catch (e) {
      console.warn("Invalid chart spec:", jsonStr);
    }
    return "";
  });

  return { cleanText, charts };
}

function formatInline(text: string): React.ReactNode {
  let cleaned = text.replace(/\*\*(.+?)\*\*/g, "$1");
  cleaned = cleaned.replace(/\*(.+?)\*/g, "$1");
  cleaned = cleaned.replace(/\b(\d{6,})\b/g, (m) => Number(m).toLocaleString("vi-VN"));

  if (!/https?:\/\//.test(cleaned)) return cleaned;

  const urlRegex = /(https?:\/\/[^\s)]+)/g;
  const parts = cleaned.split(urlRegex);
  const testRegex = /^https?:\/\//;

  return parts.map((part, i) => {
    if (testRegex.test(part)) {
      return (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 hover:text-blue-800 underline underline-offset-2 font-medium break-all"
        >
          {part.replace(/^https?:\/\//, "")}
        </a>
      );
    }
    return part;
  });
}

const ChartBlock = React.memo(function ChartBlock({ spec }: { spec: ChartSpec }) {
  const colors = ["#0f172a", "#3b82f6", "#8b5cf6", "#10b981", "#f59e0b"];

  if (!spec.data || spec.data.length === 0) return null;

  if (spec.type === "pie") {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-3 my-3">
        {spec.title && (
          <p className="text-xs font-semibold text-slate-600 mb-2">{spec.title}</p>
        )}
        <div className="h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={spec.data} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={2}>
                {spec.data.map((_, i) => <Cell key={i} fill={colors[i % colors.length]} />)}
              </Pie>
              <Tooltip formatter={(v: any) => Number(v).toLocaleString("vi-VN") + " đ"} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
    );
  }

  if (spec.type === "line") {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-3 my-3">
        {spec.title && (
          <p className="text-xs font-semibold text-slate-600 mb-2">{spec.title}</p>
        )}
        <div className="h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={spec.data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#6b7280" }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(v) => `${(v / 1_000_000).toFixed(0)}M`} tick={{ fontSize: 11, fill: "#6b7280" }} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v: any) => Number(v).toLocaleString("vi-VN") + " đ"} />
              <Area type="monotone" dataKey="value" stroke="#0f172a" fill="#0f172a" fillOpacity={0.15} strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 my-3">
      {spec.title && (
        <p className="text-xs font-semibold text-slate-600 mb-2">{spec.title}</p>
      )}
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={spec.data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#6b7280" }} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={(v) => `${(v / 1_000_000).toFixed(0)}M`} tick={{ fontSize: 11, fill: "#6b7280" }} axisLine={false} tickLine={false} />
            <Tooltip formatter={(v: any) => Number(v).toLocaleString("vi-VN") + " đ"} />
            <Bar dataKey="value" fill="#0f172a" radius={[4, 4, 0, 0]} maxBarSize={48} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
});

const AiAnswerRenderer = React.memo(function AiAnswerRenderer({ text }: { text: string }) {
  const { cleanText, charts } = useMemo(() => extractChartBlocks(text), [text]);
  const { intro, sections } = useMemo(() => parseAiAnswer(cleanText), [cleanText]);

  return (
    <div className="space-y-4 text-sm">
      {intro.length > 0 && (
        <p className="text-[15px] text-slate-800 leading-relaxed">
          {formatInline(intro.join(" "))}
        </p>
      )}

      {sections.map((sec, i) => (
        <div
          key={i}
          className="rounded-lg border border-slate-200 bg-slate-50/60 overflow-hidden"
        >
          {sec.title && (
            <div className="flex items-center gap-2 px-4 py-2.5 bg-white border-b border-slate-200">
              <span className="text-base leading-none">{sec.emoji}</span>
              <span className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                {formatInline(sec.title)}
              </span>
            </div>
          )}

          <div className="px-4 py-3 space-y-1.5">
            {sec.lines
              .filter((l) => l.trim())
              .map((line, j) => {
                const trimmed = line.trim();
                const isBullet = /^[•\-*]\s/.test(trimmed);
                const isArrow = trimmed.startsWith("→");
                const isNumbered = /^\d+\.\s/.test(trimmed);

                const clean = trimmed
                  .replace(/^[•\-*]\s/, "")
                  .replace(/^→\s*/, "")
                  .replace(/^\d+\.\s/, "")
                  .trim();

                if (isArrow) {
                  return (
                    <div key={j} className="flex items-start gap-2 pt-1">
                      <span className="text-slate-400 text-sm mt-0.5 flex-shrink-0">→</span>
                      <span className="text-sm text-slate-800 leading-relaxed font-medium">
                        {formatInline(clean)}
                      </span>
                    </div>
                  );
                }

                if (isNumbered) {
                  const num = trimmed.match(/^(\d+)\./)?.[1];
                  return (
                    <div key={j} className="flex items-start gap-2">
                      <span className="text-xs font-semibold text-slate-500 mt-0.5 w-4 flex-shrink-0 tabular-nums">
                        {num}.
                      </span>
                      <span className="text-sm text-slate-700 leading-relaxed">
                        {formatInline(clean)}
                      </span>
                    </div>
                  );
                }

                if (isBullet) {
                  return (
                    <div key={j} className="flex items-start gap-2">
                      <span className="w-1 h-1 rounded-full bg-slate-400 mt-2 flex-shrink-0" />
                      <span className="text-sm text-slate-700 leading-relaxed tabular-nums">
                        {formatInline(clean)}
                      </span>
                    </div>
                  );
                }

                return (
                  <p key={j} className="text-sm text-slate-700 leading-relaxed">
                    {formatInline(line)}
                  </p>
                );
              })}
          </div>
        </div>
      ))}

      {charts.map((spec, i) => (
        <ChartBlock key={i} spec={spec} />
      ))}
    </div>
  );
});

// ============================================================
// MAIN
// ============================================================

// ============================================================
// UI HELPERS (chỉ phục vụ giao diện)
// ============================================================

const Panel = ({
  title,
  description,
  icon: Icon,
  action,
  children,
  className = "",
  bodyClassName = "px-5 pb-5",
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  icon?: LucideIcon;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) => (
  <section className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>
    {(title || action) && (
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-5">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && (
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <Icon className="size-[18px]" />
            </span>
          )}
          <div className="min-w-0">
            {title && <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>}
            {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
          </div>
        </div>
        {action}
      </div>
    )}
    <div className={bodyClassName}>{children}</div>
  </section>
);

const KPI_TONES = {
  sky: "bg-sky-50 text-sky-600",
  blue: "bg-blue-50 text-blue-600",
  emerald: "bg-emerald-50 text-emerald-600",
  amber: "bg-amber-50 text-amber-600",
  rose: "bg-rose-50 text-rose-600",
} as const;

const KpiCard = ({
  label,
  value,
  sub,
  icon: Icon,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  sub: React.ReactNode;
  icon: LucideIcon;
  tone: keyof typeof KPI_TONES;
}) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md">
    <div className="flex items-center justify-between gap-2">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <span className={`flex size-8 items-center justify-center rounded-lg ${KPI_TONES[tone]}`}>
        <Icon className="size-4" />
      </span>
    </div>
    <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">{value}</p>
    <p className="mt-1 truncate text-xs text-slate-500 tabular-nums">{sub}</p>
  </div>
);

const MiniStat = ({
  label,
  value,
  icon: Icon,
  valueClass = "text-slate-900",
}: {
  label: string;
  value: React.ReactNode;
  icon: LucideIcon;
  valueClass?: string;
}) => (
  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
      <Icon className="size-4" />
    </span>
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`truncate text-base font-bold tabular-nums ${valueClass}`}>{value}</p>
    </div>
  </div>
);

const selectClass =
  "h-9 cursor-pointer rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 shadow-xs transition-colors hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400";


const MyTasks = () => {
  const navigate = useNavigate();
  const [reports, setReports] = useState<MonthlyReport[]>([]);
  const [enrichedReports, setEnrichedReports] = useState<MonthlyReport[]>([]);
  const [loadingExpenses, setLoadingExpenses] = useState(false);
  const [chartIndex, setChartIndex] = useState(0);
  const chartPageSize = 12;

  const [newMonth, setNewMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });

  const [filterYear, setFilterYear] = useState<string>("all");
  const [filterQuarter, setFilterQuarter] = useState<string>("all");
  const [filterMonth, setFilterMonth] = useState<string>("all");

  const [aiPrompt, setAiPrompt] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiCopied, setAiCopied] = useState(false);

  // ─── LOAD REPORTS: 1 request hiển thị ngay, enrich nền ───
  const loadReports = useCallback(async () => {
    try {
      const res = (await fetchData("/monthly-reports")) as ApiResponse<MonthlyReport[]>;
      if (!res.success) return;

      setReports(res.data);

      // Set ngay với data thô (KPI sẽ hiện ngay, các field breakdown = 0)
      setEnrichedReports((prev) => {
        const map = new Map(prev.map((r) => [r._id, r]));
        return res.data.map((r) => {
          const cached = map.get(r._id);
          // ưu tiên cache trong memory nếu có
          const mem = enrichCache.get(r._id);
          if (mem && Date.now() - mem.ts < CACHE_TTL) return mem.data;
          return cached || r;
        });
      });

      // Enrich nền, không block UI
      enrichReportsInBackground(res.data);
    } catch (error) {
      console.error("Lỗi khi tải dữ liệu tháng:", error);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  // ─── ENRICH NỀN: concurrency 4, progressive update, có cache ───
  const enrichReportsInBackground = useCallback((list: MonthlyReport[]) => {
    if (list.length === 0) return;

    // Nếu tất cả đã có trong cache → không cần setLoading
    const needsFetch = list.some((r) => {
      const c = enrichCache.get(r._id);
      return !c || Date.now() - c.ts >= CACHE_TTL;
    });
    if (!needsFetch) return;

    setLoadingExpenses(true);

    let pending = list.length;
    const queue = [...list];
    const CONCURRENCY = 4;
    let active = 0;

    const finalize = () => {
      pending--;
      if (pending <= 0) setLoadingExpenses(false);
    };

    const runNext = async (): Promise<void> => {
      if (queue.length === 0) return;
      const report = queue.shift()!;
      active++;

      try {
        // Ưu tiên cache memory
        const cached = enrichCache.get(report._id);
        const now = Date.now();
        if (cached && now - cached.ts < CACHE_TTL) {
          setEnrichedReports((prev) => {
            const idx = prev.findIndex((r) => r._id === cached.data._id);
            if (idx === -1) return [...prev, cached.data];
            const next = prev.slice();
            next[idx] = cached.data;
            return next;
          });
          return;
        }

        const dailyRes = (await fetchData(
          `/daily-revenues?reportId=${report._id}`
        )) as ApiResponse<DailyRevenue[]>;

        let cash = 0, transfer = 0, card = 0, debt = 0, founderPoints = 0;
        let foodRevenue = 0, drinkRevenue = 0, otherRevenue = 0;

        if (dailyRes.success && Array.isArray(dailyRes.data)) {
          for (const d of dailyRes.data) {
            cash += Number(d.cash) || 0;
            transfer += Number(d.transfer) || 0;
            card += Number(d.card) || 0;
            debt += Number(d.debt) || 0;
            founderPoints += Number(d.founderPoints) || 0;
            foodRevenue += Number(d.foodRevenue) || 0;
            drinkRevenue += Number(d.drinkRevenue) || 0;
            otherRevenue += Number(d.otherRevenue) || 0;
          }
        }

        const enriched: MonthlyReport = {
          ...report,
          cash,
          transfer,
          card,
          debt,
          founderPoints,
          foodRevenue,
          drinkRevenue,
          otherRevenue,
          // giữ totalExpense nếu backend đã trả sẵn
          totalExpense: report.totalExpense || 0,
        };

        enrichCache.set(report._id, { data: enriched, ts: Date.now() });

        setEnrichedReports((prev) => {
          const idx = prev.findIndex((r) => r._id === enriched._id);
          if (idx === -1) return [...prev, enriched];
          const next = prev.slice();
          next[idx] = enriched;
          return next;
        });
      } catch (e) {
        console.error(`Lỗi enrich tháng ${report.title}:`, e);
      } finally {
        active--;
        finalize();
        if (queue.length > 0 && active < CONCURRENCY) runNext();
      }
    };

    // Khởi động CONCURRENCY workers
    for (let i = 0; i < Math.min(CONCURRENCY, list.length); i++) {
      runNext();
    }
  }, []);

  // ─── FETCH RIÊNG EXPENSE CHO THÁNG MỚI NHẤT (chỉ khi thiếu) ───
  // Đặt sau khi có enrichedReports và filteredData
  // (đặt bên dưới sau khi tính latestMonth)

  const handleCreateMonth = async () => {
    if (!newMonth) return alert("Vui lòng chọn tháng!");
    const parts = newMonth.split("-");
    const title = `Tháng ${parts[1]}/${parts[0]}`;

    const res = (await postData("/monthly-reports", { monthKey: newMonth, title })) as ApiResponse<MonthlyReport>;
    if (res.success) {
      // clear cache để fetch lại
      enrichCache.clear();
      loadReports();
      navigate(`/daily-report/${res.data._id}`);
    } else {
      alert(res.message);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("CẢNH BÁO: Xoá tháng này sẽ XOÁ SẠCH TOÀN BỘ dữ liệu báo cáo từng ngày bên trong. Bạn chắc chắn chứ?")) return;
    const res = (await deleteData(`/monthly-reports/${id}`)) as ApiResponse<any>;
    if (res.success) {
      enrichCache.delete(id);
      loadReports();
    } else {
      alert(res.message);
    }
  };

  // ============================================================
  // FILTER + DERIVED
  // ============================================================
  const sortedReports = useMemo(
    () => [...enrichedReports].sort((a, b) => b.monthKey.localeCompare(a.monthKey)),
    [enrichedReports]
  );

  const availableYears = useMemo(() => {
    const years = new Set(reports.map((r) => r.monthKey.split("-")[0]));
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [reports]);

  const getFilteredReports = useCallback(
    (list: MonthlyReport[]) => {
      return list.filter((r) => {
        const [year, monthStr] = r.monthKey.split("-");
        const month = Number(monthStr);
        if (filterYear !== "all" && year !== filterYear) return false;
        if (filterQuarter !== "all") {
          const q = Math.ceil(month / 3);
          if (filterQuarter !== `Q${q}`) return false;
        }
        if (filterMonth !== "all" && r.monthKey !== filterMonth) return false;
        return true;
      });
    },
    [filterYear, filterQuarter, filterMonth]
  );

  const filteredData = useMemo(
    () => getFilteredReports(sortedReports),
    [getFilteredReports, sortedReports]
  );

  const latestMonth = filteredData[0] || null;
  const olderMonths = useMemo(() => filteredData.slice(1), [filteredData]);

  // Fetch expense riêng cho latestMonth nếu chưa có
  useEffect(() => {
    if (!latestMonth) return;
    if (latestMonth.totalExpense && latestMonth.totalExpense > 0) return;

    let cancelled = false;
    (async () => {
      try {
        const res = (await fetchData(
          `/monthly-reports/${latestMonth._id}`
        )) as ApiResponse<any>;
        if (cancelled || !res.success) return;
        const m = res.data;
        const expensePerDay =
          (Number(m.rent) || 0) +
          (Number(m.electricity) || 0) +
          (Number(m.water) || 0) +
          (Number(m.internet) || 0) +
          (Number(m.telephone) || 0) +
          (Number(m.garbage) || 0) +
          (Number(m.employeeSalary) || 0) +
          (Number(m.otherExpense) || 0);
        const totalExpense = expensePerDay * (latestMonth.daysCount || 0);

        setEnrichedReports((prev) =>
          prev.map((r) =>
            r._id === latestMonth._id ? { ...r, totalExpense } : r
          )
        );

        // cập nhật cache
        const c = enrichCache.get(latestMonth._id);
        if (c) {
          enrichCache.set(latestMonth._id, {
            data: { ...c.data, totalExpense },
            ts: Date.now(),
          });
        }
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, [latestMonth?._id, latestMonth?.totalExpense, latestMonth?.daysCount]);

  const totalOfFilteredData = useMemo(() => {
    return filteredData.reduce(
      (acc, r) => {
        acc.totalGross += r.totalGross;
        acc.preTaxRevenue += r.preTaxRevenue;
        acc.guestCount += r.guestCount;
        acc.billCount += r.billCount;
        acc.daysCount += r.daysCount;
        acc.foodRevenue += r.foodRevenue || 0;
        acc.drinkRevenue += r.drinkRevenue || 0;
        acc.otherRevenue += r.otherRevenue || 0;
        acc.cash += r.cash || 0;
        acc.transfer += r.transfer || 0;
        acc.card += r.card || 0;
        acc.debt += r.debt || 0;
        acc.founderPoints += r.founderPoints || 0;
        acc.totalExpense += r.totalExpense || 0;
        return acc;
      },
      {
        totalGross: 0, preTaxRevenue: 0, guestCount: 0, billCount: 0, daysCount: 0,
        foodRevenue: 0, drinkRevenue: 0, otherRevenue: 0,
        cash: 0, transfer: 0, card: 0, debt: 0, founderPoints: 0,
        totalExpense: 0,
      }
    );
  }, [filteredData]);

  const profitAfterFixed = totalOfFilteredData.preTaxRevenue - totalOfFilteredData.totalExpense;
  const profitMargin =
    totalOfFilteredData.preTaxRevenue > 0
      ? (profitAfterFixed / totalOfFilteredData.preTaxRevenue) * 100
      : 0;

  const stats = useMemo(() => {
    if (filteredData.length === 0) return null;
    const revenues = filteredData.map((r) => r.totalGross);
    const avgRevenue = revenues.reduce((a, b) => a + b, 0) / revenues.length;
    const maxRevenue = Math.max(...revenues);
    const minRevenue = Math.min(...revenues);
    const sorted = [...filteredData].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
    const growthRates: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i - 1].totalGross > 0) {
        growthRates.push(((sorted[i].totalGross - sorted[i - 1].totalGross) / sorted[i - 1].totalGross) * 100);
      }
    }
    const avgGrowth = growthRates.length > 0 ? growthRates.reduce((a, b) => a + b, 0) / growthRates.length : 0;
    return { avgRevenue, maxRevenue, minRevenue, avgGrowth, totalMonths: filteredData.length };
  }, [filteredData]);

  // ============================================================
  // CHART DATA
  // ============================================================
  const allChartData = useMemo(() => {
    return [...filteredData].reverse().map((r) => {
      const [y, m] = r.monthKey.split("-");
      return {
        name: m + "/" + y,
        total: r.totalGross,
        guest: r.guestCount,
        bill: r.billCount,
        monthKey: r.monthKey,
      };
    });
  }, [filteredData]);

  const chartData = useMemo(() => {
    const start = chartIndex * chartPageSize;
    return allChartData.slice(start, start + chartPageSize);
  }, [allChartData, chartIndex]);

  const totalPages = Math.ceil(allChartData.length / chartPageSize);

  useEffect(() => {
    setChartIndex(0);
  }, [filterYear, filterQuarter, filterMonth]);

  // ============================================================
  // CƠ CẤU + PAYMENT — THÁNG MỚI NHẤT
  // ============================================================
  const mixSource: any = latestMonth || totalOfFilteredData;

  const revenueMix = useMemo(
    () => [
      { name: "Món ăn", value: Number(mixSource.foodRevenue) || 0, color: "#0f172a" },
      { name: "Đồ uống", value: Number(mixSource.drinkRevenue) || 0, color: "#3b82f6" },
      { name: "Khác", value: Number(mixSource.otherRevenue) || 0, color: "#8b5cf6" },
    ],
    [mixSource.foodRevenue, mixSource.drinkRevenue, mixSource.otherRevenue]
  );
  const revenueMixTotal =
    (Number(mixSource.foodRevenue) || 0) +
    (Number(mixSource.drinkRevenue) || 0) +
    (Number(mixSource.otherRevenue) || 0);

  const paymentMix = useMemo(
    () => [
      { name: "Tiền mặt", value: Number(mixSource.cash) || 0, color: "#10b981" },
      { name: "Chuyển khoản", value: Number(mixSource.transfer) || 0, color: "#3b82f6" },
      { name: "Cà thẻ", value: Number(mixSource.card) || 0, color: "#0f172a" },
      { name: "Công nợ", value: Number(mixSource.debt) || 0, color: "#f59e0b" },
      { name: "Điểm Founder", value: Number(mixSource.founderPoints) || 0, color: "#8b5cf6" },
    ],
    [mixSource.cash, mixSource.transfer, mixSource.card, mixSource.debt, mixSource.founderPoints]
  );
  const paymentTotal = paymentMix.reduce((s, p) => s + p.value, 0);

  const insights = useMemo(() => {
    const list: { level: "red" | "yellow" | "green"; text: string }[] = [];
    if (!stats || filteredData.length === 0) return list;

    const sortedAsc = [...filteredData].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
    const latest = sortedAsc[sortedAsc.length - 1];
    const prev = sortedAsc[sortedAsc.length - 2];

    if (prev && prev.totalGross > 0) {
      const delta = ((latest.totalGross - prev.totalGross) / prev.totalGross) * 100;
      if (delta <= -3) list.push({ level: "red", text: `${latest.title} giảm ${Math.abs(delta).toFixed(1)}% so với ${prev.title}` });
      else if (delta >= 3) list.push({ level: "green", text: `${latest.title} tăng ${delta.toFixed(1)}% so với ${prev.title}` });
    }

    if (profitAfterFixed < 0) {
      list.push({ level: "red", text: `Tổng kết quả sau định phí ÂM: ${formatCurrency(profitAfterFixed)} đ` });
    } else if (profitMargin < 10) {
      list.push({ level: "yellow", text: `Biên lợi nhuận mỏng: ${profitMargin.toFixed(1)}%` });
    } else {
      list.push({ level: "green", text: `Biên lợi nhuận: ${profitMargin.toFixed(1)}%` });
    }

    if (totalOfFilteredData.debt > 0) {
      const debtRatio = totalOfFilteredData.totalGross > 0
        ? (totalOfFilteredData.debt / totalOfFilteredData.totalGross) * 100
        : 0;
      list.push({
        level: debtRatio > 5 ? "yellow" : "green",
        text: `Công nợ ${formatCurrency(totalOfFilteredData.debt)} đ (${debtRatio.toFixed(1)}% DT)`,
      });
    }

    if (stats.maxRevenue && stats.minRevenue && stats.maxRevenue > 0) {
      const spread = ((stats.maxRevenue - stats.minRevenue) / stats.maxRevenue) * 100;
      list.push({
        level: spread > 50 ? "yellow" : "green",
        text: `Chênh lệch tháng cao/thấp: ${spread.toFixed(1)}%`,
      });
    }

    return list;
  }, [stats, filteredData, profitAfterFixed, profitMargin, totalOfFilteredData]);

  // ============================================================
  // EXPORT EXCEL (CƠ BẢN)
  // ============================================================
  const handleExportExcel = async () => {
    if (filteredData.length === 0) return alert("Không có dữ liệu trong khoảng thời gian này!");

    const workbook = XLSX.utils.book_new();

    const aoaSummary: any[][] = [
      ["BÁO CÁO TỔNG HỢP DOANH THU"],
      [`Kỳ: ${filterMonth !== "all" ? "Tháng " + filterMonth.split("-")[1] + "/" + filterMonth.split("-")[0] : (filterQuarter !== "all" ? filterQuarter + " - " + filterYear : "Tất cả các tháng")}`],
      [],
    ];
    aoaSummary.push(["STT", "Kỳ Báo Cáo", "DT trước PPV/VAT", "Tổng DT (VAT)", "Số khách", "DT / Khách", "Số bill", "Đã ghi nhận"]);

    filteredData.forEach((r, idx) => {
      aoaSummary.push([
        idx + 1,
        r.title,
        r.preTaxRevenue,
        r.totalGross,
        r.guestCount,
        r.guestCount > 0 ? Math.round(r.totalGross / r.guestCount) : 0,
        r.billCount,
        r.daysCount + " ngày",
      ]);
    });

    aoaSummary.push([]);
    aoaSummary.push([
      "", "TỔNG CỘNG",
      totalOfFilteredData.preTaxRevenue,
      totalOfFilteredData.totalGross,
      totalOfFilteredData.guestCount,
      totalOfFilteredData.guestCount > 0 ? Math.round(totalOfFilteredData.totalGross / totalOfFilteredData.guestCount) : 0,
      totalOfFilteredData.billCount,
      totalOfFilteredData.daysCount + " ngày",
    ]);

    const wsSummary = XLSX.utils.aoa_to_sheet(aoaSummary);
    wsSummary["!cols"] = [
      { wch: 6 }, { wch: 18 }, { wch: 20 }, { wch: 20 }, { wch: 12 }, { wch: 15 }, { wch: 12 }, { wch: 14 },
    ];

    XLSX.utils.book_append_sheet(workbook, wsSummary, "Tổng hợp");

    const detailRequests = filteredData.map(async (report) => {
      try {
        const detailRes = await fetchData(`/daily-revenues?reportId=${report._id}`) as ApiResponse<DailyRevenue[]>;
        return { report, dailyData: detailRes.success ? detailRes.data : [] };
      } catch {
        return { report, dailyData: [] };
      }
    });

    const detailResults = await Promise.all(detailRequests);

    detailResults.forEach(({ report, dailyData }) => {
      const aoaDetail: any[][] = [[`BÁO CÁO DOANH THU ${report.title.toUpperCase()}`], []];
      aoaDetail.push([
        "Ngày", "Thứ", "Tiền mặt", "Chuyển khoản", "Cà thẻ", "Công nợ", "Điểm Founder",
        "DT trước PPV & VAT", "Tổng DT (VAT)", "Số khách", "DT / Khách", "Số bill", "Ghi Chú",
      ]);

      const sortedDetail = [...dailyData].sort((a, b) => a.date.localeCompare(b.date));

      let tCash = 0, tTransfer = 0, tCard = 0, tDebt = 0, tFounder = 0;
      let tPreTax = 0, tGross = 0, tGuest = 0, tBill = 0;
      let currentWeek = 0;

      sortedDetail.forEach((row) => {
        const g = Number(row.cash || 0) + Number(row.transfer || 0) + Number(row.card || 0) + Number(row.debt || 0) + Number(row.founderPoints || 0);
        const avg = row.guestCount > 0 ? Math.round(g / row.guestCount) : 0;
        const day = Number(row.date.split("-")[2]);
        const week = Math.ceil(day / 7);
        if (week !== currentWeek) {
          currentWeek = week;
          aoaDetail.push([`TUẦN ${currentWeek}`]);
        }

        aoaDetail.push([
          formatDateForExcel(row.date), row.dayOfWeek,
          row.cash || 0, row.transfer || 0, row.card || 0, row.debt || 0, row.founderPoints || 0,
          row.preTaxRevenue || 0, g, row.guestCount || 0, avg, row.billCount || 0, row.note || "",
        ]);

        tCash += row.cash || 0; tTransfer += row.transfer || 0;
        tCard += row.card || 0; tDebt += row.debt || 0;
        tFounder += row.founderPoints || 0; tPreTax += row.preTaxRevenue || 0;
        tGross += g; tGuest += row.guestCount || 0; tBill += row.billCount || 0;
      });

      aoaDetail.push([
        "TỔNG CỘNG", "", tCash, tTransfer, tCard, tDebt, tFounder,
        tPreTax, tGross, tGuest,
        tGuest > 0 ? Math.round(tGross / tGuest) : 0, tBill, "",
      ]);

      const wsDetail = XLSX.utils.aoa_to_sheet(aoaDetail);
      const sheetName = sanitizeSheetName(report.title.replace(/ /g, "_"));
      XLSX.utils.book_append_sheet(workbook, wsDetail, sheetName);
    });

    let fileName = `Bao_Cao_Tong_Hop`;
    if (filterYear !== "all") fileName += `_${filterYear}`;
    if (filterQuarter !== "all") fileName += `_${filterQuarter}`;
    if (filterMonth !== "all") fileName += `_Thang_${filterMonth.split("-")[1]}`;

    XLSX.writeFile(workbook, `${fileName}.xlsx`);
  };

  // ============================================================
  // XUẤT BÁO CÁO TỔNG HỢP (DẠNG FUGU / MAXIMSAIGON)
  // ============================================================
  // ============================================================
// XUẤT BÁO CÁO TỔNG HỢP (DT trước thuế / DT sau thuế / Số khách)
// ============================================================
const handleExportSummaryReport = () => {
  if (filteredData.length === 0) {
    alert("Không có dữ liệu trong khoảng thời gian này!");
    return;
  }

  // Tháng tăng dần
  const sortedMonths = [...filteredData].sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );

  // Tổng
  const totalPreTax = sortedMonths.reduce((s, m) => s + (m.preTaxRevenue || 0), 0);
  const totalGross = sortedMonths.reduce((s, m) => s + (m.totalGross || 0), 0);
  const totalGuest = sortedMonths.reduce((s, m) => s + (m.guestCount || 0), 0);

  // Khoảng thời gian
  const firstMonth = sortedMonths[0];
  const lastMonth = sortedMonths[sortedMonths.length - 1];
  const rangeText =
    firstMonth.monthKey === lastMonth.monthKey
      ? `Tháng ${parseInt(firstMonth.monthKey.split("-")[1])}/${firstMonth.monthKey.split("-")[0]}`
      : `Từ tháng ${parseInt(firstMonth.monthKey.split("-")[1])}/${firstMonth.monthKey.split("-")[0]} đến tháng ${parseInt(lastMonth.monthKey.split("-")[1])}/${lastMonth.monthKey.split("-")[0]}`;

  // ===== BUILD AOA =====
  const aoa: any[][] = [];

  // Dòng 0: Tiêu đề lớn
  aoa.push(["BÁO CÁO TỔNG HỢP DOANH THU", "", "", ""]);
  // Dòng 1: Khoảng thời gian
  aoa.push([rangeText, "", "", ""]);
  // Dòng 2: trống
  aoa.push([]);
  // Dòng 3: header cột
  aoa.push(["Tháng", "DT trước thuế", "DT sau thuế (VAT)", "Số khách"]);

  // Dữ liệu từng tháng
  sortedMonths.forEach((m) => {
    const [y, mm] = m.monthKey.split("-");
    aoa.push([
      `Tháng ${parseInt(mm)}/${y}`,
      m.preTaxRevenue || 0,
      m.totalGross || 0,
      m.guestCount || 0,
    ]);
  });

  // Dòng tổng
  aoa.push(["TỔNG CỘNG", totalPreTax, totalGross, totalGuest]);

  // ===== WORKSHEET =====
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Merge ô tiêu đề + khoảng thời gian
  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
  ];

  // Độ rộng cột
  ws["!cols"] = [
    { wch: 18 }, // Tháng
    { wch: 20 }, // DT trước thuế
    { wch: 22 }, // DT sau thuế
    { wch: 12 }, // Số khách
  ];

  // ===== STYLE =====
  const headerRowIdx = 3;
  const dataStartIdx = 4;
  const dataEndIdx = dataStartIdx + sortedMonths.length - 1;
  const totalRowIdx = dataEndIdx + 1;

  const titleStyle = {
    font: { bold: true, sz: 16, color: { rgb: "10284A" } },
    alignment: { horizontal: "center", vertical: "center" },
  };
  const subTitleStyle = {
    font: { italic: true, sz: 11, color: { rgb: "555555" } },
    alignment: { horizontal: "center", vertical: "center" },
  };
  const headerStyle = {
    font: { bold: true, color: { rgb: "FFFFFF" }, sz: 12 },
    fill: { fgColor: { rgb: "204878" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: {
      top: { style: "thin", color: { rgb: "FFFFFF" } },
      bottom: { style: "thin", color: { rgb: "FFFFFF" } },
      left: { style: "thin", color: { rgb: "FFFFFF" } },
      right: { style: "thin", color: { rgb: "FFFFFF" } },
    },
  };
  const cellBorder = {
    top: { style: "thin", color: { rgb: "B8D3E8" } },
    bottom: { style: "thin", color: { rgb: "B8D3E8" } },
    left: { style: "thin", color: { rgb: "B8D3E8" } },
    right: { style: "thin", color: { rgb: "B8D3E8" } },
  };
  const labelStyle = {
    border: cellBorder,
    alignment: { horizontal: "left", vertical: "center" },
    font: { bold: true, color: { rgb: "10284A" } },
  };
  const numberStyle = {
    border: cellBorder,
    alignment: { horizontal: "right", vertical: "center" },
    numFmt: "#,##0",
  };
  const centerStyle = {
    border: cellBorder,
    alignment: { horizontal: "center", vertical: "center" },
  };
  const totalStyle = {
    font: { bold: true, color: { rgb: "FFFFFF" }, sz: 12 },
    fill: { fgColor: { rgb: "17365D" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: {
      top: { style: "medium", color: { rgb: "FFFFFF" } },
      bottom: { style: "medium", color: { rgb: "FFFFFF" } },
      left: { style: "thin", color: { rgb: "FFFFFF" } },
      right: { style: "thin", color: { rgb: "FFFFFF" } },
    },
  };
  const totalNumberStyle = {
    ...totalStyle,
    alignment: { horizontal: "right", vertical: "center" },
    numFmt: "#,##0",
  };

  const applyStyle = (r: number, c: number, style: any) => {
    const addr = XLSX.utils.encode_cell({ r, c });
    if (!ws[addr]) ws[addr] = { t: "s", v: "" };
    ws[addr].s = style;
  };

  // Áp style
  applyStyle(0, 0, titleStyle);
  applyStyle(1, 0, subTitleStyle);
  for (let c = 0; c < 4; c++) applyStyle(headerRowIdx, c, headerStyle);

  for (let i = 0; i < sortedMonths.length; i++) {
    const r = dataStartIdx + i;
    applyStyle(r, 0, labelStyle);
    applyStyle(r, 1, numberStyle);
    applyStyle(r, 2, numberStyle);
    applyStyle(r, 3, centerStyle);
  }

  applyStyle(totalRowIdx, 0, totalStyle);
  applyStyle(totalRowIdx, 1, totalNumberStyle);
  applyStyle(totalRowIdx, 2, totalNumberStyle);
  applyStyle(totalRowIdx, 3, totalStyle);

  // ===== GHI FILE =====
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "BaoCaoTongHop");

  let fileName = "MaximSaigon_BaoCaoTongHop";
  if (filterYear !== "all") fileName += `_${filterYear}`;
  if (filterQuarter !== "all") fileName += `_${filterQuarter}`;
  if (filterMonth !== "all") fileName += `_Thang_${filterMonth.split("-")[1]}`;
  fileName += `_${new Date().getTime()}.xlsx`;

  XLSX.writeFile(wb, fileName);
};

  // ============================================================
  // AI HANDLER
  // ============================================================
  const handleAskAI = async (question?: string) => {
    const q = (question ?? aiPrompt).trim();
    if (!q) return;
    setAiPrompt(q);
    setAiLoading(true);
    setAiAnswer("");
    setAiCopied(false);

    const allMonthsForAI = [...enrichedReports]
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
      .map((r) => {
        const expense = r.totalExpense || 0;
        const profit = (r.preTaxRevenue || 0) - expense;
        const margin = r.preTaxRevenue > 0 ? (profit / r.preTaxRevenue) * 100 : 0;
        return {
          monthKey: r.monthKey,
          title: r.title,
          daysCount: r.daysCount,
          totalGross: r.totalGross,
          preTax: r.preTaxRevenue,
          guest: r.guestCount,
          bill: r.billCount,
          billPerGuest: r.guestCount > 0 ? +(r.billCount / r.guestCount).toFixed(2) : 0,
          avgPerGuest: r.guestCount > 0 ? Math.round(r.totalGross / r.guestCount) : 0,
          avgPerBill: r.billCount > 0 ? Math.round(r.totalGross / r.billCount) : 0,
          food: r.foodRevenue || 0,
          drink: r.drinkRevenue || 0,
          other: r.otherRevenue || 0,
          cash: r.cash || 0,
          transfer: r.transfer || 0,
          card: r.card || 0,
          debt: r.debt || 0,
          founder: r.founderPoints || 0,
          totalExpense: expense,
          profitAfterFixed: profit,
          profitMargin: +margin.toFixed(1),
        };
      });

    const context = {
      scope: filterMonth !== "all"
        ? `Đang xem: Tháng ${filterMonth.split("-")[1]}/${filterMonth.split("-")[0]}`
        : filterQuarter !== "all"
          ? `Đang xem: ${filterQuarter}/${filterYear}`
          : filterYear !== "all"
            ? `Đang xem: Năm ${filterYear}`
            : "Đang xem: Tất cả các tháng",
      filter: { year: filterYear, quarter: filterQuarter, month: filterMonth },

      totals: {
        monthsCount: filteredData.length,
        daysCount: totalOfFilteredData.daysCount,
        totalGross: totalOfFilteredData.totalGross,
        preTax: totalOfFilteredData.preTaxRevenue,
        guest: totalOfFilteredData.guestCount,
        bill: totalOfFilteredData.billCount,
        avgPerGuest: totalOfFilteredData.guestCount > 0
          ? Math.round(totalOfFilteredData.totalGross / totalOfFilteredData.guestCount) : 0,
        avgPerBill: totalOfFilteredData.billCount > 0
          ? Math.round(totalOfFilteredData.totalGross / totalOfFilteredData.billCount) : 0,
        food: totalOfFilteredData.foodRevenue,
        drink: totalOfFilteredData.drinkRevenue,
        other: totalOfFilteredData.otherRevenue,
        cash: totalOfFilteredData.cash,
        transfer: totalOfFilteredData.transfer,
        card: totalOfFilteredData.card,
        debt: totalOfFilteredData.debt,
        founder: totalOfFilteredData.founderPoints,
        totalExpense: totalOfFilteredData.totalExpense,
        profitAfterFixed,
        profitMargin: +profitMargin.toFixed(1),
      },

      allMonths: allMonthsForAI,
      allMonthsCount: allMonthsForAI.length,
    };

    try {
      const res = await postData<ApiResponse<{ answer: string }>>("/ai/analyst", { question: q, context });
      if (res.success) setAiAnswer(res.data.answer);
      else setAiAnswer("❌ " + (res.message || "Lỗi gọi AI"));
    } catch (e: any) {
      const msg = e?.response?.data?.message || "Không kết nối được tới AI.";
      setAiAnswer("❌ " + msg);
    } finally {
      setAiLoading(false);
    }
  };

  const handleCopyAi = async () => {
    if (!aiAnswer) return;
    try {
      await navigator.clipboard.writeText(aiAnswer);
      setAiCopied(true);
      setTimeout(() => setAiCopied(false), 2000);
    } catch {}
  };

  const quickQuestions = useMemo(
    () => [
      "Doanh thu các tháng gần đây thế nào?",
      "Tháng nào cao nhất, tháng nào thấp nhất?",
      "Xu hướng 6 tháng qua ra sao?",
      "So sánh quý này với quý trước.",
      "Cơ cấu doanh thu thay đổi thế nào?",
      "Chi phí có hợp lý không?",
      "Tỷ lệ khách/bill có ổn không?",
      "Phương thức thanh toán nào phổ biến nhất?",
      "Khách hàng mua nhiều vào ngày nào?",
      "Công nợ hiện tại bao nhiêu?",
      "Đề xuất cải thiện doanh thu.",
      "Maxim Saigon có website gì?",
      "Cần kiểm tra gì để tăng lợi nhuận?",
    ],
    []
  );

  // ============================================================
  // RENDER
  // ============================================================
  return (
    <div className="mx-auto max-w-[1600px] space-y-6">
      {/* HEADER */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Tổng quan báo cáo</h2>
          <p className="mt-1 flex items-center gap-2 text-sm text-slate-500">
            Phân tích hiệu quả kinh doanh đa tháng
            {loadingExpenses && (
              <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                <Loader2 className="h-3 w-3 animate-spin" /> Đang tải chi phí
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={handleExportExcel} variant="outline" className="gap-2 border-slate-200 bg-white text-slate-700 hover:bg-slate-50">
            <Download className="h-4 w-4 text-blue-600" /> Xuất Excel
          </Button>
          <Button onClick={handleExportSummaryReport} variant="outline" className="gap-2 border-slate-200 bg-white text-slate-700 hover:bg-slate-50">
            <FileSpreadsheet className="h-4 w-4 text-violet-600" /> Xuất BC Tổng Hợp
          </Button>
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            <div className="relative">
              <CalendarDays className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="month"
                value={newMonth}
                onChange={(e) => setNewMonth(e.target.value)}
                onClick={(e) => {
                  try { e.currentTarget.showPicker?.(); } catch { /* trình duyệt không hỗ trợ */ }
                }}
                className="h-8 w-44 cursor-pointer border-0 bg-transparent pl-9 shadow-none focus-visible:ring-0 [&::-webkit-calendar-picker-indicator]:hidden"
              />
            </div>
            <Button onClick={handleCreateMonth} size="sm" className="h-8 gap-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700">
              <Plus className="h-4 w-4" /> Tạo tháng
            </Button>
          </div>
        </div>
      </div>

      {/* FILTER BAR */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <Filter className="h-4 w-4 text-slate-400" />
          Lọc dữ liệu
        </div>
        <div className="hidden h-5 w-px bg-slate-200 sm:block" />
        <div className="flex flex-wrap items-center gap-2">
          <select
            className={selectClass}
            value={filterYear}
            onChange={(e) => { setFilterYear(e.target.value); setFilterMonth("all"); setFilterQuarter("all"); }}
          >
            <option value="all">Tất cả các năm</option>
            {availableYears.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>

          <select
            className={selectClass}
            value={filterQuarter}
            onChange={(e) => { setFilterQuarter(e.target.value); setFilterMonth("all"); }}
          >
            <option value="all">Tất cả các quý</option>
            <option value="Q1">Quý 1 (T1-3)</option>
            <option value="Q2">Quý 2 (T4-6)</option>
            <option value="Q3">Quý 3 (T7-9)</option>
            <option value="Q4">Quý 4 (T10-12)</option>
          </select>

          <select
            className={selectClass}
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
          >
            <option value="all">Tất cả các tháng</option>
            {[...new Set(filteredData.map((r) => r.monthKey))]
              .sort((a, b) => b.localeCompare(a))
              .map((m) => {
                const p = m.split("-");
                return <option key={m} value={m}>{`Tháng ${p[1]}/${p[0]}`}</option>;
              })}
          </select>
        </div>
        <span className="ml-auto rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
          {filteredData.length} tháng
        </span>
      </div>

      {/* KPI CARDS */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#1e3a8a] to-[#0f172a] p-4 text-white shadow-md">
          <div className="absolute -right-6 -top-6 size-24 rounded-full bg-white/5" />
          <div className="relative flex items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-blue-100/80">Tổng doanh thu</p>
            <span className="flex size-8 items-center justify-center rounded-lg bg-white/10">
              <Wallet className="size-4" />
            </span>
          </div>
          <p className="relative mt-3 text-2xl font-bold tracking-tight tabular-nums">{fmtCompact(totalOfFilteredData.totalGross)}</p>
          <p className="relative mt-1 truncate text-xs text-blue-100/80 tabular-nums">{formatCurrency(totalOfFilteredData.totalGross)} đ</p>
        </div>

        <KpiCard
          label="DT trước thuế"
          icon={Receipt}
          tone="sky"
          value={fmtCompact(totalOfFilteredData.preTaxRevenue)}
          sub={`${formatCurrency(totalOfFilteredData.preTaxRevenue)} đ`}
        />
        <KpiCard
          label="Tổng khách"
          icon={Users}
          tone="blue"
          value={formatCurrency(totalOfFilteredData.guestCount)}
          sub={totalOfFilteredData.guestCount > 0
            ? formatCurrency(totalOfFilteredData.totalGross / totalOfFilteredData.guestCount) + " đ/khách"
            : "—"}
        />
        <KpiCard
          label="Tổng bill"
          icon={ReceiptText}
          tone="emerald"
          value={formatCurrency(totalOfFilteredData.billCount)}
          sub={totalOfFilteredData.billCount > 0
            ? (totalOfFilteredData.guestCount / totalOfFilteredData.billCount).toFixed(2) + " khách/bill"
            : "—"}
        />
        <KpiCard
          label="Định phí"
          icon={Coins}
          tone="amber"
          value={fmtCompact(totalOfFilteredData.totalExpense)}
          sub={`${totalOfFilteredData.daysCount} ngày`}
        />
        <div
          className={`rounded-2xl border p-4 shadow-sm ${profitAfterFixed >= 0 ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50"}`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className={`text-xs font-medium uppercase tracking-wide ${profitAfterFixed >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
              Kết quả sau ĐP
            </p>
            <span className={`flex size-8 items-center justify-center rounded-lg ${profitAfterFixed >= 0 ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
              {profitAfterFixed >= 0 ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
            </span>
          </div>
          <p className={`mt-3 text-2xl font-bold tracking-tight tabular-nums ${profitAfterFixed >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
            {fmtCompact(profitAfterFixed)}
          </p>
          <p className={`mt-1 text-xs tabular-nums ${profitAfterFixed >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
            Biên {profitMargin.toFixed(1)}%
          </p>
        </div>
      </div>

      {/* STATS PHỤ */}
      {stats && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MiniStat
            label="Tăng trưởng TB"
            icon={stats.avgGrowth >= 0 ? TrendingUp : TrendingDown}
            valueClass={stats.avgGrowth >= 0 ? "text-emerald-600" : "text-red-600"}
            value={`${stats.avgGrowth >= 0 ? "+" : ""}${stats.avgGrowth.toFixed(1)}%`}
          />
          <MiniStat label="Doanh thu TB tháng" icon={BarChart3} value={`${formatCurrency(Math.round(stats.avgRevenue))} đ`} />
          <MiniStat label="Tháng cao nhất" icon={ArrowUpRight} value={`${formatCurrency(stats.maxRevenue)} đ`} />
          <MiniStat label="Tháng thấp nhất" icon={ArrowDownRight} value={`${formatCurrency(stats.minRevenue)} đ`} />
        </div>
      )}

      {/* THÁNG MỚI NHẤT */}
      {latestMonth && (() => {
        const profit = (latestMonth.preTaxRevenue || 0) - (latestMonth.totalExpense || 0);
        const margin = latestMonth.preTaxRevenue > 0 ? (profit / latestMonth.preTaxRevenue) * 100 : 0;
        const items = [
          { label: "Doanh thu (VAT)", value: fmtCompact(latestMonth.totalGross), sub: `${formatCurrency(latestMonth.totalGross)} đ`, cls: "text-slate-900", subCls: "text-slate-400" },
          { label: "DT trước thuế", value: fmtCompact(latestMonth.preTaxRevenue), sub: `${formatCurrency(latestMonth.preTaxRevenue)} đ`, cls: "text-sky-700", subCls: "text-slate-400" },
          { label: "Định phí", value: fmtCompact(latestMonth.totalExpense || 0), sub: `${formatCurrency(latestMonth.totalExpense || 0)} đ`, cls: "text-amber-600", subCls: "text-slate-400" },
          { label: "Kết quả sau ĐP", value: fmtCompact(profit), sub: `Biên ${margin.toFixed(1)}%`, cls: profit >= 0 ? "text-emerald-600" : "text-rose-600", subCls: profit >= 0 ? "text-emerald-500" : "text-rose-500" },
          {
            label: "Khách", value: latestMonth.guestCount,
            sub: latestMonth.guestCount > 0 ? formatCurrency(latestMonth.totalGross / latestMonth.guestCount) + " đ/khách" : "—",
            cls: "text-blue-600", subCls: "text-slate-400",
          },
          {
            label: "Bill", value: latestMonth.billCount,
            sub: latestMonth.billCount > 0 ? (latestMonth.guestCount / latestMonth.billCount).toFixed(2) + " khách/bill" : "—",
            cls: "text-emerald-600", subCls: "text-slate-400",
          },
        ];
        return (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-violet-50 via-white to-white px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-violet-100 text-violet-600">
                  <CalendarDays className="size-5" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-semibold text-slate-900">{latestMonth.title}</h3>
                    <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                      Mới nhất
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Báo cáo gần nhất · {latestMonth.daysCount} ngày đã ghi nhận
                  </p>
                </div>
              </div>
              <Button
                onClick={() => navigate(`/daily-report/${latestMonth._id}`)}
                className="gap-2 bg-slate-900 text-white hover:bg-slate-800"
              >
                Xem chi tiết <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
            <div className="grid grid-cols-2 divide-slate-100 md:grid-cols-3 lg:grid-cols-6 lg:divide-x">
              {items.map((it) => (
                <div key={it.label} className="px-5 py-4">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{it.label}</p>
                  <p className={`mt-1 text-lg font-bold tabular-nums ${it.cls}`}>{it.value}</p>
                  <p className={`mt-0.5 truncate text-[11px] tabular-nums ${it.subCls}`}>{it.sub}</p>
                </div>
              ))}
            </div>
          </section>
        );
      })()}

      {/* CƠ CẤU + PAYMENT */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel
          title="Cơ cấu doanh thu"
          icon={PieChartIcon}
          description={latestMonth ? `${latestMonth.title} · Món ăn / Đồ uống / Khác` : "Món ăn / Đồ uống / Khác"}
        >
          <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
            <div className="h-[220px]">
              {revenueMixTotal > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={revenueMix} dataKey="value" nameKey="name" innerRadius={60} outerRadius={92} paddingAngle={2} stroke="none">
                      {revenueMix.map((e, i) => <Cell key={i} fill={e.color} />)}
                    </Pie>
                    <Tooltip formatter={(v: any) => formatCurrency(v) + " đ"} contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", boxShadow: "0 4px 12px rgba(15,23,42,.08)" }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center rounded-xl bg-slate-50 text-sm text-slate-400">Chưa có dữ liệu</div>
              )}
            </div>
            <div className="space-y-2">
              {revenueMix.map((r) => {
                const pct = revenueMixTotal > 0 ? (r.value / revenueMixTotal) * 100 : 0;
                return (
                  <div key={r.name} className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5">
                    <div className="flex justify-between text-sm">
                      <span className="flex items-center gap-2 font-medium text-slate-700">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} />
                        {r.name}
                      </span>
                      <span className="font-semibold text-slate-900 tabular-nums">{pct.toFixed(1)}%</span>
                    </div>
                    <div className="mt-0.5 pl-[18px] text-xs text-slate-500 tabular-nums">{formatCurrency(r.value)} đ</div>
                  </div>
                );
              })}
            </div>
          </div>
        </Panel>

        <Panel
          title="Phương thức thanh toán"
          icon={CreditCard}
          description={latestMonth ? `${latestMonth.title} · Cơ cấu theo giá trị` : "Cơ cấu theo giá trị giao dịch"}
        >
          <div className="space-y-4">
            {paymentMix.map((p) => {
              const pct = paymentTotal > 0 ? (p.value / paymentTotal) * 100 : 0;
              return (
                <div key={p.name}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2 font-medium text-slate-700">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
                      {p.name}
                    </span>
                    <span className="flex items-baseline gap-2 tabular-nums">
                      <span className="text-xs text-slate-500">{formatCurrency(p.value)} đ</span>
                      <span className="w-12 text-right font-semibold text-slate-900">{pct.toFixed(1)}%</span>
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: p.color }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      {/* CHARTS */}
      {allChartData.length > 0 && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
          <Panel
            className="xl:col-span-3"
            title="Doanh thu theo tháng"
            icon={BarChart3}
            description="Biến động tổng doanh thu qua các tháng"
            action={totalPages > 1 && (
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 p-0.5">
                <Button variant="ghost" size="icon" onClick={() => setChartIndex(chartIndex - 1)} disabled={chartIndex === 0} className="h-7 w-7">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="px-1 text-xs text-slate-500 tabular-nums">{chartIndex + 1} / {totalPages}</span>
                <Button variant="ghost" size="icon" onClick={() => setChartIndex(chartIndex + 1)} disabled={chartIndex >= totalPages - 1} className="h-7 w-7">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          >
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revBar" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2563eb" />
                      <stop offset="100%" stopColor="#1e3a8a" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                  <YAxis tickFormatter={(v) => `${(v / 1000000).toFixed(0)}M`} axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                  <Tooltip cursor={{ fill: "#f1f5f9" }} formatter={(value: number) => [formatCurrency(value) + " đ", "Doanh thu"]} contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", boxShadow: "0 4px 12px rgba(15,23,42,.08)" }} />
                  <Bar dataKey="total" fill="url(#revBar)" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="xl:col-span-2" title="Xu hướng khách & bill" icon={Users}>
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", boxShadow: "0 4px 12px rgba(15,23,42,.08)" }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="guest" stackId="1" stroke="#3b82f6" strokeWidth={2} fill="#3b82f6" fillOpacity={0.12} name="Số khách" />
                  <Area type="monotone" dataKey="bill" stackId="2" stroke="#8b5cf6" strokeWidth={2} fill="#8b5cf6" fillOpacity={0.12} name="Số bill" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      )}

      {/* INSIGHTS */}
      {insights.length > 0 && (
        <Panel title="Điểm cần quan tâm" icon={Lightbulb}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {insights.map((ins, i) => {
              const cfg = ins.level === "red"
                ? { bg: "bg-rose-50 border-rose-200", text: "text-rose-700", dot: "bg-rose-500" }
                : ins.level === "yellow"
                  ? { bg: "bg-amber-50 border-amber-200", text: "text-amber-700", dot: "bg-amber-500" }
                  : { bg: "bg-emerald-50 border-emerald-200", text: "text-emerald-700", dot: "bg-emerald-500" };
              return (
                <div key={i} className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm ${cfg.bg} ${cfg.text}`}>
                  <span className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${cfg.dot}`} />
                  <span>{ins.text}</span>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      {/* ============ AI ANALYST — CHAT UI ============ */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-gradient-to-r from-[#1e3a8a] to-[#0f172a] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
              <Sparkles className="h-5 w-5 text-amber-300" />
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-semibold text-white">Maxim AI Analyst</h3>
              <p className="mt-0.5 text-xs text-blue-100/80">
                Trợ lý phân tích kinh doanh · Trả lời dựa trên số liệu thực
              </p>
            </div>
            <a
              href="https://maximsaigon.vn"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs text-blue-50 transition-colors hover:bg-white/20"
            >
              maximsaigon.vn
            </a>
          </div>
        </div>

        <div className="bg-slate-50/60">
          {!aiAnswer && !aiLoading && (
            <div className="px-5 py-6">
              <p className="mb-4 text-sm text-slate-600">
                Chọn một câu hỏi gợi ý bên dưới hoặc tự đặt câu hỏi:
              </p>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
                {quickQuestions.map((q) => (
                  <button
                    key={q}
                    onClick={() => handleAskAI(q)}
                    className="group flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm text-slate-700 transition-all hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-800"
                  >
                    <span>{q}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-blue-500" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {(aiAnswer || aiLoading) && (
            <div className="max-h-[700px] space-y-5 overflow-y-auto px-5 py-5">
              <div className="flex justify-end">
                <div className="max-w-[75%] rounded-2xl rounded-tr-sm bg-blue-600 px-4 py-2.5 text-sm text-white shadow-sm">
                  {aiPrompt}
                </div>
              </div>

              <div className="flex gap-3">
                <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#1e3a8a] to-[#0f172a]">
                  <Sparkles className="h-4 w-4 text-amber-300" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-700">Maxim AI</span>
                    <span className="h-1 w-1 rounded-full bg-emerald-500" />
                    <span className="text-[10px] text-slate-400">
                      {aiLoading ? "đang phân tích" : "đã trả lời"}
                    </span>
                  </div>

                  {aiLoading && (
                    <div className="space-y-2 rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3">
                      <div className="h-3 w-1/3 animate-pulse rounded bg-slate-200" />
                      <div className="h-3 w-full animate-pulse rounded bg-slate-200" />
                      <div className="h-3 w-5/6 animate-pulse rounded bg-slate-200" />
                      <p className="flex items-center gap-2 pt-1 text-xs text-slate-500">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Đang tra cứu dữ liệu và phân tích…
                      </p>
                    </div>
                  )}

                  {!aiLoading && aiAnswer && (
                    <div className="rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-4 shadow-sm">
                      <AiAnswerRenderer text={aiAnswer} />
                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                        <span className="text-[10px] text-slate-400">
                          Nguồn: dữ liệu báo cáo nội bộ
                        </span>
                        <button
                          onClick={handleCopyAi}
                          className="flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                        >
                          {aiCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5" /> Đã copy
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> Copy
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-3 border-t border-slate-200 bg-white px-5 py-4">
          {aiAnswer && !aiLoading && (
            <div className="flex flex-wrap gap-2">
              <span className="py-1.5 text-xs text-slate-400">Hỏi tiếp:</span>
              {quickQuestions.slice(0, 6).map((q) => (
                <button
                  key={q}
                  onClick={() => handleAskAI(q)}
                  className="cursor-pointer rounded-full border border-slate-200 px-3 py-1.5 text-xs text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <Input
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !aiLoading && handleAskAI()}
              placeholder="Đặt câu hỏi về tình hình kinh doanh…"
              className="h-11 flex-1 rounded-xl border-slate-200 bg-slate-50 focus-visible:bg-white focus-visible:ring-blue-500/30"
              disabled={aiLoading}
            />
            <Button
              onClick={() => handleAskAI()}
              disabled={aiLoading || !aiPrompt.trim()}
              className="h-11 gap-2 rounded-xl bg-blue-600 px-5 text-white hover:bg-blue-700"
            >
              {aiLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {aiLoading ? "Đang phân tích" : "Gửi"}
            </Button>
          </div>
        </div>
      </section>

      {/* BẢNG CÁC THÁNG TRƯỚC */}
      {olderMonths.length > 0 && (
        <Panel
          title={`Các tháng trước (${olderMonths.length})`}
          icon={History}
          description={'Bấm "Chi tiết" để xem báo cáo từng ngày'}
          bodyClassName=""
        >
          <div className="overflow-x-auto border-t border-slate-100">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50 hover:bg-slate-50">
                  <TableHead className="pl-5 text-xs font-semibold uppercase tracking-wide text-slate-500">Kỳ báo cáo</TableHead>
                  <TableHead className="text-right text-xs font-semibold uppercase tracking-wide text-slate-500">DT trước PPV/VAT</TableHead>
                  <TableHead className="text-right text-xs font-semibold uppercase tracking-wide text-slate-500">Tổng DT (VAT)</TableHead>
                  <TableHead className="text-right text-xs font-semibold uppercase tracking-wide text-slate-500">Định phí</TableHead>
                  <TableHead className="text-right text-xs font-semibold uppercase tracking-wide text-slate-500">Kết quả sau ĐP</TableHead>
                  <TableHead className="text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Khách</TableHead>
                  <TableHead className="text-right text-xs font-semibold uppercase tracking-wide text-slate-500">DT / Khách</TableHead>
                  <TableHead className="text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Bill</TableHead>
                  <TableHead className="text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Đã ghi nhận</TableHead>
                  <TableHead className="pr-5 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {olderMonths.map((r) => {
                  const profit = (r.preTaxRevenue || 0) - (r.totalExpense || 0);
                  return (
                    <TableRow key={r._id} className="border-slate-100 hover:bg-blue-50/40">
                      <TableCell className="pl-5 font-medium text-slate-800">{r.title}</TableCell>
                      <TableCell className="text-right text-slate-600 tabular-nums">{formatCurrency(r.preTaxRevenue)}</TableCell>
                      <TableCell className="text-right font-semibold text-slate-900 tabular-nums">{formatCurrency(r.totalGross)}</TableCell>
                      <TableCell className="text-right text-amber-600 tabular-nums">{formatCurrency(r.totalExpense || 0)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        <span className={`inline-block rounded-md px-2 py-0.5 font-semibold ${profit >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                          {formatCurrency(profit)}
                        </span>
                      </TableCell>
                      <TableCell className="text-center text-slate-700 tabular-nums">{r.guestCount}</TableCell>
                      <TableCell className="text-right text-blue-600 tabular-nums">
                        {formatCurrency(r.guestCount > 0 ? r.totalGross / r.guestCount : 0)}
                      </TableCell>
                      <TableCell className="text-center text-slate-700 tabular-nums">{r.billCount}</TableCell>
                      <TableCell className="text-center">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 tabular-nums">{r.daysCount} ngày</span>
                      </TableCell>
                      <TableCell className="pr-5 text-center">
                        <div className="flex justify-center gap-1">
                          <Button
                            onClick={() => navigate(`/daily-report/${r._id}`)}
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 border-slate-200 px-3 text-xs text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                          >
                            <List className="h-3.5 w-3.5" /> Chi tiết
                          </Button>
                          <Button
                            onClick={() => handleDelete(r._id)}
                            variant="ghost"
                            size="sm"
                            title="Xoá tháng"
                            className="h-8 w-8 p-0 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </Panel>
      )}
    </div>
  );
};

export default MyTasks;