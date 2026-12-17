import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

// Trò giải trí nhỏ: bấm banh để tưng, kéo vợt để hứng. Không ai chơi thì cả hai tự về góc.
const GRAVITY = 1500;
const PAD_BOUNCE = 0.82;
const FLOOR_BOUNCE = 0.68;
const HIT_SPEED = 260; // chạm mạnh hơn mức này mới tính điểm
const MAX_SPEED = 1500;
const IDLE_MS = 2500;
const BEST_KEY = "ball-best";
const MOBILE = "(max-width: 650px)";

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const readBest = () => {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};

function createGame(ballEl: HTMLElement, padEl: HTMLElement, scoreEl: HTMLElement) {
  // scale/half/radius: cỡ vợt, nửa bề ngang mặt vợt, bán kính banh
  let scale = 1, half = 30, radius = 15, floor = 0, homeX = 0, homeY = 0;
  const ball = { x: 0, y: 0, vx: 0, vy: 0, spin: 0, squash: 0 };
  const pad = { x: 0, y: 0, vx: 0, vy: 0, targetX: 0, targetY: 0, held: false };
  let homing = true;
  let score = 0;
  let best = readBest();
  let frame = 0;
  let last = 0;
  let idleSince = 0;

  const measure = () => {
    const mobile = window.matchMedia(MOBILE).matches;
    const height = window.innerHeight;
    scale = mobile ? 0.7 : 0.86;
    half = 34 * scale;
    radius = mobile ? 11 : 14;
    if (mobile) {
      // Khe hẹp giữa khung nội dung và thanh menu dưới
      const dockTop = document.querySelector(".sx-dock")?.getBoundingClientRect().top ?? height - 75;
      homeX = window.innerWidth - 74;
      homeY = dockTop - 9;
      floor = dockTop;
    } else {
      homeX = 10 + half;
      homeY = height - 26;
      floor = height - 4;
    }
    ballEl.style.width = ballEl.style.height = `${radius * 2}px`;
  };

  const draw = () => {
    const tilt = pad.held ? clamp(pad.vx / 60, -14, 14) : 0;
    padEl.style.transform = `translate3d(${pad.x}px, ${pad.y}px, 0) rotate(${tilt}deg) scale(${scale})`;
    ballEl.style.transform =
      `translate3d(${ball.x - radius}px, ${ball.y - radius + ball.squash * radius}px, 0) ` +
      `scale(${1 + ball.squash * 0.6}, ${1 - ball.squash}) rotate(${ball.spin}deg)`;
    scoreEl.style.transform = `translate3d(${clamp(ball.x, 60, window.innerWidth - 60)}px, ${Math.max(ball.y - radius - 34, 8)}px, 0) translateX(-50%)`;
  };

  const showScore = (text: string) => {
    scoreEl.textContent = text;
    scoreEl.style.opacity = text ? "1" : "0";
  };

  const addPoint = () => {
    score += 1;
    if (score > best) {
      best = score;
      try {
        localStorage.setItem(BEST_KEY, String(best));
      } catch {
        /* ignore */
      }
    }
    showScore(`${score} · kỷ lục ${best}`);
  };

  const snapHome = () => {
    pad.x = pad.targetX = homeX;
    pad.y = pad.targetY = homeY;
    Object.assign(pad, { vx: 0, vy: 0 });
    Object.assign(ball, { x: homeX, y: homeY - radius, vx: 0, vy: 0, squash: 0 });
  };

  /** Cả hai lướt về góc; trả về true khi đã tới nơi. */
  const stepHome = (dt: number) => {
    const ease = 1 - Math.exp(-7 * dt);
    const ballY = homeY - radius;
    const dx = homeX - ball.x;
    pad.x += (homeX - pad.x) * ease;
    pad.y += (homeY - pad.y) * ease;
    ball.x += dx * ease;
    ball.y += (ballY - ball.y) * ease;
    ball.spin += ((dx * ease) / radius) * 57.3;
    ball.squash = 0;
    const far = Math.abs(homeX - pad.x) + Math.abs(homeY - pad.y) + Math.abs(homeX - ball.x) + Math.abs(ballY - ball.y);
    if (far > 1) return false;
    snapHome();
    return true;
  };

  const stepPlay = (dt: number) => {
    const before = ball.y + radius - pad.y;
    const padX = pad.x;
    const padY = pad.y;
    if (pad.held) {
      pad.x = pad.targetX;
      pad.y = pad.targetY;
    }
    pad.vx += (clamp((pad.x - padX) / dt, -MAX_SPEED, MAX_SPEED) - pad.vx) * 0.6;
    pad.vy += (clamp((pad.y - padY) / dt, -MAX_SPEED, MAX_SPEED) - pad.vy) * 0.6;

    ball.vy += GRAVITY * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.squash *= Math.exp(-14 * dt);

    let resting = false;
    const width = window.innerWidth;
    if (ball.x < radius || ball.x > width - radius) {
      ball.x = clamp(ball.x, radius, width - radius);
      ball.vx *= -0.8;
    }
    if (ball.y < radius) {
      ball.y = radius;
      ball.vy = Math.abs(ball.vy) * 0.6;
    }

    // Mặt vợt chỉ đỡ banh từ phía trên; so vị trí trước và sau nên vung nhanh cũng không lọt
    const after = ball.y + radius - pad.y;
    const offset = ball.x - pad.x;
    if (before <= 2 && after >= 0 && Math.abs(offset) < half + radius * 0.5) {
      const impact = ball.vy - pad.vy;
      ball.y = pad.y - radius;
      if (impact > 90) {
        ball.vy = clamp(pad.vy - impact * PAD_BOUNCE, -MAX_SPEED, MAX_SPEED);
        ball.vx += offset * 2 + pad.vx * 0.2;
        ball.squash = clamp(impact / 4000, 0, 0.3);
        if (impact > HIT_SPEED && pad.held) addPoint();
      } else {
        ball.vy = Math.min(pad.vy, 0);
        ball.vx += (pad.vx - ball.vx) * Math.min(1, 10 * dt);
        resting = true;
      }
    } else if (ball.y > floor - radius) {
      const impact = ball.vy;
      ball.y = floor - radius;
      ball.vy = impact > 90 ? -impact * FLOOR_BOUNCE : 0;
      ball.vx *= impact > 90 ? 0.9 : Math.exp(-2.2 * dt);
      if (impact > 90) ball.squash = clamp(impact / 4000, 0, 0.3);
      resting = impact <= 90;
      if (score) {
        showScore(`Rớt rồi! ${score} lần`);
        score = 0;
      }
    }
    ball.spin += ((ball.vx * dt) / radius) * 57.3;
    return resting && Math.abs(ball.vx) < 25;
  };

  const tick = (now: number) => {
    const dt = clamp((now - last) / 1000, 0.001, 1 / 30);
    last = now;
    if (homing) {
      if (stepHome(dt)) {
        draw();
        frame = 0;
        return;
      }
    } else if (!stepPlay(dt) || pad.held) {
      idleSince = now;
    } else if (now - idleSince > IDLE_MS) {
      homing = true;
      score = 0;
      showScore("");
    }
    draw();
    frame = requestAnimationFrame(tick);
  };

  const wake = () => {
    homing = false;
    idleSince = performance.now();
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const reset = () => {
    measure();
    pad.held = false;
    homing = true;
    score = 0;
    showScore("");
    snapHome();
    draw();
  };

  reset();
  ballEl.style.visibility = padEl.style.visibility = "visible";
  window.addEventListener("resize", reset);

  return {
    kick() {
      wake();
      // Tưng cao khoảng nửa màn hình, lệch nhẹ về phía giữa
      const toCenter = ball.x < window.innerWidth / 2 ? 1 : -1;
      ball.vy = -Math.sqrt(2 * GRAVITY * window.innerHeight * 0.5);
      ball.vx = toCenter * (30 + Math.random() * 130);
      ball.squash = 0.25;
    },
    grab(x: number, y: number) {
      const offsetX = pad.x - x;
      const offsetY = pad.y - y;
      pad.targetX = pad.x;
      pad.targetY = pad.y;
      pad.held = true;
      wake();
      return (moveX: number, moveY: number) => {
        pad.targetX = clamp(moveX + offsetX, half, window.innerWidth - half);
        pad.targetY = clamp(moveY + offsetY, 40, floor - 6);
      };
    },
    release() {
      pad.held = false;
    },
    destroy() {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", reset);
    },
  };
}

export const BallToy = () => {
  const ballRef = useRef<HTMLButtonElement>(null);
  const padRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<ReturnType<typeof createGame> | null>(null);
  const moveRef = useRef<((x: number, y: number) => void) | null>(null);

  useEffect(() => {
    if (!ballRef.current || !padRef.current || !scoreRef.current) return;
    const game = createGame(ballRef.current, padRef.current, scoreRef.current);
    gameRef.current = game;
    return () => game.destroy();
  }, []);

  const grab = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    moveRef.current = gameRef.current?.grab(event.clientX, event.clientY) ?? null;
  };
  const release = () => {
    if (!moveRef.current) return;
    moveRef.current = null;
    gameRef.current?.release();
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden print:hidden">
      <div
        ref={padRef}
        title="Kéo vợt để hứng banh"
        className="invisible absolute left-0 top-0 size-0 will-change-transform"
      >
        {/* Gốc toạ độ của vợt nằm giữa mặt lưới */}
        <div
          className="pointer-events-auto absolute -left-10 -top-3.5 h-9 w-28 cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={grab}
          onPointerMove={(event) => moveRef.current?.(event.clientX, event.clientY)}
          onPointerUp={release}
          onPointerCancel={release}
          onLostPointerCapture={release}
        >
          <svg viewBox="-40 -14 112 36" className="size-full overflow-visible drop-shadow-[2px_4px_3px_rgba(90,70,40,0.35)]" aria-hidden="true">
            <defs>
              <clipPath id="ball-toy-head"><ellipse rx="33" ry="10" /></clipPath>
            </defs>
            <path d="M30 4 L44 8 M27 7 L44 10" stroke="#7c2036" strokeWidth="3" strokeLinecap="round" />
            <path d="M43 9 L66 14" stroke="#4a3524" strokeWidth="7" strokeLinecap="round" />
            <path d="M48 7.5 l-1.5 5 M54 8.8 l-1.5 5 M60 10.1 l-1.5 5" stroke="#8a6a48" strokeWidth="1.2" />
            <ellipse rx="33" ry="10" fill="#fffaf0" fillOpacity=".75" />
            <g clipPath="url(#ball-toy-head)" stroke="#b9a98c" strokeWidth=".8">
              <path d="M-27 -10V10M-21 -10V10M-15 -10V10M-9 -10V10M-3 -10V10M3 -10V10M9 -10V10M15 -10V10M21 -10V10M27 -10V10" />
              <path d="M-33 -6H33M-33 -3H33M-33 0H33M-33 3H33M-33 6H33" />
            </g>
            <ellipse rx="33" ry="10" fill="none" stroke="#a02c4c" strokeWidth="3.6" />
            <path d="M-31 -4 A33 10 0 0 1 12 -9.8" fill="none" stroke="#e39aae" strokeWidth="1.1" strokeLinecap="round" />
          </svg>
        </div>
      </div>

      <button
        ref={ballRef}
        type="button"
        aria-label="Tưng banh"
        title="Bấm để tưng banh"
        className="pointer-events-auto invisible absolute left-0 top-0 cursor-pointer touch-none rounded-full will-change-transform focus-visible:outline-2 focus-visible:outline-offset-2"
        onPointerDown={(event) => event.button === 0 && gameRef.current?.kick()}
        onClick={(event) => event.detail === 0 && gameRef.current?.kick()}
      >
        <svg viewBox="0 0 30 30" className="size-full drop-shadow-[1px_2px_2px_rgba(90,70,40,0.4)]" aria-hidden="true">
          <defs>
            <radialGradient id="ball-toy-face" cx=".36" cy=".3" r=".8">
              <stop offset="0" stopColor="#f1f79a" />
              <stop offset=".55" stopColor="#cfdc45" />
              <stop offset="1" stopColor="#93a51f" />
            </radialGradient>
          </defs>
          <circle cx="15" cy="15" r="14.5" fill="url(#ball-toy-face)" />
          <path d="M5 4.8 C11.5 10 11.5 20 5 25.2 M25 4.8 C18.5 10 18.5 20 25 25.2" fill="none" stroke="#fffef2" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>

      <div
        ref={scoreRef}
        className="absolute left-0 top-0 whitespace-nowrap rounded-full bg-slate-900/85 px-3 py-1 text-xs font-semibold tabular-nums text-white opacity-0 transition-opacity"
      />
    </div>
  );
};
