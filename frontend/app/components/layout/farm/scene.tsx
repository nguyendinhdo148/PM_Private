import { useEffect, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { headX, shapeOf } from "./cow-art";

type Sky = "dawn" | "day" | "dusk" | "night";

const SKIES: Record<Sky, { top: string; low: string; far: string; hill: string; grass: string; front: string; tint: number }> = {
  dawn: { top: "#f3b9a0", low: "#fdecc8", far: "#b9c79a", hill: "#9dbb78", grass: "#86ad5d", front: "#6f9a49", tint: 0 },
  day: { top: "#8fcbe0", low: "#eaf6ec", far: "#b3d199", hill: "#98c377", grass: "#82b45a", front: "#6aa046", tint: 0 },
  dusk: { top: "#6d5a94", low: "#fbb37c", far: "#93936f", hill: "#7d9059", grass: "#698448", front: "#577339", tint: 0.12 },
  night: { top: "#16233f", low: "#41598a", far: "#35506a", hill: "#31555a", grass: "#2f5a4a", front: "#26493c", tint: 0.3 },
};

const skyAt = (hour: number): Sky => (hour < 5 || hour >= 19 ? "night" : hour < 7 ? "dawn" : hour < 17 ? "day" : "dusk");

export const useSky = () => {
  const [sky, setSky] = useState(() => skyAt(new Date().getHours()));
  useEffect(() => {
    const timer = setInterval(() => setSky(skyAt(new Date().getHours())), 60_000);
    return () => clearInterval(timer);
  }, []);
  return sky;
};

const cloud = (y: number, scale: number, delay: number, opacity: number) => (
  <g key={y} className="farm-cloud" style={{ animationDelay: `${delay}s` }}>
    <path transform={`translate(0 ${y}) scale(${scale})`} d="M20 40 C-6 40 -4 12 20 14 C26 -10 64 -12 72 10 C98 2 112 40 84 40Z" fill="#fff" opacity={opacity} />
  </g>
);

const sunflower = (x: number, y: number, h: number) => (
  <g key={x} transform={`translate(${x} ${y})`}>
    <g className="farm-sway" style={{ animationDelay: `${-x / 40}s` }}>
      <path d={`M0 0 V-${h}`} stroke="#4f7d35" strokeWidth="5" strokeLinecap="round" />
      <path d={`M0 -${h * 0.4} q16 -14 24 -2 q-12 10 -24 2Z M0 -${h * 0.6} q-16 -14 -24 -2 q12 10 24 2Z`} fill="#5f9440" />
      <g transform={`translate(0 -${h})`}>
        {Array.from({ length: 12 }, (_, i) => <ellipse key={i} cy="-16" rx="5" ry="10" fill="#f6c03b" transform={`rotate(${i * 30})`} />)}
        <circle r="10.5" fill="#6d4423" />
      </g>
    </g>
  </g>
);

/** Đồ trang trí. Cũng dùng làm hình trong tiệm (view = khung nhìn khi đứng riêng). */
export const DECOR: Record<string, { view: string; art: ReactNode }> = {
  rainbow: {
    view: "180 60 660 380",
    art: (
      <g fill="none" strokeWidth="13" opacity=".62">
        {["#e8665a", "#f0a04b", "#f3d35f", "#7fbf6a", "#5aa7cf", "#9a7cc4"].map((c, i) => (
          <path key={c} d={`M${210 + i * 13} 400 A${300 - i * 13} ${300 - i * 13} 0 0 1 ${810 - i * 13} 400`} stroke={c} />
        ))}
      </g>
    ),
  },
  tree: {
    view: "790 190 190 250",
    art: (
      <g transform="translate(884 432)">
        <path d="M-15 0 C-8 -40 -10 -70 -14 -100 H14 C10 -70 8 -40 17 0Z" fill="#86603f" />
        <g fill="#5d9a47"><circle cy="-158" r="58" /><circle cx="-48" cy="-124" r="42" /><circle cx="48" cy="-124" r="42" /></g>
        <g fill="#79b45b"><circle cx="-14" cy="-176" r="32" /><circle cx="-54" cy="-136" r="20" /><circle cx="38" cy="-142" r="22" /></g>
        <g fill="#d8412f">{[[-58, -112], [-22, -136], [16, -108], [54, -120], [6, -178], [38, -158]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="8" />)}</g>
      </g>
    ),
  },
  scarecrow: {
    view: "670 210 160 190",
    art: (
      <g transform="translate(748 386)">
        <path d="M0 0 V-120 M-56 -92 H56" stroke="#86603f" strokeWidth="8" strokeLinecap="round" />
        <path d="M-46 -104 H46 L44 -80 H24 L28 -34 H-28 L-24 -80 H-44Z" fill="#c4573f" />
        <path d="M-12 -104 V-34 M12 -104 V-34 M-40 -92 H40 M-26 -62 H26" stroke="#e7a48b" strokeWidth="3" opacity=".8" />
        <path d="M-50 -100 l-14 -6 M-50 -92 l-16 0 M-50 -86 l-13 7 M50 -100 l14 -6 M50 -92 l16 0 M50 -86 l13 7" stroke="#e4bd5c" strokeWidth="4" strokeLinecap="round" />
        <circle cy="-124" r="21" fill="#eed3a0" />
        <path d="M-9 -128 l5 5 m0 -5 l-5 5 M4 -128 l5 5 m0 -5 l-5 5 M-8 -114 Q0 -108 8 -114" stroke="#6b4a2b" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M-36 -138 Q0 -128 36 -138 L18 -144 L12 -168 H-12 L-18 -144Z" fill="#b98f4a" />
      </g>
    ),
  },
  sunflowers: { view: "288 320 120 130", art: <>{sunflower(318, 436, 78)}{sunflower(352, 444, 98)}{sunflower(384, 438, 68)}</> },
  lantern: {
    view: "212 238 110 122",
    art: (
      <g transform="translate(266 258)">
        <path d="M-30 -14 H0 V0" stroke="#5c3c28" strokeWidth="5" fill="none" />
        <g className="farm-sway">
          <circle cy="36" r="58" fill="#ffcf6b" opacity=".22" />
          <ellipse cy="36" rx="27" ry="30" fill="#dd4a38" />
          <path d="M0 6 V66 M-14 10 Q-22 36 -14 62 M14 10 Q22 36 14 62" stroke="#f7b659" strokeWidth="2.4" fill="none" />
          <rect x="-11" y="2" width="22" height="7" rx="3" fill="#efb548" /><rect x="-11" y="63" width="22" height="7" rx="3" fill="#efb548" />
          <path d="M0 70 V92 M-5 70 V86 M5 70 V86" stroke="#efb548" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      </g>
    ),
  },
  pond: {
    view: "60 510 250 130",
    art: (
      <g transform="translate(186 590)">
        <ellipse rx="118" ry="32" fill="#c9b583" /><ellipse cy="-1" rx="108" ry="27" fill="#5fa9bd" /><ellipse cx="-26" cy="-9" rx="62" ry="10" fill="#93cbd6" opacity=".7" />
        <g transform="translate(-20 -20) scale(.6)"><g className="farm-duck">
          <path d="M-30 -10 C-26 8 22 8 26 -14 C14 -10 8 -18 -4 -18 C-16 -18 -20 -12 -30 -10Z" fill="#fff" /><circle cx="-17" cy="-25" r="12" fill="#fff" />
          <path d="M-28 -26 l-13 4 l13 4Z" fill="#f0952f" /><circle cx="-21" cy="-28" r="2" fill="#2a1f21" /><path d="M-4 -10 Q8 -2 18 -12" stroke="#d9d2c4" strokeWidth="3" fill="none" />
        </g></g>
        <g stroke="#5f8f3e" strokeWidth="4" strokeLinecap="round"><path d="M92 8 V-34 M102 8 V-24 M82 10 V-22" /></g><rect x="89" y="-46" width="6" height="17" rx="3" fill="#7b4f2d" />
      </g>
    ),
  },
};

const Barn = () => (
  <g>
    <path d="M42 432 V268 L150 192 L258 268 V432Z" fill="#b34a3a" />
    <path d="M42 432 V268 L150 192 V432Z" fill="#a03f31" />
    <path d="M66 276 V432 M94 258 V432 M122 238 V432 M178 238 V432 M206 258 V432 M234 276 V432" stroke="#7f2f25" strokeWidth="2" opacity=".5" />
    <path d="M26 276 L150 188 L274 276" fill="none" stroke="#6b4632" strokeWidth="15" strokeLinejoin="round" strokeLinecap="round" />
    <path d="M26 271 L150 183 L274 271" fill="none" stroke="#98694a" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
    <rect x="74" y="322" width="152" height="110" fill="#3c241b" />
    <path d="M74 432 V322 H226 V432" fill="none" stroke="#f6ead4" strokeWidth="7" strokeLinejoin="round" />
    <circle cx="150" cy="262" r="21" fill="#f3cf72" stroke="#f6ead4" strokeWidth="6" /><path d="M150 241 V283 M129 262 H171" stroke="#f6ead4" strokeWidth="4" />
    <path d="M78 432 q6 -22 26 -16 q14 -14 32 -4 q18 -12 36 0 q16 -10 28 2 q16 -2 22 18Z" fill="#c99a3e" />
  </g>
);

const Fence = () => (
  <g stroke="#fbf3e3" strokeLinecap="round">
    <path d="M288 396 H1800 M288 418 H1800" strokeWidth="7" />
    {Array.from({ length: 26 }, (_, i) => <path key={i} d={`M${300 + i * 58} 436 V382`} strokeWidth="11" />)}
  </g>
);

/** Máng cỏ và nước: vơi đầy theo chỉ số */
export const Trough = ({ food, water }: { food: number; water: number }) => (
  <g transform="translate(712 0)">
    <ellipse cx="72" cy="6" rx="100" ry="9" fill="#23361c" opacity=".2" />
    {food > 4 && (
      <g transform={`translate(0 ${-34 + (1 - food / 100) * 24})`} stroke="#8db44f" strokeWidth="5" strokeLinecap="round">
        <path d="M-12 6 Q30 -34 70 6Z" fill="#a6c962" stroke="none" />
        <path d="M-2 4 l-8 -16 M10 -4 l-4 -18 M24 -8 l3 -20 M36 -8 l9 -16 M48 -3 l12 -14 M58 4 l14 -9" />
      </g>
    )}
    <path d="M-20 -32 H74 L66 4 H-12Z" fill="#a5754d" /><path d="M-20 -32 H74 L72 -21 H-18Z" fill="#c2946a" />
    <path d="M84 -32 H164 L157 4 H91Z" fill="#8c979e" /><path d="M84 -32 H164 L162 -22 H86Z" fill="#b5c0c6" />
    <path d={`M88 ${-24 + (1 - water / 100) * 16} H${160 - (1 - water / 100) * 3} L157 -2 H91Z`} fill="#63b2d0" opacity={water > 4 ? 0.9 : 0} />
  </g>
);

const HEART = "M0 6 C-16 -6 -10 -20 0 -11 C10 -20 16 -6 0 6Z";

/** Hiệu ứng quanh con bò lúc được chăm. Gốc toạ độ ở giữa bốn chân bò. */
export const Particles = ({ kind, level }: { kind: string; level: number }) => {
  const { size, head, bow } = shapeOf(level);
  const milk = kind === "milk" || kind === "steal";
  const falling = milk || kind === "food" || kind === "water";
  if (!falling && !["clean", "joy", "pet", "kiss"].includes(kind)) return null;
  return (
    <g pointerEvents="none">
      {Array.from({ length: 12 }, (_, i) => {
        if (falling) {
          const x = milk ? (-52 + (i % 2) * 18) * size : (headX(level) + 34) * size + ((i * 17) % 46) - 23;
          const drop = milk ? -36 * size : (-168 + bow + 46 * head) * size;
          const style = { animationDelay: `${0.7 + i * 0.22}s`, "--drop": `${drop}px` } as CSSProperties;
          return (
            <g key={i} transform={`translate(${x} ${milk ? -8 : 2 + (i % 3) * 5})`}>
              {kind === "food" ? (
                <path className="farm-fx-fall" style={style} d="M-8 2 L8 -3" stroke={i % 2 ? "#9cc455" : "#7fb548"} strokeWidth="4.5" strokeLinecap="round" />
              ) : (
                <path className="farm-fx-fall" style={style} d="M0 -7 C5 0 5 6 0 6 C-5 6 -5 0 0 -7Z" fill={milk ? "#fffdf6" : "#5fb3d4"} stroke={milk ? "#d9cdb6" : "none"} />
              )}
            </g>
          );
        }
        return (
          <g key={i} transform={`translate(${(-120 + i * 24) * size} ${(-70 - (i % 4) * 38) * size})`}>
            <g className="farm-fx" style={{ animationDelay: `${(i % 6) * 0.22}s` }}>
              {kind === "clean" ? (
                <><circle r={9 + (i % 4) * 4} fill="#dff3fb" fillOpacity=".65" stroke="#fff" strokeWidth="2" /><circle cx="-3" cy="-4" r="3" fill="#fff" /></>
              ) : (
                <path d={HEART} fill={i % 2 ? "#ee6f82" : "#f7a0a8"} transform={`scale(${1 + (i % 3) * 0.35})`} />
              )}
            </g>
          </g>
        );
      })}
    </g>
  );
};

/** Cỏ rớt dưới đất sau khi bò ăn, nằm đó một lúc rồi mới hết */
export const Crumbs = ({ level }: { level: number }) => (
  <g transform={`translate(${(headX(level) + 34) * shapeOf(level).size} 6)`} pointerEvents="none">
    <g className="farm-crumbs" stroke="#a9d062" strokeWidth="4" strokeLinecap="round">
      <path d="M-30 4 l13 -4 M-12 10 l12 3 M2 1 l14 2 M18 11 l12 -5 M32 3 l10 4 M-20 -3 l9 3" /><path d="M-6 5 l11 -4 M12 6 l9 4 M26 14 l11 1" stroke="#d3e89b" />
    </g>
  </g>
);

const MUCK = [[-150, 20], [90, 52], [-40, 70], [220, 12], [-190, 66]];

/** Bãi phân: càng dơ càng nhiều, tắm rửa xong thì sạch */
export const Muck = ({ clean }: { clean: number }) => (
  <g pointerEvents="none">
    {MUCK.slice(0, clean < 15 ? 5 : clean < 30 ? 4 : clean < 45 ? 3 : clean < 60 ? 2 : clean < 72 ? 1 : 0).map(([x, y]) => (
      <g key={x} transform={`translate(${x} ${y})`}>
        <ellipse cy="3" rx="23" ry="6" fill="#23361c" opacity=".2" />
        <path d="M-21 2 C-23 -8 -13 -9 -12 -10 C-14 -18 -3 -18 -2 -24 C5 -22 10 -16 8 -11 C18 -11 22 -5 20 2 Q0 8 -21 2Z" fill="#76502f" /><path d="M-12 -3 Q0 1 12 -4 M-5 -12 Q0 -10 5 -12" stroke="#593a20" strokeWidth="2" fill="none" strokeLinecap="round" />
        <circle cx="-8" cy="-32" r="2.4" className="cow-fly" fill="#2f2a26" />
      </g>
    ))}
  </g>
);

/** Bong bóng lời thoại; mũi nhọn chỉ xuống gốc toạ độ */
export const Bubble = ({ text }: { text: string }) => {
  const lines = text.split(" ").reduce<string[]>((rows, word) => {
    const row = rows[rows.length - 1];
    if (row && row.length + word.length < 23) rows[rows.length - 1] = `${row} ${word}`;
    else rows.push(word);
    return rows;
  }, []);
  const width = Math.max(...lines.map((line) => line.length)) * 8.6 + 30;
  const height = lines.length * 20 + 18;
  return (
    <g className="farm-bubble" pointerEvents="none">
      <path d="M-9 -15 L-3 0 L10 -15Z" fill="#fffdf7" />
      <rect x={-width / 2} y={-14 - height} width={width} height={height} rx="17" fill="#fffdf7" />
      <text textAnchor="middle" fontSize="16" fontWeight="600" fill="#2a241c">
        {lines.map((line, i) => <tspan key={i} x="0" y={-height + 10 + i * 20}>{line}</tspan>)}
      </text>
    </g>
  );
};

const Windmill = () => (
  <g transform="translate(1440 408)">
    <path d="M-34 0 L-20 -150 H20 L34 0Z" fill="#f4ead6" /><path d="M4 0 L3 -150 H20 L34 0Z" fill="#ddcfb5" />
    <path d="M-28 -148 Q0 -196 28 -148Z" fill="#b34a3a" /><path d="M-11 0 V-34 Q0 -46 11 -34 V0Z" fill="#6b4632" /><circle cy="-88" r="8" fill="#7ba8b6" />
    <g transform="translate(0 -150)">
      <g className="farm-spin">
        {[0, 90, 180, 270].map((a) => (
          <g key={a} transform={`rotate(${a})`}><path d="M0 0 V-104" stroke="#7a5638" strokeWidth="5" /><path d="M3 -22 H26 V-100 H3Z" fill="#fffaf0" stroke="#b89a70" strokeWidth="2" /><path d="M3 -48 H26 M3 -74 H26" stroke="#b89a70" strokeWidth="2" /></g>
        ))}
      </g>
      <circle r="8" fill="#5b3d28" />
    </g>
  </g>
);

/** Trời, đồi, đất, chuồng: phần nằm sau mọi thứ đi lại được */
export const Backdrop = ({ sky, using, skyRef, hillRef }: { sky: Sky; using: string[]; skyRef: RefObject<SVGGElement | null>; hillRef: RefObject<SVGGElement | null> }) => {
  const tone = SKIES[sky];
  const night = sky === "night";
  const sunY = sky === "day" ? 92 : 240;
  return (
    <>
      <defs>
        <linearGradient id="farm-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={tone.top} /><stop offset="1" stopColor={tone.low} /></linearGradient>
        <radialGradient id="farm-sun"><stop offset="0" stopColor="#fff6cf" /><stop offset="1" stopColor="#fff6cf" stopOpacity="0" /></radialGradient>
      </defs>
      <g ref={skyRef}>
        <rect x="-400" y="-1400" width="1800" height="1401" fill={tone.top} />
        <rect x="-400" width="1800" height="430" fill="url(#farm-sky)" />
        {night ? (
          <g>
            {[[-60, 40], [90, 60], [190, 130], [300, 40], [420, 96], [520, 34], [610, 130], [690, 60], [900, 44], [950, 150], [360, 170], [1060, 80], [240, -60], [560, -90], [880, -50]].map(([x, y], i) => (
              <circle key={x} cx={x} cy={y} r={1.6 + (i % 3)} fill="#fff" className="farm-star" style={{ animationDelay: `${i * -0.6}s` }} />
            ))}
            <circle cx="800" cy="96" r="60" fill="url(#farm-sun)" opacity=".5" /><path d="M812 62 A36 36 0 1 0 832 118 A30 30 0 0 1 812 62Z" fill="#fdf2cc" />
          </g>
        ) : (
          <g><circle cx="800" cy={sunY} r="112" fill="url(#farm-sun)" /><circle cx="800" cy={sunY} r="36" fill={sky === "day" ? "#ffe08a" : "#ffc37a"} /></g>
        )}
        {cloud(50, 1.15, -20, night ? 0.12 : 0.85)}{cloud(118, 0.8, -58, night ? 0.1 : 0.7)}{cloud(22, 0.62, -80, night ? 0.1 : 0.6)}
      </g>
      <g ref={hillRef}>
        <path d="M-200 350 C150 270 280 330 420 312 C580 270 720 336 1000 282 C1240 250 1400 330 1960 290 V480 H-200Z" fill={tone.far} />
      </g>
      {using.includes("rainbow") && DECOR.rainbow.art}
      <path d="M-200 392 C180 340 360 380 520 362 C700 340 860 380 1000 356 C1240 330 1460 384 1960 350 V560 H-200Z" fill={tone.hill} />
      <Windmill />
      {using.includes("scarecrow") && DECOR.scarecrow.art}
      <path d="M-200 424 C240 404 700 412 1000 420 C1300 410 1600 416 1960 420 V1000 H-200Z" fill={tone.grass} />
      {using.includes("tree") && DECOR.tree.art}
      <Fence />
      <Barn />
      {using.includes("lantern") && DECOR.lantern.art}
      {using.includes("sunflowers") && DECOR.sunflowers.art}
      <path d="M-200 664 C240 642 420 680 640 664 C800 654 900 672 1000 660 C1300 644 1500 680 1960 660 V1000 H-200Z" fill={tone.front} />
      <g stroke={tone.front} strokeWidth="4" strokeLinecap="round">
        {[60, 330, 418, 560, 706, 866, 930, 1010, 1690].map((x, i) => <path key={x} d={`M${x} ${480 + ((i * 67) % 170)} l-6 -13 m6 13 v-17 m0 17 l7 -12`} />)}
      </g>
      {/* Lối đi ra đồng */}
      <path d="M900 600 C980 580 1040 596 1110 586 L1112 620 C1040 628 980 616 896 634Z" fill="#d9bf8c" opacity=".55" />
      <g transform="translate(1040 500)">
        <path d="M0 0 V-72" stroke="#7a5638" strokeWidth="8" strokeLinecap="round" /><path d="M-44 -84 H40 L58 -64 L40 -44 H-44Z" fill="#b98a58" stroke="#7a5638" strokeWidth="3" strokeLinejoin="round" />
        <text x="2" y="-58" textAnchor="middle" fontSize="17" fontWeight="700" fill="#fffaf0">Đồng cỏ</text>
      </g>
    </>
  );
};

/** Lớp phủ tối lúc chiều và đêm */
export const Shade = ({ sky }: { sky: Sky }) =>
  SKIES[sky].tint > 0 ? <rect x="-400" y="-1400" width="2600" height="2600" fill={sky === "night" ? "#14213d" : "#5a3560"} opacity={SKIES[sky].tint} pointerEvents="none" /> : null;

const BLADES = Array.from({ length: 17 }, (_, i) => ({ x: -56 + i * 7, y: (i * 7) % 18, lean: ((i * 5) % 11) - 5, tall: 0.75 + ((i * 3) % 7) / 14 }));

/** Luống cỏ. growth 0 → 1; chín thì cao, trổ bông vàng và lấp lánh. */
export const Plot = ({ growth }: { growth: number }) => {
  const ripe = growth >= 1;
  const tall = 8 + growth * 44;
  return (
    <>
      <path d="M-70 4 Q-72 -20 -50 -20 H50 Q72 -20 70 4 Q70 22 48 22 H-48 Q-70 22 -70 4Z" fill="#8c6442" /><path d="M-58 -8 H58 M-62 4 H62 M-56 15 H56" stroke="#744f32" strokeWidth="3" strokeLinecap="round" />
      <g className={growth > 0.4 ? "farm-sway" : undefined}>
        {BLADES.map(({ x, y, lean, tall: factor }, i) => {
          const h = tall * factor;
          return (
            <g key={i}>
              <path d={`M${x - 3} ${y - 6} Q${x + lean * 0.4} ${y - 6 - h * 0.6} ${x + lean} ${y - 6 - h} Q${x + lean * 0.5 + 3} ${y - 6 - h * 0.5} ${x + 4} ${y - 6}Z`} fill={i % 2 ? "#7fb548" : "#98c95a"} />
              {ripe && i % 2 === 0 && <ellipse cx={x + lean} cy={y - 8 - h} rx="3.4" ry="8" fill="#e8c75a" transform={`rotate(${lean * 3} ${x + lean} ${y - 8 - h})`} />}
            </g>
          );
        })}
      </g>
      {ripe && <g fill="#fff8d8">{[[-44, -62], [8, -74], [48, -56]].map(([x, y], i) => <path key={x} className="farm-star" style={{ animationDelay: `${i * -1}s` }} d={`M${x} ${y - 7} l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2Z`} />)}</g>}
    </>
  );
};
