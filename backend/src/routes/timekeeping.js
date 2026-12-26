import express from "express";
import { validateRequest } from "zod-express-middleware";
import { z } from "zod";
import authMiddleware from "../middleware/auth-middleware.js";
import {
  createAdjustment,
  deleteAdjustment,
  deleteHoliday,
  getHolidays,
  getLeave,
  setEmployeeOrder,
  setHoliday,
  getAdjustments,
  getEmployees,
  getPunches,
  getSchedule,
  getStatus,
  importData,
  setSchedule,
  syncFromSql,
  updateEmployee,
} from "../controllers/timekeeping.js";

const router = express.Router();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = z.string().max(200).nullable().optional();

router.use(authMiddleware);
router.get("/status", getStatus);
router.get("/punches", validateRequest({ query: z.object({ from: day, to: day, q: z.string().max(100).optional() }) }), getPunches);
router.post("/sync-sql", syncFromSql);

// Phòng ban & lịch làm việc
const HM = "([01]\\d|2[0-3]):[0-5]\\d";
// Ca: mã ca có sẵn (THANG 14:00-22:00, GAY 10:00-14:00 + 18:00-22:00, HC hành chính, CHIEU 15:30-24:00 cho T7 / CN) hoặc khoảng giờ "HH:mm-HH:mm"
const shiftCode = z.string().regex(new RegExp(`^(THANG|GAY|HC|CHIEU|${HM}-${HM})$`), "Ca không hợp lệ");
router.get("/employees", getEmployees);
// Thứ tự xếp tay của 1 phòng ban: ids = mã chấm công từ trên xuống
router.put(
  "/employees/order",
  validateRequest({ body: z.object({ ids: z.array(z.number().int()).min(1).max(2000).refine((a) => new Set(a).size === a.length, "Trùng nhân viên") }) }),
  setEmployeeOrder,
);
router.patch(
  "/employees/:ma",
  validateRequest({
    params: z.object({ ma: z.string().regex(/^\d+$/) }),
    body: z.object({
      department: z.enum(["", "Văn phòng", "Bar", "FOH", "BOH"]).optional(),
      position: z.string().trim().max(100).optional(),
      // Tạm nghỉ dài hạn (null = đi làm lại)
      onLeave: z.object({ since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: z.string().trim().max(200).optional() }).nullable().optional(),
      // Số phép tồn ban đầu: đã chốt, khóa không cho sửa qua API (mở lại: bỏ comment)
      // leaveOpening: z
      // .object({ days: z.number().min(-100).max(1000), phDays: z.number().min(-100).max(1000).optional(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), note: z.string().trim().max(200).optional() })
      // .nullable()
      // .optional(),
    }),
  }),
  updateEmployee,
);
router.get("/schedule", validateRequest({ query: z.object({ from: day, to: day }) }), getSchedule);
router.put(
  "/schedule",
  validateRequest({
    body: z.object({
      items: z.array(z.object({ maChamCong: z.number().int(), date: day })).min(1).max(2000),
      reset: z.boolean().optional(),
      status: z.enum(["WORK", "OFF", "P", "ABSENT", "HOLIDAY"]).optional(),
      // Nghỉ nửa ngày
      half: z.boolean().optional(),
      halfOff: z.enum(["START", "END"]).nullable().optional(),
      shiftTime: shiftCode.nullable().optional(),
      note: z.string().trim().max(200).optional(),
    }).refine((b) => b.reset || b.status, "Thiếu trạng thái"),
  }),
  setSchedule,
);

// Ngày lễ (chung toàn hệ thống) & sổ phép / OFF
router.get("/holidays", getHolidays);
router.put(
  "/holidays",
  validateRequest({ body: z.object({ date: day, name: z.string().trim().max(100).optional(), multiplier: z.number().min(0).max(10) }) }),
  setHoliday,
);
router.delete("/holidays/:date", validateRequest({ params: z.object({ date: day }) }), deleteHoliday);
router.get(
  "/leave",
  validateRequest({ query: z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), startDay: z.string().regex(/^\d{1,2}$/).optional() }) }),
  getLeave,
);

// Sửa tay (bổ sung giờ chấm thiếu, điều chỉnh OT): bắt buộc có lý do
router.get("/adjustments", validateRequest({ query: z.object({ from: day, to: day }) }), getAdjustments);
router.post(
  "/adjustments",
  validateRequest({
    body: z.object({
      type: z.enum(["punch", "ot"]),
      maChamCong: z.number().int(),
      gioCham: z.string().datetime().optional(),
      day: day.optional(),
      minutes: z.number().int().min(-960).max(960).optional(),
      reason: z.string().trim().min(3, "Nhập lý do (ít nhất 3 ký tự)").max(500),
      // Sửa giờ lần chấm đã có: sqlId (số) hoặc "m:<id>" (lần sửa tay)
      replaces: z.union([z.number().int(), z.string().regex(/^m:[a-f0-9]{24}$/)]).optional(),
    }),
  }),
  createAdjustment,
);
router.delete("/adjustments/:id", validateRequest({ query: z.object({ reason: z.string().max(500).optional() }) }), deleteAdjustment);
router.post(
  "/import",
  validateRequest({
    body: z.object({
      employees: z
        .array(z.object({ maChamCong: z.number().int(), maNhanVien: text, tenNhanVien: text }))
        .max(5000)
        .optional(),
      punches: z
        .array(
          z.object({
            id: z.number().int(),
            maChamCong: z.number().int(),
            gioCham: z.string().datetime(),
            kieuCham: text,
            nguonCham: text,
            tenMay: text,
          }),
        )
        .max(1000)
        .optional(),
      done: z.boolean().optional(),
      previousNew: z.number().int().min(0).optional(),
    }),
  }),
  importData,
);

export default router;
