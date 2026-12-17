import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { CareKind, Coat } from "./use-farm";

// Con bò vẽ bằng SVG. Gốc toạ độ là điểm giữa bốn chân, chạm đất ở y = 0; đầu quay sang phải.

interface Paint {
  label: string;
  body: string;
  shade: string;
  spot: string;
  face: string;
  blaze: string;
  hair: string;
}

export const COATS: Record<Coat, Paint> = {
  milk: { label: "Bò sữa", body: "#fffaf1", shade: "#e2d6c4", spot: "#40363a", face: "#40363a", blaze: "#fffaf1", hair: "#2f272b" },
  gold: { label: "Bò vàng", body: "#e5a95f", shade: "#c98a42", spot: "#f2c98c", face: "#d99a4e", blaze: "#f7dcae", hair: "#b06f2b" },
  cocoa: { label: "Bò nâu", body: "#93624a", shade: "#744935", spot: "#b98a6d", face: "#845440", blaze: "#ecd8c6", hair: "#57331f" },
  berry: { label: "Bò dâu", body: "#fde6e6", shade: "#eec4c8", spot: "#ee9fae", face: "#ee9fae", blaze: "#fff6f4", hair: "#d97489" },
};

export interface ItemInfo {
  label: string;
  price: number;
  slot: "head" | "face" | "neck" | "decor";
}

// Giá phải khớp với backend/src/libs/cow-rules.js
export const ITEMS: Record<string, ItemInfo> = {
  bow: { label: "Nơ đỏ", price: 25, slot: "neck" },
  bell: { label: "Chuông vàng", price: 30, slot: "neck" },
  scarf: { label: "Khăn quàng", price: 40, slot: "neck" },
  nonla: { label: "Nón lá", price: 40, slot: "head" },
  flowers: { label: "Vòng hoa", price: 50, slot: "head" },
  shades: { label: "Kính râm", price: 60, slot: "face" },
  crown: { label: "Vương miện", price: 250, slot: "head" },
  sunflowers: { label: "Hướng dương", price: 40, slot: "decor" },
  lantern: { label: "Đèn lồng", price: 70, slot: "decor" },
  scarecrow: { label: "Bù nhìn", price: 80, slot: "decor" },
  pond: { label: "Ao cá", price: 100, slot: "decor" },
  tree: { label: "Cây táo", price: 120, slot: "decor" },
  rainbow: { label: "Cầu vồng", price: 180, slot: "decor" },
};

const flower = (x: number, y: number, color: string) => (
  <g key={`${x}${y}`} transform={`translate(${x} ${y})`}>
    {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cy="-6" rx="4.4" ry="6" fill={color} transform={`rotate(${a})`} />)}
    <circle r="3.6" fill="#f4c64e" />
  </g>
);

/** Đồ đội và đồ đeo: gốc toạ độ là tâm đầu (head, face) hoặc giữa cổ (neck) */
export const WEAR: Record<string, ReactNode> = {
  nonla: (
    <g transform="translate(0 -40)">
      <path d="M-62 4 L0 -50 L62 4 Q0 22 -62 4Z" fill="#ecd39b" stroke="#b58d4a" strokeWidth="2" strokeLinejoin="round" />
      <path d="M-44 -11 Q0 4 44 -11 M-28 -25 Q0 -15 28 -25 M-13 -38 Q0 -33 13 -38" fill="none" stroke="#c9a15c" strokeWidth="2" />
    </g>
  ),
  flowers: <g>{[[-36, -38, "#f08aa0"], [-19, -49, "#fff"], [0, -53, "#e8633f"], [19, -49, "#fff"], [36, -38, "#b28be0"]].map(([x, y, c]) => flower(+x, +y, String(c)))}</g>,
  crown: (
    <g transform="translate(0 -50)">
      <path d="M-30 8 L-35 -24 L-16 -8 L0 -32 L16 -8 L35 -24 L30 8 Q0 15 -30 8Z" fill="#f0c04a" stroke="#a87718" strokeWidth="2" strokeLinejoin="round" />
      <circle cy="-3" r="4.5" fill="#c7364f" /><circle cx="-17" cy="0" r="3" fill="#3c8fb5" /><circle cx="17" cy="0" r="3" fill="#3c8fb5" />
    </g>
  ),
  shades: (
    <g>
      <path d="M-38 -18 H-5 Q-4 6 -21 6 Q-37 6 -38 -18Z M5 -18 H38 Q37 6 21 6 Q4 6 5 -18Z" fill="#1f2226" />
      <path d="M-40 -18 H40" stroke="#1f2226" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M-32 -13 L-22 -13 L-30 0Z M11 -13 L21 -13 L13 0Z" fill="#fff" opacity=".28" />
    </g>
  ),
  bow: (
    <g>
      <path d="M0 0 L-25 -14 Q-30 0 -25 14Z M0 0 L25 -14 Q30 0 25 14Z" fill="#d2344c" stroke="#95203a" strokeWidth="2" strokeLinejoin="round" />
      <rect x="-7" y="-8" width="14" height="16" rx="5" fill="#b42742" />
    </g>
  ),
  bell: (
    <g>
      <path d="M-34 -14 Q0 8 34 -14" fill="none" stroke="#8c3b2a" strokeWidth="8" strokeLinecap="round" />
      <path d="M-14 22 Q-13 0 0 -3 Q13 0 14 22Z" fill="#f0c04a" stroke="#a87718" strokeWidth="2" strokeLinejoin="round" />
      <rect x="-17" y="20" width="34" height="5" rx="2.5" fill="#d9a431" /><circle cy="28" r="4.5" fill="#8f6512" />
    </g>
  ),
  scarf: (
    <g>
      <path d="M-38 -16 Q0 14 38 -16 L40 2 Q0 32 -40 2Z" fill="#2f7f86" />
      <path d="M8 10 L30 6 L34 54 L14 56Z" fill="#276d74" />
      <path d="M-26 -4 L-24 14 M-6 4 L-6 21 M16 1 L18 18 M13 32 L32 30 M14 43 L33 41" stroke="#f4e3bd" strokeWidth="3.5" />
    </g>
  ),
};

/** Vóc dáng lớn dần từ cấp 1 tới cấp 30. Nhân vật cũng dựa vào đây để đứng đúng chỗ. */
export const shapeOf = (level: number) => {
  const grown = (Math.min(30, Math.max(1, level)) - 1) / 29;
  return { grown, size: 0.52 + grown * 0.72, head: 1.28 - grown * 0.28, bow: 30 + grown * 50 };
};

/** Giữa mặt bò nằm cách giữa thân bao xa, chưa nhân cỡ */
export const headX = (level: number) => 108 + shapeOf(level).grown * 10;

type Eyes = "open" | "happy" | "closed" | "silly";

interface HeadProps {
  paint: Paint;
  level: number;
  eyes: Eyes;
  mood: "happy" | "sad" | "calm";
  dirt?: number;
  mouth?: string;
  using?: string[];
}

const wearOf = (using: string[], slot: ItemInfo["slot"]) =>
  using.filter((item) => ITEMS[item]?.slot === slot).map((item) => <g key={item}>{WEAR[item]}</g>);

/** Đầu bò nhìn thẳng, gốc ở giữa mặt */
const Head = ({ paint, level, eyes, mood, dirt = 0, mouth, using = [] }: HeadProps) => {
  const sad = mood === "sad";
  const happy = mood === "happy";
  const horn = level < 4 ? 0 : 6 + shapeOf(level).grown * 30; // bê chưa có sừng
  const legend = level >= 30;
  return (
    <g>
      {[-1, 1].map((side) => (
        <g key={side} transform={`scale(${side} 1) translate(37 -24)`}>
          <g className="cow-ear">
            <path d="M0 -8 C18 -24 44 -18 46 -4 C42 12 16 14 0 8Z" fill={paint.face} stroke={paint.shade} strokeWidth="2" transform={sad ? "rotate(24)" : undefined} />
            <path d="M8 -3 C18 -12 34 -11 37 -4 C32 4 18 6 8 4Z" fill="#f2b3aa" transform={sad ? "rotate(24)" : undefined} />
          </g>
        </g>
      ))}
      {horn > 0 && (
        <g fill={legend ? "#f5c542" : "#f3e6c8"} stroke={legend ? "#b07d16" : "#c2aa7c"} strokeWidth="2" strokeLinejoin="round">
          {[-1, 1].map((side) => (
            <path key={side} transform={`scale(${side} 1)`} d={`M30 -44 C${46 + horn * 0.5} -52 ${48 + horn * 0.5} ${-56 - horn * 0.8} ${38 + horn * 0.2} ${-58 - horn} C${36 + horn * 0.1} -58 28 -56 16 -52Z`} />
          ))}
        </g>
      )}
      <path d="M-42 -28 C-42 -60 42 -60 42 -28 C46 2 38 30 28 44 H-28 C-38 30 -46 2 -42 -28Z" fill={paint.face} stroke={paint.shade} strokeWidth="2" />
      <path d="M-9 -53 C-5 -22 -18 4 -27 30 H27 C18 4 5 -22 9 -53Z" fill={paint.blaze} />
      <path d="M-18 -50 C-14 -66 -4 -60 -2 -66 C4 -60 16 -66 18 -50 C12 -40 6 -46 2 -36 C-4 -46 -12 -40 -18 -50Z" fill={paint.hair} />
      {level >= 25 && <path d="M0 -36 l3.4 7 7.6 1 -5.6 5.2 1.5 7.6 -6.9 -3.8 -6.9 3.8 1.5 -7.6 -5.6 -5.2 7.6 -1Z" fill="#f5c542" stroke="#b07d16" strokeWidth="1.2" />}
      {dirt > 0 && <g fill="#7d5c37" opacity={dirt}><ellipse cx="-27" cy="14" rx="9" ry="6" /><circle cx="31" cy="-30" r="6" /><circle cx="22" cy="-38" r="3.5" /></g>}

      {/* Mắt */}
      {[-22, 22].map((x) => (
        <g key={x} transform={`translate(${x} -8)`}>
          {eyes === "happy" || eyes === "closed" ? (
            <path d={eyes === "happy" ? "M-9 2 Q0 -10 9 2" : "M-9 0 Q0 8 9 0"} fill="none" stroke={paint.face === "#40363a" ? "#fff6ea" : "#241c1e"} strokeWidth="4" strokeLinecap="round" />
          ) : (
            <g className="cow-blink">
              <ellipse rx="9.5" ry="11.5" fill="#fff" />
              <ellipse cx={eyes === "silly" ? -x / 5 : 0} cy="1" rx={eyes === "silly" ? 4.5 : 7.5} ry={eyes === "silly" ? 5.5 : 9.5} fill="#2a1f21" />
              {eyes === "open" && <><circle cx="2.6" cy="-3" r="3" fill="#fff" /><circle cx="-2.4" cy="4.4" r="1.5" fill="#fff" opacity=".8" /></>}
              {sad && <path d={x < 0 ? "M-12 -6 L11 -13 L11 -4 L-11 1Z" : "M12 -6 L-11 -13 L-11 -4 L11 1Z"} fill={paint.face} />}
            </g>
          )}
        </g>
      ))}
      {happy && <g fill="#f08a86" opacity=".5"><ellipse cx="-34" cy="11" rx="8" ry="5" /><ellipse cx="34" cy="11" rx="8" ry="5" /></g>}

      {/* Mõm */}
      <g className={mouth}>
        <path d="M-38 32 C-38 12 38 12 38 32 C38 56 20 62 0 62 C-20 62 -38 56 -38 32Z" fill="#f8cbbd" stroke="#e0a293" strokeWidth="2" />
        <ellipse cx="-15" cy="29" rx="4.6" ry="6" fill="#b96f66" /><ellipse cx="15" cy="29" rx="4.6" ry="6" fill="#b96f66" />
        {level >= 18 && <path d="M-8 34 C-9 48 9 48 8 34" fill="none" stroke="#e0ad3a" strokeWidth="3.4" strokeLinecap="round" />}
        {eyes === "silly" ? (
          <><path d="M-17 46 H17" stroke="#9c5750" strokeWidth="3" strokeLinecap="round" /><path d="M0 47 H16 V66 Q16 76 8 76 Q0 76 0 66Z" fill="#ee6f82" /><path d="M8 50 V66" stroke="#c94f64" strokeWidth="2" /></>
        ) : (
          <path d={sad ? "M-12 51 Q0 43 12 51" : happy ? "M-15 45 Q0 58 15 45" : "M-11 48 H11"} fill="none" stroke="#9c5750" strokeWidth="3" strokeLinecap="round" />
        )}
      </g>
      {wearOf(using, "face")}
      {wearOf(using, "head")}
    </g>
  );
};

interface CowProps {
  coat: Coat;
  level: number;
  stats: Record<CareKind, number>;
  using?: string[];
  /** Đang được chăm (food, water, clean, joy, milk…) hoặc đang làm trò (jump, spin…) */
  action?: string;
  talking?: boolean;
}

const moodOf = (stats: CowProps["stats"]): HeadProps["mood"] => {
  const mood = (stats.food + stats.water + stats.clean + stats.joy) / 4;
  return mood >= 65 ? "happy" : mood < 35 ? "sad" : "calm";
};

export const Cow = ({ coat, level, stats, using = [], action, talking }: CowProps) => {
  const id = useId().replace(/:/g, "");
  const paint = COATS[coat];
  const { grown, size, head } = shapeOf(level);
  const mood = moodOf(stats);
  const plump = 0.86 + (stats.food / 100) * 0.16; // đói thì gầy đi
  const dirt = Math.max(0, Math.min(0.92, (80 - stats.clean) / 70));
  const slim = 0.84 + grown * 0.16; // bê mình ngắn, chân mảnh
  const eating = action === "food" || action === "water";
  const eyes: Eyes = action === "tongue" ? "silly" : action && ["joy", "pet", "kiss", "dance", "spin", "stand"].includes(action) ? "happy" : "open";

  const leg = (x: number, far = false) => (
    <g transform={`translate(${x * slim} 0) scale(${slim} 1)`}>
      <g className={cn("cow-leg", x < 0 === far && "cow-leg-odd")}>
        <path d="M-13 -78 H13 L11 -8 Q0 -4 -11 -8Z" fill={far ? paint.shade : paint.body} stroke={paint.shade} strokeWidth="2" />
        <path d="M-12 -30 Q0 -22 12 -32 L11 -8 Q0 -4 -11 -8Z" fill="#7d5c37" opacity={dirt} />
        <path d="M-12 -14 Q0 -9 12 -14 L13 -2 Q0 3 -13 -2Z" fill="#5b4a42" />
      </g>
    </g>
  );

  return (
    <g transform={`scale(${size})`}>
      <ellipse cx="4" cy="2" rx={140 * slim} ry="13" fill="#23361c" opacity=".22" />
      {level >= 30 && <ellipse className="farm-star" cy="-120" rx="190" ry="150" fill="url(#farm-sun)" />}
      <g className={action ? `cow-do-${action}` : "cow-breathe"}>
        {/* Đuôi */}
        <g transform={`translate(${-112 * slim} -140)`}>
          <g className="cow-tail">
            <path d="M0 0 C-26 8 -28 44 -22 70" fill="none" stroke={paint.shade} strokeWidth="8" strokeLinecap="round" />
            <path d="M-22 64 C-34 78 -30 94 -20 98 C-10 92 -10 76 -22 64Z" fill={paint.hair} />
          </g>
        </g>

        {leg(-52, true)}
        {leg(54, true)}

        {/* Thân */}
        <g transform={`translate(0 -118) scale(${slim * (0.95 + (plump - 0.86) * 0.4)} ${plump}) translate(0 118)`}>
          {level >= 4 && (
            <g fill="#f5b9ad" transform={`translate(-42 -60) scale(${0.7 + grown * 0.5}) translate(42 60)`}>
              <path d="M-70 -64 Q-42 -30 -16 -62Z" />
              <rect x="-56" y="-50" width="8" height="12" rx="4" /><rect x="-38" y="-50" width="8" height="12" rx="4" />
            </g>
          )}
          <clipPath id={`${id}b`}>
            <path d="M-122 -122 C-126 -176 -70 -186 -4 -180 C56 -186 112 -178 116 -124 C118 -74 84 -54 0 -54 C-84 -54 -118 -72 -122 -122Z" />
          </clipPath>
          <path d="M-122 -122 C-126 -176 -70 -186 -4 -180 C56 -186 112 -178 116 -124 C118 -74 84 -54 0 -54 C-84 -54 -118 -72 -122 -122Z" fill={paint.body} stroke={paint.shade} strokeWidth="2.5" />
          <g clipPath={`url(#${id}b)`}>
            <path d="M-130 -84 C-60 -62 60 -62 130 -84 V-40 H-130Z" fill={paint.shade} opacity=".75" />
            <path d="M-96 -190 C-40 -196 -38 -150 -62 -138 C-84 -126 -112 -144 -110 -168Z" fill={paint.spot} />
            <path d="M0 -122 C22 -138 48 -124 42 -100 C36 -80 4 -82 -6 -98 C-10 -108 -8 -116 0 -122Z" fill={paint.spot} />
            <path d="M30 -190 C60 -186 62 -164 44 -160 C26 -158 18 -176 22 -190Z" fill={paint.spot} />
            <path d="M-100 -178 C-60 -188 40 -188 92 -176" fill="none" stroke="#fff" strokeWidth="7" opacity=".28" strokeLinecap="round" />
            {/* Vết bẩn: càng lâu không tắm càng loang */}
            <g fill="#7d5c37" opacity={dirt}>
              <ellipse cx="-70" cy="-92" rx="26" ry="14" /><ellipse cx="-34" cy="-78" rx="17" ry="9" /><ellipse cx="62" cy="-86" rx="25" ry="13" />
              {dirt > 0.3 && <><circle cx="18" cy="-150" r="10" /><circle cx="-20" cy="-128" r="8" /><ellipse cx="-96" cy="-138" rx="11" ry="15" /></>}
              {dirt > 0.6 && <><ellipse cx="78" cy="-142" rx="17" ry="12" /><ellipse cx="10" cy="-84" rx="22" ry="11" /><ellipse cx="-52" cy="-160" rx="20" ry="9" /><circle cx="44" cy="-118" r="7" /></>}
            </g>
          </g>
        </g>

        {leg(-84)}
        {leg(86)}

        {/* Áo choàng siêu nhân */}
        {action === "fly" && <path className="cow-cape" d="M84 -176 C40 -196 -80 -200 -176 -158 C-150 -140 -170 -120 -150 -100 C-80 -130 20 -130 92 -140Z" fill="#d2344c" stroke="#95203a" strokeWidth="2" strokeLinejoin="round" />}

        {/* Đầu */}
        <g transform={`translate(${headX(level) - 14} -168)`}>
          <g className={eating ? `cow-graze cow-graze-${action}` : "cow-nod"}>
            <path d="M6 14 L-34 10" stroke={paint.body} strokeWidth="52" strokeLinecap="round" />
            <g transform="translate(2 78)">{wearOf(using, "neck")}</g>
            <g transform={`translate(14 ${mood === "sad" ? 12 : 0}) scale(${head})`}>
              <Head paint={paint} level={level} eyes={eyes} mood={mood} dirt={dirt} using={using} mouth={action === "food" ? "cow-chew" : talking ? "cow-talk" : undefined} />
            </g>
          </g>
        </g>

        {/* Ruồi bu, bốc mùi khi dơ */}
        {stats.clean < 40 && (
          <g fill="#2f2a26">
            {[[-60, -206], [10, -200], [60, -226], [-104, -186], [-20, -216]].slice(0, stats.clean < 20 ? 5 : 3).map(([x, y], i) => (
              <g key={x} transform={`translate(${x} ${y})`}><circle r="3.4" className="cow-fly" style={{ animationDelay: `${i * -0.7}s` }} /></g>
            ))}
          </g>
        )}
        {stats.clean < 25 && (
          <g fill="none" stroke="#8c9a3a" strokeWidth="5" strokeLinecap="round">
            {[-88, -30, 28].map((x, i) => <path key={x} className="cow-stink" style={{ animationDelay: `${i * -0.8}s` }} d={`M${x} -196 q-9 -11 0 -22 q9 -11 0 -22`} />)}
          </g>
        )}
      </g>
    </g>
  );
};

/** Bò nằm ngủ trong chuồng: mình cuộn phía sau, cằm gác lên rơm */
export const SleepingCow = ({ coat, level, using = [] }: { coat: Coat; level: number; using?: string[] }) => {
  const paint = COATS[coat];
  return (
    <g transform={`scale(${0.34 + shapeOf(level).grown * 0.13})`}>
      <g className="cow-snore">
        <path d="M-92 4 C-104 -74 -50 -104 6 -98 C66 -102 104 -66 94 4Z" fill={paint.body} stroke={paint.shade} strokeWidth="3" />
        <path d="M-74 -40 C-64 -84 -26 -92 -20 -66 C-18 -42 -52 -24 -74 -40Z M42 -84 C70 -84 86 -54 70 -44 C52 -38 36 -62 42 -84Z" fill={paint.spot} />
      </g>
      <g transform="translate(-4 -52)"><Head paint={paint} level={level} eyes="closed" mood="calm" using={using.filter((item) => item !== "shades")} /></g>
    </g>
  );
};

/** Ảnh nhỏ của một con bò, dùng trong danh sách */
export const CowBadge = ({ coat, level, mood, className }: { coat: Coat; level: number; mood: number; className?: string }) => (
  <svg viewBox={`${headX(level) - 92} -264 184 184`} className={className} aria-hidden="true">
    <g transform={`scale(${1 / shapeOf(level).size})`}><Cow coat={coat} level={Math.min(level, 29)} stats={{ food: mood, water: mood, clean: 100, joy: mood }} /></g>
  </svg>
);
