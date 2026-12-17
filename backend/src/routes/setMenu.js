import express from "express";
import { validateRequest } from "zod-express-middleware";
import { z } from "zod";
import authMiddleware from "../middleware/auth-middleware.js";
import { createSetMenu, deleteSetMenu, getSetMenus, updateSetMenu } from "../controllers/setMenu.js";

const router = express.Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const params = z.object({ id: objectId });
const body = z.object({
  name: z.string().trim().min(1).max(100),
  price: z.number().int().positive(),
  dishIds: z.array(objectId).min(1).max(200),
});

router.use(authMiddleware);
router.get("/", getSetMenus);
router.post("/", validateRequest({ body }), createSetMenu);
router.put("/:id", validateRequest({ params, body }), updateSetMenu);
router.delete("/:id", validateRequest({ params }), deleteSetMenu);

export default router;
