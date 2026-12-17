import { useState, useEffect, useMemo } from "react";
import { format } from "date-fns";
import { useNavigate } from "react-router";
import { 
  CheckCircle2, Clock, ArrowUpDown, Search, 
  Users, Receipt, Wallet, ArrowUpRight, ArrowDownRight, 
  X, ChevronLeft, ChevronRight, Award, Crown, Medal
} from "lucide-react";

import { quoteOfDay } from "@/lib/daily-quotes";
import { fetchData } from "@/lib/fetch-util";
import { useAuth } from "@/provider/auth-context";

import { Loader } from "@/components/loader";
import { NoDataFound } from "@/components/no-data-found";
import { Button } from "@/components/ui/button";
import { Dial, SoftPanel, StatRow } from "@/components/ui/soft-stats";
import { ChartEmpty, SoftBarChart, SoftDonut, chartColor, compactMoney } from "@/components/ui/soft-charts";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

// ==============================
// TYPE DEFINITIONS
// ==============================
export interface MonthlyReport {
  _id: string;
  monthKey: string;
  title: string;
  totalGross: number;
  preTaxRevenue: number;
  guestCount: number;
  billCount: number;
  daysCount: number;
}

// Helper: Get available months from reports
const getAvailableMonths = (reports: MonthlyReport[]) => {
  return reports
    .map(r => r.monthKey)
    .sort((a, b) => b.localeCompare(a));
};

// Get rank icon based on index
const getRankIcon = (index: number) => {
  switch(index) {
    case 0: return <Crown className="w-3.5 h-3.5 text-yellow-500" />;
    case 1: return <Medal className="w-3.5 h-3.5 text-gray-400" />;
    case 2: return <Medal className="w-3.5 h-3.5 text-amber-600" />;
    default: return <Award className="w-3.5 h-3.5 text-slate-400" />;
  }
};

const MONTH_STEP =
  "soft-raised-sm soft-press flex size-8 cursor-pointer items-center justify-center rounded-full text-slate-700 disabled:pointer-events-none disabled:opacity-40";

const Dashboard = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [isLoading, setIsLoading] = useState(true);

  // ====================================================
  // TRẠNG THÁI (STATES)
  // ====================================================
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  const [reports, setReports] = useState<MonthlyReport[]>([]);
  const [wineBills, setWineBills] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [sortOption, setSortOption] = useState<string>("date-desc");
  const [showOnlyUnpaid, setShowOnlyUnpaid] = useState(false);
  
  // Pie chart active index for hover effect
  const [activePieIndex, setActivePieIndex] = useState<number | undefined>(undefined);

  // ====================================================
  // LẤY DỮ LIỆU API (FETCH DATA)
  // ====================================================
  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        setIsLoading(true);
        const [reportRes, tasksRes]: [any, any] = await Promise.all([
          fetchData("/monthly-reports"),
          fetchData("/tasks/my-tasks")
        ]);

        if (reportRes.success) setReports(reportRes.data);
        setTasks(tasksRes?.data || tasksRes || []);
      } catch (error) {
        console.error("Lỗi khi lấy dữ liệu ban đầu:", error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchInitialData();
  }, []);

  // Auto-select latest available month after reports load
  useEffect(() => {
    if (reports.length > 0) {
      const availableMonths = getAvailableMonths(reports);
      if (availableMonths.length > 0 && !availableMonths.includes(selectedMonth)) {
        setSelectedMonth(availableMonths[0]);
      }
    }
  }, [reports]);

  useEffect(() => {
    const fetchWineCommission = async () => {
      if (!selectedMonth) return;
      try {
        const wineRes: any = await fetchData(`/wine-commission?month=${selectedMonth}`);
        setWineBills(wineRes.data || wineRes || []);
      } catch (error) {
        console.error("Lỗi lấy hoa hồng rượu:", error);
      }
    };
    fetchWineCommission();
  }, [selectedMonth]);

  // ====================================================
  // LOGIC: THỐNG KÊ DOANH THU KPI
  // ====================================================
  const sortedReports = useMemo(() => {
    return [...reports].sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [reports]);

  const availableMonths = useMemo(() => getAvailableMonths(reports), [reports]);
  
  const currentReportMonth = useMemo(() => {
    return sortedReports.find(r => r.monthKey === selectedMonth);
  }, [sortedReports, selectedMonth]);

  const previousReportMonth = useMemo(() => {
    if (!selectedMonth) return undefined;
    const currentIndex = availableMonths.findIndex(m => m === selectedMonth);
    if (currentIndex !== -1 && currentIndex + 1 < availableMonths.length) {
      return sortedReports.find(r => r.monthKey === availableMonths[currentIndex + 1]);
    }
    return undefined;
  }, [sortedReports, availableMonths, selectedMonth]);

  const calculateGrowth = (current?: number, previous?: number) => {
    if (!current) return 0;
    if (!previous || previous === 0) return 100;
    return ((current - previous) / previous) * 100;
  };

  const revenueGrowth = calculateGrowth(currentReportMonth?.totalGross, previousReportMonth?.totalGross);
  const guestGrowth = calculateGrowth(currentReportMonth?.guestCount, previousReportMonth?.guestCount);

  const renderGrowthBadge = (growth: number) => {
    if (growth > 0) return <span className="text-emerald-500 flex items-center text-[11px] font-bold"><ArrowUpRight className="w-3 h-3 mr-0.5"/>+{growth.toFixed(1)}%</span>;
    if (growth < 0) return <span className="text-red-500 flex items-center text-[11px] font-bold"><ArrowDownRight className="w-3 h-3 mr-0.5"/>{growth.toFixed(1)}%</span>;
    return <span className="text-slate-400 text-[11px] font-bold">0%</span>;
  };

  const barChartData = useMemo(() => {
    return sortedReports.slice(0, 6).reverse().map(r => ({
      name: `T${r.monthKey.split("-")[1]}/${r.monthKey.split("-")[0].slice(-2)}`,
      value: r.totalGross,
      fullMonth: r.monthKey
    }));
  }, [sortedReports]);

  // ====================================================
  // LOGIC: BIỂU ĐỒ HOA HỒNG (PIE CHART)
  // ====================================================
  const wineChartData = useMemo(() => {
    const map: Record<string, number> = {};
    wineBills.forEach(b => {
      if (!map[b.staffName]) map[b.staffName] = 0;
      map[b.staffName] += b.commissionEarned || 0;
    });

    const data = Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .filter(item => item.value > 0)
      .sort((a, b) => b.value - a.value);
    
    const total = data.reduce((sum, item) => sum + item.value, 0);
    return data.map(item => ({
      ...item,
      percentage: total > 0 ? ((item.value / total) * 100).toFixed(1) : '0'
    }));
  }, [wineBills]);

  // ====================================================
  // LOGIC: DANH SÁCH CÔNG NỢ
  // ====================================================
  const enrichedTasks = useMemo(() => {
    return tasks.map((task) => {
      const debtAmount = Number(task.title) || 0;
      const paidAmount = Array.isArray(task.subtasks)
        ? task.subtasks
            .filter((st: any) => st.completed)
            .reduce((sum: number, st: any) => {
              const rawValue = typeof st.title === "string" ? st.title.replace(/[^\d.-]/g, "") : st.title;
              const amount = Number(rawValue);
              return sum + (Number.isFinite(amount) ? amount : 0);
            }, 0)
        : 0;

      const isDone = task.status === "Done";
      const progressPercent = isDone
        ? 100
        : debtAmount > 0
          ? Math.min(100, Math.round((paidAmount / debtAmount) * 100))
          : 0;

      const collectedAmount = isDone ? debtAmount : Math.min(paidAmount, debtAmount);
      const isFullyPaid = isDone || (debtAmount > 0 ? collectedAmount >= debtAmount : false);
      const statusText = isFullyPaid ? "Hoàn thành" : "Đang xử lý";

      const dateObj = new Date(task.dueDate || task.createdAt || Date.now());
      const monthStr = format(dateObj, "MM/yyyy");
      const dayStr = format(dateObj, "dd/MM/yyyy");

      return { ...task, debtAmount, collectedAmount, progressPercent, isFullyPaid, statusText, dateObj, monthStr, dayStr };
    });
  }, [tasks]);

  const processedData = useMemo(() => {
    let result = [...enrichedTasks];
    
    if (selectedMonth) {
      const targetDebtMonth = `${selectedMonth.split('-')[1]}/${selectedMonth.split('-')[0]}`;
      result = result.filter(t => t.monthStr === targetDebtMonth);
    }

    if (searchQuery.trim() !== "") {
      const lowerQuery = searchQuery.toLowerCase();
      result = result.filter(t => 
        (t.description && t.description.toLowerCase().includes(lowerQuery)) || 
        (t.project?.title && t.project.title.toLowerCase().includes(lowerQuery)) ||
        (t.title && String(t.title).toLowerCase().includes(lowerQuery))
      );
    }

    if (showOnlyUnpaid) {
      result = result.filter(t => !t.isFullyPaid);
    }

    result.sort((a, b) => {
      switch (sortOption) {
        case "date-desc": return b.dateObj.getTime() - a.dateObj.getTime();
        case "date-asc": return a.dateObj.getTime() - b.dateObj.getTime();
        case "amount-desc": return b.debtAmount - a.debtAmount;
        case "amount-asc": return a.debtAmount - b.debtAmount;
        case "status-done": return (a.isFullyPaid === b.isFullyPaid) ? 0 : a.isFullyPaid ? -1 : 1;
        case "status-pending": return (a.isFullyPaid === b.isFullyPaid) ? 0 : a.isFullyPaid ? 1 : -1;
        default: return 0;
      }
    });

    return result;
  }, [enrichedTasks, selectedMonth, sortOption, searchQuery, showOnlyUnpaid]);

  const { currentTotalDebt, currentTotalCollected, remainingDebt } = useMemo(() => {
    const totals = processedData.reduce(
      (acc, task) => {
        acc.currentTotalDebt += task.debtAmount;
        acc.currentTotalCollected += task.collectedAmount;
        return acc;
      },
      { currentTotalDebt: 0, currentTotalCollected: 0 }
    );
    return {
      ...totals,
      remainingDebt: totals.currentTotalDebt - totals.currentTotalCollected
    };
  }, [processedData]);

  const goToPreviousMonth = () => {
    const currentIndex = availableMonths.findIndex(m => m === selectedMonth);
    if (currentIndex !== -1 && currentIndex + 1 < availableMonths.length) {
      setSelectedMonth(availableMonths[currentIndex + 1]);
    }
  };

  const goToNextMonth = () => {
    const currentIndex = availableMonths.findIndex(m => m === selectedMonth);
    if (currentIndex > 0) {
      setSelectedMonth(availableMonths[currentIndex - 1]);
    }
  };

  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader />
    </div>
  );

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(amount);

  const displayMonthText = selectedMonth && currentReportMonth
    ? `Tháng ${selectedMonth.split('-')[1]}/${selectedMonth.split('-')[0]}`
    : "Không có dữ liệu";

  const quote = quoteOfDay();
  const firstName = user?.name?.trim().split(/\s+/).pop() || "bạn";
  const averageSpend = currentReportMonth?.guestCount
    ? Math.round(currentReportMonth.totalGross / currentReportMonth.guestCount)
    : 0;

  return (
    <div className="@container space-y-6 p-1 md:space-y-8 md:p-2">
      {/* ================= TIÊU ĐỀ ================= */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 @2xl:flex-row @2xl:items-end @2xl:justify-between">
        <div>
          <h1 className="font-serif text-4xl font-semibold text-slate-900 md:text-5xl">Chào {firstName},</h1>
          <p className="mt-1 text-sm text-slate-500">
            Maxim Saigon · {new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })}
          </p>
          <p className="mt-3 max-w-2xl font-serif text-lg italic leading-snug text-slate-700 md:text-xl">
            “{quote.text}”
            {quote.author && <span className="ml-2 whitespace-nowrap font-sans text-sm not-italic text-slate-500">{quote.author}</span>}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Chọn tháng */}
          <div className="soft-inset flex items-center rounded-full p-1" role="group" aria-label="Chọn tháng">
            <button
              type="button"
              aria-label="Tháng trước"
              onClick={goToPreviousMonth}
              disabled={availableMonths.findIndex(m => m === selectedMonth) === availableMonths.length - 1}
              className={MONTH_STEP}
            >
              <ChevronLeft className="size-4" />
            </button>
            <select
              aria-label="Tháng"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="cursor-pointer bg-transparent px-2 text-center text-sm font-semibold text-slate-900 focus:outline-none"
            >
              {availableMonths.length > 0 ? (
                availableMonths.map(month => (
                  <option key={month} value={month}>
                    {`Tháng ${month.split('-')[1]}/${month.split('-')[0]}`}
                  </option>
                ))
              ) : (
                <option value={selectedMonth}>{displayMonthText}</option>
              )}
            </select>
            <button
              type="button"
              aria-label="Tháng sau"
              onClick={goToNextMonth}
              disabled={availableMonths.findIndex(m => m === selectedMonth) <= 0}
              className={MONTH_STEP}
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ================= CON SỐ CHÍNH ================= */}
      <div className="grid items-center gap-8 @3xl:grid-cols-[16rem_1fr]">
        <Dial
          label="Doanh thu"
          value={compactMoney(currentReportMonth?.totalGross || 0)}
          foot={
            <>
              <p className="font-bold tabular-nums text-slate-900">{formatCurrency(currentReportMonth?.totalGross || 0)}</p>
              <p className="mt-1 flex items-center justify-center gap-1.5 text-xs text-slate-500">
                {renderGrowthBadge(revenueGrowth)} so với tháng trước
              </p>
            </>
          }
        />
        <div className="space-y-3">
          <StatRow
            icon={Users}
            label="Khách hàng"
            value={(currentReportMonth?.guestCount || 0).toLocaleString("vi-VN")}
            hint={<span className="flex items-center gap-1.5">{renderGrowthBadge(guestGrowth)} so với tháng trước</span>}
          />
          <StatRow
            icon={Receipt}
            label="Chi tiêu trung bình"
            value={formatCurrency(averageSpend)}
            hint="Trên mỗi khách"
          />
          <StatRow
            icon={Wallet}
            label="Công nợ còn lại"
            value={formatCurrency(remainingDebt)}
            hint={`${processedData.length} khoản trong danh sách bên dưới`}
            to="/workspaces"
          />
        </div>
      </div>

      {/* ================= BIỂU ĐỒ ================= */}
      <div className="grid gap-6 @4xl:grid-cols-[1fr_22rem]">
        <SoftPanel title="Doanh thu theo tháng" sub="6 tháng gần nhất · bấm vào cột để chọn tháng">
          {barChartData.length > 0 ? (
            <div className="relative min-h-[300px] flex-1">
              <SoftBarChart
                className="absolute inset-0 h-full"
                data={barChartData}
                format={formatCurrency}
                selected={(item) => item.fullMonth === selectedMonth}
                onSelect={(item) => setSelectedMonth(item.fullMonth)}
              />
            </div>
          ) : (
            <ChartEmpty>Chưa có dữ liệu</ChartEmpty>
          )}
        </SoftPanel>

        <SoftPanel
          title="Tỉ trọng hoa hồng"
          sub={`${displayMonthText} · di chuột để xem chi tiết`}
        >
          {wineChartData.length > 0 ? (
            <div>
              <SoftDonut
                label="Tổng hoa hồng"
                data={wineChartData.map((item, i) => ({ ...item, color: chartColor(i) }))}
                active={activePieIndex}
                onActiveChange={setActivePieIndex}
              />

              {/* Ranking Table */}
              <div className="mt-5">
                <div className="grid grid-cols-1 gap-1.5">
                  {wineChartData.map((item, index) => {
                    const isActive = activePieIndex === index;
                    return (
                      <div 
                        key={index}
                        onMouseEnter={() => setActivePieIndex(index)}
                        onMouseLeave={() => setActivePieIndex(undefined)}
                        className={`
                          flex items-center justify-between rounded-xl px-2 py-2
                          ${isActive 
                            ? 'soft-inset' 
                            : 'hover:bg-slate-50'
                          }
                        `}
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="flex items-center justify-center w-6">
                            {getRankIcon(index)}
                          </div>
                          <div className="flex items-center gap-2">
                            <span 
                              className="w-2.5 h-2.5 rounded-full shadow-sm transition-all duration-200"
                              style={{ 
                                backgroundColor: chartColor(index),
                                transform: isActive ? 'scale(1.2)' : 'scale(1)'
                              }}
                            />
                            <span className={`text-sm font-medium transition-all duration-200 ${isActive ? 'text-slate-900' : 'text-slate-700'}`}>
                              {item.name}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className={`text-xs tabular-nums text-slate-500`}>
                            {item.percentage}%
                          </span>
                          <span className={`text-sm font-bold transition-all duration-200 ${'tabular-nums text-slate-900'}`}>
                            {formatCurrency(item.value)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <ChartEmpty>Chưa có dữ liệu hoa hồng</ChartEmpty>
          )}
        </SoftPanel>
      </div>

      {/* ================= DANH SÁCH CÔNG NỢ ================= */}
      <SoftPanel title="Danh sách công nợ" sub={displayMonthText}>
        <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {/* Tìm kiếm */}
            <div className="relative w-full md:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input 
                placeholder="Tìm kiếm công nợ..." 
                className="h-9 pl-9 text-sm"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Sắp xếp */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-9">
                  <ArrowUpDown className="w-3.5 h-3.5 mr-2" />
                  Sắp xếp
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuItem onClick={() => setSortOption("date-desc")}>Mới nhất lên trước</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setSortOption("date-asc")}>Cũ nhất lên trước</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setSortOption("amount-desc")}>Số nợ cao nhất</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setSortOption("amount-asc")}>Số nợ thấp nhất</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setSortOption("status-done")}>Ưu tiên hoàn thành</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setSortOption("status-pending")}>Ưu tiên đang xử lý</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Lọc Trạng thái */}
            <Button 
              variant={showOnlyUnpaid ? "default" : "outline"} 
              size="sm" 
              onClick={() => setShowOnlyUnpaid(!showOnlyUnpaid)}
              className="h-9"
            >
              <Clock className="w-3.5 h-3.5 mr-2" />
              {showOnlyUnpaid ? "Tất cả" : "Đang xử lý"}
            </Button>
          </div>

          {/* Thống kê nhỏ */}
          <div className="flex items-center gap-4 text-sm">
            <div>
              <span className="text-slate-500">Công nợ: </span>
              <span className="font-semibold text-slate-900">{processedData.length}</span>
            </div>
            <div>
              <span className="text-slate-500">Còn lại: </span>
              <span className="font-semibold text-red-600">{formatCurrency(remainingDebt)}</span>
            </div>
          </div>
        </div>
        <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200">
          <div className="overflow-x-auto max-h-[500px]">
            <Table>
              <TableHeader className="bg-slate-50 sticky top-0 z-10 border-b">
                <TableRow>
                  <TableHead className="font-medium text-slate-600 w-[110px]">Trạng thái</TableHead>
                  <TableHead className="font-medium text-slate-600 text-right">Tổng Nợ</TableHead>
                  <TableHead className="font-medium text-slate-600 text-right">Đã Thu</TableHead>
                  <TableHead className="font-medium text-slate-600 w-[100px]">Tiến độ</TableHead>
                  <TableHead className="font-medium text-slate-600">Dự án / Ghi chú</TableHead>
                  <TableHead className="font-medium text-slate-600 text-center">Ngày tạo</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {processedData.length > 0 ? (
                  processedData.map((task) => (
                    <TableRow 
                      key={task._id} 
                      className="hover:bg-slate-50 cursor-pointer"
                      onClick={() => {
                        const workspaceId = task.workspace?._id || task.workspace || task.workspaceId || task.project?.workspace?._id || task.project?.workspace;
                        const projectId = task.project?._id || task.project || task.projectId;
                        if (workspaceId && projectId) {
                          navigate(`/workspaces/${workspaceId}/projects/${projectId}`);
                        }
                      }}
                    >
                      <TableCell>
                        <div className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                          task.isFullyPaid ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
                        }`}>
                          {task.isFullyPaid ? <CheckCircle2 className="w-3 h-3"/> : <Clock className="w-3 h-3"/>}
                          {task.statusText}
                        </div>
                      </TableCell>

                      <TableCell className="text-right font-medium text-slate-900 text-sm whitespace-nowrap">
                        {formatCurrency(task.debtAmount)}
                      </TableCell>

                      <TableCell className="text-right text-slate-600 text-sm whitespace-nowrap">
                        {formatCurrency(task.collectedAmount)}
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-col gap-1 w-full min-w-[80px]">
                          <div className="text-[10px] text-slate-500 text-right">{task.progressPercent}%</div>
                          <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                            <div 
                              className={`h-1.5 rounded-full ${task.progressPercent >= 100 ? 'bg-emerald-500' : 'bg-blue-500'}`}
                              style={{ width: `${task.progressPercent}%` }}
                            />
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-col">
                          <span className="text-sm font-medium text-slate-900">
                            {task.project?.title || "Không xác định"}
                          </span>
                          <span className="text-xs text-slate-500 line-clamp-1">
                            {task.description || "Không có mô tả"}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell className="text-center text-sm text-slate-500 whitespace-nowrap">
                        {task.dayStr}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="h-48 text-center">
                      <NoDataFound 
                        title={`Không có dữ liệu ${displayMonthText.toLowerCase()}`}
                        description="Thử thay đổi bộ lọc hoặc chọn tháng khác." 
                        buttonText="" 
                        buttonAction={() => {}} 
                      />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>

              {processedData.length > 0 && (
                <TableFooter className="bg-slate-50 sticky bottom-0 z-10 border-t">
                  <TableRow>
                    <TableCell className="font-semibold text-slate-900 text-xs">
                      TỔNG ({processedData.length})
                    </TableCell>
                    <TableCell className="text-right font-bold text-slate-900 text-sm">
                      {formatCurrency(currentTotalDebt)}
                    </TableCell>
                    <TableCell className="text-right font-bold text-emerald-600 text-sm">
                      {formatCurrency(currentTotalCollected)}
                    </TableCell>
                    <TableCell colSpan={3}></TableCell>
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
        </div>
      </SoftPanel>
    </div>
  );
};

export default Dashboard;
