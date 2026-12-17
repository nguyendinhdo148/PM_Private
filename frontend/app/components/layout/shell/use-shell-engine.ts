import { useEffect, useLayoutEffect, useRef } from "react";
import {
  clamp,
  dockContour,
  mobileDockContour,
  panelContour,
  smoothstep,
  wellContour,
  type PanelFrame,
} from "./geometry";

interface ShellLayout {
  mobile: boolean;
  width: number;
  height: number;
  radius: number;
  notch: number;
  span: number;
  scale: number;
  dockTop: number;
  pullDepth: number;
  bottomCap: number;
  frame: PanelFrame;
  subW: number;
  subH: number;
  subR: number;
  subTop: number;
  subSpan: number;
  dockW: number;
  dockH: number;
}

interface Engine {
  position: number;
  target: number;
  origin: number;
  start: number | null;
  duration: number;
  velocity: number;
  last: number;
  pullY: number | null;
  pullStrength: number;
  hoverStrength: number;
  hoverTarget: number;
  hoverY: number | null;
  hoverTargetY: number | null;
  frame: number;
  layout: ShellLayout | null;
  selectedKey: string | null;
  measure: () => void;
  moveTo: (key: string) => void;
  hover: (key: string | null) => void;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Đo khung và vẽ thẳng vào các path SVG (không qua state React mỗi khung hình):
 * dock khoét quanh nhóm đang chọn, khung chính và menu con phình theo nó.
 */
export const useShellEngine = (groupKey: string, hoverKey: string | null) => {
  const shellRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLElement>(null);
  const dockPathRef = useRef<SVGPathElement>(null);
  const dockSvgRef = useRef<SVGSVGElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const panelPathRef = useRef<SVGPathElement>(null);
  const subRef = useRef<HTMLElement>(null);
  const subPathRef = useRef<SVGPathElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const engine = useRef<Engine | null>(null);

  useLayoutEffect(() => {
    const mobileQuery = window.matchMedia("(max-width: 650px)");
    const e: Engine = {
      position: 0, target: 0, origin: 0, start: null, duration: 0, velocity: 0, last: 0,
      pullY: null, pullStrength: 1, hoverStrength: 0, hoverTarget: 0, hoverY: null, hoverTargetY: null,
      frame: 0, layout: null, selectedKey: null,
      measure: () => {}, moveTo: () => {}, hover: () => {},
    };
    engine.current = e;

    const centerOf = (key: string) => {
      const tab = tabRefs.current[key];
      const dock = dockRef.current;
      if (!tab || !dock) return 0;
      const horizontal = mobileQuery.matches;
      let center = (horizontal ? tab.offsetWidth : tab.offsetHeight) / 2;
      for (let el: HTMLElement | null = tab; el && el !== dock; el = el.offsetParent as HTMLElement | null) center += horizontal ? el.offsetLeft : el.offsetTop;
      return center;
    };

    const panelY = (local: number) => {
      const L = e.layout!;
      return clamp(L.dockTop + local * L.scale, L.radius + L.notch + L.span + 4, L.height - L.radius - L.span - 4);
    };

    const paint = () => {
      const L = e.layout;
      if (!L) return;
      const indicator = indicatorRef.current;
      const dockPath = dockPathRef.current, panelPath = panelPathRef.current, subPath = subPathRef.current;
      if (!indicator || !dockPath || !panelPath || !subPath) return;
      if (L.mobile) {
        dockPath.setAttribute("d", mobileDockContour(e.position, L.dockW, L.dockH, 44, 6));
        indicator.style.transform = `translate3d(${e.position - 22}px,0,0)`;
        panelPath.setAttribute("d", panelContour({ ...L.frame }));
        return;
      }
      dockPath.setAttribute("d", dockContour(e.position, L.bottomCap));
      const stretch = reducedMotion() ? 0 : Math.min(0.16, Math.abs(e.velocity) / 9000);
      indicator.style.transform = `translate3d(0,${e.position - 36}px,0) scale(${1 - stretch * 0.28},${1 + stretch})`;
      const lo = L.radius + L.notch + L.span + 4, hi = L.height - L.radius - L.span - 4;
      const cy = clamp(e.pullY ?? lo, lo, hi), hy = clamp(e.hoverY ?? cy, lo, hi);
      const depth = L.pullDepth * e.pullStrength, hoverDepth = L.pullDepth * 0.38 * e.hoverStrength;
      panelPath.setAttribute(
        "d",
        panelContour({ ...L.frame, lobe: { cy, span: L.span, depth, hy, hoverSpan: L.span * 0.85, hoverDepth } })
      );
      const { subW, subH, subR, subTop, subSpan } = L;
      if (subW > 0) {
        const slo = subR + subSpan + 4, shi = subH - subR - subSpan - 4;
        subPath.setAttribute(
          "d",
          wellContour(subW, subH, subR, {
            cy: clamp(cy - subTop, slo, shi),
            span: subSpan,
            depth: depth * 0.85,
            hy: clamp(hy - subTop, slo, shi),
            hoverSpan: subSpan * 0.85,
            hoverDepth: hoverDepth * 0.85,
          })
        );
      }
    };

    const settle = () => {
      cancelAnimationFrame(e.frame);
      e.frame = 0;
      e.last = 0;
      e.velocity = 0;
      e.pullStrength = 1;
      e.hoverStrength = e.hoverTarget;
      if (e.hoverTargetY !== null) e.hoverY = e.hoverTargetY;
      e.position = e.target;
      if (e.layout && !e.layout.mobile) e.pullY = panelY(e.position);
      paint();
    };

    const animate = (now: number) => {
      const L = e.layout;
      if (!L) return;
      const dt = e.last ? Math.min((now - e.last) / 1000, 0.05) : 1 / 60;
      e.last = now;
      if (e.start === null) e.start = now;
      const elapsed = now - e.start;
      const progress = e.duration ? clamp(elapsed / e.duration, 0, 1) : 1;
      const previous = e.position;
      e.position = e.origin + (e.target - e.origin) * (1 - (1 - progress) ** 3);
      e.velocity = (e.position - previous) / dt;
      if (L.mobile) {
        if (progress === 1) settle();
        else {
          paint();
          e.frame = requestAnimationFrame(animate);
        }
        return;
      }
      // The lobe lets go while the indicator travels and flows back in as it arrives.
      const arrival = 1 - smoothstep(18, 110, Math.abs(e.target - e.position));
      const calm = 1 - smoothstep(80, 900, Math.abs(e.velocity));
      const attraction = arrival * calm;
      e.pullStrength += (attraction - e.pullStrength) * (1 - Math.exp(-dt * (attraction < e.pullStrength ? 30 : 24)));
      const pullY = e.pullY ?? panelY(e.position);
      e.pullY = pullY + (panelY(e.position) - pullY) * (1 - Math.exp(-dt * 30));
      e.hoverStrength += (e.hoverTarget - e.hoverStrength) * (1 - Math.exp(-dt * 20));
      if (e.hoverTargetY !== null) {
        const hoverY = e.hoverY ?? e.hoverTargetY;
        e.hoverY = hoverY + (e.hoverTargetY - hoverY) * (1 - Math.exp(-dt * 24));
      }
      const hoverDone = Math.abs(e.hoverStrength - e.hoverTarget) < 0.003 && (!e.hoverTarget || Math.abs((e.hoverY ?? 0) - (e.hoverTargetY ?? 0)) < 0.2);
      if (
        progress === 1 &&
        hoverDone &&
        ((Math.abs(panelY(e.position) - (e.pullY ?? 0)) < 0.2 && e.pullStrength > 0.995) || elapsed >= e.duration + 180)
      ) {
        settle();
        return;
      }
      paint();
      e.frame = requestAnimationFrame(animate);
    };

    const start = () => {
      if (reducedMotion()) return settle();
      if (!e.frame) {
        e.last = 0;
        e.frame = requestAnimationFrame(animate);
      }
    };

    e.moveTo = (key) => {
      e.selectedKey = key;
      e.target = centerOf(key);
      e.origin = e.position;
      e.start = null;
      e.duration = Math.min(360, 240 + Math.abs(e.target - e.position) * 0.25);
      if (!e.layout) return;
      if (Math.abs(e.target - e.position) > 0.01 || (!e.layout.mobile && (Math.abs(panelY(e.target) - (e.pullY ?? 0)) > 0.2 || e.pullStrength < 0.995))) start();
    };

    e.hover = (key) => {
      if (!e.layout || e.layout.mobile) return;
      const show = key && key !== e.selectedKey;
      e.hoverTarget = show ? 1 : 0;
      if (show) {
        e.hoverTargetY = panelY(centerOf(key));
        if (e.hoverStrength < 0.02) e.hoverY = e.hoverTargetY;
      }
      start();
    };

    const measure = () => {
      const shell = shellRef.current, panel = panelRef.current, dock = dockRef.current;
      const sub = subRef.current, account = accountRef.current, svg = dockSvgRef.current;
      if (!shell || !panel || !dock || !sub || !account || !svg) return;
      const mobile = mobileQuery.matches;
      const modeChanged = !!e.layout && e.layout.mobile !== mobile;
      const width = panel.clientWidth, height = panel.clientHeight;
      const radius = parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 32;
      const pr = panel.getBoundingClientRect();
      const notch = width < 300 ? 44 : 52;
      panel.style.setProperty("--step", `${notch}px`);
      const sr = sub.getBoundingClientRect();
      const subR = parseFloat(getComputedStyle(sub).borderTopLeftRadius) || 12;
      const accountLeft = account.getBoundingClientRect().left - pr.left;
      const shoulder = mobile ? 20 : Math.min(28, Math.max(12, sub.clientWidth * 0.14));
      const ledge = mobile ? Math.max(radius + shoulder * 2, accountLeft - 10) : Math.max(352, sr.right - pr.left + shoulder);
      const end = Math.min(ledge, width - radius - 12);
      const dr = dock.getBoundingClientRect();
      const scale = !mobile && dock.offsetWidth ? dr.width / dock.offsetWidth : 0;
      const span = Math.min(64, Math.max(30, 36 * scale * 2.25), Math.max(12, (height - radius * 2 - notch) / 2 - 6));

      const titleLeft = mobile ? 18 : sr.left - pr.left + 25;
      const titleRight = mobile ? accountLeft - 10 : end - shoulder * 2 - 8;
      panel.style.setProperty("--title-left", `${titleLeft}px`);
      panel.style.setProperty("--title-width", `${Math.max(44, titleRight - titleLeft)}px`);
      if (!mobile) panel.style.setProperty("--content-left", `${sr.right - pr.left + 20}px`);

      let search: PanelFrame["search"] = null;
      const searchEl = searchRef.current;
      if (searchEl && !mobile) {
        const available = Math.max(100, accountLeft - end - 24);
        const center = end + available / 2;
        panel.style.setProperty("--search-center", `${center}px`);
        panel.style.setProperty("--search-room", `${Math.min(400, Math.max(100, available - 44))}px`);
        if (window.innerWidth > 1100 && available > 300) {
          const w = searchEl.getBoundingClientRect().width;
          search = { left: center - w / 2 - 10, right: center + w / 2 + 10, depth: 63.5 };
        }
      }

      e.layout = {
        mobile, width, height, radius, notch, span, scale,
        dockTop: dr.top - pr.top,
        pullDepth: scale ? clamp(pr.left - (dr.left + 124 * scale) - 3, 0, 18) : 0,
        bottomCap: (dock.offsetHeight || 720) - 50.5,
        frame: { width, height, radius, end, notchDepth: notch, shoulder, search },
        subW: mobile ? 0 : sub.clientWidth,
        subH: sub.clientHeight,
        subR,
        subTop: sr.top - pr.top,
        subSpan: Math.min(span, Math.max(8, (sub.clientHeight - subR * 2) / 2 - 4)),
        dockW: dock.clientWidth,
        dockH: dock.clientHeight,
      };
      svg.setAttribute("viewBox", mobile ? `0 0 ${dock.clientWidth} ${dock.clientHeight}` : "0 0 134 720");
      if (modeChanged || e.pullY === null) {
        e.target = e.position = centerOf(e.selectedKey ?? "");
        e.pullY = mobile ? 0 : panelY(e.position);
        settle();
      } else {
        if (e.selectedKey) e.target = centerOf(e.selectedKey);
        if (!e.frame) e.position = e.target;
        if (!mobile && !e.frame) e.pullY = panelY(e.position);
        paint();
      }
    };
    e.measure = measure;

    const ro = new ResizeObserver(() => measure());
    [shellRef, panelRef, subRef, accountRef, searchRef, dockRef].forEach((r) => r.current && ro.observe(r.current));
    mobileQuery.addEventListener("change", measure);
    return () => {
      cancelAnimationFrame(e.frame);
      ro.disconnect();
      mobileQuery.removeEventListener("change", measure);
    };
  }, []);

  // Nhóm đang chọn đi theo đường dẫn
  useLayoutEffect(() => {
    const e = engine.current;
    if (!e) return;
    if (e.selectedKey === null) {
      e.selectedKey = groupKey;
      e.measure();
    } else if (e.selectedKey !== groupKey) e.moveTo(groupKey);
  }, [groupKey]);

  useEffect(() => {
    engine.current?.hover(hoverKey);
  }, [hoverKey]);

  return {
    shellRef, dockRef, dockPathRef, dockSvgRef, indicatorRef, panelRef,
    panelPathRef, subRef, subPathRef, accountRef, searchRef, tabRefs,
  };
};
