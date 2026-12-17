// Luật nuôi bò: hàm thuần, không đụng database. Chỉnh số ở đây là đổi được nhịp chơi.
export const COATS = ["milk", "gold", "cocoa", "berry"];

// up: cộng bao nhiêu điểm chỉ số · down: mỗi giờ tụt bao nhiêu · again: lúc đầy thì mấy phút sau làm lại được
export const CARE = {
  food: { up: 40, down: 8, again: 15, full: "Bò no căng bụng rồi" },
  water: { up: 45, down: 10, again: 10, full: "Bò hết khát rồi" },
  clean: { up: 50, down: 6, again: 20, full: "Bò đang thơm tho lắm rồi" },
  joy: { up: 25, down: 12, again: 5, full: "Bò vui lắm rồi, để nó nghỉ chút" },
};
export const KINDS = Object.keys(CARE);
const readyAt = (kind) => 100 - (CARE[kind].down * CARE[kind].again) / 60; // từ mức này trở xuống là chăm được
const SLEEP_PACE = 0.35; // lúc ngủ thì đói, khát, dơ chậm lại

// Cấp 1 → 30
export const MAX_LEVEL = 30;
export const MILK_LEVEL = 4;
const TITLES = [[30, "Bò huyền thoại"], [25, "Bò chúa"], [18, "Bò mộng"], [10, "Bò trưởng thành"], [MILK_LEVEL, "Bò tơ"], [1, "Bê con"]];

/** Tổng điểm cần có để đạt một cấp: mỗi cấp sau cần nhiều hơn cấp trước 6 điểm */
export const xpFor = (level) => (level - 1) * 10 + 3 * level * (level - 1);
export const levelOf = (xp) => {
  let level = 1;
  while (level < MAX_LEVEL && xp >= xpFor(level + 1)) level += 1;
  return level;
};
export const titleOf = (level) => TITLES.find(([from]) => level >= from)[1];

/** Lít sữa mỗi giờ khi bò vui hết cỡ, và sức chứa của bình */
const milkRate = (level) => (level < MILK_LEVEL ? 0 : 3 + level * 0.3);
export const milkCap = (level) => Math.round(6 + level * 0.5);

export const CARE_XP = 5;
const CALF_XP = 20; // bê tự lớn thêm mỗi giờ, nên chăm vừa vừa thì 2 đến 3 tiếng là có sữa
export const COW_PRICES = [0, 60, 150, 300]; // con thứ mấy thì giá bấy nhiêu
export const OWNER_COINS = 2;
export const HELPER_COINS = 5;
export const HOST_COINS = 3; // chủ nhà cũng được thưởng khi có người chăm giùm
export const MILK_PRICE = 3;
export const NOTE_MAX = 120;
export const LOG_MAX = 40;

// Đồng cỏ: cắt xong thì tự mọc lại
export const PLOTS = 8;
export const GROW_HOURS = 0.5;
export const GRASS_PER_FEED = 3;
export const GRASS_MAX = 30;
export const HARVEST_COINS = 1; // thưởng khách cắt cỏ giùm, mỗi luống

// Cá nuôi trong ao: mua cá con, lớn rồi thì bán
export const FISH = {
  gold: { price: 10, sell: 18, minutes: 20 },
  carp: { price: 20, sell: 38, minutes: 60 },
  koi: { price: 45, sell: 95, minutes: 180 },
};
export const FISH_MAX = 8;
const FEED_AGAIN = 10; // phút
const FEED_BOOST = 10; // mỗi lần rải thức ăn, cá lớn nhanh thêm bấy nhiêu phút

// slot: món mặc được (mỗi chỗ một món) · decor: đồ trang trí chuồng (bày bao nhiêu cũng được)
export const SHOP = {
  bow: { price: 25, slot: "neck" },
  bell: { price: 30, slot: "neck" },
  scarf: { price: 40, slot: "neck" },
  nonla: { price: 40, slot: "head" },
  flowers: { price: 50, slot: "head" },
  crown: { price: 250, slot: "head" },
  shades: { price: 60, slot: "face" },
  sunflowers: { price: 40, slot: "decor" },
  lantern: { price: 70, slot: "decor" },
  scarecrow: { price: 80, slot: "decor" },
  pond: { price: 100, slot: "decor" },
  tree: { price: 120, slot: "decor" },
  rainbow: { price: 180, slot: "decor" },
};

const HOUR = 3_600_000;
const MINUTE = 60_000;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round1 = (value) => Math.round(value * 10) / 10;

export const moodOf = (stats) => KINDS.reduce((sum, kind) => sum + stats[kind], 0) / KINDS.length;

/** Ngày theo giờ Việt Nam, dạng 2026-12-18 */
export const dayOf = (date) => new Date(date.getTime() + 7 * HOUR).toISOString().slice(0, 10);

/** Ngày thứ Hai của tuần (giờ Việt Nam) */
export const weekOf = (date) => {
  const local = new Date(date.getTime() + 7 * HOUR);
  const sinceMonday = (local.getUTCDay() + 6) % 7;
  return new Date(local.getTime() - sinceMonday * 24 * HOUR).toISOString().slice(0, 10);
};

/** Cho một nhúm thời gian (giờ) trôi qua: chỉ số tụt, bê tự lớn, sữa đầy dần. Bò khá vui thì mới lớn, mới ra sữa. */
const pass = (state, hours) => {
  const level = levelOf(state.xp);
  const mood = moodOf(state.stats);
  if (mood >= 35) {
    if (level < MILK_LEVEL) state.xp += CALF_XP * hours;
    state.milk = clamp(state.milk + milkRate(level) * (mood / 100) * hours, 0, milkCap(level));
  }
  for (const kind of KINDS) {
    const change = state.sleeping && kind === "joy" ? 8 : -CARE[kind].down * (state.sleeping ? SLEEP_PACE : 1);
    state.stats[kind] = clamp(state.stats[kind] + change * hours, 0, 100);
  }
};

/** Bản sao để tính thử, không đụng tới dữ liệu thật */
const copyOf = (cow) => ({ xp: cow.xp, milk: cow.milk, sleeping: cow.sleeping, stats: Object.fromEntries(KINDS.map((kind) => [kind, cow.stats[kind]])) });

/** Cập nhật cả chuồng tới thời điểm hiện tại. Bỏ bê thì bò chỉ buồn, gầy và dơ chứ không chết. */
export const settle = (farm, now = new Date()) => {
  const total = Math.min(24 * 7, Math.max(0, (now - farm.settledAt) / HOUR)); // quá một tuần thì đã chạm đáy
  for (const cow of farm.cows) {
    const state = copyOf(cow);
    for (let hours = total; hours > 0; hours -= 0.25) pass(state, Math.min(0.25, hours));
    cow.xp = state.xp;
    cow.milk = state.milk;
    for (const kind of KINDS) cow.stats[kind] = state.stats[kind];
  }
  farm.settledAt = now;
  const week = weekOf(now);
  if (farm.week !== week) {
    farm.week = week;
    farm.weekXp = 0;
  }
};

const fishLeft = (fish, now) => Math.max(0, fish.at.getTime() + FISH[fish.kind].minutes * MINUTE - now.getTime());

/** Còn bao lâu (mili giây) nữa thì cần chăm lại, có sữa. Web dùng để đếm ngược. */
export const cowTimers = (cow) => {
  const pace = cow.sleeping ? SLEEP_PACE : 1;
  const careIn = Object.fromEntries(
    KINDS.map((kind) => {
      const over = cow.stats[kind] - readyAt(kind);
      return [kind, over <= 0 ? 0 : Math.ceil((over / (CARE[kind].down * pace)) * HOUR) + 500];
    }),
  );
  // Chạy thử tương lai với mức vui tụt dần; quá một ngày vẫn chưa được thì coi như không có
  const step = 1 / 30;
  const future = copyOf(cow);
  const full = () => levelOf(future.xp) >= MILK_LEVEL && future.milk >= milkCap(levelOf(future.xp));
  let milkIn = cow.milk >= 1 ? 0 : null;
  let milkFullIn = full() ? 0 : null;
  for (let hours = step; hours <= 24 && milkFullIn === null && moodOf(future.stats) >= 35; hours += step) {
    pass(future, step);
    if (milkIn === null && future.milk >= 1) milkIn = hours * HOUR;
    if (full()) milkFullIn = hours * HOUR;
  }
  return { careIn, milkIn, milkFullIn };
};

/** Thời gian của đồng cỏ và ao cá */
export const farmTimers = (farm, now = new Date()) => ({
  plotIn: Array.from({ length: PLOTS }, (_, i) => Math.max(0, (farm.plots[i]?.getTime() ?? 0) + GROW_HOURS * HOUR - now.getTime())),
  fish: farm.fish.map((fish) => ({ kind: fish.kind, left: fishLeft(fish, now), total: FISH[fish.kind].minutes * MINUTE })),
  fishFeedIn: Math.max(0, (farm.fishFedAt?.getTime() ?? 0) + FEED_AGAIN * MINUTE - now.getTime()),
});

/** Chăm một lượt. Trả về câu báo nếu bò chưa cần. */
export const applyCare = (farm, cow, kind) => {
  if (cow.sleeping) return "Suỵt, bò đang ngủ. Gọi dậy rồi hãy chăm";
  if (cow.stats[kind] > readyAt(kind) + 0.01) return CARE[kind].full;
  if (kind === "food") {
    if (farm.grass < GRASS_PER_FEED) return `Cần ${GRASS_PER_FEED} bó cỏ, ra đồng cắt thêm nhé`;
    farm.grass -= GRASS_PER_FEED;
  }
  cow.stats[kind] = clamp(cow.stats[kind] + CARE[kind].up, 0, 100);
  cow.xp += CARE_XP;
  farm.weekXp += CARE_XP;
  return null;
};

/** Dắt thêm một bê con về: con đầu miễn phí, càng nhiều càng đắt */
export const addCow = (farm, { name, coat }) => {
  if (farm.cows.length >= COW_PRICES.length) return `Chuồng chỉ đủ chỗ cho ${COW_PRICES.length} con thôi`;
  const price = COW_PRICES[farm.cows.length];
  if (farm.coins < price) return `Còn thiếu ${price - farm.coins} xu nữa`;
  farm.coins -= price;
  farm.cows.push({ name, coat });
  return null;
};

const needPond = (cow) => (cow.owned.includes("pond") ? null : "Mua ao trong tiệm trước đã nhé");

/** Mua cá con thả vào ao */
export const addFish = (cow, kind, now = new Date()) => {
  const refusal = needPond(cow);
  if (refusal) return refusal;
  if (cow.fish.length >= FISH_MAX) return `Ao chỉ nuôi được ${FISH_MAX} con thôi`;
  const { price } = FISH[kind];
  if (cow.coins < price) return `Còn thiếu ${price - cow.coins} xu nữa`;
  cow.coins -= price;
  cow.fish.push({ kind, at: now });
  return null;
};

/** Rải thức ăn: cả ao lớn nhanh thêm một chút */
export const feedFish = (cow, now = new Date()) => {
  const refusal = needPond(cow);
  if (refusal) return refusal;
  if (!cow.fish.length) return "Ao chưa có con cá nào";
  if (now - (cow.fishFedAt ?? 0) < FEED_AGAIN * MINUTE) return "Cá vừa ăn xong, lát nữa nhé";
  cow.fishFedAt = now;
  cow.fish = cow.fish.map(({ kind, at }) => ({ kind, at: new Date(at.getTime() - FEED_BOOST * MINUTE) }));
  return null;
};

/** Bán hết cá đã lớn, trả về số con và số xu */
export const sellFish = (cow, now = new Date()) => {
  const grown = cow.fish.filter((fish) => fishLeft(fish, now) === 0);
  const earned = grown.reduce((sum, fish) => sum + FISH[fish.kind].sell, 0);
  cow.fish = cow.fish.filter((fish) => fishLeft(fish, now) > 0).map(({ kind, at }) => ({ kind, at }));
  cow.coins += earned;
  return { count: grown.length, earned };
};

/** Cắt một luống cỏ. Trả về câu báo nếu chưa cắt được. */
export const cutPlot = (cow, plot, now = new Date()) => {
  if (cow.grass >= GRASS_MAX) return "Kho cỏ đầy rồi, cho bò ăn bớt đã";
  while (cow.plots.length < PLOTS) cow.plots.push(new Date(0));
  if (now - cow.plots[plot] < GROW_HOURS * HOUR) return "Luống này cỏ còn non";
  cow.plots.set(plot, now);
  cow.grass += 1;
  return null;
};

/** Mỗi lần vắt trộm được 15% số sữa, nhiều nhất 1,5 lít */
export const stealAmount = (milk) => round1(Math.min(milk * 0.15, 1.5));

/** Đồ trang trí thì bày ra hoặc cất đi. Đồ mặc thì con này mặc, con khác phải cởi; bấm lại là cởi ra. */
export const toggleItem = (farm, cow, item) => {
  const { slot } = SHOP[item];
  if (slot === "decor") {
    farm.using = farm.using.includes(item) ? farm.using.filter((id) => id !== item) : [...farm.using, item];
    return;
  }
  const wearing = cow.using.includes(item);
  for (const other of farm.cows) if (other.using.includes(item)) other.using = other.using.filter((id) => id !== item);
  if (!wearing) cow.using = [...cow.using.filter((id) => SHOP[id]?.slot !== slot), item];
};
