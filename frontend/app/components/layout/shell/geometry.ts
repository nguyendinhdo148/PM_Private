// Đường viền SVG của khung ứng dụng (dock, khung chính, menu con), lấy từ dự án FUGU.
// Toàn hàm thuần: nhận số đo, trả về chuỗi path.

export interface Lobe {
  cy: number;
  span: number;
  depth: number;
  hy: number;
  hoverSpan: number;
  hoverDepth: number;
}

export interface PanelFrame {
  width: number;
  height: number;
  radius: number;
  end: number;
  notchDepth: number;
  shoulder: number;
  inset?: number;
  search: { left: number; right: number; depth: number } | null;
}

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export const smoothstep = (min: number, max: number, value: number) => {
  const t = clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
};
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Desktop dock (134 × 720 units): a rounded bar with a round notch around the active tab. */
export const dockContour = (center: number, bottomCap = 669.5) => {
  const edge = 94;
  const notchRadius = 52;
  const circleX = 88;
  const filletRadius = 32;
  const filletX = edge - filletRadius;
  const distance = notchRadius + filletRadius;
  const shoulder = Math.sqrt(distance ** 2 - (filletX - circleX) ** 2);
  const tangentX = circleX + ((filletX - circleX) * notchRadius) / distance;
  const tangentY = (shoulder * notchRadius) / distance;
  const largeArc = tangentX >= circleX ? 1 : 0;
  return `M48.5 5 A45.5 45.5 0 0 1 94 50.5
    V${r2(center - shoulder)}
    A${filletRadius} ${filletRadius} 0 0 1 ${r2(tangentX)} ${r2(center - tangentY)}
    A${notchRadius} ${notchRadius} 0 ${largeArc} 0 ${r2(tangentX)} ${r2(center + tangentY)}
    A${filletRadius} ${filletRadius} 0 0 1 ${edge} ${r2(center + shoulder)}
    V${bottomCap} A45.5 45.5 0 0 1 3 ${bottomCap}
    V50.5 A45.5 45.5 0 0 1 48.5 5 Z`;
};

/** Mobile dock: a capsule with a round notch on its top edge above the active tab. */
export const mobileDockContour = (center: number, width: number, height: number, indicatorSize: number, indicatorY: number) => {
  const left = 1, top = 1, right = width - 1, bottom = height - 1;
  const cap = Math.min((bottom - top) / 2, (right - left) / 2);
  const leftCap = left + cap, rightCap = right - cap, capY = top + cap;
  const capArc = (x: number, y: number) => `A${cap} ${cap} 0 0 1 ${r2(x)} ${r2(y)}`;
  const capsule = `M${leftCap} ${top} H${rightCap} ${capArc(rightCap, bottom)} H${leftCap} ${capArc(leftCap, top)} Z`;

  const notchRadius = indicatorSize / 2 + 4;
  const circleY = indicatorY;
  const fillet = Math.min(13, cap / 2);
  const reach = notchRadius + fillet;
  const flatY = top + fillet;
  const span = Math.sqrt(Math.max(0, reach ** 2 - (flatY - circleY) ** 2));

  const shoulder = (side: -1 | 1) => {
    const flatX = center + side * span;
    let x = flatX, y = top, filletX = flatX, filletY = flatY, edge = "top";
    if (flatX < leftCap || flatX > rightCap) {
      edge = flatX < leftCap ? "left" : "right";
      const capX = edge === "left" ? leftCap : rightCap;
      const innerRadius = cap - fillet;
      const dx = center - capX, dy = circleY - capY;
      const distance = Math.hypot(dx, dy);
      if (distance >= cap + notchRadius || distance <= Math.abs(reach - innerRadius)) return null;
      const along = (innerRadius ** 2 - reach ** 2 + distance ** 2) / (2 * distance);
      const across = Math.sqrt(Math.max(0, innerRadius ** 2 - along ** 2)) * side;
      filletX = capX + (dx * along - dy * across) / distance;
      filletY = capY + (dy * along + dx * across) / distance;
      x = capX + ((filletX - capX) * cap) / innerRadius;
      y = capY + ((filletY - capY) * cap) / innerRadius;
    }
    return {
      edge, x, y,
      notchX: center + ((filletX - center) * notchRadius) / reach,
      notchY: circleY + ((filletY - circleY) * notchRadius) / reach,
    };
  };

  const start = shoulder(-1), end = shoulder(1);
  if (!start || !end) return capsule;
  let lead = capArc(start.x, start.y);
  if (start.edge === "top") lead = `${capArc(leftCap, top)} H${r2(start.x)}`;
  if (start.edge === "right") lead = `${capArc(leftCap, top)} H${rightCap} ${lead}`;
  let tail = capArc(rightCap, bottom);
  if (end.edge === "top") tail = `H${rightCap} ${tail}`;
  if (end.edge === "left") tail = `${capArc(leftCap, top)} H${rightCap} ${tail}`;
  return `M${leftCap} ${bottom} ${lead}
    A${fillet} ${fillet} 0 0 1 ${r2(start.notchX)} ${r2(start.notchY)}
    A${notchRadius} ${notchRadius} 0 0 0 ${r2(end.notchX)} ${r2(end.notchY)}
    A${fillet} ${fillet} 0 0 1 ${r2(end.x)} ${r2(end.y)}
    ${tail} H${leftCap} Z`;
};

/** A soft lobe on a vertical edge at x, centred on y, bulging left by depth (drawn downwards). */
const bend = (x: number, y: number, above: number, below: number, depth: number) => {
  const tip = r2(x - depth);
  return `V${r2(y - above)}
    C${x} ${r2(y - above * 0.58)} ${tip} ${r2(y - above * 0.5)} ${tip} ${r2(y)}
    C${tip} ${r2(y + below * 0.5)} ${x} ${r2(y + below * 0.58)} ${x} ${r2(y + below)}`;
};

/** Left edge from start to end (downwards) with the selected lobe and an optional hover preview. */
const leftEdge = (x: number, start: number, end: number, { cy, span, depth, hy, hoverSpan, hoverDepth }: Lobe) => {
  const selected = depth > 0.01 ? bend(x, cy, span, span, depth) : "";
  const previewAbove = hy < cy;
  const above = Math.min(hoverSpan, hy - (previewAbove ? start : cy + span));
  const below = Math.min(hoverSpan, (previewAbove ? cy - span : end) - hy);
  const previewDepth = hoverDepth * smoothstep(0, hoverSpan / 2, Math.min(above, below));
  const preview = previewDepth >= 0.005 && above > 0 && below > 0 ? bend(x, hy, above, below, previewDepth) : "";
  return `${previewAbove ? preview + selected : selected + preview} V${end}`;
};

/**
 * The workspace panel: a tab-shaped step at the top left (the page title sits above it),
 * an optional recess for the search field and a liquid lobe on the left edge.
 */
export const panelContour = (g: PanelFrame & { lobe?: Lobe }) => {
  const { width, height, radius, end, notchDepth, shoulder, inset = 1.5, search, lobe } = g;
  const r = Math.max(8, radius - inset);
  const right = width - inset;
  const bottom = height - inset;
  const x2 = end + inset * 0.4;
  const floor = notchDepth + inset;
  const top = inset;
  let path = `M${inset} ${floor + r} `;
  path += lobe
    ? leftEdge(inset, floor + r, bottom - r, lobe)
    : `V${bottom - r}`;
  path += ` Q${inset} ${bottom} ${inset + r} ${bottom} H${right - r} Q${right} ${bottom} ${right} ${bottom - r}
    V${top + r} Q${right} ${top} ${right - r} ${top}`;
  if (search) {
    const { left, right: sr, depth } = search;
    const sh = clamp(Math.min(left - x2, right - r - sr) / 4, 0, 24);
    path += ` H${r2(sr + 2 * sh)} C${r2(sr + sh)} ${top} ${r2(sr + sh)} ${depth} ${r2(sr)} ${depth}
      H${r2(left)} C${r2(left - sh)} ${depth} ${r2(left - sh)} ${top} ${r2(left - 2 * sh)} ${top}`;
  }
  path += ` H${r2(x2)} C${r2(x2 - shoulder)} ${top} ${r2(x2 - shoulder)} ${floor} ${r2(x2 - shoulder * 2)} ${floor}
    H${inset + r} Q${inset} ${floor} ${inset} ${floor + r} Z`;
  return path;
};

/** Rounded rectangle with a lobe on its left edge (the recessed submenu well). */
export const wellContour = (w: number, h: number, rad: number, lobe?: Lobe) => {
  const i = 1;
  let path = `M${i} ${rad} `;
  path += lobe ? leftEdge(i, rad, h - rad, lobe) : `V${h - rad}`;
  path += ` Q${i} ${h - i} ${rad} ${h - i} H${w - rad} Q${w - i} ${h - i} ${w - i} ${h - rad}
    V${rad} Q${w - i} ${i} ${w - rad} ${i} H${rad} Q${i} ${i} ${i} ${rad} Z`;
  return path;
};
