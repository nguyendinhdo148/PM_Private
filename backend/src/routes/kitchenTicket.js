import express from "express";
import { validateRequest } from "zod-express-middleware";
import { z } from "zod";
import authMiddleware from "../middleware/auth-middleware.js";
import { createTicket, getTickets, markTicketSent } from "../controllers/kitchenTicket.js";

const router = express.Router();
const item = z.object({
  name: z.string().min(1).max(150),
  quantity: z.number().int().positive(),
  note: z.string().max(200),
  setName: z.string().max(100).default(""),
  setQuantity: z.number().int().min(0).default(0),
  setNo: z.number().int().min(0).default(0),
});

router.use(authMiddleware);
router.get(
  "/",
  validateRequest({ query: z.object({ from: z.string().datetime(), to: z.string().datetime() }) }),
  getTickets,
);
router.post(
  "/",
  validateRequest({ body: z.object({ tableName: z.string().min(1).max(50), items: z.array(item).min(1).max(300) }) }),
  createTicket,
);
router.patch(
  "/:id/sent",
  validateRequest({ params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }) }),
  markTicketSent,
);

export default router;
