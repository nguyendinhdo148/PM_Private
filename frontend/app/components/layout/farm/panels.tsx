import { useState, type FormEvent } from "react";
import { Bath, Check, Coins, Droplets, Fish as FishIcon, Hand, MessageSquareText, Moon, Send, Sprout, Sun, Wheat, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { COATS, CowBadge, ITEMS, WEAR } from "./cow-art";
import { Fish, FISH, FISH_MAX, type FishKind } from "./fish-art";
import { DECOR } from "./scene";
import { firstName, type Coat, type CowLog, type CowView, type FarmSummary, type FarmView } from "./use-farm";

export const moodText = (mood: number) =>
  mood >= 80 ? "Vui hết cỡ" : mood >= 60 ? "Đang vui" : mood >= 35 ? "Hơi buồn" : "Buồn hiu";

const LOG: Record<CowLog["kind"], { icon: LucideIcon; text: (log: CowLog) => string }> = {
  food: { icon: Wheat, text: (log) => `cho ${log.text} ăn giùm` },
  water: { icon: Droplets, text: (log) => `cho ${log.text} uống nước giùm` },
  clean: { icon: Bath, text: (log) => `tắm cho ${log.text} giùm` },
  joy: { icon: Hand, text: (log) => `ghé vuốt ve ${log.text}` },
  harvest: { icon: Sprout, text: (log) => `cắt giùm ${log.text} luống cỏ` },
  fish: { icon: FishIcon, text: () => "rải thức ăn cho cá giùm" },
  sleep: { icon: Moon, text: (log) => `dắt ${log.text} vào chuồng ngủ` },
  wake: { icon: Sun, text: (log) => `gọi ${log.text} dậy` },
  steal: { icon: Droplets, text: (log) => `vắt trộm ${log.text} lít sữa!` },
  note: { icon: MessageSquareText, text: (log) => `“${log.text}”` },
};

const timeAgo = (at: string) => {
  const date = new Date(at);
  const time = date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  return date.toDateString() === new Date().toDateString()
    ? time
    : `${time} ${date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })}`;
};

/** Mọi nông trại, xếp theo điểm chăm trong tuần; bấm để ghé */
export const HerdPanel = ({ herd, me, current, onVisit }: { herd: FarmSummary[]; me: string; current: string; onVisit: (ownerId: string) => void }) => (
  <div>
    <p className="mb-3 text-xs text-slate-500">Xếp theo điểm chăm bò tuần này, thứ Hai tính lại từ đầu.</p>
    <ul className="space-y-2">
      {herd.map((farm, i) => {
        const best = farm.cows.reduce((a, b) => (b.level > a.level ? b : a));
        const mood = Math.min(...farm.cows.map((cow) => cow.mood));
        return (
          <li key={farm.ownerId}>
            <button
              type="button"
              onClick={() => onVisit(farm.ownerId)}
              aria-current={farm.ownerId === current || undefined}
              className={cn("flex w-full cursor-pointer items-center gap-3 rounded-2xl p-2 pr-3 text-left", farm.ownerId === current ? "soft-inset" : "soft-raised-sm soft-press")}
            >
              <span className="w-5 text-center font-serif text-xl font-semibold text-slate-500">{i + 1}</span>
              <span className="soft-inset size-12 shrink-0 overflow-hidden rounded-full"><CowBadge coat={best.coat} level={best.level} mood={best.mood} className="size-full" /></span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-sm text-slate-900">{farm.cows.map((cow) => cow.name).join(", ")}</b>
                <span className="block truncate text-xs text-slate-500">{farm.ownerId === me ? "Nhà mình" : `Nhà ${firstName(farm.ownerName)}`} · Cấp {best.level}</span>
              </span>
              <span className="text-right">
                <b className="block text-sm tabular-nums text-slate-900">{farm.weekXp}</b>
                <span className={cn("text-[11px]", mood < 35 ? "font-semibold text-rose-700" : "text-slate-500")}>{moodText(mood)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
    {herd.length < 2 && <p className="mt-4 text-center text-sm text-slate-500">Chưa có hàng xóm nào. Rủ đồng nghiệp nhận bò đi!</p>}
  </div>
);

export const LogPanel = ({ farm, busy, onNote }: { farm: FarmView; busy: boolean; onNote: (text: string) => Promise<unknown> }) => {
  const [text, setText] = useState("");
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (text.trim() && (await onNote(text.trim()))) setText("");
  };
  return (
    <div>
      <form onSubmit={send} className="mb-4 flex gap-2">
        <Input value={text} onChange={(event) => setText(event.target.value)} maxLength={120} placeholder={farm.mine ? "Dán giấy trước chuồng…" : `Nhắn cho ${firstName(farm.ownerName)}…`} aria-label="Lời nhắn" />
        <Button type="submit" size="icon" disabled={busy || !text.trim()} aria-label="Gửi lời nhắn"><Send /></Button>
      </form>
      {farm.log.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Chưa có ai ghé chuồng này.</p>}
      <ul className="space-y-3">
        {farm.log.map((log, i) => {
          const { icon: Icon, text: describe } = LOG[log.kind];
          return (
            <li key={`${log.at}${i}`} className="flex items-start gap-3 text-sm">
              <span className={cn("soft-inset grid size-8 shrink-0 place-items-center rounded-full", log.kind === "steal" ? "text-rose-700" : "text-slate-600")}><Icon className="size-4" /></span>
              <p className="min-w-0 flex-1 break-words pt-1 text-slate-700"><b className="text-slate-900">{firstName(log.byName)}</b> {describe(log)}</p>
              <time className="pt-1.5 text-[11px] tabular-nums text-slate-500">{timeAgo(log.at)}</time>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const WEAR_VIEW: Record<string, string> = {
  nonla: "-70 -100 140 80", flowers: "-60 -75 120 55", crown: "-50 -92 100 60", shades: "-50 -38 100 60", bow: "-38 -26 76 52", bell: "-42 -26 84 64", scarf: "-52 -30 104 94",
};

const SLOTS = [["neck", "Đeo cổ"], ["head", "Đội đầu"], ["face", "Đeo mắt"], ["decor", "Trang trí chuồng"]] as const;

export const ShopPanel = ({ farm, cow, coins, busy, onItem, onBuyCow }: { farm: FarmView; cow: CowView; coins: number; busy: boolean; onItem: (item: string) => void; onBuyCow: () => void }) => (
  <div className="space-y-5">
    <section className="soft-inset flex items-center gap-3 rounded-2xl p-3">
      <CowBadge coat="cocoa" level={1} mood={90} className="size-14 shrink-0" />
      <div className="min-w-0 flex-1">
        <b className="block text-sm text-slate-900">Thêm một bé bê</b>
        <span className="text-xs text-slate-600">{farm.nextCowPrice === null ? "Chuồng đủ 4 con rồi" : `${farm.nextCowPrice} xu, nhà đang có ${farm.cows.length} con`}</span>
      </div>
      {farm.nextCowPrice !== null && (
        <Button size="sm" disabled={busy || coins < farm.nextCowPrice} onClick={onBuyCow}>{coins < farm.nextCowPrice ? `Thiếu ${farm.nextCowPrice - coins} xu` : "Mua"}</Button>
      )}
    </section>
    {SLOTS.map(([slot, title]) => (
      <section key={slot}>
        <h3 className="mb-2 text-xs font-semibold text-slate-500">{title}{slot !== "decor" && farm.cows.length > 1 && ` · cho ${cow.name}`}</h3>
        <div className="grid grid-cols-3 gap-2">
          {Object.entries(ITEMS).filter(([, item]) => item.slot === slot).map(([id, item]) => {
            const owned = farm.owned.includes(id);
            const using = (slot === "decor" ? farm : cow).using.includes(id);
            const other = slot === "decor" ? undefined : farm.cows.find((item) => item.id !== cow.id && item.using.includes(id));
            const short = !owned && coins < item.price;
            return (
              <button
                key={id}
                type="button"
                disabled={busy || short}
                aria-pressed={using}
                onClick={() => onItem(id)}
                title={using ? "Bấm để cất đi" : owned ? "Bấm để dùng" : short ? `Còn thiếu ${item.price - coins} xu` : "Bấm để mua"}
                className={cn("cursor-pointer rounded-2xl p-2 text-center disabled:cursor-not-allowed", using ? "soft-inset" : "soft-raised-sm soft-press", short && "opacity-55")}
              >
                <svg viewBox={DECOR[id]?.view ?? WEAR_VIEW[id]} className="mx-auto h-12 w-full" aria-hidden="true">{DECOR[id]?.art ?? WEAR[id]}</svg>
                <span className="mt-1.5 block truncate text-[11px] font-semibold text-slate-900">{item.label}</span>
                <span className="mt-0.5 flex items-center justify-center gap-0.5 whitespace-nowrap text-[10px] text-slate-600">
                  {using ? <><Check className="size-3" /> Đang dùng</> : other ? `${other.name} đang đeo` : owned ? "Đã mua" : <><Coins className="size-3" /> {item.price} xu</>}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    ))}
  </div>
);

interface PondPanelProps {
  farm: FarmView;
  coins: number;
  elapsed: number;
  busy: boolean;
  clock: (ms: number) => string;
  onBuy: (kind: FishKind) => void;
  onFeed: () => void;
  onSell: () => void;
  /** Mua ao, hoặc bày ao đã cất ra lại */
  onPond: () => void;
}

/** Ao cá: thả cá con, rải thức ăn, cá lớn thì bán */
export const PondPanel = ({ farm, coins, elapsed, busy, clock, onBuy, onFeed, onSell, onPond }: PondPanelProps) => {
  const owned = farm.owned.includes("pond");
  const price = ITEMS.pond.price;
  if (!farm.using.includes("pond"))
    return (
      <div className="text-center">
        <svg viewBox={DECOR.pond.view} className="mx-auto h-28 w-full" aria-hidden="true">{DECOR.pond.art}</svg>
        <p className="mb-4 mt-2 text-sm text-slate-600">
          {!farm.mine ? "Nhà này chưa có ao cá." : owned ? "Ao đang cất trong kho." : "Mua ao rồi thả cá con vào nuôi, cá lớn bán lại có lời."}
        </p>
        {farm.mine && <Button disabled={busy || (!owned && coins < price)} onClick={onPond}>{owned ? "Bày ao ra" : coins < price ? `Còn thiếu ${price - coins} xu` : `Mua ao ${price} xu`}</Button>}
      </div>
    );

  const grown = farm.fish.filter((fish) => fish.left <= elapsed);
  const worth = grown.reduce((sum, fish) => sum + FISH[fish.kind].sell, 0);
  const feedWait = farm.fishFeedIn - elapsed;
  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 flex justify-between text-xs font-semibold text-slate-500"><span>Trong ao</span><span className="tabular-nums">{farm.fish.length}/{FISH_MAX} con</span></h3>
        {farm.fish.length === 0 && <p className="soft-inset rounded-2xl px-4 py-5 text-center text-sm text-slate-500">Ao đang trống{farm.mine && ", thả vài con cá đi"}.</p>}
        <ul className="space-y-2">
          {farm.fish.map(({ kind, left, total }, i) => {
            const wait = left - elapsed;
            return (
              <li key={i} className="soft-inset flex items-center gap-3 rounded-2xl px-3 py-2 text-sm">
                <svg viewBox="-38 -18 64 36" className="h-7 w-12 shrink-0" aria-hidden="true"><Fish kind={kind} /></svg>
                <span className="min-w-0 flex-1">
                  <b className="text-slate-900">{FISH[kind].label}</b>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[var(--soft-edge-shade)]"><span className="block h-full rounded-full bg-[var(--soft-accent)]" style={{ width: `${Math.min(100, (1 - wait / total) * 100)}%` }} /></span>
                </span>
                <span className={cn("text-xs tabular-nums", wait > 0 ? "text-slate-600" : "font-semibold text-emerald-700")}>{wait > 0 ? clock(wait) : "Đã lớn"}</span>
              </li>
            );
          })}
        </ul>
        {farm.fish.length > 0 && (
          <div className="mt-3 flex gap-2">
            <Button size="sm" variant="outline" className="flex-1" disabled={busy || feedWait > 0} onClick={onFeed}>{feedWait > 0 ? `Rải mồi sau ${clock(feedWait)}` : "Rải thức ăn"}</Button>
            {farm.mine && <Button size="sm" className="flex-1" disabled={busy || !grown.length} onClick={onSell}>{grown.length ? `Bán ${grown.length} con, ${worth} xu` : "Chưa con nào lớn"}</Button>}
          </div>
        )}
        <p className="mt-2 text-xs text-slate-500">Mỗi lần rải thức ăn, cả ao lớn nhanh thêm 10 phút.</p>
      </section>
      {farm.mine && (
        <section>
          <h3 className="mb-2 text-xs font-semibold text-slate-500">Mua cá con</h3>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(FISH) as FishKind[]).map((kind) => {
              const { label, price: cost, sell, time } = FISH[kind];
              const full = farm.fish.length >= FISH_MAX;
              return (
                <button
                  key={kind}
                  type="button"
                  disabled={busy || full || coins < cost}
                  onClick={() => onBuy(kind)}
                  title={full ? "Ao đầy rồi" : coins < cost ? `Còn thiếu ${cost - coins} xu` : `Lớn sau ${time}, bán được ${sell} xu`}
                  className={cn("soft-raised-sm soft-press cursor-pointer rounded-2xl p-2 text-center disabled:cursor-not-allowed", (full || coins < cost) && "opacity-55")}
                >
                  <svg viewBox="-38 -18 64 36" className="mx-auto h-10 w-full" aria-hidden="true"><Fish kind={kind} /></svg>
                  <span className="mt-1 block text-[11px] font-semibold text-slate-900">{label}</span>
                  <span className="mt-0.5 flex items-center justify-center gap-0.5 text-[10px] text-slate-600"><Coins className="size-3" /> {cost} xu</span>
                  <span className="mt-0.5 block text-[10px] leading-tight text-slate-500">{time}, bán {sell}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

export const CoatPicker = ({ value, onChange }: { value: Coat; onChange: (coat: Coat) => void }) => (
  <div className="grid grid-cols-4 gap-2.5" role="radiogroup" aria-label="Màu bò">
    {(Object.keys(COATS) as Coat[]).map((coat) => (
      <button
        key={coat}
        type="button"
        role="radio"
        aria-checked={value === coat}
        onClick={() => onChange(coat)}
        className={cn("cursor-pointer rounded-2xl p-1.5 text-center", value === coat ? "soft-inset ring-2 ring-[var(--soft-accent)]" : "soft-raised-sm soft-press")}
      >
        <CowBadge coat={coat} level={1} mood={90} className="mx-auto aspect-square w-full max-w-24" />
        <span className="mt-1 block text-xs font-semibold text-slate-700">{COATS[coat].label}</span>
      </button>
    ))}
  </div>
);

/** Chọn màu và đặt tên: dùng lúc nhận bê con và lúc đổi */
export const CowForm = ({ name: oldName = "", coat: oldCoat = "milk", busy, submit, onSubmit, onCancel }: {
  name?: string; coat?: Coat; busy: boolean; submit: string; onSubmit: (name: string, coat: Coat) => void; onCancel?: () => void;
}) => {
  const [name, setName] = useState(oldName);
  const [coat, setCoat] = useState<Coat>(oldCoat);
  return (
    <form onSubmit={(event) => { event.preventDefault(); if (name.trim()) onSubmit(name.trim(), coat); }} className="space-y-4">
      <CoatPicker value={coat} onChange={setCoat} />
      <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={20} placeholder="Tên bò, ví dụ: Mập" aria-label="Tên bò" />
      <div className="flex gap-2.5">
        <Button type="submit" className="flex-1" disabled={busy || !name.trim()}>{submit}</Button>
        {onCancel && <Button type="button" variant="outline" onClick={onCancel}>Thôi</Button>}
      </div>
    </form>
  );
};
