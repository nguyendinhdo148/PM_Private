import { accessOf } from "../libs/access.js";

const check = async (req, res, next, keys) => {
  try {
    req.access ??= await accessOf(req.user);
    if (req.access.isAdmin || keys.some((k) => req.access.permissions.includes(k))) return next();
    res.status(403).json({ message: "Bạn chưa được cấp quyền dùng chức năng này." });
  } catch (error) {
    console.error("Access middleware error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

/** Cần ít nhất 1 trong các quyền (đặt sau authMiddleware). */
export const can = (...keys) => (req, res, next) => check(req, res, next, keys);

/** Xem (GET) và ghi (còn lại) cần quyền khác nhau. */
export const canReadWrite = (read, write) => (req, res, next) =>
  check(req, res, next, ["GET", "HEAD"].includes(req.method) ? read : write);
