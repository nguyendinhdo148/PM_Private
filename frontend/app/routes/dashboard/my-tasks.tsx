import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Plus, Trash2, List, Download, CalendarDays,
  ChevronLeft, ChevronRight, Loader2, Send, Copy, Check, FileSpreadsheet,
  ChevronDown, Wallet, Receipt, ReceiptText, Users, Coins, TrendingUp, TrendingDown,
  BarChart3, ArrowUpRight, ArrowDownRight, ArrowRight, CreditCard, Lightbulb,
  Sparkles, History, PieChart as PieChartIcon, type LucideIcon,
} from "lucide-react";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { fetchData, postData, deleteData } from "@/lib/fetch-util";
import * as XLSX from "xlsx";
import { ChartEmpty, SoftAreaChart, SoftBarChart, SoftDonut, SoftMeter, chartColor, compactMoney } from "@/components/ui/soft-charts";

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

const sumReports = (list: MonthlyReport[]) => {
  const total = {
    totalGross: 0, preTaxRevenue: 0, guestCount: 0, billCount: 0, daysCount: 0,
    foodRevenue: 0, drinkRevenue: 0, otherRevenue: 0,
    cash: 0, transfer: 0, card: 0, debt: 0, founderPoints: 0, totalExpense: 0,
  };
  for (const report of list) {
    for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += Number(report[key]) || 0;
  }
  return total;
};

const monthLabel = (monthKey: string) => `Tháng ${monthKey.split("-")[1]}/${monthKey.split("-")[0]}`;
const quarterOf = (monthKey: string) => Math.ceil(Number(monthKey.split("-")[1]) / 3);

/** % thay đổi so với tháng trước; null khi tháng trước không có số để so */
const changeOf = (now: number, before?: number) => (before ? ((now - before) / Math.abs(before)) * 100 : null);

/** Các tháng sẽ nằm trong file Excel */
interface ExportScope {
  label: string;
  fileTag: string;
  match: (monthKey: string) => boolean;
}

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
  if (!spec.data || spec.data.length === 0) return null;
  const money = (value: number) => `${value.toLocaleString("vi-VN")} đ`;

  return (
    <div className="soft-raised-sm my-3 rounded-2xl p-4">
      {spec.title && <p className="mb-3 text-sm font-semibold text-slate-900">{spec.title}</p>}
      {spec.type === "pie" ? (
        <div className="flex flex-wrap items-center justify-center gap-5">
          <SoftDonut className="mx-0" label="Tổng" data={spec.data.map((d, i) => ({ ...d, color: chartColor(i) }))} />
          <div className="space-y-2 text-sm">
            {spec.data.map((d, i) => (
              <p key={d.name} className="flex items-center gap-2 text-slate-700">
                <span className="size-2.5 rounded-full" style={{ background: chartColor(i) }} />
                {d.name}
                <b className="ml-auto pl-4 tabular-nums text-slate-900">{compactMoney(d.value)}</b>
              </p>
            ))}
          </div>
        </div>
      ) : spec.type === "line" ? (
        <SoftAreaChart
          className="h-[260px]" data={spec.data} format={money} axisFormat={compactMoney}
          series={[{ key: "value", name: "Giá trị", color: chartColor(0) }]}
        />
      ) : (
        <SoftBarChart className="h-[260px]" data={spec.data} seriesName="Giá trị" format={money} />
      )}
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

const MONTH_STEP =
  "soft-raised-sm soft-press flex size-8 cursor-pointer items-center justify-center rounded-full text-slate-700 disabled:pointer-events-none disabled:opacity-40";

const KPI_TONES = {
  sky: "bg-sky-50 text-sky-600",
  blue: "bg-blue-50 text-blue-600",
  emerald: "bg-emerald-50 text-emerald-600",
  amber: "bg-amber-50 text-amber-600",
  rose: "bg-rose-50 text-rose-600",
} as const;

/** Mức tăng giảm so với tháng trước. Chi phí thì tăng là xấu (inverse). */
const Delta = ({ change, inverse = false }: { change: number | null; inverse?: boolean }) => {
  if (change === null) return <span className="text-xs font-medium text-slate-500">—</span>;
  const flat = Math.abs(change) < 0.05;
  const good = inverse ? change < 0 : change > 0;
  const Icon = change > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 whitespace-nowrap text-xs font-bold tabular-nums ${flat ? "text-slate-500" : good ? "text-emerald-600" : "text-red-600"}`}>
      {!flat && <Icon className="size-3.5" />}
      {change > 0 && !flat ? "+" : ""}{change.toFixed(1)}%
    </span>
  );
};

const KpiCard = ({
  label,
  value,
  sub,
  icon: Icon,
  tone,
  change,
  before,
  inverse,
}: {
  label: string;
  value: React.ReactNode;
  sub: React.ReactNode;
  icon: LucideIcon;
  tone: keyof typeof KPI_TONES;
  change: number | null;
  before?: string;
  inverse?: boolean;
}) => (
  <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex items-center justify-between gap-2">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <span className={`flex size-8 items-center justify-center rounded-lg ${KPI_TONES[tone]}`}>
        <Icon className="size-4" />
      </span>
    </div>
    <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">{value}</p>
    <p className="mt-1 truncate text-xs text-slate-500 tabular-nums">{sub}</p>
    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200 pt-2.5">
      <Delta change={change} inverse={inverse} />
      <span className="truncate text-xs text-slate-500 tabular-nums">{before === undefined ? "Chưa có tháng trước" : `Trước: ${before}`}</span>
    </div>
  </div>
);

const MiniStat = ({
  label,
  value,
  icon: Icon,
  change,
  before,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  change: number | null;
  before?: string;
}) => (
  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
      <Icon className="size-4" />
    </span>
    <div className="min-w-0 flex-1">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="truncate text-base font-bold tabular-nums text-slate-900">{value}</p>
    </div>
    <div className="text-right">
      <Delta change={change} />
      {before !== undefined && <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">Trước: {before}</p>}
    </div>
  </div>
);

const MyTasks = () => {
  const navigate = useNavigate();
  const [reports, setReports] = useState<MonthlyReport[]>([]);
  const [enrichedReports, setEnrichedReports] = useState<MonthlyReport[]>([]);
  const [loadingExpenses, setLoadingExpenses] = useState(false);
  const [chartIndex, setChartIndex] = useState(0); // 0 = các tháng gần nhất
  const chartPageSize = 12;

  const [newMonth, setNewMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });

  // Tháng đang xem. Bỏ trống = tháng mới nhất.
  const [pickedMonth, setPickedMonth] = useState("");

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

  const currentIndex = Math.max(0, sortedReports.findIndex((r) => r.monthKey === pickedMonth));
  const current: MonthlyReport | undefined = sortedReports[currentIndex];
  const previous: MonthlyReport | undefined = sortedReports[currentIndex + 1];
  const otherMonths = sortedReports.filter((r) => r !== current);

  // Định phí của tháng đang xem và tháng trước, nếu chưa có
  useEffect(() => {
    let cancelled = false;
    const load = async (report: MonthlyReport) => {
      try {
        const res = (await fetchData(`/monthly-reports/${report._id}`)) as ApiResponse<any>;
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
        const totalExpense = expensePerDay * (report.daysCount || 0);
        if (!totalExpense) return;

        setEnrichedReports((prev) => prev.map((r) => (r._id === report._id ? { ...r, totalExpense } : r)));

        const cached = enrichCache.get(report._id);
        if (cached) enrichCache.set(report._id, { data: { ...cached.data, totalExpense }, ts: Date.now() });
      } catch {}
    };
    for (const report of [current, previous]) if (report && !report.totalExpense) load(report);

    return () => {
      cancelled = true;
    };
  }, [current?._id, current?.totalExpense, current?.daysCount, previous?._id, previous?.totalExpense, previous?.daysCount]);

  const now = useMemo(() => sumReports(current ? [current] : []), [current]);
  const before = useMemo(() => sumReports(previous ? [previous] : []), [previous]);

  const revenueChange = changeOf(now.totalGross, before.totalGross);
  const profitAfterFixed = now.preTaxRevenue - now.totalExpense;
  const profitBefore = before.preTaxRevenue - before.totalExpense;
  const profitMargin = now.preTaxRevenue > 0 ? (profitAfterFixed / now.preTaxRevenue) * 100 : 0;

  // Số bình quân: so công bằng khi tháng đang xem chưa đủ ngày
  const averages = [
    { label: "Doanh thu / ngày", icon: BarChart3, of: (s: typeof now) => (s.daysCount ? s.totalGross / s.daysCount : 0), money: true },
    { label: "Khách / ngày", icon: Users, of: (s: typeof now) => (s.daysCount ? s.guestCount / s.daysCount : 0) },
    { label: "Chi tiêu / khách", icon: Wallet, of: (s: typeof now) => (s.guestCount ? s.totalGross / s.guestCount : 0), money: true },
    { label: "Doanh thu / bill", icon: ReceiptText, of: (s: typeof now) => (s.billCount ? s.totalGross / s.billCount : 0), money: true },
  ];

  // ============================================================
  // CHART DATA
  // ============================================================
  const allChartData = useMemo(() => {
    return [...sortedReports].reverse().map((r) => {
      const [y, m] = r.monthKey.split("-");
      return {
        name: m + "/" + y,
        value: r.totalGross,
        guest: r.guestCount,
        bill: r.billCount,
        monthKey: r.monthKey,
      };
    });
  }, [sortedReports]);

  const chartData = useMemo(() => {
    const end = allChartData.length - chartIndex * chartPageSize;
    return allChartData.slice(Math.max(0, end - chartPageSize), end);
  }, [allChartData, chartIndex]);

  const totalPages = Math.ceil(allChartData.length / chartPageSize);

  // ============================================================
  // CƠ CẤU + PAYMENT — THÁNG ĐANG XEM
  // ============================================================
  const revenueMix = [
    { name: "Món ăn", value: now.foodRevenue, before: before.foodRevenue, color: "#b07f1f" },
    { name: "Đồ uống", value: now.drinkRevenue, before: before.drinkRevenue, color: "#1f74a3" },
    { name: "Khác", value: now.otherRevenue, before: before.otherRevenue, color: "#a02c4c" },
  ];
  const revenueMixTotal = revenueMix.reduce((s, r) => s + r.value, 0);

  const paymentMix = [
    { name: "Tiền mặt", value: now.cash, before: before.cash, color: "#3f9a5a" },
    { name: "Chuyển khoản", value: now.transfer, before: before.transfer, color: "#1f74a3" },
    { name: "Cà thẻ", value: now.card, before: before.card, color: "#b07f1f" },
    { name: "Công nợ", value: now.debt, before: before.debt, color: "#a02c4c" },
    { name: "Điểm Founder", value: now.founderPoints, before: before.founderPoints, color: "#7d55b5" },
  ];
  const paymentTotal = paymentMix.reduce((s, p) => s + p.value, 0);

  const insights = useMemo(() => {
    const list: { level: "red" | "yellow" | "green"; text: string }[] = [];
    if (!current) return list;

    if (previous) {
      const compare = (label: string, value: number, old: number) => {
        const change = changeOf(value, old);
        if (change === null || Math.abs(change) < 3) return;
        list.push({
          level: change > 0 ? "green" : "red",
          text: `${label} ${change > 0 ? "tăng" : "giảm"} ${Math.abs(change).toFixed(1)}% so với ${previous.title}`,
        });
      };
      const perDay = (value: number, days: number) => (days ? value / days : 0);
      compare("Doanh thu bình quân ngày", perDay(now.totalGross, now.daysCount), perDay(before.totalGross, before.daysCount));
      compare("Khách bình quân ngày", perDay(now.guestCount, now.daysCount), perDay(before.guestCount, before.daysCount));
      compare("Chi tiêu mỗi khách", perDay(now.totalGross, now.guestCount), perDay(before.totalGross, before.guestCount));
    }

    if (now.totalExpense > 0) {
      if (profitAfterFixed < 0) list.push({ level: "red", text: `Kết quả sau định phí ÂM: ${formatCurrency(profitAfterFixed)} đ` });
      else list.push({ level: profitMargin < 10 ? "yellow" : "green", text: `Biên lợi nhuận: ${profitMargin.toFixed(1)}%` });
    }

    if (now.debt > 0) {
      const debtRatio = now.totalGross > 0 ? (now.debt / now.totalGross) * 100 : 0;
      list.push({
        level: debtRatio > 5 ? "yellow" : "green",
        text: `Công nợ ${formatCurrency(now.debt)} đ (${debtRatio.toFixed(1)}% DT)`,
      });
    }

    return list;
  }, [current, previous, now, before, profitAfterFixed, profitMargin]);

  // Các khoảng tháng có thể xuất Excel
  const exportScopes: ExportScope[] = [
    ...(current
      ? [{ label: monthLabel(current.monthKey), fileTag: `_${current.monthKey}`, match: (key: string) => key === current.monthKey }]
      : []),
    { label: "Tất cả các tháng", fileTag: "", match: () => true },
    ...availableYears.flatMap((year) => {
      const inYear = (key: string) => key.startsWith(`${year}-`);
      const quarters = [4, 3, 2, 1].filter((q) => sortedReports.some((r) => inYear(r.monthKey) && quarterOf(r.monthKey) === q));
      return [
        { label: `Năm ${year}`, fileTag: `_${year}`, match: inYear },
        ...quarters.map((q) => ({
          label: `Quý ${q}/${year}`,
          fileTag: `_${year}_Q${q}`,
          match: (key: string) => inYear(key) && quarterOf(key) === q,
        })),
      ];
    }),
  ];

  // ============================================================
  // EXPORT EXCEL (CƠ BẢN)
  // ============================================================
  const handleExportExcel = async (scope: ExportScope) => {
    const filteredData = sortedReports.filter((r) => scope.match(r.monthKey));
    const totalOfFilteredData = sumReports(filteredData);
    if (filteredData.length === 0) return alert("Không có dữ liệu trong khoảng thời gian này!");

    const workbook = XLSX.utils.book_new();

    const aoaSummary: any[][] = [
      ["BÁO CÁO TỔNG HỢP DOANH THU"],
      [`Kỳ: ${scope.label}`],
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

    XLSX.writeFile(workbook, `Bao_Cao_Tong_Hop${scope.fileTag}.xlsx`);
  };

  // ============================================================
  // XUẤT BÁO CÁO TỔNG HỢP (DẠNG FUGU / MAXIMSAIGON)
  // ============================================================
  // ============================================================
// XUẤT BÁO CÁO TỔNG HỢP (DT trước thuế / DT sau thuế / Số khách)
// ============================================================
const handleExportSummaryReport = (scope: ExportScope) => {
  const filteredData = sortedReports.filter((r) => scope.match(r.monthKey));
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

  XLSX.writeFile(wb, `MaximSaigon_BaoCaoTongHop${scope.fileTag}_${new Date().getTime()}.xlsx`);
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
      scope: current
        ? `Đang xem: ${monthLabel(current.monthKey)}${previous ? `, so với ${monthLabel(previous.monthKey)}` : ""}`
        : "Chưa có báo cáo tháng nào",
      filter: { year: "all", quarter: "all", month: current?.monthKey ?? "all" },

      totals: {
        monthsCount: current ? 1 : 0,
        daysCount: now.daysCount,
        totalGross: now.totalGross,
        preTax: now.preTaxRevenue,
        guest: now.guestCount,
        bill: now.billCount,
        avgPerGuest: now.guestCount > 0
          ? Math.round(now.totalGross / now.guestCount) : 0,
        avgPerBill: now.billCount > 0
          ? Math.round(now.totalGross / now.billCount) : 0,
        food: now.foodRevenue,
        drink: now.drinkRevenue,
        other: now.otherRevenue,
        cash: now.cash,
        transfer: now.transfer,
        card: now.card,
        debt: now.debt,
        founder: now.founderPoints,
        totalExpense: now.totalExpense,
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
            Số liệu từng tháng, so với tháng liền trước
            {loadingExpenses && (
              <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                <Loader2 className="h-3 w-3 animate-spin" /> Đang tải chi phí
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: "Xuất Excel", icon: Download, color: "text-blue-600", run: handleExportExcel },
            { label: "Xuất BC Tổng Hợp", icon: FileSpreadsheet, color: "text-violet-600", run: handleExportSummaryReport },
          ].map((item) => (
            <DropdownMenu key={item.label}>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="gap-2 border-slate-200 bg-white text-slate-700 hover:bg-slate-50">
                  <item.icon className={`h-4 w-4 ${item.color}`} /> {item.label}
                  <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-80 w-48 overflow-y-auto">
                {exportScopes.map((scope) => (
                  <DropdownMenuItem key={scope.label} onClick={() => item.run(scope)} className="cursor-pointer">
                    {scope.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ))}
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

      {/* THÁNG ĐANG XEM */}
      {current && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="soft-inset flex items-center rounded-full p-1" role="group" aria-label="Chọn tháng">
            <button
              type="button"
              aria-label="Tháng trước"
              disabled={!previous}
              onClick={() => previous && setPickedMonth(previous.monthKey)}
              className={MONTH_STEP}
            >
              <ChevronLeft className="size-4" />
            </button>
            <select
              aria-label="Tháng"
              value={current.monthKey}
              onChange={(e) => setPickedMonth(e.target.value)}
              className="cursor-pointer bg-transparent px-2 text-center text-sm font-semibold text-slate-900 focus:outline-none"
            >
              {sortedReports.map((r) => (
                <option key={r._id} value={r.monthKey}>{monthLabel(r.monthKey)}</option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Tháng sau"
              disabled={currentIndex === 0}
              onClick={() => setPickedMonth(sortedReports[currentIndex - 1].monthKey)}
              className={MONTH_STEP}
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          <p className="text-sm text-slate-600">
            {current.daysCount} ngày đã ghi nhận
            {previous && (
              <>
                {" · so với "}
                <b className="font-semibold text-slate-900">{monthLabel(previous.monthKey)}</b> ({previous.daysCount} ngày)
              </>
            )}
          </p>
          <Button
            onClick={() => navigate(`/daily-report/${current._id}`)}
            className="ml-auto gap-2 bg-slate-900 text-white hover:bg-slate-800"
          >
            Xem chi tiết <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* KPI CARDS */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <div className="relative flex flex-col overflow-hidden rounded-2xl bg-gradient-to-br from-[#745522] to-[#2a1f12] p-4 text-white shadow-md">
          <div className="absolute -right-6 -top-6 size-24 rounded-full bg-white/5" />
          <div className="relative flex items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-blue-100/80">Doanh thu</p>
            <span className="flex size-8 items-center justify-center rounded-lg bg-white/10">
              <Wallet className="size-4" />
            </span>
          </div>
          <p className="relative mt-3 text-2xl font-bold tracking-tight tabular-nums">{fmtCompact(now.totalGross)}</p>
          <p className="relative mt-1 truncate text-xs text-blue-100/80 tabular-nums">{formatCurrency(now.totalGross)} đ</p>
          <div className="relative mt-3 flex items-center justify-between gap-2 border-t border-white/15 pt-2.5 text-xs tabular-nums">
            <b>{revenueChange === null ? "—" : `${revenueChange > 0 ? "+" : ""}${revenueChange.toFixed(1)}%`}</b>
            <span className="truncate text-blue-100/80">{previous ? `Trước: ${fmtCompact(before.totalGross)}` : "Chưa có tháng trước"}</span>
          </div>
        </div>

        <KpiCard
          label="DT trước thuế"
          icon={Receipt}
          tone="sky"
          value={fmtCompact(now.preTaxRevenue)}
          sub={`${formatCurrency(now.preTaxRevenue)} đ`}
          change={changeOf(now.preTaxRevenue, before.preTaxRevenue)}
          before={previous && fmtCompact(before.preTaxRevenue)}
        />
        <KpiCard
          label="Khách"
          icon={Users}
          tone="blue"
          value={formatCurrency(now.guestCount)}
          sub={now.guestCount > 0 ? formatCurrency(Math.round(now.totalGross / now.guestCount)) + " đ/khách" : "—"}
          change={changeOf(now.guestCount, before.guestCount)}
          before={previous && formatCurrency(before.guestCount)}
        />
        <KpiCard
          label="Bill"
          icon={ReceiptText}
          tone="emerald"
          value={formatCurrency(now.billCount)}
          sub={now.billCount > 0 ? (now.guestCount / now.billCount).toFixed(2) + " khách/bill" : "—"}
          change={changeOf(now.billCount, before.billCount)}
          before={previous && formatCurrency(before.billCount)}
        />
        <KpiCard
          label="Định phí"
          icon={Coins}
          tone="amber"
          value={fmtCompact(now.totalExpense)}
          sub={`${now.daysCount} ngày`}
          change={changeOf(now.totalExpense, before.totalExpense)}
          before={previous && fmtCompact(before.totalExpense)}
          inverse
        />
        <KpiCard
          label="Kết quả sau ĐP"
          icon={profitAfterFixed >= 0 ? TrendingUp : TrendingDown}
          tone={profitAfterFixed >= 0 ? "emerald" : "rose"}
          value={fmtCompact(profitAfterFixed)}
          sub={`Biên ${profitMargin.toFixed(1)}%`}
          change={changeOf(profitAfterFixed, profitBefore)}
          before={previous && fmtCompact(profitBefore)}
        />
      </div>

      {/* BÌNH QUÂN */}
      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {averages.map((item) => {
          const show = (value: number) => (item.money ? fmtCompact(Math.round(value)) : value.toFixed(1));
          return (
            <MiniStat
              key={item.label}
              label={item.label}
              icon={item.icon}
              value={show(item.of(now))}
              change={changeOf(item.of(now), item.of(before))}
              before={previous && show(item.of(before))}
            />
          );
        })}
      </div>

      {/* CƠ CẤU + PAYMENT */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel
          title="Cơ cấu doanh thu"
          icon={PieChartIcon}
          description={current ? `${current.title} · Món ăn / Đồ uống / Khác` : "Món ăn / Đồ uống / Khác"}
        >
          <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
            {revenueMixTotal > 0 ? (
              <SoftDonut label="Tổng" data={revenueMix} />
            ) : (
              <ChartEmpty>Chưa có dữ liệu</ChartEmpty>
            )}
            <div className="space-y-2">
              {revenueMix.map((r) => {
                const pct = revenueMixTotal > 0 ? (r.value / revenueMixTotal) * 100 : 0;
                return (
                  <div key={r.name} className="soft-raised-sm rounded-xl px-3 py-2.5">
                    <div className="flex justify-between text-sm">
                      <span className="flex items-center gap-2 font-medium text-slate-700">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} />
                        {r.name}
                      </span>
                      <span className="font-semibold text-slate-900 tabular-nums">{pct.toFixed(1)}%</span>
                    </div>
                    <div className="mt-0.5 flex justify-between gap-2 pl-[18px] text-xs text-slate-500 tabular-nums">
                      {formatCurrency(r.value)} đ
                      <Delta change={changeOf(r.value, r.before)} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </Panel>

        <Panel
          title="Phương thức thanh toán"
          icon={CreditCard}
          description={current ? `${current.title} · Cơ cấu theo giá trị` : "Cơ cấu theo giá trị giao dịch"}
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
                      <Delta change={changeOf(p.value, p.before)} inverse={p.name === "Công nợ"} />
                      <span className="text-xs text-slate-500">{formatCurrency(p.value)} đ</span>
                      <span className="w-12 text-right font-semibold text-slate-900">{pct.toFixed(1)}%</span>
                    </span>
                  </div>
                  <SoftMeter percent={pct} color={p.color} />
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
            description="Bấm vào cột để xem tháng đó"
            action={totalPages > 1 && (
              <div className="soft-inset flex items-center gap-1 rounded-full p-1">
                <Button variant="ghost" size="icon" onClick={() => setChartIndex(chartIndex + 1)} disabled={chartIndex >= totalPages - 1} className="h-7 w-7">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="px-1 text-xs text-slate-500 tabular-nums">{totalPages - chartIndex} / {totalPages}</span>
                <Button variant="ghost" size="icon" onClick={() => setChartIndex(chartIndex - 1)} disabled={chartIndex === 0} className="h-7 w-7">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          >
            <SoftBarChart
              data={chartData}
              format={(value) => `${formatCurrency(value)} đ`}
              selected={(item) => item.monthKey === current?.monthKey}
              onSelect={(item) => setPickedMonth(item.monthKey)}
            />
          </Panel>

          <Panel className="xl:col-span-2" title="Xu hướng khách & bill" icon={Users}>
            <SoftAreaChart
              data={chartData}
              series={[
                { key: "guest", name: "Số khách", color: "#1f74a3" },
                { key: "bill", name: "Số bill", color: "#7d55b5" },
              ]}
            />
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
        <div className="border-b border-slate-200 bg-gradient-to-r from-[#745522] to-[#2a1f12] px-5 py-4">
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
                <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#745522] to-[#2a1f12]">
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

      {/* BẢNG CÁC THÁNG KHÁC */}
      {otherMonths.length > 0 && (
        <Panel
          title={`Các tháng khác (${otherMonths.length})`}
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
                {otherMonths.map((r) => {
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