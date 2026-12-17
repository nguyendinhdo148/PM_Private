import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import type { Socket } from "socket.io-client";
import { Cow, shapeOf, SleepingCow } from "./cow-art";
import { isPlay, isTrick, lineFor, moodTopic, PLAYS, RIDE_LEVEL, TRICKS, tricksOf, type Play, type Trick } from "./cow-talk";
import { Farmer } from "./farmer-art";
import { Fish, Shoal } from "./fish-art";
import { armVars, bowVar, depth, facesLeft, PLACES, standFor, WORLD, type Job, type Place } from "./poses";
import { Backdrop, Bubble, Crumbs, DECOR, Muck, Particles, Plot, Shade, Trough, useSky } from "./scene";
import { useWalk } from "./use-walk";
import type { CowView, Effect, FarmView } from "./use-farm";

const TROUGH_Y = 478;
const POND = { x: 186, y: 590 };
// Chỗ nằm ngủ trong chuồng, hàng sau trước
const BEDS = [[116, 428], [184, 428], [132, 404], [174, 402]];
const plotAt = (i: number) => ({ x: 1180 + (i % 4) * 152, y: 524 + Math.floor(i / 4) * 104 });

const CARE_MS: Record<Effect["kind"], number> = { food: 4200, water: 3800, clean: 3300, joy: 2800, milk: 3300, steal: 3300, fish: 2500 };

export interface FarmControl {
  go: (place: Place, arrive?: () => void) => void;
  /** Đi tới đúng chỗ bên cạnh con bò rồi làm */
  approach: (job: Job, cowId: string, arrive: () => void) => void;
  play: (play: Play, cowId: string) => void;
  trick: (trick: Trick, cowId: string) => void;
  ride: (cowId: string) => void;
  dismount: () => void;
}

interface Action {
  kind: string;
  id: string;
}

interface FarmWorldProps {
  farm: FarmView;
  effect: Effect | null;
  /** Thời gian đã trôi từ lúc nhận dữ liệu */
  elapsed: number;
  me: { id: string; name: string };
  visitors: { id: string; name: string }[];
  socket: Socket | null;
  controlRef: RefObject<FarmControl | null>;
  onHarvest: (plot: number) => Promise<unknown>;
  onPond: () => void;
  /** Đang đứng cạnh con nào, đang cưỡi con nào */
  onNear: (cowId: string | null) => void;
  onRide: (cowId: string | null) => void;
  onPick: (cowId: string) => void;
}

/** Một giá trị cho mỗi con bò, tự mất sau một lúc */
const useTimed = <T,>() => {
  const [values, setValues] = useState<Record<string, T>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const put = useCallback((id: string, value: T, ms: number) => {
    setValues((prev) => ({ ...prev, [id]: value }));
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(() => setValues(({ [id]: _, ...others }) => others as Record<string, T>), ms);
  }, []);
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);
  return [values, put] as const;
};

export const FarmWorld = ({ farm, effect, elapsed, me, visitors, socket, controlRef, onHarvest, onPond, onNear, onRide, onPick }: FarmWorldProps) => {
  const sky = useSky();
  const svgRef = useRef<SVGSVGElement>(null);
  const skyRef = useRef<SVGGElement>(null);
  const hillRef = useRef<SVGGElement>(null);
  const [cut, setCut] = useState<Set<number>>(new Set()); // luống vừa cắt, chờ máy chủ trả lời
  const sentRef = useRef(new Set<number>()); // chặn gửi trùng khi React chưa kịp vẽ lại
  const pond = farm.using.includes("pond");
  const nameOf = (id: string) => (id === me.id ? me.name : (visitors.find((v) => v.id === id)?.name ?? "bạn"));
  const cowOf = (id?: string) => farm.cows.find((cow) => cow.id === id);

  const [speech, setSpeech] = useTimed<{ text: string; id: number }>();
  const [actions, setAction] = useTimed<Action>();
  const [crumbs, setCrumbs] = useTimed<{ x: number; y: number; left: boolean; level: number; id: string }>();
  const spokeAt = useRef(0);

  const say = useCallback((cowId: string, text: string) => {
    spokeAt.current = Date.now();
    setSpeech(cowId, { text, id: Date.now() }, 2400 + text.length * 45);
  }, [setSpeech]);
  const perform = useCallback((cowId: string, kind: string, ms: number) => setAction(cowId, { kind, id: `${kind}${Date.now()}` }, ms), [setAction]);

  const growth = farm.plotIn.map((left, i) => (cut.has(i) ? 0 : Math.min(1, 1 - (left - elapsed) / farm.growMs)));

  const harvest = (plot: number) => {
    sentRef.current.add(plot);
    setCut((prev) => new Set(prev).add(plot));
    doing(me.id, "harvest", 640);
    onHarvest(plot).finally(() => {
      setCut((prev) => new Set([...prev].filter((i) => i !== plot)));
      setTimeout(() => sentRef.current.delete(plot), 1000);
    });
  };

  // Đi ngang trước mặt thì bò bắt chuyện; phải đi ra rồi quay lại mới nói tiếp
  const greeted = useRef<string | null>(null);

  const { walkerOf, beastOf, riderOf, walkTo, hold, bolt } = useWalk({
    svgRef, skyRef, hillRef, socket, pond,
    me: me.id,
    herd: farm.cows,
    props: [TROUGH_Y, ...(pond ? [POND.y] : []), plotAt(0).y, plotAt(4).y],
    // Đi ngang luống chín là cắt luôn
    onStep: (x, y) => {
      if (x < 1090 || farm.grass + sentRef.current.size >= farm.grassMax) return;
      const plot = growth.findIndex((value, i) => value >= 1 && !sentRef.current.has(i) && Math.abs(plotAt(i).x - x) < 58 && Math.abs(plotAt(i).y + 12 - y) < 58);
      if (plot >= 0) harvest(plot);
    },
    onNear: (cowId) => {
      onNear(cowId);
      if (cowId && cowId !== greeted.current && !walkerOf(me.id).ride && Date.now() - spokeAt.current > 4000) say(cowId, lineFor("pass", me.name));
      greeted.current = cowId;
    },
  });

  // Nhân vật diễn động tác tay, xem [data-doing] trong farm.css
  const doing = (userId: string, kind: string, ms: number, cow?: CowView) => {
    const walker = walkerOf(userId);
    const { el } = walker;
    if (cow) {
      walker.left = facesLeft((kind === "steal" ? "milk" : kind) as Job, beastOf(cow.id).left);
      Object.entries(armVars(cow.level)).forEach(([name, value]) => el?.style.setProperty(name, value));
    }
    el?.setAttribute("data-doing", kind);
    setTimeout(() => el?.getAttribute("data-doing") === kind && el.removeAttribute("data-doing"), ms);
  };

  /** Báo cho máy người khác: bò nào, đang làm gì, đứng ở đâu */
  const tell = (cowId: string, trick: string, line = "") => {
    const { x, y } = beastOf(cowId);
    socket?.emit("cow:trick", { cow: cowId, trick, line, x, y });
  };

  // Có người vừa chăm: con bò và đúng người đó cùng diễn
  const onEffect = ({ kind, by, cow: cowId, id }: Effect) => {
    const ms = CARE_MS[kind];
    const cow = cowOf(cowId);
    if (kind === "fish") {
      walkerOf(by).left = true;
      perform("pond", "fish", ms);
      const witness = farm.cows.find((item) => !item.sleeping);
      if (witness) say(witness.id, lineFor("fish"));
    }
    doing(by, kind, ms, cow);
    if (!cow || cow.sleeping) return;
    const beast = hold(cow.id, ms + 900);
    perform(cow.id, kind, ms);
    if (kind === "food") setCrumbs(cow.id, { x: beast.x, y: beast.y, left: beast.left, level: cow.level, id: `${id}` }, 24_000);
    say(cow.id, lineFor(kind, nameOf(by)));
  };
  const effectRef = useRef(onEffect);
  effectRef.current = onEffect;
  useEffect(() => {
    if (effect) effectRef.current(effect);
  }, [effect]);

  // Lên cấp thì khoe, đi ngủ hay thức dậy thì nói một câu
  const before = useRef(new Map(farm.cows.map((cow) => [cow.id, cow])));
  useEffect(() => {
    const timers = farm.cows.flatMap((cow) => {
      const old = before.current.get(cow.id);
      if (!old) return [setTimeout(() => say(cow.id, lineFor("guest", me.name)), 600)];
      if (old.sleeping !== cow.sleeping) say(cow.id, lineFor(cow.sleeping ? "sleep" : "wake", me.name));
      return cow.level > old.level ? [setTimeout(() => say(cow.id, lineFor("grew")), 4600)] : [];
    });
    before.current = new Map(farm.cows.map((cow) => [cow.id, cow]));
    return () => timers.forEach(clearTimeout);
  }, [farm.cows.map((cow) => `${cow.id}${cow.level}${cow.sleeping}`).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Một con bất kỳ đang thức và đang rảnh */
  const anyCow = () => {
    const free = farm.cows.filter((cow) => !actions[cow.id]);
    return free[Math.floor(Math.random() * free.length)];
  };

  // Khách vừa tới thì chào
  const known = useRef<string[]>([]);
  useEffect(() => {
    const guest = visitors.find((v) => !known.current.includes(v.id));
    known.current = visitors.map((v) => v.id);
    const cow = anyCow();
    if (guest && cow && !cow.sleeping) say(cow.id, lineFor("guest", guest.name));
  }, [visitors.map((v) => v.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lâu lâu tự nói một câu
  const idleRef = useRef(() => {});
  idleRef.current = () => {
    const cow = anyCow();
    if (!cow || Date.now() - spokeAt.current < 16_000) return;
    say(cow.id, lineFor(cow.sleeping ? "asleep" : moodTopic(cow.stats, sky === "night"), me.name));
  };
  useEffect(() => {
    const timer = setInterval(() => idleRef.current(), 8000);
    return () => clearInterval(timer);
  }, []);

  // ---------- Chơi với bò ----------
  const react = (cowId: string, kind: Trick | Play, line: string, by: string) => {
    const { ms } = isTrick(kind) ? TRICKS[kind] : PLAYS[kind];
    hold(cowId, ms + 900);
    perform(cowId, kind, ms);
    say(cowId, line);
    if (!isPlay(kind)) return;
    doing(by, kind, ms, cowOf(cowId));
    if (kind === "kick") setTimeout(() => bolt(cowId), 420);
  };

  const trick = (name: Trick, cowId: string) => {
    const cow = cowOf(cowId);
    if (!cow || cow.sleeping || actions[cowId] || riderOf(cowId)) return;
    const line = lineFor("touch", me.name);
    react(cowId, name, line, me.id);
    tell(cowId, name, line);
  };

  const dismount = () => {
    const self = walkerOf(me.id);
    if (!self.ride) return;
    tell(self.ride, "off");
    self.ride = undefined;
    self.toX = self.x;
    self.toY = self.y = self.y + 16;
    onRide(null);
  };

  // Người khác chơi với bò
  const onTrick = (data: { userId: string; cow: string; trick: string; line: string; x: number; y: number }) => {
    if (!cowOf(data.cow)) return;
    const walker = walkerOf(data.userId);
    if (data.trick === "ride") walker.ride = data.cow;
    else if (data.trick === "off") walker.ride = undefined;
    else if (data.trick.startsWith("hold")) hold(data.cow, 9000, { x: data.x, y: data.y, left: data.trick === "hold-left" });
    else if (isTrick(data.trick) || isPlay(data.trick)) return react(data.cow, data.trick, data.line, data.userId);
    if (data.line) say(data.cow, data.line);
  };
  const onTrickRef = useRef(onTrick);
  onTrickRef.current = onTrick;
  useEffect(() => {
    if (!socket) return;
    const listen = (data: Parameters<typeof onTrick>[0]) => onTrickRef.current(data);
    socket.on("cow:trick", listen);
    return () => void socket.off("cow:trick", listen);
  }, [socket]);

  const go: FarmControl["go"] = (place, arrive) => {
    dismount();
    const { x, y, left } = PLACES[place];
    walkTo(x, y, () => {
      walkerOf(me.id).left = left;
      arrive?.();
    });
  };

  const approach: FarmControl["approach"] = (job, cowId, arrive) => {
    const cow = cowOf(cowId);
    if (!cow || cow.sleeping) return;
    dismount();
    if (riderOf(cowId)) return say(cowId, lineFor("taken"));
    // Gọi bò đứng lại trước đã, rồi mình đi tới
    const beast = beastOf(cowId);
    const { spot, cowLeft } = standFor(job, beast, cow.level);
    beast.left = cowLeft;
    hold(cowId, 9000);
    tell(cowId, cowLeft ? "hold-left" : "hold-right");
    walkTo(spot.x, spot.y, () => {
      walkerOf(me.id).left = spot.left;
      arrive();
    });
  };

  // Nút bên ngoài cũng điều khiển nhân vật và bò được
  controlRef.current = {
    go,
    approach,
    trick,
    dismount,
    play: (name, cowId) =>
      approach(name, cowId, () => {
        const line = lineFor(name === "pet" ? "joy" : name, me.name);
        react(cowId, name, line, me.id);
        tell(cowId, name, line);
      }),
    ride: (cowId) => {
      const cow = cowOf(cowId);
      if (!cow) return;
      if (cow.level < RIDE_LEVEL) return say(cowId, lineFor("tooSmall"));
      approach("ride", cowId, () => {
        if (riderOf(cowId)) return;
        const self = walkerOf(me.id);
        const { x, y, left } = beastOf(cowId);
        Object.assign(self, { ride: cowId, x, y, toX: x, toY: y, left });
        const line = lineFor("ride", me.name);
        say(cowId, line);
        tell(cowId, "ride", line);
        onRide(cowId);
      });
    },
  };

  const onGround = (event: ReactPointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix || event.button !== 0) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    walkTo(point.x, point.y);
  };
  const tap = (run: () => void) => (event: ReactPointerEvent) => {
    event.stopPropagation();
    run();
  };
  const touch = (cow: CowView) => {
    onPick(cow.id);
    if (cow.sleeping) return say(cow.id, lineFor("asleep"));
    const tricks = tricksOf(cow.level);
    trick(tricks[Math.floor(Math.random() * tricks.length)], cow.id);
  };

  const people = [{ ...me, me: true }, ...visitors.filter((v) => v.id !== me.id).map((v) => ({ ...v, me: false }))];
  const inBed = farm.cows.filter((cow) => cow.sleeping && beastOf(cow.id).inBed);
  const fed = actions.pond;

  // Vẽ từ xa tới gần: ai đứng thấp hơn trên màn hình thì ở phía trước
  const layers: { key: string; y: number; node: ReactNode }[] = [
    {
      key: "ground",
      y: 0,
      node: (
        <>
          <g transform="translate(620 548)"><Muck clean={Math.min(...farm.cows.map((cow) => cow.stats.clean))} /></g>
          {Object.values(crumbs).map((crumb) => (
            <g key={crumb.id} transform={`translate(${crumb.x} ${crumb.y}) scale(${(crumb.left ? -1 : 1) * depth(crumb.y)} ${depth(crumb.y)})`}><Crumbs level={crumb.level} /></g>
          ))}
          {inBed
            .map((cow, i) => ({ cow, x: BEDS[i % 4][0], y: BEDS[i % 4][1] }))
            .sort((a, b) => a.y - b.y)
            .map(({ cow, x, y }, i) => (
              <g key={cow.id} transform={`translate(${inBed.length === 1 ? 150 : x} ${y})`} className="cursor-pointer" onPointerDown={tap(() => touch(cow))}>
                <SleepingCow coat={cow.coat} level={cow.level} using={cow.using} />
                <path d="M-44 10 q6 -14 18 -8 q12 -12 26 -2 q14 -10 24 2 q12 -4 18 8Z" fill="#e2b552" />
                {[0, 1, 2].map((z) => <text key={z} x={26} y={-50} className="cow-zzz" style={{ animationDelay: `${z * 1.2 + i * 0.5}s`, transformOrigin: "26px -50px" }} fontSize={20 + z * 3} fontWeight="800" fill="#fffdf7">Z</text>)}
              </g>
            ))}
        </>
      ),
    },
    {
      key: "trough",
      y: TROUGH_Y,
      node: <g transform={`translate(0 ${TROUGH_Y})`}><Trough food={Math.max(...farm.cows.map((cow) => cow.stats.food))} water={Math.max(...farm.cows.map((cow) => cow.stats.water))} /></g>,
    },
    ...farm.cows.map((cow) => {
      const beast = beastOf(cow.id);
      const action = actions[cow.id];
      return {
        key: cow.id,
        y: beast.y,
        node: (
          <g ref={(el) => { beast.el = el; }} style={bowVar(cow.level)} visibility={cow.sleeping && beast.inBed ? "hidden" : undefined} className="cursor-pointer" onPointerDown={tap(() => touch(cow))}>
            <g data-flip="">
              <Cow coat={cow.coat} level={cow.level} stats={cow.stats} using={cow.using} action={action?.kind} talking={!!speech[cow.id]} />
              {action && <g key={action.id}><Particles kind={action.kind} level={cow.level} /></g>}
            </g>
          </g>
        ),
      };
    }),
    ...(pond
      ? [{
          key: "pond",
          y: POND.y,
          node: (
            <g className="cursor-pointer" onPointerDown={tap(() => { go("fish"); onPond(); })}>
              {DECOR.pond.art}
              <g transform={`translate(${POND.x} ${POND.y - 1})`}>
                <Shoal fish={farm.fish.map(({ kind, left, total }) => ({ kind, growth: Math.min(1, 1 - (left - elapsed) / total) }))} />
                {fed && (
                  <g key={fed.id} pointerEvents="none">
                    {Array.from({ length: 10 }, (_, i) => (
                      <g key={i} transform={`translate(${((i * 37) % 130) - 60} ${((i * 11) % 24) - 12})`}><circle r="3.4" fill="#8a5a2c" className="farm-fx-fall" style={{ animationDelay: `${i * 0.2}s` }} /></g>
                    ))}
                    {farm.fish.slice(0, 3).map(({ kind }, i) => (
                      <g key={i} transform={`translate(${i * 46 - 40} 0)`}><g className="fish-jump" style={{ animationDelay: `${0.5 + i * 0.4}s` }}><Fish kind={kind} /></g></g>
                    ))}
                  </g>
                )}
              </g>
            </g>
          ),
        }]
      : []),
    ...growth.map((value, i) => {
      const { x, y } = plotAt(i);
      return {
        key: `plot${i}`,
        y,
        node: (
          <g transform={`translate(${x} ${y})`} className="cursor-pointer" onPointerDown={tap(() => walkTo(x, y + 14))}>
            <Plot growth={Math.max(0, value)} />
          </g>
        ),
      };
    }),
    ...people.map((person) => {
      const walker = walkerOf(person.id);
      return {
        key: person.id,
        y: walker.y,
        node: (
          <g ref={(el) => { walker.el = el; }} pointerEvents="none">
            <Farmer id={person.id} name={person.name} me={person.me} />
          </g>
        ),
      };
    }),
  ];
  layers.sort((a, b) => a.y - b.y);

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 1000 ${WORLD.height}`}
      preserveAspectRatio="xMidYMax slice"
      className="absolute inset-0 size-full cursor-pointer touch-pan-y select-none"
      role="img"
      aria-label={`Nông trại của ${farm.ownerName}`}
      onPointerDown={onGround}
    >
      <Backdrop sky={sky} using={farm.using} skyRef={skyRef} hillRef={hillRef} />
      {layers.map(({ key, node }) => <g key={key}>{node}</g>)}
      <Shade sky={sky} />
      {farm.cows.map((cow) => {
        const { size } = shapeOf(cow.level);
        const words = speech[cow.id];
        return (
          <g key={cow.id} ref={(el) => { beastOf(cow.id).tag = el; }} pointerEvents="none">
            {words ? (
              <g key={words.id}><Bubble text={words.text} /></g>
            ) : farm.cows.length > 1 && !cow.sleeping ? (
              // Nhiều bò thì đề tên cho khỏi lộn
              <text y={-4 - size * 8} textAnchor="middle" fontSize="15" fontWeight="700" fill="#fffdf7" stroke="#3a2f20" strokeWidth="3.5" paintOrder="stroke" strokeLinejoin="round">{cow.name}</text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
};
