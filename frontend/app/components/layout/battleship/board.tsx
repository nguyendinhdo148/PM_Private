import { useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/utils";
import { canPlace, cellName, cellsOf, rotateShip, SIZE, type Ship, type Shot } from "./rules";

const CELL = 40;
const SEA = SIZE * CELL;
const GUTTER = 18; // chỗ ghi A–H, 1–8

/** Tàu nhìn từ trên xuống, vẽ nằm ngang, mũi bên phải. */
export const ShipArt = ({ len, wreck = false }: { len: number; wreck?: boolean }) => {
  const w = len * CELL;
  const hull = wreck ? "#3b3331" : "#e9dfcb";
  const deck = wreck ? "#5a4a45" : "#cdb88f";
  const line = wreck ? "#211b1a" : "#8c6f3c";
  const metal = wreck ? "#2a2322" : "#77633f";
  return (
    <g>
      <path d={`M9 8 H${w - 24} Q${w - 10} 11 ${w - 4} 20 Q${w - 10} 29 ${w - 24} 32 H9 Q3 20 9 8Z`} fill={hull} stroke={line} strokeWidth="1.2" />
      <path d={`M13 12.5 H${w - 26} Q${w - 17} 15 ${w - 12} 20 Q${w - 17} 25 ${w - 26} 27.5 H13 Q9.5 20 13 12.5Z`} fill={deck} />
      {/* Đài chỉ huy */}
      <rect x={w / 2 - 12} y="13.5" width="18" height="13" rx="3" fill={hull} stroke={line} strokeWidth="1" />
      <circle cx={w / 2 - 3} cy="20" r="3" fill={metal} />
      {/* Pháo mũi và pháo đuôi */}
      <g fill={metal} stroke={metal} strokeLinecap="round">
        <path d={`M${w - 27} 18.4 h11 M${w - 27} 21.6 h11`} strokeWidth="1.6" />
        <circle cx={w - 28} cy="20" r="4.4" stroke="none" />
        {len > 2 && (
          <>
            <path d="M22 18.4 h-9 M22 21.6 h-9" strokeWidth="1.6" />
            <circle cx="23" cy="20" r="4.4" stroke="none" />
          </>
        )}
        {len > 3 && <circle cx={w / 2 + 17} cy="20" r="3.2" stroke="none" />}
      </g>
    </g>
  );
};

const place = ({ x, y, vertical }: Ship) =>
  vertical ? `translate(${(x + 1) * CELL} ${y * CELL}) rotate(90)` : `translate(${x * CELL} ${y * CELL})`;

const Splash = () => (
  <g className="fleet-splash" fill="none" stroke="#e9f6f7">
    <circle r="4" fill="#e9f6f7" stroke="none" opacity=".85" />
    <circle r="9" strokeWidth="1.4" opacity=".5" />
  </g>
);

const Fire = ({ fire }: { fire: string }) => (
  <g>
    <circle r="17" fill={`url(#${fire})`} className="fleet-glow" />
    <path d="M0 -11 C3 -6 8 -4 7 3 C6.5 8 3 10 0 10 C-4 10 -7 7 -6.5 2 C-6 -1 -4 -2 -3.5 -5 C-2 -4 -1 -6 0 -11Z" fill="#ff8a2b" />
    <path d="M.4 -3 C2 0 4 1 3.6 4.4 C3.3 7 1.7 8.2 0 8.2 C-2 8.2 -3.6 6.6 -3.3 4 C-3 2 -1 1 .4 -3Z" fill="#ffe08a" />
  </g>
);

interface BoardProps {
  ships: { ship: Ship; state?: "wreck" | "ghost" }[];
  shots: Shot[];
  /** Có thì bấm được để bắn */
  onFire?: (cell: number) => void;
  /** Có thì kéo, xoay được tàu */
  onArrange?: (ships: Ship[]) => void;
  active?: boolean;
  label: string;
}

export const Board = ({ ships, shots, onFire, onArrange, active = false, label }: BoardProps) => {
  const id = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ index: number; dx: number; dy: number; moved: boolean } | null>(null);
  const [aim, setAim] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  const shot = new Set(shots.map((s) => s.cell));
  const last = shots[shots.length - 1]?.cell;
  const target = onFire && aim !== null && !shot.has(aim) ? aim : null;

  const cellAt = (event: ReactPointerEvent) => {
    const box = svgRef.current!.getBoundingClientRect();
    const unit = (SEA + GUTTER) / box.width;
    return {
      x: Math.floor(((event.clientX - box.left) * unit - GUTTER) / CELL),
      y: Math.floor(((event.clientY - box.top) * unit - GUTTER) / CELL),
    };
  };

  const fleet = ships.map((s) => s.ship);
  const others = (index: number) => fleet.filter((_, i) => i !== index);

  const startDrag = (event: ReactPointerEvent<SVGGElement>, index: number) => {
    if (!onArrange || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = cellAt(event);
    drag.current = { index, dx: x - fleet[index].x, dy: y - fleet[index].y, moved: false };
    setDragging(index);
  };
  const moveDrag = (event: ReactPointerEvent) => {
    const current = drag.current;
    if (!current || !onArrange) return;
    const { x, y } = cellAt(event);
    const ship = fleet[current.index];
    const next = { ...ship, x: x - current.dx, y: y - current.dy };
    if (next.x === ship.x && next.y === ship.y) return;
    current.moved = true;
    if (canPlace(next, others(current.index))) onArrange(fleet.map((s, i) => (i === current.index ? next : s)));
  };
  const endDrag = (event: ReactPointerEvent) => {
    const current = drag.current;
    drag.current = null;
    setDragging(null);
    if (!current || !onArrange || current.moved || event.type !== "pointerup") return;
    onArrange(fleet.map((s, i) => (i === current.index ? rotateShip(s, others(i)) : s)));
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${SEA + GUTTER} ${SEA + GUTTER}`}
      className="block w-full select-none overflow-visible"
      role="group"
      aria-label={label}
      onPointerLeave={() => setAim(null)}
    >
      <defs>
        <radialGradient id={`${id}sea`} cx=".3" cy=".2" r="1.05">
          <stop offset="0" stopColor="#4f9dab" />
          <stop offset=".5" stopColor="#25697d" />
          <stop offset="1" stopColor="#123d52" />
        </radialGradient>
        <radialGradient id={`${id}fire`}>
          <stop offset="0" stopColor="#ffb347" stopOpacity=".95" />
          <stop offset=".5" stopColor="#e2572b" stopOpacity=".55" />
          <stop offset="1" stopColor="#a02c4c" stopOpacity="0" />
        </radialGradient>
        <pattern id={`${id}wave`} width="80" height="26" patternUnits="userSpaceOnUse">
          <path d="M0 13 q10 -6 20 0 t20 0 t20 0 t20 0" fill="none" stroke="#fff" strokeOpacity=".07" strokeWidth="1.5" />
        </pattern>
        <clipPath id={`${id}clip`}><rect width={SEA} height={SEA} rx="12" /></clipPath>
        <filter id={`${id}shade`} x="-20%" y="-20%" width="140%" height="160%">
          <feDropShadow dx="1.5" dy="3" stdDeviation="2" floodColor="#06202c" floodOpacity=".55" />
        </filter>
      </defs>

      <g fill="var(--soft-muted)" fontSize="10" fontWeight="600" textAnchor="middle">
        {Array.from({ length: SIZE }, (_, i) => (
          <g key={i}>
            <text x={GUTTER + (i + 0.5) * CELL} y="11">{String.fromCharCode(65 + i)}</text>
            <text x="8" y={GUTTER + (i + 0.5) * CELL + 3.5}>{i + 1}</text>
          </g>
        ))}
      </g>

      <g transform={`translate(${GUTTER} ${GUTTER})`}>
        <g clipPath={`url(#${id}clip)`}>
          <rect width={SEA} height={SEA} fill={`url(#${id}sea)`} />
          <rect x="-80" width={SEA + 80} height={SEA} fill={`url(#${id}wave)`} className="fleet-wave" />
          <path
            d={Array.from({ length: SIZE - 1 }, (_, i) => `M${(i + 1) * CELL} 0V${SEA}M0 ${(i + 1) * CELL}H${SEA}`).join("")}
            stroke="#fff"
            strokeOpacity=".13"
          />
          {target !== null && (
            <g fill="#fff" opacity=".09" pointerEvents="none">
              <rect x={(target % SIZE) * CELL} width={CELL} height={SEA} />
              <rect y={Math.floor(target / SIZE) * CELL} width={SEA} height={CELL} />
            </g>
          )}
        </g>
        <rect
          width={SEA}
          height={SEA}
          rx="12"
          fill="none"
          stroke={active ? "#d9b25f" : "#0d3142"}
          strokeOpacity={active ? 1 : 0.5}
          strokeWidth={active ? 3 : 1.5}
        />

        {ships.map(({ ship, state }, index) => (
          <g
            key={state ? `${state}${cellsOf(ship)[0]}` : index}
            transform={place(ship)}
            filter={`url(#${id}shade)`}
            opacity={state === "ghost" ? 0.55 : 1}
            className={cn(onArrange && "touch-none", onArrange && (dragging === index ? "cursor-grabbing" : "cursor-grab"), state === "wreck" && "fleet-sink")}
            onPointerDown={(event) => startDrag(event, index)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <rect width={ship.len * CELL} height={CELL} fill="transparent" />
            <ShipArt len={ship.len} wreck={state === "wreck"} />
          </g>
        ))}

        {shots.map(({ cell, hit }) => (
          <g key={cell} transform={`translate(${((cell % SIZE) + 0.5) * CELL} ${(Math.floor(cell / SIZE) + 0.5) * CELL})`} pointerEvents="none">
            {cell === last && <circle r="16" fill="none" stroke={hit ? "#ffd27a" : "#fff"} strokeWidth="2" className="fleet-ring" />}
            <g className={cell === last ? "fleet-land" : undefined}>{hit ? <Fire fire={`${id}fire`} /> : <Splash />}</g>
          </g>
        ))}

        {target !== null && (
          <g
            transform={`translate(${((target % SIZE) + 0.5) * CELL} ${(Math.floor(target / SIZE) + 0.5) * CELL})`}
            fill="none"
            stroke="#ffd98a"
            strokeWidth="2"
            strokeLinecap="round"
            pointerEvents="none"
          >
            <circle r="11" />
            <path d="M0 -17V-7M0 7V17M-17 0H-7M7 0H17" />
            <circle r="1.6" fill="#ffd98a" stroke="none" />
          </g>
        )}

        {onFire &&
          Array.from({ length: SIZE * SIZE }, (_, cell) =>
            shot.has(cell) ? null : (
              <rect
                key={cell}
                x={(cell % SIZE) * CELL}
                y={Math.floor(cell / SIZE) * CELL}
                width={CELL}
                height={CELL}
                fill="transparent"
                className="cursor-crosshair outline-none"
                role="button"
                tabIndex={0}
                aria-label={`Bắn ô ${cellName(cell)}`}
                onPointerEnter={() => setAim(cell)}
                onFocus={() => setAim(cell)}
                onClick={() => onFire(cell)}
                onKeyDown={(event) => (event.key === "Enter" || event.key === " ") && onFire(cell)}
              />
            ),
          )}
      </g>
    </svg>
  );
};

/** Hàng tàu nhỏ: chiếc nào chìm thì tối lại. */
export const FleetStatus = ({ lengths, sunk }: { lengths: number[]; sunk: number[][] }) => {
  const left = sunk.map((ship) => ship.length);
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
      {lengths.map((len, i) => {
        const at = left.indexOf(len);
        const down = at >= 0;
        if (down) left.splice(at, 1);
        return (
          <svg key={i} viewBox={`0 0 ${len * CELL} ${CELL}`} className={cn("h-5 transition-opacity", down && "opacity-45")} role="img" aria-label={`Tàu ${len} ô${down ? ", đã chìm" : ""}`}>
            <ShipArt len={len} wreck={down} />
            {down && <path d={`M4 20H${len * CELL - 4}`} stroke="#a02c4c" strokeWidth="4" strokeLinecap="round" />}
          </svg>
        );
      })}
    </div>
  );
};

