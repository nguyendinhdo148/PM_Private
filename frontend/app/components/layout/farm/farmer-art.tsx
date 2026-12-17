// Nhân vật trong nông trại. Gốc toạ độ ở giữa hai bàn chân, mặt quay sang phải.
// Áo quần, nón tự chọn theo mã người dùng nên mỗi người một kiểu, lúc nào cũng giống nhau.
const SHIRTS = ["#d4604a", "#3f86a8", "#7a69ad", "#d99a34", "#4f9a6a", "#c9607f"];
const PANTS = ["#3e5673", "#5a4636", "#3f6156", "#6b4a5c"];
const HAIRS = ["#2c2224", "#4a3024", "#6d4526"];

const hash = (text: string) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);

export const Farmer = ({ id, name, me = false }: { id: string; name: string; me?: boolean }) => {
  const seed = hash(id);
  const shirt = SHIRTS[seed % SHIRTS.length];
  const pants = PANTS[(seed >>> 3) % PANTS.length];
  const hair = HAIRS[(seed >>> 5) % HAIRS.length];
  const hat = (seed >>> 7) % 3;
  const width = name.length * 8.5 + 24;

  const limb = (className: string, x: number, y: number, color: string, length: number, foot: boolean) => (
    <g transform={`translate(${x} ${y})`}>
      <g className={className}>
        <path d={`M0 0 V${length}`} stroke={color} strokeWidth={foot ? 17 : 13} strokeLinecap="round" />
        {foot ? <path d={`M-9 ${length + 1} h15 q12 0 12 11 h-27Z`} fill="#4c3527" /> : <circle cy={length + 6} r="7" fill="#f2c7a2" />}
      </g>
    </g>
  );

  return (
    <>
      <ellipse className="farmer-shadow" rx="34" ry="8" fill="#1d2f18" opacity=".26" />
      {/* Nhóm đầu tiên sau bóng được lật khi đổi hướng đi (xem use-walk.ts) */}
      <g data-flip="">
        <g className="farmer-bob">
          {limb("farmer-arm farmer-back", -10, -86, shirt, 26, false)}
          {limb("farmer-leg farmer-back", -8, -46, pants, 34, true)}
          {limb("farmer-leg", 8, -46, pants, 34, true)}
          <path d="M-22 -92 Q0 -104 22 -92 L24 -40 Q0 -32 -24 -40Z" fill={shirt} />
          <path d="M-23 -62 H23 L24 -38 Q0 -30 -24 -38Z M-12 -62 V-96 H-5 V-62Z M8 -62 V-96 H15 V-62Z" fill={pants} />
          <circle cx="-8.5" cy="-62" r="3" fill="#f0c04a" /><circle cx="11.5" cy="-62" r="3" fill="#f0c04a" />

          {/* Đầu */}
          <g transform="translate(2 -122)">
            <circle r="28" fill={hair} />
            <path d="M-19 -14 C-10 -24 24 -24 26 -4 C28 16 16 27 3 27 C-14 27 -22 10 -19 -14Z" fill="#f7d3b0" />
            <path d="M-21 -8 C-20 -28 22 -32 27 -8 C12 -17 -4 -8 -21 -8Z" fill={hair} />
            <g className="cow-blink"><ellipse cx="5" cy="2" rx="3" ry="4.2" fill="#2a1f21" /><ellipse cx="18" cy="2" rx="3" ry="4.2" fill="#2a1f21" /></g>
            <circle cx="0" cy="11" r="4.6" fill="#f08a78" opacity=".5" /><circle cx="21" cy="11" r="4" fill="#f08a78" opacity=".5" />
            <path d="M7 12 Q12 18 17 12" fill="none" stroke="#a6564a" strokeWidth="2.4" strokeLinecap="round" />
            {hat === 0 ? (
              <><path d="M-46 -10 L2 -50 L50 -10 Q2 4 -46 -10Z" fill="#ecd39b" stroke="#b58d4a" strokeWidth="1.8" strokeLinejoin="round" /><path d="M-30 -22 Q2 -12 34 -22 M-16 -34 Q2 -28 20 -34" fill="none" stroke="#c9a15c" strokeWidth="1.6" /></>
            ) : hat === 1 ? (
              <><path d="M-22 -16 C-24 -48 30 -48 28 -16Z" fill="#d9ae5c" /><ellipse cx="3" cy="-15" rx="44" ry="8" fill="#e8c376" /><path d="M-23 -20 Q3 -12 29 -20 L28.5 -27 Q3 -19 -23 -27Z" fill={shirt} /></>
            ) : (
              <><path d="M-26 -10 C-30 -44 32 -46 31 -10 C16 -20 -8 -20 -26 -10Z" fill={shirt} /><path d="M-24 -8 q-18 2 -20 14 q12 2 22 -8Z" fill={shirt} />{[[-10, -26], [8, -32], [20, -22], [-2, -19]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.6" fill="#fff" opacity=".85" />)}</>
            )}
          </g>

          {/* Tay trước: đang làm gì thì hiện đồ nấy (data-doing, xem farm.css) */}
          <g transform="translate(12 -86)">
            <g className="farmer-arm farmer-front">
              <g className="farmer-tool farmer-grass">
                <g className="farmer-eaten"><path d="M0 32 L-13 62 M0 32 L-6 68 M0 32 V71 M0 32 L7 68 M0 32 L13 61" stroke="#7fb548" strokeWidth="5" strokeLinecap="round" /><path d="M0 32 L-9 66 M0 32 L3 70 M0 32 L10 65" stroke="#a6cf67" strokeWidth="3" strokeLinecap="round" /></g>
              </g>
              <path d="M0 0 V26" stroke={shirt} strokeWidth="13" strokeLinecap="round" /><circle cy="32" r="7" fill="#f2c7a2" />
              <g className="farmer-tool farmer-sickle"><path d="M0 30 V50" stroke="#8a5d36" strokeWidth="5" strokeLinecap="round" /><path d="M0 50 C2 74 32 74 36 50 C28 62 12 62 5 48Z" fill="#c9d3d8" stroke="#8e9ba3" strokeWidth="1.5" /></g>
              <g className="farmer-tool farmer-brush"><rect x="-17" y="34" width="34" height="10" rx="4" fill="#b98a58" /><path d="M-14 44 V54 M-8 44 V55 M-2 44 V55 M4 44 V55 M10 44 V55 M15 44 V54" stroke="#f3e2b8" strokeWidth="4" strokeLinecap="round" /></g>
              <g transform="translate(0 32)">
                <g className="farmer-tool farmer-bucket">
                  <path d="M-19 14 Q0 -14 19 14" fill="none" stroke="#6d777d" strokeWidth="3" />
                  <path d="M-21 12 H21 L16 46 H-16Z" fill="#9fb0b8" stroke="#74858d" strokeWidth="2" strokeLinejoin="round" /><path className="farmer-liquid" d="M-20 13 H20 L19 20 H-19Z" />
                </g>
              </g>
            </g>
          </g>
        </g>
      </g>
      <g transform="translate(0 -190)">
        <rect x={-width / 2} y="-13" width={width} height="23" rx="11.5" fill={me ? "#745522" : "#fffaf0"} opacity=".93" />
        <text y="4" textAnchor="middle" fontSize="14" fontWeight="700" fill={me ? "#fffaf0" : "#2a241c"}>{name}</text>
      </g>
    </>
  );
};
