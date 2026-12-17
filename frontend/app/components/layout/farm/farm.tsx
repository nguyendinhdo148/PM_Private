import { useEffect, useRef, useState } from "react";
import { Bath, Coins, Droplets, Fish, Footprints, Hand, Heart, House, Lock, Milk, Moon, PartyPopper, Pencil, Plus, Sprout, Sun, Wheat, X, type LucideIcon } from "lucide-react";
import { Loader } from "@/components/loader";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth } from "@/provider/auth-context";
import { usePresence } from "@/provider/presence-context";
import { PLAYS, TRICKS, type Play, type Trick } from "./cow-talk";
import { CowForm, HerdPanel, LogPanel, moodText, PondPanel, ShopPanel } from "./panels";
import { firstName, useFarm, type CareKind, type CowView } from "./use-farm";
import { FarmWorld, type FarmControl } from "./world";
import "./farm.css";

const CARE: { kind: CareKind; label: string; icon: LucideIcon; color: string }[] = [
  { kind: "food", label: "Cho ăn", icon: Wheat, color: "#6f9a3c" },
  { kind: "water", label: "Cho uống", icon: Droplets, color: "#2f89ab" },
  { kind: "clean", label: "Tắm", icon: Bath, color: "#7d6bb0" },
  { kind: "joy", label: "Vuốt ve", icon: Hand, color: "#cb5567" },
];

const ring = 2 * Math.PI * 26;

/** 2g05p · 12:30 */
const clock = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}g${String(m).padStart(2, "0")}p` : `${m}:${String(seconds % 60).padStart(2, "0")}`;
};

const PLAY_ICONS: Record<Play, LucideIcon> = { kick: Footprints, pet: Hand, kiss: Heart };

/** Chuyện sữa: bao giờ có, bao giờ đầy bình */
const milkText = (cow: CowView, elapsed: number) => {
  if (cow.milkIn === null) return cow.level < MILK_LEVEL ? "Chăm đều thì 2 đến 3 tiếng là có sữa" : "Bò buồn quá nên chưa ra sữa, chăm thêm đi";
  if (cow.milkIn - elapsed > 0) return `Có sữa sau ${clock(cow.milkIn - elapsed)}`;
  if (cow.milk >= cow.milkCap) return "Bình sữa đầy rồi, vắt thôi!";
  return cow.milkFullIn === null ? `Đang có ${String(cow.milk).replace(".", ",")} lít sữa` : `Đầy bình sau ${clock(cow.milkFullIn - elapsed)}`;
};

type Tab = "herd" | "pond" | "log" | "shop";

const MILK_LEVEL = 4; // khớp với backend/src/libs/cow-rules.js

const Farm = ({ onClose }: { onClose: () => void }) => {
  const { user } = useAuth();
  const { getPresence } = usePresence();
  const [visiting, setVisiting] = useState<string | null>(null);
  const farm = useFarm(visiting);
  const [tab, setTab] = useState<Tab>("herd");
  const [form, setForm] = useState<"edit" | "buy" | null>(null); // bảng bên phải đang hiện tờ khai nào
  const [picked, setPicked] = useState<string | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const [riding, setRiding] = useState<string | null>(null);
  const [showTricks, setShowTricks] = useState(false);
  const controlRef = useRef<FarmControl | null>(null);
  const asideRef = useRef<HTMLElement>(null);

  // Điện thoại: bảng bên phải nằm bên dưới nên phải cuộn tới
  const showAside = () => asideRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  const openPond = () => {
    setForm(null);
    setTab("pond");
    showAside();
  };
  const openForm = (next: "edit" | "buy") => {
    setForm(form === next ? null : next);
    showAside();
  };

  // Đồng hồ đếm ngược
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const visit = (ownerId: string) => {
    const home = ownerId === farm.me;
    setForm(null);
    setShowTricks(false);
    setPicked(null);
    setNear(null);
    setRiding(null);
    if (!home && tab === "shop") setTab("log");
    setVisiting(home ? null : ownerId);
  };

  const close = (
    <button type="button" onClick={onClose} aria-label="Đóng nông trại" title="Đóng (Esc)" className="soft-raised soft-press grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-slate-700">
      <X className="size-5" />
    </button>
  );

  const body = () => {
    if (farm.loading) return <div className="grid h-full place-items-center"><Loader /></div>;

    if (farm.error)
      return (
        <div className="grid h-full place-items-center text-center">
          <div>
            <p className="text-slate-700">{farm.error}</p>
            {visiting && <Button className="mt-4" onClick={() => visit(farm.me)}><House /> Về nhà mình</Button>}
          </div>
        </div>
      );

    if (!farm.hasCow)
      return (
        <div className="grid min-h-full place-items-center p-2">
          <div className="soft-raised w-full max-w-lg rounded-[28px] p-6 sm:p-8">
            <h2 className="font-serif text-4xl font-semibold text-slate-900">Nhận một bé bê</h2>
            <p className="mb-6 mt-2 text-sm leading-relaxed text-slate-600">
              Cắt cỏ cho bò ăn, tắm rửa mỗi ngày thì bê lớn thành bò và cho sữa bán lấy xu. Ghé chăm bò giùm đồng nghiệp cũng được thưởng.
            </p>
            <CowForm busy={farm.busy} submit="Dắt về nuôi" onSubmit={farm.adopt} />
          </div>
        </div>
      );

    if (!farm.barn) return null;
    const { farm: view, coins, canSteal } = farm.barn;
    const cow = view.cows.find((item) => item.id === picked) ?? view.cows[0];
    const elapsed = Math.max(0, now - farm.at);
    const owner = firstName(view.ownerName);
    const growth = cow.nextXp ? ((cow.xp - cow.levelXp) / (cow.nextXp - cow.levelXp)) * 100 : 100;
    const tabs: [Tab, string][] = [["herd", "Hàng xóm"], ["pond", "Ao cá"], ["log", "Nhật ký"], ...(view.mine ? ([["shop", "Tiệm"]] as [Tab, string][]) : [])];
    const waiting = view.plotIn.map((left) => left - elapsed).filter((left) => left > 0);
    const ripe = view.plotIn.length - waiting.length;
    const milkWait = cow.milkIn !== null ? cow.milkIn - elapsed : 0;

    return (
      <div className="flex min-h-full flex-col gap-4 lg:h-full lg:flex-row">
        {/* ================= NÔNG TRẠI ================= */}
        <section className="relative isolate h-[calc(100svh-84px)] shrink-0 overflow-hidden rounded-[24px] ring-1 ring-[var(--soft-edge-shade)] lg:h-auto lg:flex-1">
          <FarmWorld
            key={view.ownerId}
            farm={view}
            effect={farm.effect}
            elapsed={elapsed}
            me={{ id: farm.me, name: firstName(user?.name) }}
            visitors={farm.visitors.map((id) => ({ id, name: firstName(getPresence(id)?.name) }))}
            socket={farm.socket}
            controlRef={controlRef}
            onHarvest={farm.harvest}
            onPond={openPond}
            onNear={(id) => { setNear(id); if (id) setPicked(id); }}
            onRide={setRiding}
            onPick={setPicked}
          />

          <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2 sm:inset-x-5 sm:top-5 [&>*]:pointer-events-auto">
            <div className="soft-raised min-w-0 rounded-2xl px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-serif text-2xl font-semibold leading-none text-slate-900 sm:text-3xl">{cow.name}</h2>
                {view.mine && (
                  <button type="button" onClick={() => openForm("edit")} aria-label="Đổi tên, đổi màu" title="Đổi tên, đổi màu" className="soft-press grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-slate-500"><Pencil className="size-3.5" /></button>
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-600">{view.mine ? "" : `Nhà ${owner} · `}<b className="text-slate-900">Cấp {cow.level}</b> · {cow.title} · {cow.sleeping ? "Đang ngủ" : moodText(cow.mood)}</p>
              <div className="mt-2 flex items-center justify-between gap-3 text-[11px] tabular-nums text-slate-600">
                <span>Kinh nghiệm</span>
                <span>{cow.nextXp ? <><b className="text-slate-900">{cow.xp - cow.levelXp}</b>/{cow.nextXp - cow.levelXp}</> : "Cấp cao nhất"}</span>
              </div>
              <div className="soft-inset mt-1 h-3 w-52 max-w-full overflow-hidden rounded-full" role="progressbar" aria-label={`Kinh nghiệm cấp ${cow.level}`} aria-valuenow={Math.round(growth)} title={cow.nextXp ? `Còn ${cow.nextXp - cow.xp} điểm nữa lên cấp ${cow.level + 1}` : undefined}>
                <div className="h-full rounded-full bg-[var(--soft-accent)] transition-[width] duration-500" style={{ width: `${growth}%` }} />
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold tabular-nums text-slate-800"><Milk className="size-3.5 shrink-0 text-[var(--soft-accent)]" /> {milkText(cow, elapsed)}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold tabular-nums text-slate-800">
                <Sprout className="size-3.5 shrink-0 text-[#6f9a3c]" /> {ripe > 0 ? `${ripe} luống cỏ chín` : `Cỏ chín sau ${clock(Math.min(...waiting))}`}
              </p>
              {(view.cows.length > 1 || view.mine) && (
                <div className="mt-2.5 flex max-w-60 flex-wrap gap-1.5">
                  {view.cows.map((item) => (
                    <button key={item.id} type="button" aria-pressed={item.id === cow.id} onClick={() => setPicked(item.id)} className={cn("cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold", item.id === cow.id ? "soft-primary" : "soft-raised-sm soft-press text-slate-700")}>{item.name} · {item.level}</button>
                  ))}
                  {view.mine && view.nextCowPrice !== null && (
                    <button type="button" onClick={() => openForm("buy")} title={`Mua thêm bê, ${view.nextCowPrice} xu`} className="soft-raised-sm soft-press flex cursor-pointer items-center gap-0.5 rounded-full px-2.5 py-1 text-[11px] font-semibold text-slate-700"><Plus className="size-3" /> Mua bò</button>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="flex items-center justify-end gap-1.5 sm:gap-2">
                <span className="soft-raised flex h-10 items-center gap-1 rounded-full px-2.5 sm:gap-1.5 sm:px-3 text-sm font-bold tabular-nums text-slate-900" title={`Cỏ trong kho, chứa được ${view.grassMax} bó`}><Wheat className="size-4 text-[#6f9a3c]" /> {view.grass}</span>
                <span className="soft-raised flex h-10 items-center gap-1 rounded-full px-2.5 sm:gap-1.5 sm:px-3 text-sm font-bold tabular-nums text-slate-900" title="Xu của bạn"><Coins className="size-4 text-[var(--soft-accent)]" /> {coins}</span>
                {close}
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="rounded-full" onClick={() => controlRef.current?.go("home")}>Chuồng bò</Button>
                <Button size="sm" variant="outline" className="rounded-full" onClick={() => controlRef.current?.go("field")}>Đồng cỏ</Button>
              </div>
              {!view.mine && <Button size="sm" className="rounded-full" onClick={() => visit(farm.me)}><House /> Về nhà mình</Button>}
            </div>
          </div>

          {/* Chăm bò */}
          <div className="pointer-events-none absolute inset-x-2 bottom-3 sm:bottom-5">
          <div className="mb-2 flex flex-wrap items-center justify-center gap-2 sm:mb-3 [&>*]:pointer-events-auto">
            {showTricks && !cow.sleeping && (
              <div className="soft-raised flex w-full max-w-[680px] flex-wrap justify-center gap-1.5 rounded-2xl p-2">
                {(Object.keys(TRICKS) as Trick[]).map((trick) => {
                  const { label, level } = TRICKS[trick];
                  const locked = cow.level < level;
                  return (
                    <button key={trick} type="button" disabled={locked} onClick={() => controlRef.current?.trick(trick, cow.id)} title={locked ? `Lên cấp ${level} mới học được` : undefined} className={cn("flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold disabled:cursor-default", locked ? "soft-inset text-slate-500" : "soft-raised-sm soft-press text-slate-900")}>
                      {locked && <Lock className="size-3" />} {label}{locked && ` · cấp ${level}`}
                    </button>
                  );
                })}
              </div>
            )}
            {riding ? (
              <div className="flex w-full justify-center"><Button size="sm" className="rounded-full" onClick={() => controlRef.current?.dismount()}>Xuống bò</Button></div>
            ) : near === cow.id && !cow.sleeping && (
              <div className="flex w-full flex-wrap items-center justify-center gap-2">
                {(Object.keys(PLAYS) as Play[]).map((play) => {
                  const Icon = PLAY_ICONS[play];
                  return <Button key={play} size="sm" className="rounded-full" onClick={() => controlRef.current?.play(play, cow.id)}><Icon /> {PLAYS[play].label}</Button>;
                })}
                <Button size="sm" className="rounded-full" onClick={() => controlRef.current?.ride(cow.id)}>Cưỡi bò</Button>
              </div>
            )}
            <Button size="sm" variant="outline" className="rounded-full" aria-expanded={showTricks} disabled={cow.sleeping} onClick={() => setShowTricks(!showTricks)}><PartyPopper /> Làm trò</Button>
            <Button size="sm" variant="outline" className="rounded-full" disabled={farm.busy} onClick={() => controlRef.current?.go("barn", () => farm.sleep(cow.id, !cow.sleeping))}>
              {cow.sleeping ? <><Sun /> Gọi dậy</> : <><Moon /> Đi ngủ</>}
            </Button>
            <Button size="sm" variant="outline" className="rounded-full" onClick={openPond}><Fish /> Ao cá</Button>
          </div>
          <div className="flex items-stretch justify-center gap-1.5 sm:gap-3 [&>*]:pointer-events-auto">
            {CARE.map(({ kind, label, icon: Icon, color }) => {
              const value = cow.stats[kind];
              const wait = cow.careIn[kind] - elapsed;
              return (
                <button key={kind} type="button" disabled={farm.busy || cow.sleeping || wait > 0} onClick={() => controlRef.current?.approach(kind, cow.id, () => farm.care(cow.id, kind))} title={wait > 0 ? `${label} lại sau ${clock(wait)}` : `${label} (đang ${value}%)`} className="soft-raised soft-press flex w-[62px] cursor-pointer flex-col items-center gap-1 rounded-2xl px-1 pb-2 pt-2 disabled:cursor-default sm:w-[86px]">
                  <span className="relative grid size-10 place-items-center sm:size-14">
                    <svg viewBox="0 0 60 60" className="absolute inset-0 -rotate-90" aria-hidden="true">
                      <circle cx="30" cy="30" r="26" fill="none" stroke="var(--soft-well)" strokeWidth="5" />
                      <circle cx="30" cy="30" r="26" fill="none" stroke={value < 30 ? "#c43d3d" : color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(value / 100) * ring} ${ring}`} className="transition-[stroke-dasharray] duration-700" />
                    </svg>
                    <Icon className="size-5 sm:size-6" style={{ color }} />
                  </span>
                  <span className="text-[10px] font-semibold leading-tight text-slate-800 sm:text-[11px]">{label}</span>
                  <span className="text-[10px] leading-tight tabular-nums text-slate-600">{cow.sleeping ? "Đang ngủ" : wait > 0 ? clock(wait) : kind === "food" ? `${view.grassPerFeed} bó cỏ` : "Làm được"}</span>
                </button>
              );
            })}
            {cow.level >= MILK_LEVEL && (
              <button
                type="button"
                disabled={farm.busy || cow.sleeping || cow.milk < 1 || (!view.mine && !canSteal)}
                onClick={() => controlRef.current?.approach("milk", cow.id, () => (view.mine ? farm.milk : farm.steal)(cow.id))}
                title={view.mine ? `Bán được ${Math.round(cow.milk * cow.milkPrice)} xu` : canSteal ? "Mỗi ngày một lần, sẽ bị ghi tên" : "Hôm nay trộm rồi"}
                className={cn("flex w-[66px] cursor-pointer flex-col items-center gap-1 rounded-2xl px-1 pb-2 pt-2 disabled:cursor-default sm:w-[98px]", view.mine && cow.milk >= 1 ? "soft-primary" : "soft-raised soft-press text-slate-800")}
              >
                <span className="grid size-10 place-items-center sm:size-14"><Milk className="size-7" /></span>
                <span className="text-[10px] font-semibold leading-tight sm:text-[11px]">{view.mine ? "Vắt sữa" : "Vắt trộm"}</span>
                <span className="text-[10px] leading-tight tabular-nums opacity-85">
                  {!view.mine && !canSteal ? "Mai trộm tiếp" : cow.milk >= 1 ? `${String(cow.milk).replace(".", ",")} lít` : milkWait > 0 ? clock(milkWait) : "Chưa có"}
                </span>
              </button>
            )}
          </div>
          </div>
        </section>

        {/* ================= BÊN PHẢI ================= */}
        <aside ref={asideRef} className="soft-raised flex shrink-0 flex-col rounded-[24px] p-4 lg:w-[320px] lg:overflow-hidden">
          {form === "buy" ? (
            <>
              <h3 className="font-serif text-2xl font-semibold text-slate-900">Mua thêm bê</h3>
              <p className="mb-4 mt-1 text-sm text-slate-600">Giá {view.nextCowPrice} xu, bạn đang có {coins} xu.</p>
              <CowForm key="buy" busy={farm.busy || coins < (view.nextCowPrice ?? 0)} submit={`Mua ${view.nextCowPrice} xu`} onCancel={() => setForm(null)} onSubmit={async (name, coat) => {
                const result = await farm.adopt(name, coat);
                if (!result) return;
                setForm(null);
                setPicked(result.farm.cows[result.farm.cows.length - 1].id);
              }} />
            </>
          ) : form === "edit" ? (
            <>
              <h3 className="mb-4 font-serif text-2xl font-semibold text-slate-900">Đổi tên, đổi màu</h3>
              <CowForm key={cow.id} name={cow.name} coat={cow.coat} busy={farm.busy} submit="Lưu" onCancel={() => setForm(null)} onSubmit={async (name, coat) => (await farm.update(cow.id, { name, coat })) && setForm(null)} />
            </>
          ) : (
            <>
              <div className="soft-inset mb-4 flex rounded-full p-1" role="tablist">
                {tabs.map(([key, label]) => (
                  <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={cn("flex-1 cursor-pointer rounded-full py-1.5 text-xs font-semibold", tab === key ? "soft-raised-sm text-slate-900" : "text-slate-500")}>{label}</button>
                ))}
              </div>
              <div className="min-h-0 flex-1 px-1 pb-1 lg:-mx-2 lg:overflow-y-auto lg:px-3">
                {tab === "herd" && <HerdPanel herd={farm.herd} me={farm.me} current={view.ownerId} onVisit={visit} />}
                {tab === "pond" && (
                  <PondPanel
                    farm={view} coins={coins} elapsed={elapsed} busy={farm.busy} clock={clock}
                    onBuy={farm.buyFish}
                    onFeed={() => controlRef.current?.go("fish", farm.feedFish)}
                    onSell={farm.sellFish}
                    onPond={() => farm.item(cow.id, "pond")}
                  />
                )}
                {tab === "log" && <LogPanel key={view.ownerId} farm={view} busy={farm.busy} onNote={farm.note} />}
                {tab === "shop" && view.mine && <ShopPanel farm={view} cow={cow} coins={coins} busy={farm.busy} onItem={(item) => farm.item(cow.id, item)} onBuyCow={() => openForm("buy")} />}
              </div>
              <p className="mt-3 hidden text-center text-[11px] text-slate-500 lg:block">Phím mũi tên hoặc bấm chuột để đi. Lại gần bò để xoa đầu, hôn, sút hay cưỡi; bấm vào bò là nó làm trò</p>
            </>
          )}
        </aside>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[45] overflow-y-auto bg-[var(--soft-canvas)] p-3 print:hidden" role="dialog" aria-label="Nông trại">
      {body()}
      {!farm.barn && <div className="fixed right-6 top-6">{close}</div>}
    </div>
  );
};

export default Farm;
