// Kiểu dữ liệu, hằng số và hàm tiện ích thuần (không phụ thuộc state) cho Daily Report.

// Tạm ẩn phần "Định phí ngày" và các thẻ tổng bên dưới. Đổi thành true để hiện lại.
export const SHOW_DAILY_EXPENSES: boolean = false;

export interface SessionRevenue {
  cash: number;
  transfer: number;
  card: number;
  debt: number;
  founderPoints: number;
  foodRevenue: number;
  drinkRevenue: number;
  otherRevenue: number;
  guestCount: number;
  billCount: number;
  note?: string;
}

export const EMPTY_SESSION: SessionRevenue = {
  cash: 0,
  transfer: 0,
  card: 0,
  debt: 0,
  founderPoints: 0,
  foodRevenue: 0,
  drinkRevenue: 0,
  otherRevenue: 0,
  guestCount: 0,
  billCount: 0,
  note: "",
};

export interface DailyRevenue {
  _id?: string;
  reportId: string;
  date: string;
  dayOfWeek: string;

  lunch: SessionRevenue;
  dinner: SessionRevenue;

  cash: number;
  transfer: number;
  card: number;
  debt: number;
  founderPoints: number;
  foodRevenue: number;
  drinkRevenue: number;
  otherRevenue: number;
  preTaxRevenue: number;
  totalGross: number;
  guestCount: number;
  billCount: number;
  note?: string;
}

export interface MonthlyExpense {
  _id?: string;
  monthKey?: string;
  title?: string;
  rent: number;
  electricity: number;
  water: number;
  internet: number;
  telephone: number;
  garbage: number;
  employeeSalary: number;
  otherExpense: number;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data: T;
  message?: string;
  skippedDates?: string[];
}

export const VAT_MULTIPLIER = 1.05;

export const sumSessionToTotals = (row: DailyRevenue): DailyRevenue => {
  const l = row.lunch || EMPTY_SESSION;
  const d = row.dinner || EMPTY_SESSION;
  const s = (a: any, b: any) => (Number(a) || 0) + (Number(b) || 0);

  return {
    ...row,
    cash: s(l.cash, d.cash),
    transfer: s(l.transfer, d.transfer),
    card: s(l.card, d.card),
    debt: s(l.debt, d.debt),
    founderPoints: s(l.founderPoints, d.founderPoints),
    foodRevenue: s(l.foodRevenue, d.foodRevenue),
    drinkRevenue: s(l.drinkRevenue, d.drinkRevenue),
    otherRevenue: s(l.otherRevenue, d.otherRevenue),
    guestCount: s(l.guestCount, d.guestCount),
    billCount: s(l.billCount, d.billCount),
    note: [l.note, d.note].filter(Boolean).join(" | "),
  };
};

export const toLocalDateString = (date: Date): string => {
  if (!date || isNaN(date.getTime())) return "";
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

export const convertUTCToLocalDate = (utcDateStr: string): string => {
  if (!utcDateStr) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(utcDateStr)) return utcDateStr;
  try {
    const d = new Date(utcDateStr);
    if (isNaN(d.getTime())) return utcDateStr;
    return toLocalDateString(d);
  } catch {
    return utcDateStr;
  }
};

export const convertExcelDateToLocalString = (dateObj: any): string => {
  if (!dateObj) return "";
  if (dateObj instanceof Date && !isNaN(dateObj.getTime())) {
    const yyyy = dateObj.getUTCFullYear();
    const mm = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dateObj.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  if (typeof dateObj === 'string') {
    const match = dateObj.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (match) {
      const [, day, month, year] = match;
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateObj)) return dateObj;
    const d = new Date(dateObj);
    if (!isNaN(d.getTime())) return toLocalDateString(d);
  }
  return String(dateObj);
};

export const normalizeRow = (item: any): DailyRevenue => {
  const base: DailyRevenue = {
    ...item,
    date: convertUTCToLocalDate(item.date),
    lunch: item.lunch ?? { ...EMPTY_SESSION },
    dinner: item.dinner ?? {
      cash: Number(item.cash) || 0,
      transfer: Number(item.transfer) || 0,
      card: Number(item.card) || 0,
      debt: Number(item.debt) || 0,
      founderPoints: Number(item.founderPoints) || 0,
      foodRevenue: Number(item.foodRevenue) || 0,
      drinkRevenue: Number(item.drinkRevenue) || 0,
      otherRevenue: Number(item.otherRevenue) || 0,
      guestCount: Number(item.guestCount) || 0,
      billCount: Number(item.billCount) || 0,
      note: item.note || "",
    },
  };
  return base;
};

export const formatCurrency = (amount: number) => {
  if (!amount || isNaN(amount) || amount === 0) return "";
  return Number(amount).toLocaleString('vi-VN') + " ₫";
};

export const formatCurrencyNoUnit = (amount: number) => {
  if (!amount || isNaN(amount) || amount === 0) return "";
  return Number(amount).toLocaleString('vi-VN');
};

export const formatAvgGuest = (amount: number) => {
  if (!amount || isNaN(amount) || amount === 0) return "";
  return Math.round(Number(amount)).toLocaleString('vi-VN') + " ₫";
};

export const formatDateDisplay = (dateString: string) => {
  if (!dateString) return "";
  const parts = dateString.split("-");
  if (parts.length !== 3) return dateString;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

export const parseNumberFromString = (value: string): number => {
  if (!value || value.trim() === "") return 0;
  const cleaned = String(value).replace(/[,.]/g, "").replace(/\s/g, "");
  const number = Number(cleaned);
  return isNaN(number) ? 0 : number;
};

export const calculateTotalGross = (row: DailyRevenue | any) => {
  return (Number(row.cash) || 0) + (Number(row.transfer) || 0) + (Number(row.card) || 0) + (Number(row.debt) || 0) + (Number(row.founderPoints) || 0);
};

export const calculatePreTaxRevenue = (row: DailyRevenue | any) => {
  const food = Number(row.foodRevenue) || 0;
  const drink = Number(row.drinkRevenue) || 0;
  const other = Number(row.otherRevenue) || 0;
  if (food === 0 && drink === 0 && other === 0) {
    return Number(row.preTaxRevenue) || 0;
  }
  return Math.round((food + drink + other) * VAT_MULTIPLIER);
};

export const hasNewColumns = (row: DailyRevenue | any): boolean => {
  return (
    Number(row.foodRevenue) > 0 ||
    Number(row.drinkRevenue) > 0 ||
    Number(row.otherRevenue) > 0
  );
};

export const recalcTotals = (row: DailyRevenue): DailyRevenue => {
  const summed = sumSessionToTotals(row);
  summed.totalGross = calculateTotalGross(summed);
  summed.preTaxRevenue = calculatePreTaxRevenue(summed);
  return summed;
};

export const sessionGross = (s?: SessionRevenue) => {
  if (!s) return 0;
  return (Number(s.cash) || 0) + (Number(s.transfer) || 0) + (Number(s.card) || 0) + (Number(s.debt) || 0) + (Number(s.founderPoints) || 0);
};
export const sessionPreTax = (s?: SessionRevenue) => {
  if (!s) return 0;
  return Math.round(((Number(s.foodRevenue) || 0) + (Number(s.drinkRevenue) || 0) + (Number(s.otherRevenue) || 0)) * VAT_MULTIPLIER);
};
export const sessionAvg = (s?: SessionRevenue) => {
  if (!s) return 0;
  const g = Number(s.guestCount) || 0;
  return g > 0 ? Math.round(sessionGross(s) / g) : 0;
};

export const getWeekInfo = (dateStr: string) => {
  const parts = dateStr.split('-');
  const year = parseInt(parts[0]);
  const month = parseInt(parts[1]);
  const day = parseInt(parts[2]);
  const firstDay = new Date(year, month - 1, 1).getDay() || 7;
  const weekNum = Math.ceil((day + firstDay - 1) / 7);
  return { year, month, day, weekNum };
};
