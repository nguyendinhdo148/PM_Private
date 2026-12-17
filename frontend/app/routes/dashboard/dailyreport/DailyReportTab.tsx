import React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { CalendarDays, Loader2, Plus, Users, Coins, UtensilsCrossed, CupSoda, CircleEllipsis, Calculator, ReceiptText } from "lucide-react";
import {
  type DailyRevenue,
  type MonthlyExpense,
  VAT_MULTIPLIER,
  formatCurrency,
  formatCurrencyNoUnit,
  formatAvgGuest,
  formatDateDisplay,
  calculateTotalGross,
  calculatePreTaxRevenue,
  sessionGross,
  sessionPreTax,
  sessionAvg,
  SHOW_DAILY_EXPENSES,
} from "./utils";

// Tab "Báo cáo theo ngày": ô Tổng | Trưa/Tối, hàm tính dữ liệu và giao diện của tab.

// Ô "Tổng | Trưa/Tối" dùng chung cho tab Báo cáo theo ngày.
// Mọi hàng trong cùng một cột dùng chung bề rộng cố định → các vạch chia và
// các con số thẳng hàng với nhau (kể cả khi chụp ảnh bằng html2canvas).
const SPLIT_WIDTHS = {
  day: { total: 150, label: 56, value: 132 },
  month: { total: 175, label: 56, value: 142 },
} as const;
const UNIT_WIDTH = 20;

type SplitTheme = {
  border: string;
  borderClass: string;
  cellBg: string;
  totalBg: string;
  totalText: string;
  labelText: string;
  valueText: string;
};

function SplitRevenueCell({
  total,
  lunch,
  dinner,
  theme,
  size,
  unit = true,
}: {
  total: string;
  lunch: string;
  dinner: string;
  theme: SplitTheme;
  size: keyof typeof SPLIT_WIDTHS;
  unit?: boolean;
}) {
  const w = SPLIT_WIDTHS[size];
  const sub = [
    { label: "Trưa", value: lunch },
    { label: "Tối", value: dinner },
  ];
  return (
    <TableCell className={`border ${theme.borderClass} p-0 align-middle ${theme.cellBg}`}>
      <div className="flex items-stretch w-full h-full">
        <div
          className={`flex-1 flex items-center ${unit ? "justify-end" : "justify-center"} px-3 py-2 text-[15px] sm:text-[17px] font-black whitespace-nowrap tabular-nums ${theme.totalBg} ${theme.totalText}`}
          style={{ minWidth: w.total, borderRight: `1px solid ${theme.border}` }}
        >
          <span>{total}</span>
          {unit && (
            <span className="shrink-0 text-right" style={{ width: UNIT_WIDTH }}>₫</span>
          )}
        </div>
        <div className="flex flex-col shrink-0" style={{ width: w.label + w.value }}>
          {sub.map((item, i) => (
            <div
              key={item.label}
              className={`flex flex-1 items-stretch text-[13px] sm:text-[14px] font-semibold ${theme.labelText}`}
              style={i === 0 ? { borderBottom: `1px solid ${theme.border}80` } : undefined}
            >
              <span
                className="shrink-0 flex items-center pl-2 py-1.5"
                style={{ width: w.label, borderRight: `1px solid ${theme.border}` }}
              >
                {item.label}
              </span>
              <span
                className={`shrink-0 flex items-center justify-end pr-2 whitespace-nowrap tabular-nums ${theme.valueText}`}
                style={{ width: w.value }}
              >
                <span className="flex-1 text-right">{item.value}</span>
                {unit && (
                  <span className="shrink-0 text-right" style={{ width: UNIT_WIDTH }}>đ</span>
                )}
              </span>
            </div>
          ))}
        </div>
      </div>
    </TableCell>
  );
}

// 👇 THÊM: dữ liệu cho tab Báo cáo theo ngày (Gộp 3 dòng vào 1 ô)
export const buildDailyReportData = (
  data: DailyRevenue[],
  selectedDailyStartDate: string,
  selectedDailyEndDate: string,
) => {
  const filtered = data.filter(d => {
    if (!selectedDailyStartDate || !selectedDailyEndDate) return false;
    return d.date >= selectedDailyStartDate && d.date <= selectedDailyEndDate;
  });

  const sorted = [...filtered].sort((a, b) => a.date.localeCompare(b.date));
  const dates = sorted.map(d => d.date);

  // Lũy kế tháng: cộng từ ngày đầu tháng đến ngày kết thúc đang được chọn.
  // Không dùng totals của toàn bộ tháng vì chúng vẫn chứa dữ liệu các ngày phía sau.
  const cumulativeMonthKey = selectedDailyEndDate.slice(0, 7);
  const cumulativeData = cumulativeMonthKey
    ? data.filter(r => r.date.slice(0, 7) === cumulativeMonthKey && r.date <= selectedDailyEndDate)
    : [];

  const cumulativeTotals = cumulativeData.reduce((acc, r) => {
    acc.guest += Number(r.guestCount) || 0;
    acc.totalGross += calculateTotalGross(r);
    acc.preTax += Number(r.preTaxRevenue) || calculatePreTaxRevenue(r);
    acc.foodRevenueDisplay += Math.round((Number(r.foodRevenue) || 0) * VAT_MULTIPLIER);
    acc.drinkRevenueDisplay += Math.round((Number(r.drinkRevenue) || 0) * VAT_MULTIPLIER);
    acc.otherRevenueDisplay += Math.round((Number(r.otherRevenue) || 0) * VAT_MULTIPLIER);
    return acc;
  }, { guest: 0, totalGross: 0, preTax: 0, foodRevenueDisplay: 0, drinkRevenueDisplay: 0, otherRevenueDisplay: 0 });

  const getRow = (date: string) => sorted.find(x => x.date === date);

  const buildGroupedRows = (
    label: string,
    icon: any,
    valueGetter: (r: DailyRevenue | undefined, session: "lunch" | "dinner" | "total") => number,
    formatter: (n: number) => string,
    monthTotalLunch: number,
    monthTotalDinner: number,
    monthTotalAll: number
  ) => {
    return {
      label,
      icon,
      formatter,
      values: dates.reduce((acc, date) => {
        const r = getRow(date);
        acc[date] = {
          lunch: valueGetter(r, "lunch"),
          total: valueGetter(r, "total"),
          dinner: valueGetter(r, "dinner"),
        };
        return acc;
      }, {} as Record<string, { lunch: number; total: number; dinner: number }>),
      monthTotal: {
        lunch: monthTotalLunch,
        total: monthTotalAll,
        dinner: monthTotalDinner,
      }
    };
  };

  const monthLunchGross = cumulativeData.reduce((s, r) => s + sessionGross(r.lunch), 0);
  const monthDinnerGross = cumulativeData.reduce((s, r) => s + sessionGross(r.dinner), 0);
  const monthLunchPreTax = cumulativeData.reduce((s, r) => s + sessionPreTax(r.lunch), 0);
  const monthDinnerPreTax = cumulativeData.reduce((s, r) => s + sessionPreTax(r.dinner), 0);
  const monthLunchFood = cumulativeData.reduce((s, r) => s + Math.round((Number(r.lunch?.foodRevenue) || 0) * VAT_MULTIPLIER), 0);
  const monthDinnerFood = cumulativeData.reduce((s, r) => s + Math.round((Number(r.dinner?.foodRevenue) || 0) * VAT_MULTIPLIER), 0);
  const monthLunchDrink = cumulativeData.reduce((s, r) => s + Math.round((Number(r.lunch?.drinkRevenue) || 0) * VAT_MULTIPLIER), 0);
  const monthDinnerDrink = cumulativeData.reduce((s, r) => s + Math.round((Number(r.dinner?.drinkRevenue) || 0) * VAT_MULTIPLIER), 0);
  const monthLunchOther = cumulativeData.reduce((s, r) => s + Math.round((Number(r.lunch?.otherRevenue) || 0) * VAT_MULTIPLIER), 0);
  const monthDinnerOther = cumulativeData.reduce((s, r) => s + Math.round((Number(r.dinner?.otherRevenue) || 0) * VAT_MULTIPLIER), 0);
  const monthLunchGuest = cumulativeData.reduce((s, r) => s + (Number(r.lunch?.guestCount) || 0), 0);
  const monthDinnerGuest = cumulativeData.reduce((s, r) => s + (Number(r.dinner?.guestCount) || 0), 0);

  const guestRows = buildGroupedRows(
    "Số lượt khách",
    Users,
    (r, s) => {
      if (!r) return 0;
      if (s === "lunch") return Number(r.lunch?.guestCount) || 0;
      if (s === "dinner") return Number(r.dinner?.guestCount) || 0;
      return Number(r.guestCount) || 0;
    },
    (n) => String(n || 0),
    monthLunchGuest,
    monthDinnerGuest,
    cumulativeTotals.guest
  );

  const avgRows = buildGroupedRows(
    "Chi tiêu bình quân/lượt khách",
    Coins,
    (r, s) => {
      if (!r) return 0;
      if (s === "lunch") return sessionAvg(r.lunch);
      if (s === "dinner") return sessionAvg(r.dinner);
      const g = Number(r.guestCount) || 0;
      return g > 0 ? Math.round(calculateTotalGross(r) / g) : 0;
    },
    (n) => formatAvgGuest(n) || "0 ₫",
    monthLunchGuest > 0 ? Math.round(monthLunchGross / monthLunchGuest) : 0,
    monthDinnerGuest > 0 ? Math.round(monthDinnerGross / monthDinnerGuest) : 0,
    cumulativeTotals.guest > 0 ? Math.round(cumulativeTotals.totalGross / cumulativeTotals.guest) : 0
  );

  const foodRows = buildGroupedRows(
    "Doanh thu đồ ăn",
    UtensilsCrossed,
    (r, s) => {
      if (!r) return 0;
      if (s === "lunch") return Math.round((Number(r.lunch?.foodRevenue) || 0) * VAT_MULTIPLIER);
      if (s === "dinner") return Math.round((Number(r.dinner?.foodRevenue) || 0) * VAT_MULTIPLIER);
      return Math.round((Number(r.foodRevenue) || 0) * VAT_MULTIPLIER);
    },
    (n) => formatCurrency(n) || "0 ₫",
    monthLunchFood,
    monthDinnerFood,
    cumulativeTotals.foodRevenueDisplay
  );

  const drinkRows = buildGroupedRows(
    "Doanh thu nước uống",
    CupSoda,
    (r, s) => {
      if (!r) return 0;
      if (s === "lunch") return Math.round((Number(r.lunch?.drinkRevenue) || 0) * VAT_MULTIPLIER);
      if (s === "dinner") return Math.round((Number(r.dinner?.drinkRevenue) || 0) * VAT_MULTIPLIER);
      return Math.round((Number(r.drinkRevenue) || 0) * VAT_MULTIPLIER);
    },
    (n) => formatCurrency(n) || "0 ₫",
    monthLunchDrink,
    monthDinnerDrink,
    cumulativeTotals.drinkRevenueDisplay
  );

  const otherRows = buildGroupedRows(
    "Doanh thu khác",
    CircleEllipsis,
    (r, s) => {
      if (!r) return 0;
      if (s === "lunch") return Math.round((Number(r.lunch?.otherRevenue) || 0) * VAT_MULTIPLIER);
      if (s === "dinner") return Math.round((Number(r.dinner?.otherRevenue) || 0) * VAT_MULTIPLIER);
      return Math.round((Number(r.otherRevenue) || 0) * VAT_MULTIPLIER);
    },
    (n) => formatCurrency(n) || "0 ₫",
    monthLunchOther,
    monthDinnerOther,
    cumulativeTotals.otherRevenueDisplay
  );

  const footerTotals = dates.reduce((acc, date) => {
    const r = getRow(date);
    acc[date] = {
      lunchPreTax: sessionPreTax(r?.lunch),
      dinnerPreTax: sessionPreTax(r?.dinner),
      preTax: Math.round(((Number(r?.foodRevenue) || 0) + (Number(r?.drinkRevenue) || 0) + (Number(r?.otherRevenue) || 0)) * VAT_MULTIPLIER),
      lunchGross: sessionGross(r?.lunch),
      dinnerGross: sessionGross(r?.dinner),
      gross: calculateTotalGross(r || {}),
    };
    return acc;
  }, {} as Record<string, { lunchPreTax: number; dinnerPreTax: number; preTax: number; lunchGross: number; dinnerGross: number; gross: number }>);

  return {
    dates,
    guestRows,
    avgRows,
    foodRows,
    drinkRows,
    otherRows,
    footerTotals,
    hasData: sorted.length > 0,
    monthGuest: cumulativeTotals.guest,
    monthAvgGuest: cumulativeTotals.guest > 0 ? Math.round(cumulativeTotals.totalGross / cumulativeTotals.guest) : 0,
    monthPreTax: cumulativeTotals.preTax,
    monthGross: cumulativeTotals.totalGross,
    monthLunchPreTax,
    monthDinnerPreTax,
    monthLunchGross,
    monthDinnerGross,
    filteredDays: sorted.length,
  };
};

export type DailyReportData = ReturnType<typeof buildDailyReportData>;

type DailyReportTabProps = {
  dailyReportData: DailyReportData;
  data: DailyRevenue[];
  selectedDailyStartDate: string;
  setSelectedDailyStartDate: (value: string) => void;
  selectedDailyEndDate: string;
  setSelectedDailyEndDate: (value: string) => void;
  renderExpenseCard: (field: keyof MonthlyExpense, label: string) => React.ReactNode;
  monthlyExpenses: MonthlyExpense;
  otherExpenseInput: string;
  setOtherExpenseInput: (value: string) => void;
  handleOtherExpenseAdd: () => void;
  savingExpense: boolean;
  totalExpense: number;
  totalExpenseActual: number;
  reportDays: number;
  totals: { preTax: number };
};

export default function DailyReportTab(props: DailyReportTabProps) {
  const {
    dailyReportData,
    data,
    selectedDailyStartDate,
    setSelectedDailyStartDate,
    selectedDailyEndDate,
    setSelectedDailyEndDate,
    renderExpenseCard,
    monthlyExpenses,
    otherExpenseInput,
    setOtherExpenseInput,
    handleOtherExpenseAdd,
    savingExpense,
    totalExpense,
    totalExpenseActual,
    reportDays,
    totals,
  } = props;
  return (
      <div className="space-y-4 pt-2">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-white p-3 rounded-lg border border-slate-300 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-700 whitespace-nowrap">Từ ngày:</span>
            <Input
              type="date"
              value={selectedDailyStartDate}
              onChange={(e) => setSelectedDailyStartDate(e.target.value)}
              className="w-full sm:w-40 border-slate-300 h-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-700 whitespace-nowrap">Đến ngày:</span>
            <Input
              type="date"
              value={selectedDailyEndDate}
              onChange={(e) => setSelectedDailyEndDate(e.target.value)}
              className="w-full sm:w-40 border-slate-300 h-9"
            />
          </div>
          <div className="text-xs text-slate-500 italic ml-auto">
            {dailyReportData.hasData ? (
              <span className="text-emerald-600 font-medium">
                Đang xem {dailyReportData.filteredDays} ngày
              </span>
            ) : (
              "Chọn khoảng ngày để xem báo cáo"
            )}
          </div>
        </div>

        {!dailyReportData.hasData ? (
          <Card className="border-slate-300">
            <CardContent className="py-12 text-center text-slate-500 text-sm">
              {data.length === 0
                ? "Chưa có dữ liệu báo cáo. Hãy thêm hoặc import doanh thu ngày."
                : "Không có dữ liệu cho khoảng thời gian đã chọn. Vui lòng chọn lại."}
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="flex items-center gap-3 text-xl sm:text-2xl mb-2">
              <CalendarDays className="w-8 h-8 sm:w-10 sm:h-10 text-slate-800 shrink-0" strokeWidth={2.2} />
              <div className="flex flex-col leading-tight">
                <span className="font-black text-slate-900 uppercase tracking-wide text-2xl sm:text-3xl">
                  BÁO CÁO DOANH THU NHÀ HÀNG Maxim Saigon
                </span>
                <span className="text-slate-500 font-medium text-base sm:text-lg">
                  Từ {formatDateDisplay(selectedDailyStartDate)} đến {formatDateDisplay(selectedDailyEndDate)}
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <Table className="border-collapse border border-[#B8D3E8] tabular-nums w-auto min-w-full text-xl sm:text-2xl">
                <TableHeader>
                  <TableRow className="bg-[#204878] hover:bg-[#204878]">
                    <TableHead className="border border-[#B8D3E8] text-white font-black whitespace-nowrap text-center px-4 py-4 text-xl sm:text-2xl min-w-[360px] sticky left-0 z-20 bg-[#204878]">
                      Nội dung báo cáo
                    </TableHead>
                    {dailyReportData.dates.map((dateStr) => (
                      <TableHead key={dateStr} className="border border-[#B8D3E8] text-white font-black whitespace-nowrap text-center px-4 py-2 text-lg sm:text-xl min-w-[160px]">
                        Trong ngày<br />
                        <span className="text-sm font-normal text-blue-100">
                          ({formatDateDisplay(dateStr)})
                        </span>
                      </TableHead>
                    ))}
                    <TableHead className="border border-[#B8D3E8] text-white font-black whitespace-nowrap text-center px-4 py-4 text-xl sm:text-2xl min-w-[180px] bg-[#1a3a63]">
                      Lũy kế tháng
                    </TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {/* Số lượt khách */}
                  <TableRow className="bg-[#F1F7FC] hover:bg-[#F1F7FC] border-b border-[#C7DCEC]">
                    <TableCell className="border border-[#C7DCEC] font-bold text-[#10284A] px-4 py-3 whitespace-nowrap text-left text-lg sm:text-xl sticky left-0 z-10 bg-[#F1F7FC]">
                      <div className="flex items-center gap-3">
                        <Users className="w-6 h-6 sm:w-7 sm:h-7 text-[#10284A] shrink-0" strokeWidth={1.8} />
                        <span>{dailyReportData.guestRows.label}</span>
                      </div>
                    </TableCell>
                    {dailyReportData.dates.map(dateStr => (
                      <SplitRevenueCell
                        key={dateStr}
                        size="day" unit={false}
                        theme={{ border: "#C7DCEC", borderClass: "border-[#C7DCEC]", cellBg: "", totalBg: "bg-blue-100/30", totalText: "text-[#10284A]", labelText: "text-slate-600", valueText: "text-[#10284A]" }}
                        total={dailyReportData.guestRows.formatter(dailyReportData.guestRows.values[dateStr]?.total || 0)}
                        lunch={dailyReportData.guestRows.formatter(dailyReportData.guestRows.values[dateStr]?.lunch || 0)}
                        dinner={dailyReportData.guestRows.formatter(dailyReportData.guestRows.values[dateStr]?.dinner || 0)}
                      />
                    ))}
                    <SplitRevenueCell
                      size="month" unit={false}
                      theme={{ border: "#C7DCEC", borderClass: "border-[#C7DCEC]", cellBg: "bg-[#E8F5E9]", totalBg: "bg-green-200/30", totalText: "text-[#168653]", labelText: "text-slate-600", valueText: "text-[#168653]" }}
                      total={dailyReportData.guestRows.formatter(dailyReportData.guestRows.monthTotal.total)}
                      lunch={dailyReportData.guestRows.formatter(dailyReportData.guestRows.monthTotal.lunch)}
                      dinner={dailyReportData.guestRows.formatter(dailyReportData.guestRows.monthTotal.dinner)}
                    />
                  </TableRow>

                  {/* Chi tiêu bình quân */}
                  <TableRow className="bg-white hover:bg-white border-b border-[#C7DCEC]">
                    <TableCell className="border border-[#C7DCEC] font-bold text-[#10284A] px-4 py-3 whitespace-nowrap text-left text-lg sm:text-xl sticky left-0 z-10 bg-white">
                      <div className="flex items-center gap-3">
                        <Coins className="w-6 h-6 sm:w-7 sm:h-7 text-[#10284A] shrink-0" strokeWidth={1.8} />
                        <span>{dailyReportData.avgRows.label}</span>
                      </div>
                    </TableCell>
                    {dailyReportData.dates.map(dateStr => (
                      <TableCell key={dateStr} className="border border-[#C7DCEC] align-middle text-center text-[#1761D2] font-black text-[16px] sm:text-[17px] whitespace-nowrap py-3 px-3">
                        {dailyReportData.avgRows.formatter(dailyReportData.avgRows.values[dateStr]?.total || 0)}
                      </TableCell>
                    ))}
                    <TableCell className="border border-[#C7DCEC] align-middle bg-[#E8F5E9] text-center text-[#168653] font-black text-[16px] sm:text-[17px] whitespace-nowrap py-3 px-3">
                      {dailyReportData.avgRows.formatter(dailyReportData.avgRows.monthTotal.total)}
                    </TableCell>
                  </TableRow>

                  {/* Doanh thu đồ ăn */}
                  <TableRow className="bg-[#F1F7FC] hover:bg-[#F1F7FC] border-b border-[#C7DCEC]">
                    <TableCell className="border border-[#C7DCEC] font-bold text-[#10284A] px-4 py-3 whitespace-nowrap text-left text-lg sm:text-xl sticky left-0 z-10 bg-[#F1F7FC]">
                      <div className="flex items-center gap-3">
                        <UtensilsCrossed className="w-6 h-6 sm:w-7 sm:h-7 text-[#10284A] shrink-0" strokeWidth={1.8} />
                        <span>{dailyReportData.foodRows.label}</span>
                      </div>
                    </TableCell>
                    {dailyReportData.dates.map(dateStr => (
                      <SplitRevenueCell
                        key={dateStr}
                        size="day"
                        theme={{ border: "#C7DCEC", borderClass: "border-[#C7DCEC]", cellBg: "", totalBg: "bg-blue-100/30", totalText: "text-[#10284A]", labelText: "text-slate-600", valueText: "text-[#10284A]" }}
                        total={formatCurrencyNoUnit(dailyReportData.foodRows.values[dateStr]?.total) || "0"}
                        lunch={formatCurrencyNoUnit(dailyReportData.foodRows.values[dateStr]?.lunch) || "0"}
                        dinner={formatCurrencyNoUnit(dailyReportData.foodRows.values[dateStr]?.dinner) || "0"}
                      />
                    ))}
                    <SplitRevenueCell
                      size="month"
                      theme={{ border: "#C7DCEC", borderClass: "border-[#C7DCEC]", cellBg: "bg-[#E8F5E9]", totalBg: "bg-green-200/30", totalText: "text-[#10284A]", labelText: "text-slate-600", valueText: "text-[#168653]" }}
                      total={formatCurrencyNoUnit(dailyReportData.foodRows.monthTotal.total) || "0"}
                      lunch={formatCurrencyNoUnit(dailyReportData.foodRows.monthTotal.lunch) || "0"}
                      dinner={formatCurrencyNoUnit(dailyReportData.foodRows.monthTotal.dinner) || "0"}
                    />
                  </TableRow>

                  {/* Doanh thu nước uống */}
                  <TableRow className="bg-white hover:bg-white border-b border-[#C7DCEC]">
                    <TableCell className="border border-[#C7DCEC] font-bold text-[#10284A] px-4 py-3 whitespace-nowrap text-left text-lg sm:text-xl sticky left-0 z-10 bg-white">
                      <div className="flex items-center gap-3">
                        <CupSoda className="w-6 h-6 sm:w-7 sm:h-7 text-[#10284A] shrink-0" strokeWidth={1.8} />
                        <span>{dailyReportData.drinkRows.label}</span>
                      </div>
                    </TableCell>
                    {dailyReportData.dates.map(dateStr => (
                      <SplitRevenueCell
                        key={dateStr}
                        size="day"
                        theme={{ border: "#C7DCEC", borderClass: "border-[#C7DCEC]", cellBg: "", totalBg: "bg-blue-100/30", totalText: "text-[#10284A]", labelText: "text-slate-600", valueText: "text-[#10284A]" }}
                        total={formatCurrencyNoUnit(dailyReportData.drinkRows.values[dateStr]?.total) || "0"}
                        lunch={formatCurrencyNoUnit(dailyReportData.drinkRows.values[dateStr]?.lunch) || "0"}
                        dinner={formatCurrencyNoUnit(dailyReportData.drinkRows.values[dateStr]?.dinner) || "0"}
                      />
                    ))}
                    <SplitRevenueCell
                      size="month"
                      theme={{ border: "#C7DCEC", borderClass: "border-[#C7DCEC]", cellBg: "bg-[#E8F5E9]", totalBg: "bg-green-200/30", totalText: "text-[#10284A]", labelText: "text-slate-600", valueText: "text-[#168653]" }}
                      total={formatCurrencyNoUnit(dailyReportData.drinkRows.monthTotal.total) || "0"}
                      lunch={formatCurrencyNoUnit(dailyReportData.drinkRows.monthTotal.lunch) || "0"}
                      dinner={formatCurrencyNoUnit(dailyReportData.drinkRows.monthTotal.dinner) || "0"}
                    />
                  </TableRow>

                  {/* Doanh thu khác */}
                  <TableRow className="bg-[#F1F7FC] hover:bg-[#F1F7FC] border-b border-[#C7DCEC]">
                    <TableCell className="border border-[#C7DCEC] font-bold text-[#10284A] px-4 py-3 whitespace-nowrap text-left text-lg sm:text-xl sticky left-0 z-10 bg-[#F1F7FC]">
                      <div className="flex items-center gap-3">
                        <CircleEllipsis className="w-6 h-6 sm:w-7 sm:h-7 text-[#10284A] shrink-0" strokeWidth={1.8} />
                        <span>{dailyReportData.otherRows.label}</span>
                      </div>
                    </TableCell>
                    {dailyReportData.dates.map(dateStr => (
                      <SplitRevenueCell
                        key={dateStr}
                        size="day"
                        theme={{ border: "#C7DCEC", borderClass: "border-[#C7DCEC]", cellBg: "", totalBg: "bg-blue-100/30", totalText: "text-[#10284A]", labelText: "text-slate-600", valueText: "text-[#10284A]" }}
                        total={formatCurrencyNoUnit(dailyReportData.otherRows.values[dateStr]?.total) || "0"}
                        lunch={formatCurrencyNoUnit(dailyReportData.otherRows.values[dateStr]?.lunch) || "0"}
                        dinner={formatCurrencyNoUnit(dailyReportData.otherRows.values[dateStr]?.dinner) || "0"}
                      />
                    ))}
                    <SplitRevenueCell
                      size="month"
                      theme={{ border: "#C7DCEC", borderClass: "border-[#C7DCEC]", cellBg: "bg-[#E8F5E9]", totalBg: "bg-green-200/30", totalText: "text-[#10284A]", labelText: "text-slate-600", valueText: "text-[#168653]" }}
                      total={formatCurrencyNoUnit(dailyReportData.otherRows.monthTotal.total) || "0"}
                      lunch={formatCurrencyNoUnit(dailyReportData.otherRows.monthTotal.lunch) || "0"}
                      dinner={formatCurrencyNoUnit(dailyReportData.otherRows.monthTotal.dinner) || "0"}
                    />
                  </TableRow>
                </TableBody>

                <TableFooter>
                  {/* Tổng doanh thu trước thuế */}
                  <TableRow className="bg-[#204878] hover:bg-[#204878]">
                    <TableCell className="border border-[#8FB4D5] text-left font-black text-white px-4 py-3 whitespace-nowrap text-lg sm:text-xl sticky left-0 z-20 bg-[#204878]">
                      <div className="flex items-center gap-3">
                        <Calculator className="w-6 h-6 sm:w-7 sm:h-7 text-white shrink-0" strokeWidth={1.8} />
                        <span>Tổng doanh thu trước thuế</span>
                      </div>
                    </TableCell>
                    {dailyReportData.dates.map(dateStr => (
                      <SplitRevenueCell
                        key={dateStr}
                        size="day"
                        theme={{ border: "#8FB4D5", borderClass: "border-[#8FB4D5]", cellBg: "", totalBg: "bg-[#2a598a]", totalText: "text-[#FFC35A]", labelText: "text-[#FFC35A]/80", valueText: "text-[#FFC35A]" }}
                        total={formatCurrencyNoUnit(dailyReportData.footerTotals[dateStr]?.preTax) || "0"}
                        lunch={formatCurrencyNoUnit(dailyReportData.footerTotals[dateStr]?.lunchPreTax) || "0"}
                        dinner={formatCurrencyNoUnit(dailyReportData.footerTotals[dateStr]?.dinnerPreTax) || "0"}
                      />
                    ))}
                    <SplitRevenueCell
                      size="month"
                      theme={{ border: "#8FB4D5", borderClass: "border-[#8FB4D5]", cellBg: "bg-[#1a3a63]", totalBg: "bg-[#183b66]", totalText: "text-[#FFD580]", labelText: "text-[#FFC35A]/80", valueText: "text-[#FFC35A]" }}
                      total={formatCurrencyNoUnit(dailyReportData.monthPreTax) || "0"}
                      lunch={formatCurrencyNoUnit(dailyReportData.monthLunchPreTax) || "0"}
                      dinner={formatCurrencyNoUnit(dailyReportData.monthDinnerPreTax) || "0"}
                    />
                  </TableRow>

                  {/* Tổng doanh thu bao gồm thuế */}
                  <TableRow className="bg-[#17365D] hover:bg-[#17365D]">
                    <TableCell className="border border-[#8FB4D5] text-left font-black text-white px-4 py-3 whitespace-nowrap text-lg sm:text-xl sticky left-0 z-20 bg-[#17365D]">
                      <div className="flex items-center gap-3">
                        <ReceiptText className="w-6 h-6 sm:w-7 sm:h-7 text-white shrink-0" strokeWidth={1.8} />
                        <span>Tổng doanh thu bao gồm thuế</span>
                      </div>
                    </TableCell>
                    {dailyReportData.dates.map(dateStr => (
                      <SplitRevenueCell
                        key={dateStr}
                        size="day"
                        theme={{ border: "#8FB4D5", borderClass: "border-[#8FB4D5]", cellBg: "", totalBg: "bg-[#22507f]", totalText: "text-[#68F0B0]", labelText: "text-[#68F0B0]/80", valueText: "text-[#68F0B0]" }}
                        total={formatCurrencyNoUnit(dailyReportData.footerTotals[dateStr]?.gross) || "0"}
                        lunch={formatCurrencyNoUnit(dailyReportData.footerTotals[dateStr]?.lunchGross) || "0"}
                        dinner={formatCurrencyNoUnit(dailyReportData.footerTotals[dateStr]?.dinnerGross) || "0"}
                      />
                    ))}
                    <SplitRevenueCell
                      size="month"
                      theme={{ border: "#8FB4D5", borderClass: "border-[#8FB4D5]", cellBg: "bg-[#132c4e]", totalBg: "bg-[#102745]", totalText: "text-[#A0FFC8]", labelText: "text-[#68F0B0]/80", valueText: "text-[#68F0B0]" }}
                      total={formatCurrencyNoUnit(dailyReportData.monthGross) || "0"}
                      lunch={formatCurrencyNoUnit(dailyReportData.monthLunchGross) || "0"}
                      dinner={formatCurrencyNoUnit(dailyReportData.monthDinnerGross) || "0"}
                    />
                  </TableRow>
                </TableFooter>
              </Table>
            </div>

            {SHOW_DAILY_EXPENSES && (
              <>
                <div className="space-y-2 pt-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base sm:text-lg font-bold text-slate-800">Định phí ngày</h2>
                    {savingExpense && (
                      <span className="text-xs text-slate-500 flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> Đang lưu...
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {renderExpenseCard("rent", "Mặt bằng")}
                    {renderExpenseCard("electricity", "Điện")}
                    {renderExpenseCard("water", "Nước")}
                    {renderExpenseCard("internet", "Internet")}
                    {renderExpenseCard("telephone", "Điện thoại")}
                    {renderExpenseCard("garbage", "Rác")}
                    {renderExpenseCard("employeeSalary", "Lương nhân viên")}

                    <Card className="border-amber-200 bg-amber-50/50 shadow-sm w-auto inline-flex h-fit self-start">
                      <CardContent className="px-3 py-1 flex items-center justify-between gap-3 min-w-[200px]">
                        <span className="text-sm sm:text-base font-medium text-amber-700 whitespace-nowrap">
                          Khác
                        </span>
                        <div className="flex items-center gap-1">
                          <span className="text-base sm:text-lg font-bold text-amber-700 whitespace-nowrap tabular-nums">
                            {formatCurrency(monthlyExpenses.otherExpense) || "0 ₫"}
                          </span>
                          <Input
                            type="text"
                            placeholder="+"
                            value={otherExpenseInput}
                            onChange={(e) => setOtherExpenseInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleOtherExpenseAdd();
                              }
                            }}
                            className="w-16 sm:w-20 h-5 sm:h-6 text-[10px] sm:text-[12px] text-right border-amber-300 focus-visible:ring-amber-500 p-0.5 tabular-nums"
                          />
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={handleOtherExpenseAdd}
                            disabled={savingExpense}
                            className="h-5 w-5 sm:h-6 sm:w-6 text-amber-600 hover:bg-amber-100 p-0 flex-shrink-0"
                            title="Cộng dồn vào chi phí Khác"
                          >
                            {savingExpense ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Card className="border-emerald-200 bg-emerald-50/50 shadow-sm w-auto inline-flex h-fit self-start">
                    <CardContent className="px-2 py-0 flex items-center justify-between gap-3">
                      <span className="text-sm sm:text-base font-medium text-emerald-700 whitespace-nowrap">
                        Tổng định phí ngày
                      </span>
                      <span className="text-base sm:text-lg font-bold text-emerald-700 whitespace-nowrap tabular-nums">
                        {formatCurrency(totalExpense) || "0 ₫"}
                      </span>
                    </CardContent>
                  </Card>

                  <Card className="border-emerald-300 bg-emerald-50/50 shadow-sm w-auto inline-flex h-fit self-start">
                    <CardContent className="px-2 py-0 flex items-center justify-between gap-3">
                      <span className="text-sm sm:text-base font-medium text-emerald-700 whitespace-nowrap">
                        Tổng định phí tháng ({reportDays} ngày)
                      </span>
                      <span className="text-base sm:text-lg font-bold text-emerald-700 whitespace-nowrap tabular-nums">
                        {formatCurrency(totalExpenseActual) || "0 ₫"}
                      </span>
                    </CardContent>
                  </Card>

                  <Card className="border-emerald-200 bg-emerald-50/50 shadow-sm w-auto inline-flex h-fit self-start">
                    <CardContent className="px-2 py-0 flex items-center justify-between gap-3">
                      <span className="text-sm sm:text-base font-medium text-emerald-700 whitespace-nowrap">
                        Tổng DT trước thuế ({reportDays} ngày)
                      </span>
                      <span className="text-base sm:text-lg font-bold text-emerald-700 whitespace-nowrap tabular-nums">
                        {formatCurrency(totals.preTax) || "0 ₫"}
                      </span>
                    </CardContent>
                  </Card>
                </div>
              </>
            )}

            <div className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
              <strong>Lưu ý:</strong> "DT trước thuế" là doanh thu gốc (chưa VAT). Cột "tháng" là tổng toàn bộ các ngày đã nhập trong tháng. Mỗi ô dữ liệu hiển thị: <strong>Tổng (bên trái)</strong> và <em>Trưa (trên), Tối (dưới) (bên phải)</em>.
            </div>
          </>
        )}
      </div>
  );
}
