import type { CSSProperties } from "react";
import type { Play } from "./cow-talk";
import { headX, shapeOf } from "./cow-art";
import type { CareKind } from "./use-farm";

// Chỗ đứng và góc tay khi làm gì đó với bò. Tính theo cỡ bò để tay người vừa tới miệng, tới lưng.

export const WORLD = { width: 1760, height: 770, top: 456, bottom: 668 };
export const BED = { x: 150, y: 446 }; // cửa chuồng

/** Đứng càng xa càng nhỏ */
export const depth = (y: number) => 0.84 + ((y - WORLD.top) / (WORLD.bottom - WORLD.top)) * 0.16;

export type Job = CareKind | "milk" | "ride" | Play;
export const PLACES = {
  fish: { x: 346, y: 604, left: true },
  barn: { x: 276, y: 470, left: true },
  field: { x: 1104, y: 588, left: false },
  home: { x: 372, y: 620, left: false },
};
export type Place = keyof typeof PLACES;

const ARM = 34;
const FRONT = 14; // người đứng nhích ra trước bò một chút
const SHOULDER = 70;

/** Góc nâng tay (0 = buông thõng) để bàn tay lên tới độ cao h */
const lift = (h: number) => Math.acos(Math.max(-0.8, Math.min(0.8, (SHOULDER - h) / ARM)));
const anglesOf = (level: number) => {
  const { size, head, bow } = shapeOf(level);
  return { reach: lift((168 - bow - 34 * head) * size), pet: lift((168 - 6 * head) * size) };
};

/** Đứng trước mặt bò hay đứng phía sau, bên hông */
const facing = (job: Job) => ["food", "water", "joy", "pet", "kiss"].includes(job);

interface Standing {
  x: number;
  y: number;
  left: boolean;
}

const placeOf = (job: Job, cow: Standing, level: number): Standing => {
  const { size, head, grown } = shapeOf(level);
  const { reach, pet } = anglesOf(level);
  const k = depth(cow.y);
  const face = (headX(level) + 40 * head) * size;
  const offset = {
    food: face + 34 * size + Math.sin(reach) * ARM + 22,
    water: face + 34 * size + Math.sin(reach) * ARM + 16,
    joy: face + Math.sin(pet) * ARM + 5,
    pet: face + Math.sin(pet) * ARM + 5,
    kiss: face + 22,
    clean: -62 * size - 38,
    milk: -42 * size - 68,
    kick: -120 * (0.84 + grown * 0.16) * size - 40,
    ride: -10,
  }[job];
  const dir = cow.left ? -1 : 1;
  const y = cow.y + (({ clean: 40, milk: 30, kick: 6, ride: 22 } as Partial<Record<Job, number>>)[job] ?? FRONT);
  return { x: cow.x + dir * offset * k, y, left: facing(job) ? !cow.left : cow.left };
};

/** Bò đứng sát mép thì cho nó quay lại, kẻo người phải đứng dưới ao hay trong chuồng */
export const standFor = (job: Job, cow: Standing, level: number) => {
  const spot = placeOf(job, cow, level);
  if (spot.x >= 345 && spot.x <= 1300) return { spot, cowLeft: cow.left };
  return { spot: placeOf(job, { ...cow, left: !cow.left }, level), cowLeft: !cow.left };
};

export const facesLeft = (job: Job, cowLeft: boolean) => (facing(job) ? !cowLeft : cowLeft);

/** Góc tay cho nhân vật đang chăm con bò cỡ này, dùng trong farm.css */
export const armVars = (level: number) => {
  const { size, grown } = shapeOf(level);
  const { reach, pet } = anglesOf(level);
  const degrees = (angle: number) => `${(-angle * 180) / Math.PI}deg`;
  return {
    "--reach": degrees(reach),
    "--pet": degrees(pet),
    "--scrub": `${-75 - 65 * grown}deg`,
    "--tip": `${-Math.max(-40, Math.min(90, 168 * size - 128))}px`,
  };
};
export const bowVar = (level: number) => ({ "--bow": `${shapeOf(level).bow}px` }) as CSSProperties;

/** Ngồi trên lưng bò thì bàn chân cách đất bao nhiêu */
export const seatOf = (level: number) => 172 * shapeOf(level).size - 44;
