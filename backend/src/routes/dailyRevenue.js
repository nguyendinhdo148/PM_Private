import express from "express";
import { optionalAuth } from "../middleware/auth-middleware.js";
import { bulkImport, create, getAll, getById, update, remove } from "../controllers/dailyRevenue.js";

const router = express.Router();

// Biết ai đang sửa (để ghi lịch sử) — không chặn request nếu thiếu token
router.use(optionalAuth);

router.post("/", create);
router.post("/import", bulkImport);
router.get("/", getAll);
router.get("/:id", getById);
router.put("/:id", update);
router.delete("/:id", remove);

export default router;