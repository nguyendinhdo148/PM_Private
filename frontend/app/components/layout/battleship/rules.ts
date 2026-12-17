// Luật bắn tàu dùng ở phía web: xếp tàu, ván chơi với máy. Ván 2 người do server giữ (backend/src/libs/battleship.js).
export const SIZE = 8;
export const FLEET = [4, 3, 3, 2];

export interface Ship {
  x: number;
  y: number;
  len: number;
  vertical: boolean;
}

export interface Shot {
  cell: number;
  hit: boolean;
}

/** Những gì một người chơi được thấy */
export interface GameView {
  rivalId: string | null; // null = chơi với máy
  phase: "place" | "play" | "over";
  ready: boolean;
  myTurn: boolean;
  won: boolean | null;
  fleet: number[][];
  shots: Shot[];
  rivalShots: Shot[];
  sunk: number[][];
  revealed: number[][];
  score: [number, number];
  again: boolean;
  rivalAgain: boolean;
}

const OPEN_EVENT = "battleship:open";

/** Mở trò bắn tàu từ bất kỳ đâu trong khung trang: có userId thì rủ người đó, không thì chơi với máy. */
export const openBattleship = (userId?: string) =>
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: userId }));

export const onOpenBattleship = (handler: (userId?: string) => void) => {
  const listener = (event: Event) => handler((event as CustomEvent<string | undefined>).detail ?? undefined);
  window.addEventListener(OPEN_EVENT, listener);
  return () => window.removeEventListener(OPEN_EVENT, listener);
};

export const cellName = (cell: number) => `${String.fromCharCode(65 + (cell % SIZE))}${Math.floor(cell / SIZE) + 1}`;

export const cellsOf = ({ x, y, len, vertical }: Ship) =>
  Array.from({ length: len }, (_, i) => (vertical ? (y + i) * SIZE + x : y * SIZE + x + i));

export const shipOf = (cells: number[]): Ship => ({
  x: cells[0] % SIZE,
  y: Math.floor(cells[0] / SIZE),
  len: cells.length,
  vertical: cells[1] - cells[0] === SIZE,
});

const fits = (ship: Ship) =>
  ship.x >= 0 && ship.y >= 0 && ship.x + (ship.vertical ? 1 : ship.len) <= SIZE && ship.y + (ship.vertical ? ship.len : 1) <= SIZE;

export const canPlace = (ship: Ship, others: Ship[]) => {
  if (!fits(ship)) return false;
  const taken = new Set(others.flatMap(cellsOf));
  return cellsOf(ship).every((cell) => !taken.has(cell));
};

const pick = (n: number) => Math.floor(Math.random() * n);

export const randomFleet = () => {
  const ships: Ship[] = [];
  for (const len of FLEET) {
    let ship: Ship;
    do ship = { x: pick(SIZE), y: pick(SIZE), len, vertical: Math.random() < 0.5 };
    while (!canPlace(ship, ships));
    ships.push(ship);
  }
  return ships;
};

/** Xoay tàu quanh đầu tàu; vướng thì dịch tới chỗ gần nhất còn trống. */
export const rotateShip = (ship: Ship, others: Ship[]) => {
  const turned = { ...ship, vertical: !ship.vertical };
  const options: Ship[] = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) options.push({ ...turned, x, y });
  const distance = (s: Ship) => Math.abs(s.x - ship.x) + Math.abs(s.y - ship.y);
  return options.filter((s) => canPlace(s, others)).sort((a, b) => distance(a) - distance(b))[0] ?? ship;
};

export const sunkShips = (fleet: number[][], shots: Shot[]) => {
  const hit = new Set(shots.filter((s) => s.hit).map((s) => s.cell));
  return fleet.filter((ship) => ship.every((cell) => hit.has(cell)));
};

/** Máy bắn: chọn ô có nhiều khả năng giấu tàu nhất, ưu tiên cạnh chỗ vừa trúng. */
export const botShot = (shots: Shot[], fleet: number[][]) => {
  const sunk = sunkShips(fleet, shots);
  const closed = new Set([...shots.filter((s) => !s.hit).map((s) => s.cell), ...sunk.flat()]);
  const wounded = new Set(shots.filter((s) => s.hit && !closed.has(s.cell)).map((s) => s.cell));
  const left = [...FLEET];
  sunk.forEach((ship) => left.splice(left.indexOf(ship.length), 1));

  const weight = Array<number>(SIZE * SIZE).fill(0);
  for (const len of left)
    for (const vertical of [true, false])
      for (let y = 0; y < SIZE; y++)
        for (let x = 0; x < SIZE; x++) {
          const ship = { x, y, len, vertical };
          if (!fits(ship)) continue;
          const cells = cellsOf(ship);
          if (cells.some((cell) => closed.has(cell))) continue;
          const touching = cells.filter((cell) => wounded.has(cell)).length;
          cells.forEach((cell) => {
            if (!wounded.has(cell)) weight[cell] += 1 + touching * touching * 40;
          });
        }
  const best = Math.max(...weight);
  // Lúc dò thì không phải lần nào cũng chọn ô tốt nhất, để người chơi còn cửa thắng
  const floor = wounded.size ? best : best * 0.6;
  const options = weight.flatMap((value, cell) => (value > 0 && value >= floor ? [cell] : []));
  return options[pick(options.length)];
};
