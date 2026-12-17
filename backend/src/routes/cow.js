import express from "express";
import { validateRequest } from "zod-express-middleware";
import { z } from "zod";
import authMiddleware from "../middleware/auth-middleware.js";
import { COATS, FISH, KINDS, NOTE_MAX, PLOTS, SHOP } from "../libs/cow-rules.js";
import {
  adoptCow, buyFish, careCow, feedPond, getCow, getHerd, harvest, leaveNote, milkCow, sellGrownFish, sleepCow, stealMilk,
  updateCow, useItem,
} from "../controllers/cow.js";

const router = express.Router();
const name = z.string().trim().min(1).max(20);
const coat = z.enum(COATS);
const id = z.string().regex(/^[a-f\d]{24}$/i);
const params = z.object({ ownerId: id });
const one = z.object({ cow: id }); // làm với con nào

router.use(authMiddleware);
router.get("/", getHerd);
router.post("/", validateRequest({ body: z.object({ name, coat }) }), adoptCow);
router.patch("/me", validateRequest({ body: one.extend({ name: name.optional(), coat: coat.optional() }) }), updateCow);
router.post("/me/milk", validateRequest({ body: one }), milkCow);
router.post("/me/items", validateRequest({ body: one.extend({ item: z.enum(Object.keys(SHOP)) }) }), useItem);
router.post("/me/fish", validateRequest({ body: z.object({ kind: z.enum(Object.keys(FISH)) }) }), buyFish);
router.post("/me/fish/sell", sellGrownFish);
router.get("/:ownerId", validateRequest({ params }), getCow);
router.post("/:ownerId/care", validateRequest({ params, body: one.extend({ kind: z.enum(KINDS) }) }), careCow);
router.post("/:ownerId/harvest", validateRequest({ params, body: z.object({ plot: z.number().int().min(0).max(PLOTS - 1) }) }), harvest);
router.post("/:ownerId/sleep", validateRequest({ params, body: one.extend({ sleeping: z.boolean() }) }), sleepCow);
router.post("/:ownerId/fish/feed", validateRequest({ params }), feedPond);
router.post("/:ownerId/steal", validateRequest({ params, body: one }), stealMilk);
router.post("/:ownerId/note", validateRequest({ params, body: z.object({ text: z.string().trim().min(1).max(NOTE_MAX) }) }), leaveNote);

export default router;
