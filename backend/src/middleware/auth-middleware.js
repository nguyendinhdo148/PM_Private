import jwt from "jsonwebtoken";
import { User } from "../models/user.js";

// Đọc "Bearer <token>" → user (null nếu không có token / user không tồn tại).
// Ném lỗi JWT nếu token sai hoặc hết hạn.
const getUserFromRequest = async (req, select) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") && authHeader.split(" ")[1];
  if (!token) return null;
  const { userId } = jwt.verify(token, process.env.JWT_SECRET);
  return User.findById(userId).select(select);
};

const JWT_ERRORS = ["JsonWebTokenError", "TokenExpiredError", "NotBeforeError"];

// Bắt buộc đăng nhập
const authMiddleware = async (req, res, next) => {
  if (req.user) return next(); // đã xác thực ở routes/index.js
  try {
    const user = await getUserFromRequest(req);
    if (!user) return res.status(401).json({ message: "Unauthorized" });
    req.user = user;
    next();
  } catch (error) {
    if (JWT_ERRORS.includes(error.name)) {
      return res.status(401).json({ message: "Token không hợp lệ hoặc đã hết hạn." });
    }
    console.error("Auth middleware error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// KHÔNG chặn request: có token hợp lệ thì gắn req.user (để ghi lịch sử "ai sửa"), không thì cho qua.
export const optionalAuth = async (req, res, next) => {
  if (req.user) return next();
  try {
    const user = await getUserFromRequest(req, "name email");
    if (user) req.user = user;
  } catch {
    /* token sai/hết hạn → coi như ẩn danh */
  }
  next();
};

export default authMiddleware;
