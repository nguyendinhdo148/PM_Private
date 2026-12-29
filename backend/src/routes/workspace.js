import express from "express";
import { validateRequest } from "zod-express-middleware";
import {
  workspaceSchema,
} from "../libs/validate-schema.js";
import authMiddleware from "../middleware/auth-middleware.js";
import { can } from "../middleware/access-middleware.js";
import {
  createWorkspace,
  getWorkspaceDetails,
  getWorkspaceProjects,
  getWorkspaces,
  getWorkspacesStats,
} from "../controllers/workspace.js";
import { z } from "zod";

const router = express.Router();

router.post(
  "/",
  authMiddleware,
  can("debts"),
  validateRequest({ body: workspaceSchema }),
  createWorkspace,
);

// Danh sách tháng của chính mình: layout nào cũng tải nên không cần quyền
router.get("/", authMiddleware, getWorkspaces);

router.get("/:workspaceId", authMiddleware, can("debts"), getWorkspaceDetails);
router.get("/:workspaceId/projects", authMiddleware, can("debts"), getWorkspaceProjects);
router.get("/:workspaceId/stats", authMiddleware, can("debts"), getWorkspacesStats);
export default router;
