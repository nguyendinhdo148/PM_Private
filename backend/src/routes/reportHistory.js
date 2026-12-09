import express from "express";
import authMiddleware from "../middleware/auth-middleware.js";
import { getHistory, restore } from "../controllers/reportHistory.js";

const router = express.Router();

// Lịch sử chỉnh sửa báo cáo tháng
router.get("/", authMiddleware, getHistory);
router.post("/:id/restore", authMiddleware, restore);

export default router;
