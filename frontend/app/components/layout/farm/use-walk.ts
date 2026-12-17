import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Socket } from "socket.io-client";
import { headX, shapeOf } from "./cow-art";
import { BED, depth, seatOf, WORLD } from "./poses";

// Người và bò đi lại: vòng lặp ghi thẳng vào SVG, React chỉ vẽ lại khi ai đó đổi lớp trước/sau.
const SPEED = { walk: 400, ride: 540, stroll: 62, trot: 190, bolt: 430 };
const SLOT = 9000; // cứ chừng này mili giây bò lại quyết định đi đâu
const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
  a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1],
};

interface Mover {
  x: number;
  y: number;
  toX: number;
  toY: number;
  left: boolean;
  el: SVGGElement | null;
}

interface Walker extends Mover {
  arrive?: () => void;
  /** Đang cưỡi con nào */
  ride?: string;
}

interface Beast extends Mover {
  speed: number;
  /** Đứng yên tới lúc này (đang được chăm) */
  heldUntil: number;
  slot: number;
  inBed: boolean;
  /** Nhóm chứa bong bóng thoại, luôn nằm trên cùng */
  tag: SVGGElement | null;
}

export interface HerdItem {
  id: string;
  level: number;
  sleeping: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const inside = (x: number, y: number) => ({ x: clamp(x, 40, WORLD.width - 40), y: clamp(y, WORLD.top, WORLD.bottom) });

const random = (seed: string) => {
  let h = 2166136261;
  for (const char of seed) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

// Bò đi đâu là do mã bò và đồng hồ quyết định, nên máy nào cũng thấy nó đi giống nhau
const slotOf = (id: string) => Math.floor(Date.now() / SLOT + random(id));
const planOf = (id: string, slot: number) => {
  const mood = random(`${id}${slot}`);
  return mood < 0.45 ? null : { x: 430 + random(`${id}x${slot}`) * 500, y: 508 + random(`${id}y${slot}`) * 130 };
};
const homeOf = (id: string, slot: number) => {
  for (let i = slot; i > slot - 30; i--) {
    const plan = planOf(id, i);
    if (plan) return plan;
  }
  return { x: 600, y: 560 };
};

interface Options {
  svgRef: RefObject<SVGSVGElement | null>;
  skyRef: RefObject<SVGGElement | null>;
  hillRef: RefObject<SVGGElement | null>;
  me: string;
  socket: Socket | null;
  herd: HerdItem[];
  /** Các vật đứng yên, để biết ai ở trước ai ở sau */
  props: number[];
  /** Ao: đi vòng qua chứ không lội xuống */
  pond: boolean;
  onStep: (x: number, y: number) => void;
  /** Con bò đang ở ngay bên cạnh mình */
  onNear: (cowId: string | null) => void;
}

export const useWalk = ({ svgRef, skyRef, hillRef, me, socket, ...rest }: Options) => {
  const walkers = useRef(new Map<string, Walker>());
  const beasts = useRef(new Map<string, Beast>());
  const [, redraw] = useState("");
  const latest = useRef(rest);
  latest.current = rest;

  const walkerOf = useCallback((id: string) => {
    let walker = walkers.current.get(id);
    if (!walker) {
      const start = inside(340 + Math.random() * 50, 610 + Math.random() * 40);
      walker = { ...start, toX: start.x, toY: start.y, left: false, el: null };
      walkers.current.set(id, walker);
    }
    return walker;
  }, []);

  const beastOf = useCallback((id: string) => {
    let beast = beasts.current.get(id);
    if (!beast) {
      const sleeping = !!latest.current.herd.find((cow) => cow.id === id)?.sleeping;
      const slot = slotOf(id);
      const at = sleeping ? BED : homeOf(id, slot);
      beast = { ...at, toX: at.x, toY: at.y, left: random(id) < 0.5, el: null, tag: null, speed: SPEED.stroll, heldUntil: 0, slot, inBed: sleeping };
      beasts.current.set(id, beast);
    }
    return beast;
  }, []);

  const riderOf = useCallback((cowId: string) => [...walkers.current].find(([, walker]) => walker.ride === cowId && walker.el), []);

  const walkTo = useCallback((x: number, y: number, arrive?: () => void) => {
    const to = inside(x, y);
    Object.assign(walkerOf(me), { toX: to.x, toY: to.y, arrive });
  }, [me, walkerOf]);

  /** Giữ bò đứng lại (có thể tại một chỗ cho trước) để chăm */
  const hold = useCallback((id: string, ms: number, at?: { x: number; y: number; left: boolean }) => {
    const beast = beastOf(id);
    const { x, y } = at ?? beast;
    Object.assign(beast, { toX: x, toY: y, speed: SPEED.trot, heldUntil: Date.now() + ms });
    if (at && Math.hypot(x - beast.x, y - beast.y) < 4) beast.left = at.left;
    return beast;
  }, [beastOf]);

  /** Bị sút thì phóng đi một đoạn */
  const bolt = useCallback((id: string) => {
    const beast = beastOf(id);
    const way = beast.left ? -1 : 1;
    const room = way > 0 ? 1000 - beast.x : beast.x - 400;
    Object.assign(beast, { toX: beast.x + way * clamp(room, 40, 230), toY: beast.y, speed: SPEED.bolt, heldUntil: Date.now() + 3200 });
  }, [beastOf]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const held = new Set<string>();
    let frame = 0;
    let last = performance.now();
    let camera: number | null = null;
    let sent = "";
    let sentAt = 0;
    let order = "";
    let near: string | null = null;
    let size = { width: 1, height: 1 };

    const observer = new ResizeObserver(([entry]) => {
      size = { width: entry.contentRect.width || 1, height: entry.contentRect.height || 1 };
    });
    observer.observe(svg);

    /** Nhích một bước về đích; trả về true nếu còn đang đi */
    const step = (mover: Mover, speed: number, dt: number) => {
      const dx = mover.toX - mover.x;
      const dy = mover.toY - mover.y;
      const distance = Math.hypot(dx, dy * 1.4);
      if (distance <= Math.max(speed * dt, 0.5)) {
        mover.x = mover.toX;
        mover.y = mover.toY;
      } else {
        mover.x += (dx / distance) * speed * dt;
        mover.y += (dy / distance) * speed * dt;
      }
      if (latest.current.pond) {
        // Elip của ao, xem DECOR.pond
        const px = (mover.x - 186) / 132;
        const py = (mover.y - 588) / 42;
        const d = Math.hypot(px, py);
        if (d < 1) {
          mover.x = 186 + (px / (d || 1)) * 132;
          mover.y = 588 + (py / (d || 1)) * 42;
        }
      }
      if (Math.abs(dx) > 3) mover.left = dx < 0;
      return distance > 2;
    };

    const draw = (mover: Mover, y: number, scale: number, walking: boolean) => {
      const { el } = mover;
      if (!el) return;
      el.setAttribute("transform", `translate(${mover.x} ${y}) scale(${scale})`);
      el.querySelector("[data-flip]")?.setAttribute("transform", `scale(${mover.left ? -1 : 1} 1)`);
      el.toggleAttribute("data-walking", walking);
    };

    const moveWalker = (walker: Walker, dt: number) => {
      const walking = step(walker, walker.ride ? SPEED.ride : SPEED.walk, dt);
      const scale = depth(walker.y);
      const mount = walker.ride ? latest.current.herd.find((cow) => cow.id === walker.ride) : undefined;
      if (walker.ride && (!mount || mount.sleeping)) walker.ride = undefined;
      draw(walker, walker.y - (mount ? seatOf(mount.level) * scale : 0), scale, walking);
      walker.el?.toggleAttribute("data-ride", !!walker.ride);
      if (!walking && walker.arrive) {
        const { arrive } = walker;
        walker.arrive = undefined;
        arrive();
      }
      return walking;
    };

    const moveBeast = ({ id, level, sleeping }: HerdItem, dt: number, galloping: Set<string>) => {
      const beast = beastOf(id);
      const rider = riderOf(id)?.[1];
      let walking: boolean;
      let graze = false;
      if (rider) {
        Object.assign(beast, { x: rider.x, y: rider.y - 1, toX: rider.x, toY: rider.y - 1, left: rider.left, heldUntil: Date.now() + 2500 });
        walking = galloping.has(id);
      } else {
        const slot = slotOf(id);
        if (sleeping) {
          Object.assign(beast, { toX: BED.x, toY: BED.y, speed: SPEED.trot });
        } else if (beast.inBed) {
          const home = homeOf(id, slot);
          Object.assign(beast, { inBed: false, toX: home.x, toY: home.y, speed: SPEED.trot, slot, heldUntil: 0 });
          redraw(`${id}dậy${slot}`);
        } else if (Date.now() > beast.heldUntil && beast.slot !== slot) {
          beast.slot = slot;
          const plan = planOf(id, slot);
          if (plan) Object.assign(beast, { toX: plan.x, toY: plan.y, speed: SPEED.stroll });
        }
        walking = step(beast, beast.speed, dt);
        if (sleeping && !walking && !beast.inBed) {
          beast.inBed = true;
          redraw(`${id}ngủ${slot}`);
        }
        // Đứng không thì lâu lâu cúi xuống gặm cỏ
        graze = !walking && !sleeping && Date.now() > beast.heldUntil && random(`${id}g${slot}`) < 0.5;
      }
      const shape = shapeOf(level);
      // Tới gần cửa chuồng thì nhỏ lại cho vừa cửa
      const close = sleeping || beast.x < 330 ? clamp(Math.hypot(beast.x - BED.x, beast.y - BED.y) / 170, 0, 1) : 1;
      const door = Math.min(1, 0.5 / shape.size);
      const scale = depth(beast.y) * (door + (1 - door) * close);
      draw(beast, beast.y, scale, walking);
      beast.el?.toggleAttribute("data-graze", graze);
      const way = beast.left ? -1 : 1;
      beast.tag?.setAttribute("transform", beast.inBed
        ? `translate(${BED.x} 372)`
        : `translate(${beast.x + way * headX(level) * shape.size * scale} ${beast.y - (172 + 74 * shape.head) * shape.size * scale})`);
    };

    /** Con bò gần mình nhất trong tầm tay; đang cưỡi con nào thì là con đó */
    const nearest = (self: Walker) => {
      if (self.ride) return self.ride;
      let best: string | null = null;
      let least = Infinity;
      for (const { id, level, sleeping } of latest.current.herd) {
        if (sleeping) continue;
        const beast = beastOf(id);
        const slack = id === near ? 1.35 : 1;
        const dx = Math.abs(beast.x - self.x);
        const dy = Math.abs(beast.y - self.y);
        if (dx < (150 * shapeOf(level).size + 105) * slack && dy < 72 * slack && dx + dy < least) {
          best = id;
          least = dx + dy;
        }
      }
      return best;
    };

    const tick = (now: number) => {
      const dt = clamp((now - last) / 1000, 0.001, 0.05);
      last = now;
      const self = walkerOf(me);

      let x = 0;
      let y = 0;
      held.forEach((key) => {
        x += KEYS[key][0];
        y += KEYS[key][1];
      });
      if (x || y) {
        const to = inside(self.x + x * 70, self.y + y * 48);
        Object.assign(self, { toX: to.x, toY: to.y, arrive: undefined });
      }
      const galloping = new Set<string>();
      walkers.current.forEach((walker) => {
        if (moveWalker(walker, dt) && walker.ride) galloping.add(walker.ride);
      });
      latest.current.herd.forEach((cow) => moveBeast(cow, dt, galloping));
      latest.current.onStep(self.x, self.y);

      const beside = nearest(self);
      if (beside !== near && !self.arrive) {
        near = beside;
        latest.current.onNear(near);
      }

      const target = `${Math.round(self.toX)},${Math.round(self.toY)}`;
      if (target !== sent && now - sentAt > 120) {
        sent = target;
        sentAt = now;
        socket?.emit("cow:walk", { x: self.toX, y: self.toY });
      }

      // Máy quay bám theo mình; màn hình hẹp thì lại gần hơn
      const view = clamp(size.width * 0.96, 520, 1180);
      const high = (size.height / size.width) * view;
      const goal = clamp(self.x, view / 2, WORLD.width - view / 2);
      camera = camera === null ? goal : camera + (goal - camera) * (1 - Math.exp(-4 * dt));
      const left = camera - view / 2;
      const bottom = clamp(650 + (205 * view) / size.width, WORLD.height, 960); // chừa chỗ cho hàng nút bên dưới
      svg.setAttribute("viewBox", `${left} ${bottom - high} ${view} ${high}`);
      skyRef.current?.setAttribute("transform", `translate(${left + view / 2 - 500} 0)`);
      hillRef.current?.setAttribute("transform", `translate(${left * 0.55} 0)`);

      const next = [...walkers.current, ...beasts.current, ...latest.current.props.map((y, i) => [`p${i}`, { y }] as const)]
        .sort((a, b) => a[1].y - b[1].y)
        .map(([id]) => id)
        .join();
      if (next !== order) {
        order = next;
        redraw(next);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    const keyOf = (event: KeyboardEvent) => (event.key.length === 1 ? event.key.toLowerCase() : event.key);
    const onDown = (event: KeyboardEvent) => {
      const key = keyOf(event);
      if (!KEYS[key] || event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement).closest?.("input, textarea, [contenteditable]")) return;
      event.preventDefault();
      held.add(key);
    };
    const onUp = (event: KeyboardEvent) => held.delete(keyOf(event));
    const onBlur = () => held.clear();
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [me, socket, svgRef, skyRef, hillRef, walkerOf, beastOf, riderOf]);

  useEffect(() => {
    if (!socket) return;
    const onWalk = (data: { userId: string; x: number; y: number }) => {
      if (data.userId === me) return;
      const to = inside(data.x, data.y);
      Object.assign(walkerOf(data.userId), { toX: to.x, toY: to.y });
    };
    // Có người mới vào thì báo chỗ mình đang đứng, đang cưỡi con nào
    const onVisitors = () => {
      const self = walkerOf(me);
      socket.emit("cow:walk", { x: self.toX, y: self.toY });
      if (self.ride) socket.emit("cow:trick", { cow: self.ride, trick: "ride", line: "", x: self.x, y: self.y });
    };
    socket.on("cow:walk", onWalk);
    socket.on("cow:visitors", onVisitors);
    return () => {
      socket.off("cow:walk", onWalk);
      socket.off("cow:visitors", onVisitors);
    };
  }, [socket, me, walkerOf]);

  return { walkerOf, beastOf, riderOf, walkTo, hold, bolt };
};
