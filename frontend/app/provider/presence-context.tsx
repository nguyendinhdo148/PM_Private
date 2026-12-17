// Trạng thái hoạt động của người dùng (đang online / hoạt động X phút trước),
// dùng chung cho mọi trang trong dashboard: header, chat, ...
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { fetchData } from "@/lib/fetch-util";
import type { Socket } from "socket.io-client";
import { useSocket } from "@/hooks/useSocket";
import { useAuth } from "@/provider/auth-context";

export interface PresenceUser {
  _id: string;
  name: string;
  email?: string;
  profilePicture?: string;
  online: boolean;
  lastSeen: string | null;
}

interface PresenceContextValue {
  /** Kết nối dùng chung của khung trang (trò bắn tàu cũng dùng) */
  socket: Socket | null;
  users: PresenceUser[];
  /** Người khác (không gồm mình), đang online xếp trước, rồi theo lần cuối hoạt động */
  others: PresenceUser[];
  onlineCount: number;
  getPresence: (userId?: string) => PresenceUser | undefined;
  isOnline: (userId?: string) => boolean;
  /** "Đang hoạt động" | "Hoạt động 5 phút trước" | ... */
  statusText: (userId?: string) => string;
}

const PresenceContext = createContext<PresenceContextValue | null>(null);

export const formatLastSeen = (lastSeen: string | null, now = Date.now()) => {
  if (!lastSeen) return "Chưa hoạt động gần đây";
  const diff = Math.max(0, now - new Date(lastSeen).getTime());
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "Hoạt động vừa xong";
  if (min < 60) return `Hoạt động ${min} phút trước`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `Hoạt động ${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Hoạt động ${days} ngày trước`;
  return `Hoạt động ${new Date(lastSeen).toLocaleDateString("vi-VN")}`;
};

export const PresenceProvider = ({ children }: { children: React.ReactNode }) => {
  const { user } = useAuth();
  const { socket, isConnected } = useSocket();
  const [users, setUsers] = useState<PresenceUser[]>([]);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const list = await fetchData<PresenceUser[]>("/chat/presence");
      setUsers(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error("Lỗi tải trạng thái hoạt động:", err);
    }
  }, []);

  // Tải lại mỗi khi (re)connect — để không bỏ lỡ cập nhật lúc mất kết nối
  useEffect(() => {
    if (user) load();
  }, [user, isConnected, load]);

  useEffect(() => {
    if (!socket) return;
    const onUpdate = (data: { userId: string; online: boolean; lastSeen: string | null }) => {
      setUsers((prev) => {
        const exists = prev.some((u) => u._id === data.userId);
        if (!exists) {
          load(); // người dùng mới chưa có trong danh sách
          return prev;
        }
        return prev.map((u) =>
          u._id === data.userId
            ? { ...u, online: data.online, lastSeen: data.online ? u.lastSeen : data.lastSeen }
            : u,
        );
      });
    };
    socket.on("presence:update", onUpdate);
    return () => {
      socket.off("presence:update", onUpdate);
    };
  }, [socket, load]);

  // Cập nhật chữ "X phút trước" mỗi 30 giây
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const value = useMemo<PresenceContextValue>(() => {
    const byId = new Map(users.map((u) => [u._id, u]));
    const others = users
      .filter((u) => u._id !== user?._id)
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return new Date(b.lastSeen || 0).getTime() - new Date(a.lastSeen || 0).getTime();
      });
    const getPresence = (id?: string) => (id ? byId.get(id) : undefined);
    return {
      socket,
      users,
      others,
      onlineCount: others.filter((u) => u.online).length,
      getPresence,
      isOnline: (id) => !!getPresence(id)?.online,
      statusText: (id) => {
        const p = getPresence(id);
        if (!p) return "";
        return p.online ? "Đang hoạt động" : formatLastSeen(p.lastSeen, now);
      },
    };
  }, [socket, users, user?._id, now]);

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
};

const EMPTY: PresenceContextValue = {
  socket: null,
  users: [],
  others: [],
  onlineCount: 0,
  getPresence: () => undefined,
  isOnline: () => false,
  statusText: () => "",
};

/** Dùng được cả ngoài Provider (trả về rỗng) để không làm vỡ trang */
export const usePresence = () => useContext(PresenceContext) ?? EMPTY;
