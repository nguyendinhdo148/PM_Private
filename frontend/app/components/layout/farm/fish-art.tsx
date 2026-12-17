// Cá trong ao. Đầu quay sang phải, gốc toạ độ ở giữa thân.
export type FishKind = "gold" | "carp" | "koi";

// Giá và thời gian phải khớp với backend/src/libs/cow-rules.js
export const FISH: Record<FishKind, { label: string; price: number; sell: number; time: string; body: string; fin: string; spot: string }> = {
  gold: { label: "Cá vàng", price: 10, sell: 18, time: "20 phút", body: "#f59a2e", fin: "#f8bd5a", spot: "#fbd28a" },
  carp: { label: "Cá chép", price: 20, sell: 38, time: "1 giờ", body: "#8d8a5a", fin: "#b56b3c", spot: "#b9b57f" },
  koi: { label: "Cá koi", price: 45, sell: 95, time: "3 giờ", body: "#fff6ec", fin: "#f7d9c9", spot: "#e2492f" },
};
export const FISH_MAX = 8;

export const Fish = ({ kind }: { kind: FishKind }) => {
  const { body, fin, spot } = FISH[kind];
  return (
    <g>
      <g className="fish-tail"><path d="M-15 0 C-24 -4 -30 -13 -34 -11 C-31 -4 -31 4 -34 11 C-30 13 -24 4 -15 0Z" fill={fin} /></g>
      <path d="M-6 -7 C-2 -16 8 -14 10 -6Z M-2 7 C0 13 6 13 8 6Z" fill={fin} />
      <path d="M-19 0 C-10 -12 14 -12 22 0 C14 11 -10 11 -19 0Z" fill={body} />
      <path d="M-9 -6 C-3 -10 4 -8 3 -3 C0 1 -9 0 -9 -6Z M7 -7 C12 -7 14 -4 12 -2 C9 -1 6 -4 7 -7Z" fill={spot} />
      <circle cx="15" cy="-2" r="2" fill="#241c1e" />
    </g>
  );
};

const DEPTHS = [-9, 7, -1, 13, -14, 3, 10, -6];

/** Cả đàn bơi trong ao; growth 0 → 1 thì to dần */
export const Shoal = ({ fish }: { fish: { kind: FishKind; growth: number }[] }) => (
  <g pointerEvents="none">
    {fish.map(({ kind, growth }, i) => (
      <g key={i} transform={`translate(0 ${DEPTHS[i % DEPTHS.length]})`}>
        <g className="fish-swim" style={{ animationDuration: `${8 + ((i * 3) % 7)}s`, animationDelay: `${i * -2.3}s` }}>
          <g transform={`scale(${0.42 + growth * 0.5})`}><Fish kind={kind} /></g>
        </g>
      </g>
    ))}
  </g>
);
