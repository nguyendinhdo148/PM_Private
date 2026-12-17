import { cn } from "@/lib/utils";
import { ArrowRight, type LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router";

// Các khối số liệu theo Dashboard của FUGU: số lăn, mặt đồng hồ tròn, dòng số liệu, khung nội dung.

/** Chữ số lăn vào chỗ như đồng hồ đếm; lăn lại mỗi khi giá trị đổi. */
export const RollNumber = ({ value, delay = 80, className }: { value: string; delay?: number; className?: string }) => {
  let digitIndex = 0;
  return (
    <span className={className}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" key={value}>
        {Array.from(value, (char, i) => {
          if (!/\d/.test(char)) return <span key={i}>{char}</span>;
          const steps = Number(char) || 10;
          const stagger = Math.min(digitIndex++, 7) * 16;
          return (
            <span key={i} className="soft-roll-digit">
              <span
                className="soft-roll-reel"
                style={
                  {
                    "--roll-steps": steps,
                    "--roll-delay": `${delay + stagger}ms`,
                    "--roll-duration": `${560 - stagger}ms`,
                  } as CSSProperties
                }
              >
                {char}
                <span className="soft-roll-trail">
                  {Array.from({ length: steps }, (_, d) => (
                    <span key={d}>{d}</span>
                  ))}
                </span>
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
};

/** Mặt đồng hồ tròn cho con số chính. */
export const Dial = ({ label, value, foot }: { label: string; value: string; foot: ReactNode }) => (
  <div className="flex flex-col items-center gap-4">
    <div className="soft-raised flex size-56 items-center justify-center rounded-full">
      <div className="soft-inset flex size-44 items-center justify-center rounded-full">
        <div className="soft-raised-sm flex size-36 flex-col items-center justify-center rounded-full text-center">
          <span className="text-xs font-semibold text-slate-500">{label}</span>
          <RollNumber
            value={value}
            className="mt-1.5 whitespace-nowrap text-2xl font-bold leading-none tracking-tight text-slate-900"
          />
        </div>
      </div>
    </div>
    <div className="text-center text-sm">{foot}</div>
  </div>
);

interface StatRowProps {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: ReactNode;
  to?: string;
}

export const StatRow = ({ icon: Icon, label, value, hint, to }: StatRowProps) => {
  const className = "soft-raised-sm group flex items-center gap-4 rounded-2xl px-4 py-3.5 text-left";
  const content = (
    <>
      <span className="soft-inset flex size-10 shrink-0 items-center justify-center rounded-full text-blue-600">
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-slate-900">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
      </span>
      <RollNumber
        value={value}
        delay={140}
        className="whitespace-nowrap text-xl font-bold leading-none tracking-tight text-slate-900 sm:text-2xl"
      />
      {to && <ArrowRight className="size-4 shrink-0 text-slate-500 transition-transform group-hover:translate-x-1" />}
    </>
  );
  return to ? (
    <Link to={to} className={cn(className, "soft-press")}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
};

interface SoftPanelProps {
  title: string;
  sub?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

export const SoftPanel = ({ title, sub, action, className, children }: SoftPanelProps) => (
  <section className={cn("soft-raised flex min-w-0 flex-col rounded-[20px] p-5", className)}>
    <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
      </div>
      {action}
    </header>
    {children}
  </section>
);
