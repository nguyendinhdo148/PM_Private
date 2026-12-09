// Theo dõi trạng thái online của người dùng qua Socket.IO.
// Một người có thể mở nhiều tab / nhiều kết nối socket cùng lúc,
// nên ta đếm số kết nối: > 0 là "đang hoạt động", về 0 thì ghi lại lastSeen.
import { User } from "../models/user.js";

const connectionCounts = new Map(); // userId -> số socket đang mở

export const isOnline = (userId) => (connectionCounts.get(String(userId)) || 0) > 0;

export const getOnlineUserIds = () =>
  [...connectionCounts.entries()].filter(([, n]) => n > 0).map(([id]) => id);

export const registerPresence = (io, socket) => {
  const userId = String(socket.userId || "");
  if (!userId) return;

  const prev = connectionCounts.get(userId) || 0;
  connectionCounts.set(userId, prev + 1);

  if (prev === 0) {
    io.emit("presence:update", { userId, online: true, lastSeen: null });
  }

  socket.on("disconnect", async () => {
    const current = (connectionCounts.get(userId) || 1) - 1;

    if (current > 0) {
      connectionCounts.set(userId, current);
      return;
    }

    connectionCounts.delete(userId);
    const lastSeen = new Date();

    io.emit("presence:update", { userId, online: false, lastSeen: lastSeen.toISOString() });

    try {
      await User.updateOne({ _id: userId }, { $set: { lastSeen } });
    } catch (err) {
      console.error("Không lưu được lastSeen:", err.message);
    }
  });
};

// GET /chat/presence — danh sách người dùng kèm trạng thái hoạt động
export const getPresenceList = async (req, res) => {
  try {
    const users = await User.find({}).select("name email profilePicture lastSeen").lean();
    res.status(200).json(
      users.map((u) => ({
        _id: String(u._id),
        name: u.name,
        email: u.email,
        profilePicture: u.profilePicture,
        online: isOnline(u._id),
        lastSeen: u.lastSeen || null,
      })),
    );
  } catch (error) {
    console.error("Get presence error:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};
