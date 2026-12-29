import {
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  // =========================
  // AUTH
  // =========================
  layout("routes/auth/auth-layout.tsx", [
    index("routes/root/home.tsx"),
    route("sign-in", "routes/auth/sign-in.tsx"),
    route("sign-up", "routes/auth/sign-up.tsx"),
    route("forgot-password", "routes/auth/forgot-password.tsx"),
    route("reset-password", "routes/auth/reset-password.tsx"),
    route("verify-email", "routes/auth/verify-email.tsx"),
  ]),

  // =========================
  // PORTAL - SẢNH CHÍNH
  // =========================
  route("portal", "routes/portal/index.tsx"),

  // =========================
  // HR - NHÂN SỰ
  // =========================
  layout("routes/hr/hr-layout.tsx", [
    route("hr", "routes/hr/index.tsx"),

    route(
      "hr/employee",
      "routes/hr/employee/index.tsx",
    ),

    // Quản lý chấm công: dữ liệu máy chấm công MITACO (thay trang chấm công cũ)
    route(
      "hr/attendance",
      "routes/hr/timekeeping/index.tsx",
    ),
  ]),

  // =========================
  // TRAINING - ĐÀO TẠO
  // =========================
  layout("routes/training/training-layout.tsx", [
    route("training", "routes/training/TrainingDashboard.tsx"),
    route("training/chinese", "routes/training/ChineseLearning.tsx"),
    route("training/english", "routes/training/EnglishLearning.tsx"),
    route("training/lesson/:lessonId", "routes/training/LessonDetail.tsx"),
    route("training/quiz/:quizId", "routes/training/Quiz.tsx"),
  ]),

  // =========================
  // DASHBOARD CŨ
  // =========================
  layout("routes/dashboard/dashboard-layout.tsx", [
    route("dashboard", "routes/dashboard/index.tsx"),
    route("backlog", "routes/dashboard/backlog.tsx"),

    route(
      "workspaces",
      "routes/dashboard/workspaces/index.tsx",
    ),

    route(
      "workspaces/:workspaceId",
      "routes/dashboard/workspaces/workspace-details.tsx",
    ),

    route(
      "workspaces/:workspaceId/projects/:projectId",
      "routes/dashboard/project/project-details.tsx",
    ),

    route(
      "workspaces/:workspaceId/projects/:projectId/tasks/:taskId",
      "routes/dashboard/task/task-details.tsx",
    ),

    route("my-tasks", "routes/dashboard/my-tasks.tsx"),

    route(
      "daily-report/:reportId",
      "routes/dashboard/dailyreport/DailyReport.tsx",
    ),

    route(
      "members",
      "routes/dashboard/members.tsx",
    ),

    route(
      "wine-commission",
      "routes/dashboard/WineCommission.tsx",
    ),

    route(
      "cancel-report",
      "routes/dashboard/cancel-report.tsx",
    ),

    route(
      "fund-management",
      "routes/dashboard/fund-management.tsx",
    ),

    route(
      "kitchen-ticket",
      "routes/dashboard/kitchen-ticket/KitchenTicket.tsx",
    ),

    route("achieved", "routes/dashboard/achieved.tsx"),
    route("settings", "routes/dashboard/settings.tsx"),
    route("permissions", "routes/dashboard/permissions.tsx"),
  ]),
];