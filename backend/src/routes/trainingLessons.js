import express from "express";
import authMiddleware from "../middleware/auth-middleware.js";
import { can } from "../middleware/access-middleware.js";

import {
  generateLessonWithAI,
  createLessonManually,
  getLessons,
  getLessonById,
  updateLesson,
  publishLesson,
  archiveLesson,
  deleteLesson,
  submitQuiz,        // 👈 THÊM
  updateProgress,    // 👈 THÊM
} from "../controllers/lesson.js";

const router = express.Router();
const manage = can("training.manage");

// Tạo bài học bằng AI — cần quyền tạo / sửa bài học
router.post(
  "/generate",
  authMiddleware,
  manage,
  generateLessonWithAI
);

// Tạo bài học thủ công — cần quyền tạo / sửa bài học
router.post(
  "/manual",
  authMiddleware,
  manage,
  createLessonManually
);

// Lấy danh sách bài học
router.get("/", authMiddleware, getLessons);

// Xem chi tiết bài học
router.get("/:id", authMiddleware, getLessonById);

// Chỉnh sửa bài học
router.put("/:id", authMiddleware, manage, updateLesson);

// Xuất bản bài học
router.patch("/:id/publish", authMiddleware, manage, publishLesson);

// Lưu trữ bài học
router.patch("/:id/archive", authMiddleware, manage, archiveLesson);

// Xóa bài học
router.delete("/:id", authMiddleware, manage, deleteLesson);

// Nộp bài kiểm tra — chấm điểm server-side
router.post("/:id/quiz/submit", authMiddleware, submitQuiz);  // 👈 THÊM

// Cập nhật tiến độ học tập
router.patch("/progress/:lessonId", authMiddleware, updateProgress);  // 👈 THÊM

export default router;