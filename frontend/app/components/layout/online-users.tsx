import { usePresence, type PresenceUser } from "@/provider/presence-context";
import { openBattleship } from "./battleship/rules";
import { openFarm } from "./farm";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";

const AVATAR_COLORS = ["bg-blue-500", "bg-emerald-500", "bg-amber-500", "bg-rose-500", "bg-violet-500", "bg-cyan-500"];
const colorFor = (seed = "") => {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
};

export const PresenceAvatar = ({
  user,
  online,
  size = 36,
  className = "",
}: {
  user: Pick<PresenceUser, "_id" | "name" | "profilePicture">;
  online: boolean;
  size?: number;
  className?: string;
}) => (
  <span className={`relative inline-flex shrink-0 ${className}`} style={{ width: size, height: size }}>
    <span
      className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full font-semibold text-white ring-2 ring-white ${colorFor(user.name || user._id)}`}
      style={{ fontSize: size / 2.6 }}
    >
      {user.profilePicture ? (
        <img src={user.profilePicture} alt={user.name} className="h-full w-full object-cover" />
      ) : (
        (user.name || "?").charAt(0).toUpperCase()
      )}
    </span>
    {online && (
      <span
        className="absolute bottom-0 right-0 rounded-full bg-emerald-500 ring-2 ring-white"
        style={{ width: Math.max(8, size / 3.6), height: Math.max(8, size / 3.6) }}
      />
    )}
  </span>
);

export const OnlineUsers = () => {
  const { others, onlineCount, statusText } = usePresence();
  if (others.length === 0) return null;

  const online = others.filter((u) => u.online);
  const offline = others.filter((u) => !u.online);
  const preview = online.slice(0, 3);

  const Row = ({ u }: { u: PresenceUser }) => (
    <div className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-slate-50">
      <PresenceAvatar user={u} online={u.online} size={36} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-slate-700">
          <span className="font-semibold text-slate-900">{u.name}</span>
          {u.online && <span className="text-emerald-600"> đang hoạt động</span>}
        </p>
        {!u.online && <p className="truncate text-xs text-slate-400">{statusText(u._id)}</p>}
      </div>
      {u.online && (
        <DropdownMenuItem
          onSelect={() => openBattleship(u._id)}
          className="shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold text-blue-700"
        >
          Rủ bắn tàu
        </DropdownMenuItem>
      )}
    </div>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="flex h-10 cursor-pointer items-center gap-2 soft-raised-sm soft-press rounded-full px-3 text-sm sm:pl-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          title="Ai đang hoạt động"
        >
          {preview.length > 0 ? (
            <span className="hidden -space-x-2 sm:flex">
              {preview.map((u) => (
                <PresenceAvatar key={u._id} user={u} online={false} size={26} />
              ))}
            </span>
          ) : (
            <span className="ml-1 h-2 w-2 rounded-full bg-slate-300" />
          )}
          <span className="flex items-center gap-1.5 font-medium text-slate-700">
            {onlineCount > 0 && (
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
            )}
            <span className="hidden xl:inline">{onlineCount} đang hoạt động</span>
            <span className="xl:hidden">{onlineCount}</span>
          </span>
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="border-b border-slate-100 px-4 py-3">
          <p className="text-sm font-semibold text-slate-900">Trạng thái hoạt động</p>
          <p className="text-xs text-slate-500">
            {onlineCount > 0 ? `${onlineCount} người đang hoạt động` : "Hiện chưa có ai hoạt động"}
          </p>
        </div>
        <div className="max-h-[420px] overflow-y-auto p-2">
          {online.length > 0 && (
            <>
              <p className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-600">
                Đang hoạt động · {online.length}
              </p>
              {online.map((u) => <Row key={u._id} u={u} />)}
            </>
          )}
          {offline.length > 0 && (
            <>
              <p className="px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Gần đây
              </p>
              {offline.map((u) => <Row key={u._id} u={u} />)}
            </>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1 border-t border-slate-100 p-2">
          <DropdownMenuItem onSelect={openFarm} className="cursor-pointer justify-center py-2 text-xs font-semibold text-blue-700">
            Nuôi bò
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openBattleship()} className="cursor-pointer justify-center py-2 text-xs font-semibold text-blue-700">
            Bắn tàu với máy
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
