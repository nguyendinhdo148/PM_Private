import { Cow } from "../models/cow.js";
import {
  addCow, addFish, applyCare, COW_PRICES, cowTimers, cutPlot, dayOf, farmTimers, feedFish, GRASS_MAX, GRASS_PER_FEED,
  GROW_HOURS, HARVEST_COINS, HELPER_COINS, HOST_COINS, KINDS, levelOf, LOG_MAX, MAX_LEVEL, MILK_PRICE, milkCap, moodOf,
  OWNER_COINS, sellFish, settle, SHOP, stealAmount, titleOf, toggleItem, weekOf, xpFor,
} from "../libs/cow-rules.js";

// Lỗi do luật chơi (bò no rồi, thiếu xu...), hiện thẳng cho người chơi
class GameError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const handle = (action) => async (req, res) => {
  try {
    res.status(200).json(await action(req));
  } catch (error) {
    if (error instanceof GameError) return res.status(error.status).json({ message: error.message });
    console.error("Cow error:", error);
    res.status(500).json({ message: "Chuồng bò đang trục trặc, thử lại sau nhé" });
  }
};

const round1 = (value) => Math.round(value * 10) / 10;

const brief = (cow) => {
  const level = levelOf(cow.xp);
  return {
    id: String(cow._id), name: cow.name, coat: cow.coat, level, title: titleOf(level), sleeping: cow.sleeping,
    mood: Math.round(moodOf(cow.stats)), using: cow.using,
  };
};

const summary = (farm) => ({
  ownerId: String(farm.owner._id),
  ownerName: farm.owner.name,
  weekXp: farm.weekXp,
  cows: farm.cows.map(brief),
});

const cowView = (cow) => {
  const about = brief(cow);
  return {
    ...about,
    xp: Math.floor(cow.xp),
    levelXp: xpFor(about.level),
    nextXp: about.level < MAX_LEVEL ? xpFor(about.level + 1) : null,
    stats: Object.fromEntries(KINDS.map((kind) => [kind, Math.round(cow.stats[kind])])),
    milk: round1(cow.milk),
    milkCap: milkCap(about.level),
    milkPrice: MILK_PRICE,
    ...cowTimers(cow),
  };
};

const viewFor = (farm, userId) => {
  const mine = String(farm.owner._id) === userId;
  return {
    ...summary(farm),
    mine,
    cows: farm.cows.map(cowView),
    nextCowPrice: COW_PRICES[farm.cows.length] ?? null,
    grass: farm.grass,
    grassMax: GRASS_MAX,
    grassPerFeed: GRASS_PER_FEED,
    growMs: GROW_HOURS * 3_600_000,
    ...farmTimers(farm),
    using: farm.using,
    owned: mine ? farm.owned : [],
    log: [...farm.log].reverse().map(({ at, by, byName, kind, text }) => ({ at, by: String(by), byName, kind, text })),
  };
};

const load = async (ownerId) => {
  const farm = await Cow.findOne({ owner: ownerId }).populate("owner", "name profilePicture");
  if (!farm?.owner || !farm.cows.length) throw new GameError("Chuồng này chưa có bò", 404);
  settle(farm);
  return farm;
};

const cowIn = (farm, cowId) => {
  const cow = farm.cows.id(cowId);
  if (!cow) throw new GameError("Không thấy con bò này trong chuồng", 404);
  return cow;
};

/** Đọc, sửa rồi lưu; có người vừa sửa trước thì làm lại trên bản mới. */
const change = async (ownerId, edit) => {
  for (let attempt = 1; ; attempt++) {
    const farm = await load(ownerId);
    const result = await edit(farm);
    if (farm.log.length > LOG_MAX) farm.log = farm.log.slice(-LOG_MAX);
    try {
      await farm.save();
      return { farm, result };
    } catch (error) {
      if (error.name !== "VersionError" || attempt === 5) throw error;
    }
  }
};

const addLog = (farm, user, kind, text) => farm.log.push({ at: new Date(), by: user._id, byName: user.name, kind, text });

// Báo cho những ai đang đứng trong nông trại; cow = con vừa được chăm
const announce = (req, farm, kind, cow) => {
  const ownerId = String(farm.owner._id);
  req.app.get("io")?.to(`barn:${ownerId}`).emit("cow:changed", { ownerId, by: String(req.user._id), byName: req.user.name, kind, cow });
};

const reply = async (req, farm, extra = {}) => {
  const me = await Cow.findOne({ owner: req.user._id }).select("coins lastSteal").lean();
  return { farm: viewFor(farm, String(req.user._id)), coins: me?.coins ?? 0, canSteal: !!me && me.lastSteal !== dayOf(new Date()), ...extra };
};

const isMine = (req) => req.params.ownerId === String(req.user._id);

// Ai cũng phải nhận bò trước rồi mới qua nhà người khác
const needOwnCow = async (req) => {
  if (!(await Cow.exists({ owner: req.user._id }))) throw new GameError("Nhận một con bò cho mình trước đã nhé");
};

// Cộng xu cho người ghé chơi; tăng __v để không bị một lần lưu khác ghi đè
const pay = (userId, coins) => Cow.updateOne({ owner: userId }, { $inc: { coins, __v: 1 } });

// GET /cows — mọi nông trại, xếp theo điểm chăm trong tuần
export const getHerd = handle(async (req) => {
  const farms = (await Cow.find().select("-log").populate("owner", "name profilePicture")).filter((farm) => farm.owner && farm.cows.length);
  farms.forEach((farm) => settle(farm)); // chỉ tính để hiển thị, không lưu
  return {
    hasCow: farms.some((farm) => farm.owner._id.equals(req.user._id)),
    herd: farms.map(summary).sort((a, b) => b.weekXp - a.weekXp),
  };
});

// POST /cows — nhận bê con đầu tiên, hoặc mua thêm
export const adoptCow = handle(async (req) => {
  if (!(await Cow.exists({ owner: req.user._id }))) {
    try {
      await Cow.create({ owner: req.user._id, cows: [{ name: req.body.name, coat: req.body.coat }], week: weekOf(new Date()) });
    } catch (error) {
      if (error.code === 11000) throw new GameError("Bạn vừa nhận bò rồi mà");
      throw error;
    }
    return reply(req, await load(req.user._id));
  }
  const { farm } = await change(req.user._id, (doc) => {
    const refusal = addCow(doc, req.body);
    if (refusal) throw new GameError(refusal);
  });
  announce(req, farm, "look");
  return reply(req, farm);
});

// GET /cows/:ownerId
export const getCow = handle(async (req) => reply(req, await load(req.params.ownerId)));

// PATCH /cows/me — đổi tên, đổi màu
export const updateCow = handle(async (req) => {
  const { farm } = await change(req.user._id, (doc) => {
    const cow = cowIn(doc, req.body.cow);
    if (req.body.name) cow.name = req.body.name;
    if (req.body.coat) cow.coat = req.body.coat;
  });
  announce(req, farm, "look");
  return reply(req, farm);
});

// POST /cows/:ownerId/care
export const careCow = handle(async (req) => {
  const { kind, cow: cowId } = req.body;
  const mine = isMine(req);
  if (!mine) await needOwnCow(req);

  const { farm, result: grew } = await change(req.params.ownerId, (doc) => {
    const cow = cowIn(doc, cowId);
    const before = levelOf(cow.xp);
    const refusal = applyCare(doc, cow, kind);
    if (refusal) throw new GameError(refusal);
    doc.coins += mine ? OWNER_COINS : HOST_COINS;
    // Chủ nhà tự chăm thì không cần ghi, để nhật ký dành cho khách
    if (!mine) addLog(doc, req.user, kind, cow.name);
    return levelOf(cow.xp) > before;
  });
  if (!mine) await pay(req.user._id, HELPER_COINS);
  announce(req, farm, kind, cowId);
  return reply(req, farm, { earned: mine ? OWNER_COINS : HELPER_COINS, grew });
});

// POST /cows/:ownerId/harvest — cắt một luống cỏ, cỏ vào kho của chủ nhà
export const harvest = handle(async (req) => {
  const mine = isMine(req);
  if (!mine) await needOwnCow(req);

  const { farm } = await change(req.params.ownerId, (doc) => {
    const refusal = cutPlot(doc, req.body.plot);
    if (refusal) throw new GameError(refusal);
    if (mine) return;
    // Cắt liền mấy luống thì gộp thành một dòng nhật ký
    const last = doc.log[doc.log.length - 1];
    if (last?.kind === "harvest" && String(last.by) === String(req.user._id) && Date.now() - last.at < 3_600_000) {
      last.text = String(Number(last.text) + 1);
      last.at = new Date();
    } else addLog(doc, req.user, "harvest", "1");
  });
  if (!mine) await pay(req.user._id, HARVEST_COINS);
  announce(req, farm, "harvest");
  return reply(req, farm);
});

// POST /cows/:ownerId/sleep — cho vào chuồng ngủ hoặc gọi dậy
export const sleepCow = handle(async (req) => {
  const { sleeping, cow: cowId } = req.body;
  const kind = sleeping ? "sleep" : "wake";
  const { farm } = await change(req.params.ownerId, (doc) => {
    const cow = cowIn(doc, cowId);
    if (cow.sleeping === sleeping) throw new GameError(sleeping ? "Bò ngủ rồi mà" : "Bò dậy rồi mà");
    cow.sleeping = sleeping;
    if (!isMine(req)) addLog(doc, req.user, kind, cow.name);
  });
  announce(req, farm, kind, cowId);
  return reply(req, farm);
});

// POST /cows/me/fish — mua cá thả vào ao
export const buyFish = handle(async (req) => {
  const { farm } = await change(req.user._id, (doc) => {
    const refusal = addFish(doc, req.body.kind);
    if (refusal) throw new GameError(refusal);
  });
  announce(req, farm, "look");
  return reply(req, farm);
});

// POST /cows/me/fish/sell — bán cá đã lớn
export const sellGrownFish = handle(async (req) => {
  const { farm, result } = await change(req.user._id, (doc) => {
    const sold = sellFish(doc);
    if (!sold.count) throw new GameError("Chưa có con cá nào đủ lớn");
    return sold;
  });
  announce(req, farm, "look");
  return reply(req, farm, result);
});

// POST /cows/:ownerId/fish/feed — rải thức ăn cho cá, khách cũng làm giùm được
export const feedPond = handle(async (req) => {
  const mine = isMine(req);
  if (!mine) await needOwnCow(req);
  const { farm } = await change(req.params.ownerId, (doc) => {
    const refusal = feedFish(doc);
    if (refusal) throw new GameError(refusal);
    if (!mine) addLog(doc, req.user, "fish");
  });
  if (!mine) await pay(req.user._id, HARVEST_COINS);
  announce(req, farm, "fish");
  return reply(req, farm);
});

// POST /cows/me/milk — vắt hết sữa một con đem bán
export const milkCow = handle(async (req) => {
  const { farm, result: earned } = await change(req.user._id, (doc) => {
    const cow = cowIn(doc, req.body.cow);
    if (cow.sleeping) throw new GameError("Suỵt, bò đang ngủ. Gọi dậy rồi hãy vắt");
    if (cow.milk < 1) throw new GameError("Chưa đủ 1 lít, chờ thêm chút nữa nhé");
    const coins = Math.round(cow.milk * MILK_PRICE);
    doc.coins += coins;
    cow.milk = 0;
    return coins;
  });
  announce(req, farm, "milk", req.body.cow);
  return reply(req, farm, { earned });
});

// POST /cows/:ownerId/steal — vắt trộm, mỗi ngày một lần
export const stealMilk = handle(async (req) => {
  const { ownerId } = req.params;
  if (isMine(req)) throw new GameError("Sữa nhà mình thì cần gì trộm");
  await needOwnCow(req);
  if (cowIn(await load(ownerId), req.body.cow).milk < 1) throw new GameError("Bò này chưa có sữa để trộm");

  // Giữ lượt trước rồi mới lấy sữa: bấm nhanh hai lần cũng chỉ được một
  const today = dayOf(new Date());
  const turn = await Cow.findOneAndUpdate(
    { owner: req.user._id, lastSteal: { $ne: today } },
    { $set: { lastSteal: today }, $inc: { __v: 1 } },
  );
  if (!turn) throw new GameError("Hôm nay trộm rồi, mai quay lại nhé");

  const { farm, result: litres } = await change(ownerId, (doc) => {
    const cow = cowIn(doc, req.body.cow);
    const amount = stealAmount(cow.milk);
    cow.milk -= amount;
    addLog(doc, req.user, "steal", `${amount}`.replace(".", ","));
    return amount;
  });
  const earned = Math.max(1, Math.round(litres * MILK_PRICE));
  await pay(req.user._id, earned);
  announce(req, farm, "steal", req.body.cow);
  return reply(req, farm, { earned, litres });
});

// POST /cows/:ownerId/note — để lại lời nhắn
export const leaveNote = handle(async (req) => {
  const { farm } = await change(req.params.ownerId, (doc) => addLog(doc, req.user, "note", req.body.text));
  announce(req, farm, "note");
  return reply(req, farm);
});

// POST /cows/me/items — chưa có thì mua rồi dùng luôn, có rồi thì bật / tắt
export const useItem = handle(async (req) => {
  const { item, cow: cowId } = req.body;
  const { farm } = await change(req.user._id, (doc) => {
    if (!doc.owned.includes(item)) {
      const { price } = SHOP[item];
      if (doc.coins < price) throw new GameError(`Còn thiếu ${price - doc.coins} xu nữa`);
      doc.coins -= price;
      doc.owned.push(item);
    }
    toggleItem(doc, cowIn(doc, cowId), item);
  });
  announce(req, farm, "look");
  return reply(req, farm);
});

/** Ai đang đứng trong chuồng nào, để hai người ghé cùng lúc thì thấy nhau. */
export const registerBarn = (io, socket) => {
  const tell = async (ownerId) => {
    const room = `barn:${ownerId}`;
    const sockets = await io.in(room).fetchSockets();
    io.to(room).emit("cow:visitors", { ownerId, users: [...new Set(sockets.map((s) => String(s.userId)))] });
  };
  const leave = () => {
    const ownerId = socket.data.barn;
    if (!ownerId) return;
    socket.data.barn = null;
    socket.leave(`barn:${ownerId}`);
    tell(ownerId).catch(() => {});
  };
  socket.on("cow:enter", async (ownerId) => {
    if (typeof ownerId !== "string" || !/^[a-f\d]{24}$/i.test(ownerId)) return;
    leave();
    socket.data.barn = ownerId;
    await socket.join(`barn:${ownerId}`);
    tell(ownerId).catch(() => {});
  });
  // Nhân vật đi tới đâu thì báo cho người cùng chuồng
  socket.on("cow:walk", (data) => {
    const { x, y } = data ?? {};
    if (!socket.data.barn || !Number.isFinite(x) || !Number.isFinite(y)) return;
    socket.to(`barn:${socket.data.barn}`).emit("cow:walk", { userId: String(socket.userId), x, y });
  });
  // Bò làm trò, bị sút, được hôn, được cưỡi: ai đứng cùng chuồng cũng thấy
  // x, y = chỗ con bò đang đứng, để máy nào cũng thấy giống nhau
  socket.on("cow:trick", (data) => {
    const { cow, trick, line = "", x, y } = data ?? {};
    if (!socket.data.barn || [cow, trick, line].some((text) => typeof text !== "string")) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    socket.to(`barn:${socket.data.barn}`).emit("cow:trick", {
      userId: String(socket.userId), cow: cow.slice(0, 24), trick: trick.slice(0, 20), line: line.slice(0, 90), x, y,
    });
  });
  socket.on("cow:leave", leave);
  socket.on("disconnect", leave);
};
