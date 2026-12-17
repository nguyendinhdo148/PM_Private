import express from "express";
import { validateRequest } from "zod-express-middleware";
import { z } from "zod";
import authMiddleware from "../middleware/auth-middleware.js";
import { addDishes, deleteDish, getDishes, updateDish } from "../controllers/dish.js";

const router = express.Router();
const name = z.string().max(150);
const params = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) });

router.use(authMiddleware);
router.get("/", getDishes);
router.post("/", validateRequest({ body: z.object({ names: z.array(name).min(1).max(500) }) }), addDishes);
router.put("/:id", validateRequest({ params, body: z.object({ name }) }), updateDish);
router.delete("/:id", validateRequest({ params }), deleteDish);

export default router;
