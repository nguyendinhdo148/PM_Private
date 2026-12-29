import { cn } from "@/lib/utils";
import { useId, useState, type ReactNode } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

// Biểu đồ dùng chung theo phong cách nổi mềm: cột viên thuốc trong rãnh lõm,
// vòng tròn lõm quanh mặt nổi, đường cong đổ bóng màu.

/** Màu theo thứ tự cố định, đã kiểm tra dễ phân biệt trên nền kem */
export const CHART_COLORS = [
  "#b07f1f", "#1f74a3", "#a02c4c", "#3f9a5a", "#7d55b5", "#0a9488",
  "#cc6a24", "#c25a98", "#6f6353", "#d9b463", "#7fb0c9", "#8fc19d",
];
export const chartColor = (index: number) => CHART_COLORS[index % CHART_COLORS.length];

const AXIS = { fill: "#6a5f50", fontSize: 11, fontWeight: 500 };
const GRID = "#d8cfbf";
const SURFACE = "#f5f1e9";
const BAR_TOP = 26; // chừa chỗ cho nhãn của cột đang chọn

/** 1.450.000.000 → "1,45 tỷ" */
export const compactMoney = (amount: number) => {
  const abs = Math.abs(amount);
  const show = (value: number, digits: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: digits });
  if (abs >= 1e9) return `${show(amount / 1e9, 2)} tỷ`;
  if (abs >= 1e6) return `${show(amount / 1e6, abs < 1e7 ? 1 : 0)} triệu`;
  return show(amount, 0);
};
const axisMoney = (amount: number) => compactMoney(amount).replace(" triệu", " tr");
const plain = (value: number) => value.toLocaleString("vi-VN");

interface TipRow {
  name?: string;
  value?: number;
  color?: string;
}
interface TipProps {
  active?: boolean;
  label?: string;
  payload?: TipRow[];
  format: (value: number) => string;
}

const SoftTooltip = ({ active, label, payload, format }: TipProps) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="soft-raised min-w-32 rounded-2xl px-3.5 py-2.5 text-xs">
      {label && <p className="mb-1 font-semibold text-slate-500">{label}</p>}
      {payload.map((row) => (
        <p key={row.name} className="flex items-center gap-2 py-0.5">
          <span className="size-2 rounded-full" style={{ background: row.color }} />
          <span className="text-slate-600">{row.name}</span>
          <b className="ml-auto pl-3 text-sm tabular-nums text-slate-900">{format(Number(row.value) || 0)}</b>
        </p>
      ))}
    </div>
  );
};

export interface ChartDatum {
  name: string;
  value: number;
}

interface SoftBarChartProps<T extends ChartDatum> {
  data: T[];
  seriesName?: string;
  format?: (value: number) => string;
  /** Cột đang chọn: tô đậm, các cột còn lại nhạt đi */
  selected?: (item: T) => boolean;
  onSelect?: (item: T) => void;
  className?: string;
}

export const SoftBarChart = <T extends ChartDatum>({
  data, seriesName = "Doanh thu", format = compactMoney, selected, onSelect, className,
}: SoftBarChartProps<T>) => {
  const id = useId().replace(/:/g, "");
  const strong = (item: T) => !selected || selected(item);

  return (
    <div className={cn("h-[280px] w-full", className)}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: BAR_TOP, right: 8, left: 0, bottom: 4 }}
          onClick={(state) => {
            const item = state?.activeTooltipIndex !== undefined ? data[state.activeTooltipIndex] : undefined;
            if (item) onSelect?.(item);
          }}
          className={cn(onSelect && "[&_.recharts-surface]:cursor-pointer")}
        >
          <defs>
            <linearGradient id={`${id}on`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#cfa04a" />
              <stop offset="1" stopColor="#8a6729" />
            </linearGradient>
            <linearGradient id={`${id}off`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#dfc79a" />
              <stop offset="1" stopColor="#c3a468" />
            </linearGradient>
            <linearGradient id={`${id}track`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#d3c9b9" />
              <stop offset="0.35" stopColor="#e1dacd" />
              <stop offset="1" stopColor="#ebe5da" />
            </linearGradient>
            <filter id={`${id}shade`} x="-40%" y="-10%" width="180%" height="125%">
              <feDropShadow dx="1" dy="3" stdDeviation="3" floodColor="#745522" floodOpacity="0.35" />
            </filter>
          </defs>
          <XAxis dataKey="name" axisLine={false} tickLine={false} tick={AXIS} tickMargin={10} />
          <YAxis
            width={56} axisLine={false} tickLine={false} tick={AXIS} tickCount={5} allowDecimals={false}
            tickFormatter={axisMoney}
          />
          <Tooltip cursor={false} content={<SoftTooltip format={format} />} />
          <Bar
            dataKey="value" name={seriesName} fill="#b07f1f" maxBarSize={36} radius={18}
            background={{ fill: `url(#${id}track)`, radius: 18 }}
            animationDuration={700} animationEasing="ease-out"
          >
            {data.map((item) => (
              <Cell
                key={item.name}
                fill={`url(#${id}${strong(item) ? "on" : "off"})`}
                filter={strong(item) ? `url(#${id}shade)` : undefined}
              />
            ))}
            {selected && (
              <LabelList
                dataKey="value"
                content={({ x, width, index }: any) =>
                  data[index] && selected(data[index]) ? (
                    <text x={Number(x) + Number(width) / 2} y={BAR_TOP - 10} textAnchor="middle" fontSize={12} fontWeight={700} fill="#2a241c">
                      {axisMoney(data[index].value)}
                    </text>
                  ) : null
                }
              />
            )}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

interface SoftDonutProps {
  data: (ChartDatum & { color: string })[];
  label: string;
  format?: (value: number) => string;
  /** Phần đang rê chuột. Bỏ trống thì biểu đồ tự nhớ. */
  active?: number;
  onActiveChange?: (index: number | undefined) => void;
  className?: string;
}

export const SoftDonut = ({ data, label, format = compactMoney, active, onActiveChange, className }: SoftDonutProps) => {
  const [own, setOwn] = useState<number | undefined>();
  const index = onActiveChange ? active : own;
  const setIndex = onActiveChange ?? setOwn;
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const current = index !== undefined ? data[index] : undefined;
  const shown = data.filter((item) => item.value > 0).length;

  return (
    <div className={cn("soft-inset relative mx-auto size-[232px] rounded-full", className)}>
      <PieChart width={230} height={230} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
        <Pie
          data={data} dataKey="value" nameKey="name" cx="50%" cy="50%"
          innerRadius={80} outerRadius={104} cornerRadius={shown > 1 ? 7 : 0} paddingAngle={shown > 1 ? 2.5 : 0}
          startAngle={90} endAngle={-270} stroke="none" animationDuration={700} animationEasing="ease-out"
          onMouseEnter={(_, i) => setIndex(i)} onMouseLeave={() => setIndex(undefined)}
        >
          {data.map((item, i) => (
            <Cell
              key={item.name} fill={item.color} opacity={index === undefined || index === i ? 1 : 0.35}
              style={{ outline: "none", transition: "opacity .25s" }}
            />
          ))}
        </Pie>
      </PieChart>
      <div className="soft-raised-sm pointer-events-none absolute inset-[45px] flex flex-col items-center justify-center rounded-full px-3 text-center">
        <span className="flex max-w-full items-center gap-1.5 text-xs font-semibold text-slate-500">
          {current && <span className="size-2 shrink-0 rounded-full" style={{ background: current.color }} />}
          <span className="truncate">{current?.name ?? label}</span>
        </span>
        <b className="mt-1 whitespace-nowrap text-lg font-bold leading-tight tracking-tight tabular-nums text-slate-900">
          {format(current?.value ?? total)}
        </b>
        {current && total > 0 && (
          <span className="mt-0.5 text-xs tabular-nums text-slate-500">
            {((current.value / total) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%
          </span>
        )}
      </div>
    </div>
  );
};

interface SoftAreaChartProps {
  data: Record<string, any>[];
  series: { key: string; name: string; color: string }[];
  format?: (value: number) => string;
  axisFormat?: (value: number) => string;
  className?: string;
}

export const SoftAreaChart = ({ data, series, format = plain, axisFormat = plain, className }: SoftAreaChartProps) => {
  const id = useId().replace(/:/g, "");
  return (
    <div className={cn("flex h-[280px] w-full flex-col", className)}>
      {series.length > 1 && (
        <div className="mb-2 flex flex-wrap justify-end gap-2">
          {series.map((item) => (
            <span key={item.key} className="soft-raised-sm inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-slate-700">
              <span className="size-2 rounded-full" style={{ background: item.color }} />
              {item.name}
            </span>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 12, right: 14, left: 0, bottom: 4 }}>
            <defs>
              {series.map((item, i) => (
                <linearGradient key={item.key} id={`${id}a${i}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={item.color} stopOpacity={0.32} />
                  <stop offset="1" stopColor={item.color} stopOpacity={0} />
                </linearGradient>
              ))}
              <filter id={`${id}glow`} x="-10%" y="-30%" width="120%" height="170%">
                <feDropShadow dx="0" dy="5" stdDeviation="4" floodColor="#5b4628" floodOpacity="0.28" />
              </filter>
            </defs>
            <CartesianGrid vertical={false} stroke={GRID} strokeOpacity={0.6} />
            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={AXIS} tickMargin={10} padding={{ left: 8, right: 8 }} />
            <YAxis width={56} axisLine={false} tickLine={false} tick={AXIS} tickCount={5} tickFormatter={axisFormat} />
            <Tooltip cursor={{ stroke: "#c6bba8", strokeWidth: 1.5 }} content={<SoftTooltip format={format} />} />
            {series.map((item, i) => (
              <Area
                key={item.key} type="monotone" dataKey={item.key} name={item.name}
                stroke={item.color} strokeWidth={2.5} strokeLinecap="round" fill={`url(#${id}a${i})`}
                dot={data.length === 1 ? { r: 5, fill: item.color, stroke: SURFACE, strokeWidth: 2 } : false}
                activeDot={{ r: 6, fill: item.color, stroke: SURFACE, strokeWidth: 3 }}
                filter={data.length > 1 ? `url(#${id}glow)` : undefined} animationDuration={800} animationEasing="ease-out"
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

/** Thanh tỉ lệ: viên màu nằm trong rãnh lõm */
export const SoftMeter = ({ percent, color, className }: { percent: number; color: string; className?: string }) => (
  <div className={cn("soft-inset h-3.5 overflow-hidden rounded-full p-[2px]", className)}>
    <div
      className="h-full rounded-full transition-[width] duration-700 ease-out"
      style={{
        width: percent > 0 ? `max(0.5rem, ${Math.min(100, percent)}%)` : 0,
        background: `linear-gradient(to bottom, color-mix(in srgb, ${color} 78%, white), ${color})`,
      }}
    />
  </div>
);

/** Khung rỗng khi chưa có số liệu */
export const ChartEmpty = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn("flex h-[232px] items-center justify-center text-sm text-slate-500", className)}>{children}</div>
);
