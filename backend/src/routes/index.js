import express from "express";
import authRoutes from "./auth.js";
import workspaceRoutes from "./workspace.js";
import projectRoutes from "./project.js";
import taskRoutes from "./task.js";
import userRoutes from "./user.js";
import epicRoutes from "./epic.js";
import storyRoutes from "./story.js";
import chatRoutes from "./chat.js";
import notificationRoutes from "./notification.js";
import monthlyReportRoutes from "./monthlyReport.js";
import dailyRevenueRoutes from "./dailyRevenue.js";
import reportHistoryRoutes from "./reportHistory.js";
import invoiceMonthRoutes from "./invoiceMonth.js";
import invoiceRoutes from "./invoice.js";
import staffRoutes from "./staff.js";
import tipRoutes from "./tip.js";
import fundRoutes from "./fund.js";
import dishRoutes from "./dish.js";
import setMenuRoutes from "./setMenu.js";
import kitchenTicketRoutes from "./kitchenTicket.js";
import wineCommissionRoutes from "./wineCommission.js";
import cancelReportRoutes from "./cancelReport.js";
import bottleKeepRoutes from "./bottleKeep.js";
import aiRoutes from "./ai-routes.js";
import employeeRoutes from "./employee.js";
import timekeepingRoutes from "./timekeeping.js";
import cowRoutes from "./cow.js";
import accessRoutes from "./access.js";
import auth from "../middleware/auth-middleware.js";
import { can, canReadWrite } from "../middleware/access-middleware.js";
import { TIME_KEYS, TRAINING_KEYS } from "../libs/access.js";

import trainingLessonRoutes from "./trainingLessons.js";
import trainingCourseRoutes from "./trainingCourses.js";
import trainingProgressRoutes from "./trainingProgress.js";
import trainingQuizRoutes from "./trainingQuizzes.js";

const router = express.Router();

// Quyền theo trang (danh mục: libs/access.js). Trang nào gọi API nào thì API đó cần quyền của trang ấy.
router.use("/auth", authRoutes);
router.use("/access", accessRoutes);
router.use("/workspaces", workspaceRoutes);
router.use("/projects", auth, can("debts"), projectRoutes);
router.use("/tasks", auth, canReadWrite(["debts", "dashboard"], ["debts"]), taskRoutes);
router.use("/users", userRoutes);
router.use("/epics", auth, can("debts"), epicRoutes);
router.use("/stories", auth, can("debts"), storyRoutes);
// Số tin chưa đọc và danh sách đang online hiện ở mọi trang nên ai đăng nhập cũng đọc được
const chatAccess = (req, res, next) =>
  req.method === "GET" && ["/conversations", "/presence"].includes(req.path) ? next() : can("chat")(req, res, next);
router.use("/chat", auth, chatAccess, chatRoutes);
router.use("/notifications", notificationRoutes);
router.use("/monthly-reports", auth, canReadWrite(["revenue", "dashboard"], ["revenue"]), monthlyReportRoutes);
router.use("/daily-revenues", auth, can("revenue"), dailyRevenueRoutes);
router.use("/report-history", auth, can("revenue"), reportHistoryRoutes);
router.use("/invoice-months", auth, can("invoices"), invoiceMonthRoutes);
router.use("/invoices", auth, can("invoices"), invoiceRoutes);
router.use("/tips", auth, can("tips"), tipRoutes);
router.use("/staff", auth, canReadWrite(["tips", "wine"], ["tips"]), staffRoutes);
router.use("/funds", auth, can("funds"), fundRoutes);
router.use("/dishes", auth, can("kitchen"), dishRoutes);
router.use("/set-menus", auth, can("kitchen"), setMenuRoutes);
router.use("/kitchen-tickets", auth, can("kitchen"), kitchenTicketRoutes);
// Chấm công (dữ liệu máy chấm công MITACO)
router.use("/timekeeping", auth, can("hr.home", ...TIME_KEYS), timekeepingRoutes);
router.use("/cows", cowRoutes);

// Hoa hồng rượu
router.use("/wine-commission", auth, canReadWrite(["wine", "dashboard"], ["wine"]), wineCommissionRoutes);

// Quản lý hủy món
router.use("/cancel-reports", auth, can("cancel"), cancelReportRoutes);

// Gửi rượu / Bottle Keep
router.use("/bottle-keep", bottleKeepRoutes);

// AI
router.use("/ai", auth, can("revenue"), aiRoutes);

// =========================================================
// HR - EMPLOYEE
// =========================================================
router.use("/employees", auth, can("hr.employee"), employeeRoutes);


/* =========================================================
   TRAINING - ĐÀO TẠO
========================================================= */
router.use("/training/lessons", auth, can(...TRAINING_KEYS), trainingLessonRoutes);
router.use("/training/courses", auth, canReadWrite(TRAINING_KEYS, ["training.manage"]), trainingCourseRoutes);
router.use("/training/progress", auth, can(...TRAINING_KEYS), trainingProgressRoutes);
router.use("/training/quizzes", auth, can(...TRAINING_KEYS), trainingQuizRoutes);

export default router;