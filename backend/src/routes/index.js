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

import trainingLessonRoutes from "./trainingLessons.js";
import trainingCourseRoutes from "./trainingCourses.js";
import trainingProgressRoutes from "./trainingProgress.js";
import trainingQuizRoutes from "./trainingQuizzes.js";

const router = express.Router();

router.use("/auth", authRoutes);
router.use("/workspaces", workspaceRoutes);
router.use("/projects", projectRoutes);
router.use("/tasks", taskRoutes);
router.use("/users", userRoutes);
router.use("/epics", epicRoutes);
router.use("/stories", storyRoutes);
router.use("/chat", chatRoutes);
router.use("/notifications", notificationRoutes);
router.use("/monthly-reports", monthlyReportRoutes);
router.use("/daily-revenues", dailyRevenueRoutes);
router.use("/report-history", reportHistoryRoutes);
router.use("/invoice-months", invoiceMonthRoutes);
router.use("/invoices", invoiceRoutes);
router.use("/tips", tipRoutes);
router.use("/staff", staffRoutes);
router.use("/funds", fundRoutes);
router.use("/dishes", dishRoutes);
router.use("/set-menus", setMenuRoutes);
router.use("/kitchen-tickets", kitchenTicketRoutes);
// Chấm công (dữ liệu máy chấm công MITACO)
router.use("/timekeeping", timekeepingRoutes);
router.use("/cows", cowRoutes);

// Hoa hồng rượu
router.use("/wine-commission", wineCommissionRoutes);

// Quản lý hủy món
router.use("/cancel-reports", cancelReportRoutes);

// Gửi rượu / Bottle Keep
router.use("/bottle-keep", bottleKeepRoutes);

// AI
router.use("/ai", aiRoutes);

// =========================================================
// HR - EMPLOYEE
// =========================================================
router.use("/employees", employeeRoutes);


/* =========================================================
   TRAINING - ĐÀO TẠO
========================================================= */
router.use("/training/lessons", trainingLessonRoutes);
router.use("/training/courses", trainingCourseRoutes);
router.use("/training/progress", trainingProgressRoutes);
router.use("/training/quizzes", trainingQuizRoutes);

export default router;