// Trò bắn tàu 2 người. Ván đang chơi chỉ nằm trong bộ nhớ, không ghi database.
// Server giữ vị trí tàu của cả hai nên máy người chơi không thể xem trộm, và F5 vẫn chơi tiếp được.
const SIZE = 8;
const FLEET = [4, 3, 3, 2];
const INVITE_MS = 30_000;
const GONE_MS = 60_000;

const games = new Map(); // userId -> ván đang chơi (hai người trỏ chung một ván)
const invites = new Map(); // người rủ -> { to, timer }

const room = (userId) => `fleet:${userId}`;

const isShip = (cells) => {
  if (!Array.isArray(cells) || !cells.every((c) => Number.isInteger(c) && c >= 0 && c < SIZE * SIZE)) return false;
  const sameRow = cells.every((c) => Math.floor(c / SIZE) === Math.floor(cells[0] / SIZE));
  return cells.every((c, i) => i === 0 || c - cells[i - 1] === (sameRow ? 1 : SIZE));
};

const isFleet = (ships) =>
  Array.isArray(ships) &&
  ships.length === FLEET.length &&
  ships.every((cells, i) => isShip(cells) && cells.length === FLEET[i]) &&
  new Set(ships.flat()).size === FLEET.reduce((a, b) => a + b, 0);

const newSide = () => ({ fleet: null, shots: [], again: false });

const rivalOf = (game, userId) => game.players.find((id) => id !== userId);

const viewFor = (game, userId) => {
  const rivalId = rivalOf(game, userId);
  const me = game.sides[userId];
  const rival = game.sides[rivalId];
  const hit = new Set(me.shots.filter((s) => s.hit).map((s) => s.cell));
  const over = !!game.winner;
  return {
    rivalId,
    phase: over ? "over" : me.fleet && rival.fleet ? "play" : "place",
    ready: !!me.fleet,
    myTurn: !over && game.turn === userId,
    won: over ? game.winner === userId : null,
    fleet: me.fleet || [],
    shots: me.shots,
    rivalShots: rival.shots,
    sunk: (rival.fleet || []).filter((ship) => ship.every((c) => hit.has(c))),
    revealed: over ? rival.fleet : [],
    score: [game.score[userId], game.score[rivalId]],
    again: me.again,
    rivalAgain: rival.again,
  };
};

export const registerBattleship = (io, socket) => {
  const userId = String(socket.userId || "");
  if (!userId) return;

  const send = (game) => game.players.forEach((id) => io.to(room(id)).emit("fleet:state", viewFor(game, id)));

  const dropInvite = (from, reason) => {
    const invite = invites.get(from);
    if (!invite) return;
    clearTimeout(invite.timer);
    invites.delete(from);
    io.to(room(invite.to)).emit("fleet:uninvite", { from });
    if (reason) io.to(room(from)).emit("fleet:declined", { reason });
  };

  const start = (host, guest) => {
    dropInvite(host);
    dropInvite(guest);
    const game = {
      players: [host, guest],
      sides: { [host]: newSide(), [guest]: newSide() },
      score: { [host]: 0, [guest]: 0 },
      turn: Math.random() < 0.5 ? host : guest,
      winner: null,
    };
    games.set(host, game);
    games.set(guest, game);
    io.to(room(host)).emit("fleet:accepted");
    send(game);
  };

  const endGame = (id) => {
    const game = games.get(id);
    if (!game) return;
    game.players.forEach((player) => games.delete(player));
    io.to(room(id)).emit("fleet:state", null);
    io.to(room(rivalOf(game, id))).emit("fleet:left");
  };

  // Mở trang (hoặc F5): nhận lại ván đang chơi và lời mời đang chờ
  socket.on("fleet:sync", () => {
    socket.join(room(userId));
    const game = games.get(userId);
    socket.emit("fleet:state", game ? viewFor(game, userId) : null);
    for (const [from, invite] of invites) if (invite.to === userId) socket.emit("fleet:invite", { from });
  });

  socket.on("fleet:invite", (data, reply) => {
    const answer = typeof reply === "function" ? reply : () => {};
    const to = String(data?.to || "");
    if (!to || to === userId || games.has(userId) || games.has(to)) return answer("busy");
    if (!io.sockets.adapter.rooms.get(room(to))?.size) return answer("away");

    answer("ok");
    if (invites.get(to)?.to === userId) return start(to, userId); // hai người rủ nhau cùng lúc
    dropInvite(userId);
    invites.set(userId, { to, timer: setTimeout(() => dropInvite(userId, "timeout"), INVITE_MS) });
    io.to(room(to)).emit("fleet:invite", { from: userId });
  });

  socket.on("fleet:cancel", () => dropInvite(userId));

  socket.on("fleet:answer", (data) => {
    const from = String(data?.from || "");
    if (invites.get(from)?.to !== userId) return;
    if (data.ok && !games.has(from) && !games.has(userId)) start(from, userId);
    else dropInvite(from, "declined");
  });

  socket.on("fleet:place", (data) => {
    const game = games.get(userId);
    const side = game?.sides[userId];
    if (!side || side.fleet || !isFleet(data?.ships)) return;
    side.fleet = data.ships;
    send(game);
  });

  socket.on("fleet:fire", (data) => {
    const game = games.get(userId);
    if (!game || game.winner || game.turn !== userId) return;
    const me = game.sides[userId];
    const rivalId = rivalOf(game, userId);
    const { fleet } = game.sides[rivalId];
    const cell = data?.cell;
    if (!me.fleet || !fleet || !Number.isInteger(cell) || cell < 0 || cell >= SIZE * SIZE) return;
    if (me.shots.some((s) => s.cell === cell)) return;

    const hit = fleet.some((ship) => ship.includes(cell));
    me.shots.push({ cell, hit });
    if (!hit) game.turn = rivalId; // trúng thì được bắn tiếp
    if (me.shots.filter((s) => s.hit).length === fleet.flat().length) {
      game.winner = userId;
      game.score[userId] += 1;
    }
    send(game);
  });

  // Chơi lại khi cả hai cùng bấm; người thua đi trước
  socket.on("fleet:again", () => {
    const game = games.get(userId);
    if (!game?.winner) return;
    game.sides[userId].again = true;
    if (game.players.every((id) => game.sides[id].again)) {
      game.turn = rivalOf(game, game.winner);
      game.winner = null;
      game.players.forEach((id) => (game.sides[id] = newSide()));
    }
    send(game);
  });

  socket.on("fleet:quit", () => endGame(userId));

  socket.on("disconnect", () => {
    const gone = () => !io.sockets.adapter.rooms.get(room(userId))?.size;
    if (gone()) dropInvite(userId);
    if (games.has(userId)) setTimeout(() => gone() && endGame(userId), GONE_MS);
  });
};
