import jwt from "jsonwebtoken";
import { User } from "../models/user.js";

// Giống authMiddleware nhưng KHÔNG chặn request: có token hợp lệ thì gắn req.user,
// không có thì cho qua. Dùng để biết "ai" sửa dữ liệu mà không đổi quyền truy cập.
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      const decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId).select("name email");
      if (user) req.user = user;
    }
  } catch {
    /* token sai/hết hạn → coi như ẩn danh */
  }
  next();
};

export default optionalAuth;
