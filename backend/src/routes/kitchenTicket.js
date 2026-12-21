import express from "express";
import { validateRequest } from "zod-express-middleware";
import { z } from "zod";
import authMiddleware from "../middleware/auth-middleware.js";
import { createTicket, deleteSavedOrder, getSavedOrders, getTickets, saveOrder } from "../controllers/kitchenTicket.js";

const router = express.Router();
const item = z.object({
  name: z.string().min(1).max(150),
  quantity: z.number().int().positive(),
  note: z.string().max(200),
  setName: z.string().max(100).default(""),
  setQuantity: z.number().int().min(0).default(0),
  setNo: z.number().int().min(0).default(0),
});

const line = z.object({
  id: z.string().min(1).max(100),
  dishId: z.string().min(1).max(100),
  groupId: z.string().max(100).nullable(),
  setId: z.string().max(100).nullable(),
  setName: z.string().max(100),
  swappedFrom: z.object({ dishId: z.string().max(100), name: z.string().max(150) }).optional(),
  name: z.string().min(1).max(150),
  quantity: z.number().int().positive(),
  note: z.string().max(200),
  printedAt: z.string().datetime().nullable().optional(),
});
const tableParam = z.object({ tableId: z.string().min(1).max(50) });

router.use(authMiddleware);
router.get("/saved", getSavedOrders);
router.put(
  "/saved/:tableId",
  validateRequest({ params: tableParam, body: z.object({
      tableName: z.string().min(1).max(50),
      lines: z.array(line).min(1).max(300),
      // "print" = vừa xuất phiếu (lưu kèm dấu đã xuất)
      action: z.enum(["save", "print"]).default("save"),
      printedCount: z.number().int().min(0).max(300).default(0),
      socketId: z.string().max(100).optional(),
    }),
  }),
  saveOrder,
);
router.delete(
  "/saved/:tableId",
  validateRequest({ params: tableParam, query: z.object({ socketId: z.string().max(100).optional() }) }),
  deleteSavedOrder,
);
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

export default router;
