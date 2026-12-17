import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { usePresence } from "@/provider/presence-context";
import { botShot, cellsOf, onOpenBattleship, randomFleet, sunkShips, type GameView, type Ship, type Shot } from "./rules";

const BOT_DELAY = 900;

const soloStart = (score: [number, number] = [0, 0], myTurn = true): GameView => ({
  rivalId: null, phase: "place", ready: false, myTurn, won: null, fleet: [], shots: [], rivalShots: [],
  sunk: [], revealed: [], score, again: false, rivalAgain: false,
});

// Ván với máy chạy ngay trên web; ván 2 người thì server giữ và gửi GameView về.
export const useBattleship = () => {
  const { socket, getPresence } = usePresence();
  const [view, setView] = useState<GameView | null>(null);
  const [open, setOpen] = useState(false);
  const [incoming, setIncoming] = useState<string | null>(null);
  const [outgoing, setOutgoing] = useState<string | null>(null);
  const botFleet = useRef<number[][]>([]);
  const viewRef = useRef(view);
  viewRef.current = view;

  const shortName = (id?: string | null) => (id ? getPresence(id)?.name?.trim().split(/\s+/).pop() || "Đối thủ" : "Máy");
  const nameRef = useRef(shortName);
  nameRef.current = shortName;

  const startSolo = useCallback((score?: [number, number], myTurn?: boolean) => {
    botFleet.current = randomFleet().map(cellsOf);
    setView(soloStart(score, myTurn));
    setOpen(true);
  }, []);

  const invite = useCallback((userId: string) => {
    if (!socket?.connected) {
      toast.error("Chưa kết nối được máy chủ, thử lại sau nhé");
      return;
    }
    const name = nameRef.current(userId);
    setOutgoing(userId);
    socket.timeout(5000).emit("fleet:invite", { to: userId }, (error: Error | null, answer: string) => {
      if (!error && answer === "ok") return;
      setOutgoing(null);
      if (error) toast.error("Máy chủ chưa trả lời, thử lại sau nhé");
      else toast(answer === "away" ? `${name} đang ở trang không chơi được` : `${name} đang chơi với người khác`);
    });
  }, [socket]);

  useEffect(
    () =>
      onOpenBattleship((userId) => {
        // Đang có ván với người khác thì chỉ mở lại ván đó
        if (viewRef.current?.rivalId) setOpen(true);
        else if (userId) invite(userId);
        else if (viewRef.current) setOpen(true);
        else startSolo();
      }),
    [invite, startSolo],
  );

  useEffect(() => {
    if (!socket) return;
    const sync = () => socket.emit("fleet:sync");
    const handlers = {
      connect: sync,
      "fleet:state": (next: GameView | null) => {
        const current = viewRef.current;
        if (next) {
          setIncoming(null);
          setOutgoing(null);
          if (!current?.rivalId) setOpen(true);
          setView(next);
        } else if (current?.rivalId) {
          setView(null);
          setOpen(false);
        }
      },
      "fleet:invite": (data: { from: string }) => setIncoming(data.from),
      "fleet:uninvite": (data: { from: string }) => setIncoming((prev) => (prev === data.from ? null : prev)),
      "fleet:accepted": () => setOutgoing(null),
      "fleet:declined": (data: { reason: string }) => {
        setOutgoing(null);
        toast(data.reason === "timeout" ? "Chưa thấy trả lời, lát rủ lại nhé" : "Bên kia đang bận, để lúc khác nhé");
      },
      "fleet:left": () => {
        toast(`${nameRef.current(viewRef.current?.rivalId)} đã nghỉ chơi`);
        setView(null);
        setOpen(false);
      },
    };
    Object.entries(handlers).forEach(([name, handler]) => socket.on(name, handler));
    if (socket.connected) sync();
    return () => {
      Object.entries(handlers).forEach(([name, handler]) => socket.off(name, handler));
    };
  }, [socket]);

  // Áp một phát bắn vào ván với máy; trúng thì được bắn tiếp
  const shootSolo = useCallback((cell: number, byMe: boolean) => {
    setView((prev) => {
      if (!prev || prev.rivalId || prev.phase !== "play" || prev.myTurn !== byMe) return prev;
      const mine = byMe ? prev.shots : prev.rivalShots;
      const target = byMe ? botFleet.current : prev.fleet;
      if (mine.some((s) => s.cell === cell)) return prev;
      const shots: Shot[] = [...mine, { cell, hit: target.some((ship) => ship.includes(cell)) }];
      const hit = shots[shots.length - 1].hit;
      const sunk = sunkShips(target, shots);
      const next: GameView = {
        ...prev,
        ...(byMe ? { shots, sunk } : { rivalShots: shots }),
        myTurn: hit === byMe,
      };
      if (sunk.length < target.length) return next;
      return {
        ...next,
        phase: "over",
        myTurn: false,
        won: byMe,
        revealed: botFleet.current,
        score: [prev.score[0] + (byMe ? 1 : 0), prev.score[1] + (byMe ? 0 : 1)],
      };
    });
  }, []);

  useEffect(() => {
    if (!view || view.rivalId || view.phase !== "play" || view.myTurn) return;
    const timer = setTimeout(() => shootSolo(botShot(view.rivalShots, view.fleet), false), BOT_DELAY);
    return () => clearTimeout(timer);
  }, [view, shootSolo]);

  return {
    view,
    open,
    setOpen,
    incoming,
    outgoing,
    shortName,
    place: (ships: Ship[]) => {
      const cells = ships.map(cellsOf);
      if (view?.rivalId) socket?.emit("fleet:place", { ships: cells });
      else setView((prev) => prev && { ...prev, fleet: cells, ready: true, phase: "play" });
    },
    fire: (cell: number) => {
      if (view?.rivalId) socket?.emit("fleet:fire", { cell });
      else shootSolo(cell, true);
    },
    playAgain: () => {
      if (view?.rivalId) socket?.emit("fleet:again");
      else if (view) startSolo(view.score, !view.won); // người thua đi trước
    },
    quit: () => {
      if (view?.rivalId) socket?.emit("fleet:quit");
      setView(null);
      setOpen(false);
    },
    answer: (ok: boolean) => {
      if (incoming) socket?.emit("fleet:answer", { from: incoming, ok });
      setIncoming(null);
    },
    cancelInvite: () => {
      socket?.emit("fleet:cancel");
      setOutgoing(null);
    },
  };
};
