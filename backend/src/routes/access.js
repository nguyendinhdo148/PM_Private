import express from "express";
import { z } from "zod";
import { validateRequest } from "zod-express-middleware";
import { getAccess, setGroupAccess, setUserAccess } from "../controllers/access.js";
import { ALL_KEYS, GROUPS, ROLES } from "../libs/access.js";
import authMiddleware from "../middleware/auth-middleware.js";
import roleMiddleware from "../middleware/role-middleware.js";

const router = express.Router();
const permissions = z.array(z.enum(ALL_KEYS));

// Phân quyền: chỉ admin
router.use(authMiddleware, roleMiddleware(["admin"]));
router.get("/", getAccess);
router.put(
  "/users/:id",
  validateRequest({
    params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }),
    body: z.object({ role: z.enum(ROLES), permissions: permissions.nullable() }),
  }),
  setUserAccess,
);
router.put(
  "/groups/:role",
  validateRequest({ params: z.object({ role: z.enum(GROUPS) }), body: z.object({ permissions }) }),
  setGroupAccess,
);

export default router;
