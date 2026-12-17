import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { fetchData, patchData, postData } from "@/lib/fetch-util";
import { useAuth } from "@/provider/auth-context";
import { usePresence } from "@/provider/presence-context";
import { TRICKS } from "./cow-talk";
import type { FishKind } from "./fish-art";

export type CareKind = "food" | "water" | "clean" | "joy";
export type Coat = "milk" | "gold" | "cocoa" | "berry";

export interface CowBrief {
  id: string;
  name: string;
  coat: Coat;
  level: number;
  title: string;
  sleeping: boolean;
  mood: number;
  using: string[];
}

export interface FarmSummary {
  ownerId: string;
  ownerName: string;
  weekXp: number;
  cows: CowBrief[];
}

export interface CowLog {
  at: string;
  by: string;
  byName: string;
  kind: CareKind | "harvest" | "fish" | "sleep" | "wake" | "steal" | "note";
  text?: string;
}

// Các số ...In: còn bao nhiêu mili giây nữa, tính từ lúc nhận dữ liệu (useFarm().at)
export interface CowView extends CowBrief {
  xp: number;
  levelXp: number;
  nextXp: number | null;
  stats: Record<CareKind, number>;
  milk: number;
  milkCap: number;
  milkPrice: number;
  careIn: Record<CareKind, number>;
  milkIn: number | null;
  milkFullIn: number | null;
}

export interface FarmView extends FarmSummary {
  mine: boolean;
  cows: CowView[];
  nextCowPrice: number | null;
  grass: number;
  grassMax: number;
  grassPerFeed: number;
  growMs: number;
  plotIn: number[];
  fish: { kind: FishKind; left: number; total: number }[];
  fishFeedIn: number;
  /** Đồ trang trí đang bày */
  using: string[];
  owned: string[];
  log: CowLog[];
}

interface FarmReply {
  farm: FarmView;
  coins: number;
  canSteal: boolean;
  earned?: number;
  litres?: number;
  grew?: boolean;
  count?: number;
}

interface Herd {
  hasCow: boolean;
  herd: FarmSummary[];
}

/** Một lần chăm vừa xảy ra; by = ai làm, để đúng nhân vật đó diễn động tác */
export type Effect = { kind: CareKind | "milk" | "steal" | "fish"; id: number; by: string; cow?: string };

const DID: Record<string, string> = {
  food: "vừa cho bò ăn",
  water: "vừa cho bò uống nước",
  clean: "vừa tắm cho bò",
  joy: "vừa vuốt ve bò",
  fish: "vừa rải thức ăn cho cá",
  sleep: "vừa cho bò đi ngủ",
  wake: "vừa gọi bò dậy",
  steal: "vừa vắt trộm sữa!",
  note: "vừa để lại lời nhắn",
};

export const firstName = (name = "") => name.trim().split(/\s+/).pop() || "Ai đó";

const messageOf = (error: any) => error?.response?.data?.message || "Chuồng bò đang trục trặc, thử lại sau nhé";

/** Dữ liệu và hành động ở một chuồng. ownerId trống = chuồng của mình. */
export const useFarm = (visiting: string | null) => {
  const { user } = useAuth();
  const { socket } = usePresence();
  const client = useQueryClient();
  const me = user?._id ?? "";
  const ownerId = visiting || me;

  const herd = useQuery({ queryKey: ["cows"], queryFn: () => fetchData<Herd>("/cows") });
  const hasCow = herd.data?.hasCow ?? false;
  const barn = useQuery({
    queryKey: ["cows", ownerId],
    queryFn: () => fetchData<FarmReply>(`/cows/${ownerId}`),
    enabled: !!ownerId && hasCow,
    refetchInterval: 60_000, // chỉ số tụt dần, sữa đầy dần
    retry: false,
  });

  const [effect, setEffect] = useState<Effect | null>(null);
  const [visitors, setVisitors] = useState<string[]>([]);
  const effectId = useRef(0);
  const cutting = useRef<Promise<unknown>>(Promise.resolve());
  const play = useCallback((kind: Effect["kind"], by: string, cow?: string) => setEffect({ kind, by, cow, id: ++effectId.current }), []);

  // Sang chuồng khác thì bỏ hiệu ứng của chuồng cũ
  useEffect(() => setEffect(null), [ownerId]);

  // Vào chuồng: thấy ai đang ở đó và việc họ làm
  useEffect(() => {
    if (!socket || !ownerId || !hasCow) return;
    const enter = () => socket.emit("cow:enter", ownerId);
    const onVisitors = (data: { ownerId: string; users: string[] }) => {
      if (data.ownerId === ownerId) setVisitors(data.users.filter((id) => id !== me));
    };
    const onChanged = (data: { ownerId: string; by: string; byName: string; kind: string; cow?: string }) => {
      if (data.ownerId !== ownerId || data.by === me) return;
      client.invalidateQueries({ queryKey: ["cows"] });
      if (DID[data.kind]) toast(`${firstName(data.byName)} ${DID[data.kind]}`);
      if (["food", "water", "clean", "joy", "milk", "steal", "fish"].includes(data.kind)) play(data.kind as Effect["kind"], data.by, data.cow);
    };
    if (socket.connected) enter();
    socket.on("connect", enter);
    socket.on("cow:visitors", onVisitors);
    socket.on("cow:changed", onChanged);
    return () => {
      socket.emit("cow:leave");
      socket.off("connect", enter);
      socket.off("cow:visitors", onVisitors);
      socket.off("cow:changed", onChanged);
      setVisitors([]);
    };
  }, [socket, ownerId, hasCow, me, client, play]);

  const act = useMutation({
    mutationFn: ({ path, body, method = "post" }: { path: string; body?: unknown; method?: "post" | "patch" }) =>
      (method === "patch" ? patchData : postData)<FarmReply>(`/cows${path}`, body ?? {}),
    onSuccess: (data) => {
      client.setQueryData(["cows", data.farm.ownerId], data);
      client.invalidateQueries({ queryKey: ["cows"], exact: true });
    },
    onError: (error) => toast(messageOf(error)),
  });

  const run = async (path: string, body?: unknown, method?: "post" | "patch") => {
    try {
      return await act.mutateAsync({ path, body, method });
    } catch {
      return null; // onError đã báo
    }
  };

  return {
    me,
    herd: herd.data?.herd ?? [],
    hasCow,
    loading: herd.isLoading || (hasCow && barn.isLoading),
    error: herd.isError ? messageOf(herd.error) : barn.isError ? messageOf(barn.error) : null,
    barn: barn.data,
    /** Lúc nhận dữ liệu, mốc để đếm ngược */
    at: barn.dataUpdatedAt,
    socket,
    refresh: () => client.invalidateQueries({ queryKey: ["cows", ownerId] }),
    effect,
    visitors,
    busy: act.isPending,
    adopt: (name: string, coat: Coat) => run("", { name, coat }),
    update: (cow: string, change: { name?: string; coat?: Coat }) => run("/me", { cow, ...change }, "patch"),
    care: async (cow: string, kind: CareKind) => {
      const result = await run(`/${ownerId}/care`, { cow, kind });
      if (!result) return;
      play(kind, me, cow);
      const grown = result.farm.cows.find((item) => item.id === cow);
      if (!result.grew || !grown) return;
      const trick = Object.values(TRICKS).find((item) => item.level === grown.level);
      toast.success(`${grown.name} lên cấp ${grown.level} · ${grown.title}`, { description: trick && `Học được trò mới: ${trick.label}` });
    },
    // Đi ngang nhiều luống liền nhau thì cắt lần lượt
    harvest: (plot: number) => {
      const next = cutting.current.then(() => run(`/${ownerId}/harvest`, { plot }));
      cutting.current = next;
      return next;
    },
    milk: async (cow: string) => {
      const result = await run("/me/milk", { cow });
      if (!result) return;
      play("milk", me, cow);
      toast.success(`Bán sữa được ${result.earned} xu`);
    },
    steal: async (cow: string) => {
      const result = await run(`/${ownerId}/steal`, { cow });
      if (!result) return;
      play("steal", me, cow);
      toast.success(`Trộm được ${String(result.litres).replace(".", ",")} lít, bán được ${result.earned} xu. Chuồn lẹ!`);
    },
    sleep: (cow: string, sleeping: boolean) => run(`/${ownerId}/sleep`, { cow, sleeping }),
    buyFish: (kind: FishKind) => run("/me/fish", { kind }),
    sellFish: async () => {
      const result = await run("/me/fish/sell");
      if (result) toast.success(`Bán ${result.count} con cá được ${result.earned} xu`);
    },
    feedFish: async () => {
      if (await run(`/${ownerId}/fish/feed`)) play("fish", me);
    },
    note: (text: string) => run(`/${ownerId}/note`, { text }),
    item: (cow: string, item: string) => run("/me/items", { cow, item }),
  };
};
