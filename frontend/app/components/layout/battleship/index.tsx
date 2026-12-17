import { useEffect, useState } from "react";
import { Bot, Flag, Minus, RotateCw, Shuffle, Ship as ShipIcon } from "lucide-react";
import { PresenceAvatar } from "@/components/layout/online-users";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { usePresence } from "@/provider/presence-context";
import { Board, FleetStatus } from "./board";
import { FLEET, openBattleship, randomFleet, shipOf, sunkShips, type GameView, type Ship } from "./rules";
import { useBattleship } from "./use-battleship";
import "./battleship.css";

const CHIP = "soft-press pointer-events-auto fixed left-3 z-40 cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold print:hidden min-[651px]:[@media(max-height:760px)]:h-9 min-[651px]:[@media(max-height:760px)]:bottom-[56px]";

/** Dòng tình hình ở đầu bàn chơi */
const statusOf = (view: GameView, name: string): [title: string, hint: string] => {
  if (view.phase === "place")
    return view.ready
      ? ["Tàu đã vào vị trí", `Chờ ${name} xếp tàu…`]
      : ["Xếp tàu của bạn", "Kéo để dời, bấm vào tàu để xoay"];
  if (view.phase === "over")
    return view.won
      ? ["Bạn thắng rồi!", `Hạm đội của ${name} đã chìm hết`]
      : [`${name} thắng ván này`, "Tàu còn lại của đối thủ đang hiện mờ trên bản đồ"];
  if (view.myTurn) {
    const last = view.shots[view.shots.length - 1];
    const sank = last?.hit && view.sunk.some((ship) => ship.includes(last.cell));
    if (sank) return ["Chìm một chiếc!", "Bạn được bắn tiếp"];
    if (last?.hit) return ["Trúng rồi!", "Bạn được bắn tiếp"];
    return ["Tới lượt bạn", "Chọn một ô để bắn, trúng thì được bắn tiếp"];
  }
  return [`Lượt của ${name}`, "Nín thở chờ xem có trúng không…"];
};

export const Battleship = () => {
  const { others, getPresence } = usePresence();
  const game = useBattleship();
  const { view, open, setOpen, incoming, outgoing, shortName } = game;
  const online = others.filter((u) => u.online);
  const [draft, setDraft] = useState<Ship[]>(randomFleet);

  const placing = view?.phase === "place" && !view.ready;
  useEffect(() => {
    if (placing) setDraft(randomFleet());
  }, [placing]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const name = shortName(view?.rivalId);
  const rival = view?.rivalId ? getPresence(view.rivalId) : undefined;
  const needsMe = !!view && (view.myTurn ? view.phase === "play" : view.phase === "over") || placing;

  return (
    <>
      {/* ================= NÚT Ở GÓC ================= */}
      {view && !open ? (
        <button type="button" onClick={() => setOpen(true)} className={cn(CHIP, "bottom-24 flex min-[651px]:bottom-[62px]", needsMe ? "soft-primary" : "soft-raised-sm text-slate-700")}>
          <ShipIcon className="size-3" /> <span className="min-[651px]:[@media(max-height:760px)]:sr-only">{view.phase === "over" ? "Xong ván" : placing ? "Xếp tàu" : view.myTurn && view.phase === "play" ? "Lượt bạn!" : `Chờ ${name}`}</span>
        </button>
      ) : !view ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" title="Chơi bắn tàu" className={cn(CHIP, "soft-raised-sm bottom-[62px] hidden text-slate-700 min-[651px]:flex")}>
              <ShipIcon className="size-3" /> <span className="[@media(max-height:760px)]:sr-only">Bắn tàu</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-60">
            <DropdownMenuLabel>Bắn tàu với ai?</DropdownMenuLabel>
            {online.map((u) => (
              <DropdownMenuItem key={u._id} onSelect={() => openBattleship(u._id)} className="cursor-pointer gap-2.5">
                <PresenceAvatar user={u} online size={26} />
                <span className="truncate">{u.name}</span>
              </DropdownMenuItem>
            ))}
            {online.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem onSelect={() => openBattleship()} className="cursor-pointer gap-2.5">
              <span className="soft-inset grid size-[26px] place-items-center rounded-full"><Bot className="size-3.5" /></span>
              Chơi với máy
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}

      {/* ================= LỜI MỜI ================= */}
      {(incoming || outgoing) && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[46] flex justify-center px-4 min-[651px]:bottom-6" role="status">
          <div className="soft-raised fleet-panel pointer-events-auto flex max-w-full items-center gap-3 rounded-full py-2 pl-5 pr-2 text-sm text-slate-800">
            {incoming ? (
              <>
                <span className="truncate"><b>{shortName(incoming)}</b> rủ bạn bắn tàu</span>
                <Button size="sm" className="rounded-full" onClick={() => game.answer(true)}>Chơi</Button>
                <Button size="sm" variant="outline" className="rounded-full" onClick={() => game.answer(false)}>Để sau</Button>
              </>
            ) : (
              <>
                <span className="truncate">Đang rủ <b>{shortName(outgoing)}</b>…</span>
                <Button size="sm" variant="outline" className="rounded-full" onClick={game.cancelInvite}>Thôi</Button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ================= BÀN CHƠI ================= */}
      {view && open && (
        <div className="fixed inset-0 z-[45] grid place-items-center overflow-y-auto bg-[#2c210f]/35 p-3 backdrop-blur-[3px] print:hidden" onClick={(event) => event.target === event.currentTarget && setOpen(false)}>
          <section className="fleet-panel w-full max-w-[860px] rounded-[28px] border border-[var(--soft-edge-light)] bg-[var(--soft-surface)] p-4 shadow-[0_30px_70px_-20px_rgba(44,33,15,0.6)] sm:p-7" role="dialog" aria-label="Bắn tàu">
            <header className="flex items-start justify-between gap-3">
              <div className="min-w-0" aria-live="polite">
                <h2 className="font-serif text-2xl font-semibold leading-tight text-slate-900 sm:text-4xl">{statusOf(view, name)[0]}</h2>
                <p className="mt-1 text-xs text-slate-500 sm:text-sm">{statusOf(view, name)[1]}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <div className="soft-inset flex items-center gap-2.5 rounded-full py-1 pl-3.5 pr-1.5 text-sm" title="Tỉ số">
                  <span className="text-slate-600">Bạn</span>
                  <b className="text-base tabular-nums text-slate-900">{view.score[0]} – {view.score[1]}</b>
                  {rival ? (
                    <PresenceAvatar user={rival} online={rival.online} size={28} />
                  ) : (
                    <span className="soft-raised-sm grid size-7 place-items-center rounded-full"><Bot className="size-4" /></span>
                  )}
                </div>
                <button type="button" onClick={() => setOpen(false)} aria-label="Thu nhỏ" title="Thu nhỏ, ván vẫn còn" className="soft-raised-sm soft-press grid size-9 cursor-pointer place-items-center rounded-full text-slate-600">
                  <Minus className="size-4" />
                </button>
              </div>
            </header>

            {placing ? (
              <div className="mx-auto mt-5 max-w-[400px]">
                <div className="soft-raised rounded-3xl p-3 sm:p-4">
                  <Board ships={draft.map((ship) => ({ ship }))} shots={[]} onArrange={setDraft} active label="Vùng biển của bạn" />
                </div>
                <div className="mt-5 flex justify-center gap-3">
                  <Button variant="outline" onClick={() => setDraft(randomFleet())}><Shuffle /> Xếp ngẫu nhiên</Button>
                  <Button onClick={() => game.place(draft)}>Vào trận</Button>
                </div>
              </div>
            ) : (
              <div className="mt-5 grid items-start gap-4 sm:grid-cols-2 sm:gap-6">
                <div className={cn("soft-raised rounded-3xl p-3 transition-opacity duration-300 sm:p-4", view.phase === "play" && !view.myTurn && "opacity-75")}>
                  <p className="mb-2 text-center text-sm font-semibold text-slate-900">Vùng biển {view.rivalId ? `của ${name}` : "của máy"}</p>
                  <Board
                    ships={[
                      ...view.sunk.map((cells) => ({ ship: shipOf(cells), state: "wreck" as const })),
                      ...view.revealed
                        .filter((cells) => !view.sunk.some((ship) => ship[0] === cells[0]))
                        .map((cells) => ({ ship: shipOf(cells), state: "ghost" as const })),
                    ]}
                    shots={view.shots}
                    onFire={view.phase === "play" && view.myTurn ? game.fire : undefined}
                    active={view.phase === "play" && view.myTurn}
                    label="Vùng biển đối thủ"
                  />
                  <div className="mt-3"><FleetStatus lengths={FLEET} sunk={view.sunk} /></div>
                </div>

                <div className={cn("soft-raised mx-auto w-full max-w-[230px] rounded-3xl p-3 transition-opacity duration-300 sm:max-w-none sm:p-4", view.phase === "play" && view.myTurn && "opacity-75")}>
                  <p className="mb-2 text-center text-sm font-semibold text-slate-900">Vùng biển của bạn</p>
                  <Board
                    ships={view.fleet.map((cells) => {
                      const down = sunkShips([cells], view.rivalShots).length > 0;
                      return { ship: shipOf(cells), state: down ? ("wreck" as const) : undefined };
                    })}
                    shots={view.rivalShots}
                    active={view.phase === "play" && !view.myTurn}
                    label="Vùng biển của bạn"
                  />
                  <div className="mt-3"><FleetStatus lengths={FLEET} sunk={sunkShips(view.fleet, view.rivalShots)} /></div>
                </div>
              </div>
            )}

            <footer className="mt-4 flex items-center justify-center gap-3">
              {view.phase === "over" && (
                <Button onClick={game.playAgain} disabled={view.again}>
                  <RotateCw /> {view.again ? `Chờ ${name}…` : view.rivalAgain ? `${name} muốn chơi lại` : "Chơi lại"}
                </Button>
              )}
              <Button variant="ghost" className="text-slate-500" onClick={game.quit}><Flag /> Nghỉ chơi</Button>
            </footer>
          </section>
        </div>
      )}
    </>
  );
};
