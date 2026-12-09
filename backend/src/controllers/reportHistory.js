import mongoose from "mongoose";
import ReportHistory from "../models/reportHistory.js";
import DailyRevenue from "../models/dailyRevenue.js";
import MonthlyReport from "../models/monthlyReport.js";
import { diffDaily, diffExpense, logHistory, pickExpense, toSnapshot } from "../libs/report-history.js";

// [GET] /report-history?reportId=...&limit=100
export const getHistory = async (req, res) => {
  try {
    const { reportId } = req.query;
    if (!reportId || !mongoose.isValidObjectId(reportId)) {
      return res.status(400).json({ success: false, message: "reportId là bắt buộc" });
    }
    const limit = Math.min(Number(req.query.limit) || 200, 500);
    const items = await ReportHistory.find({ reportId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return res.status(200).json({ success: true, data: items });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Bỏ _id khỏi ảnh chụp để ghi đè document
const stripId = (snap) => {
  const { _id, ...rest } = snap || {};
  return rest;
};

// Trạng thái "khôi phục" hiện tại của 1 lần sửa:
//  - "editable": là thay đổi mới nhất, chưa khôi phục  → được "Khôi phục" (về bản trước)
//  - "restored": đã khôi phục về bản trước            → được "Hoàn tác" (áp lại bản sau)
//  - "locked":   đã có thay đổi khác mới hơn          → không thao tác được nữa
const getRestoreState = async (entry) => {
  const newer = await ReportHistory.find({
    reportId: entry.reportId,
    entity: entry.entity,
    ...(entry.targetId ? { targetId: entry.targetId } : {}),
    createdAt: { $gt: entry.createdAt },
  })
    .sort({ createdAt: -1 })
    .lean();

  if (newer.length === 0) return "editable";
  const onlyOwnRestores = newer.every(
    (h) => h.action === "restore" && String(h.restoredFrom) === String(entry._id),
  );
  if (!onlyOwnRestores) return "locked";
  return (newer[0].mode || "before") === "before" ? "restored" : "editable";
};

// [POST] /report-history/:id/restore  body: { mode: "before" | "after" }
//  - "before": đưa dữ liệu về ĐÚNG trạng thái TRƯỚC lần sửa đó (Khôi phục)
//  - "after":  áp lại trạng thái SAU lần sửa đó (Hoàn tác khôi phục)
export const restore = async (req, res) => {
  try {
    const mode = req.body?.mode === "after" ? "after" : "before";
    const entry = await ReportHistory.findById(req.params.id).lean();
    if (!entry) {
      return res.status(404).json({ success: false, message: "Không tìm thấy mục lịch sử" });
    }
    if (entry.action === "import") {
      return res.status(400).json({ success: false, message: "Không hỗ trợ khôi phục lần import Excel" });
    }
    if (entry.action === "restore") {
      return res.status(400).json({ success: false, message: "Hãy thao tác trên mục sửa gốc, không phải mục khôi phục" });
    }

    // Chỉ thao tác trên thay đổi MỚI NHẤT của cùng 1 ngày / định phí
    const state = await getRestoreState(entry);
    if (state === "locked") {
      return res.status(409).json({
        success: false,
        message: "Mục này đã có thay đổi mới hơn, không thể khôi phục/hoàn tác nữa.",
      });
    }
    if (mode === "before" && state !== "editable") {
      return res.status(409).json({ success: false, message: "Mục này đã được khôi phục rồi." });
    }
    if (mode === "after" && state !== "restored") {
      return res.status(409).json({ success: false, message: "Mục này chưa được khôi phục nên không có gì để hoàn tác." });
    }

    const snap = mode === "before" ? entry.before : entry.after;
    const okMessage = mode === "before" ? "Đã khôi phục bản trước khi sửa" : "Đã hoàn tác, áp lại bản sau khi sửa";

    // ---------- ĐỊNH PHÍ THÁNG ----------
    if (entry.entity === "expense") {
      const current = await MonthlyReport.findById(entry.reportId).lean();
      if (!current) {
        return res.status(404).json({ success: false, message: "Báo cáo tháng không còn tồn tại" });
      }
      const updated = await MonthlyReport.findByIdAndUpdate(entry.reportId, pickExpense(snap), { new: true });
      await logHistory(req, {
        reportId: entry.reportId,
        entity: "expense",
        action: "restore",
        mode,
        targetId: entry.reportId,
        before: pickExpense(current),
        after: pickExpense(updated),
        changes: diffExpense(current, updated),
        restoredFrom: entry._id,
      });
      return res.status(200).json({ success: true, message: okMessage });
    }

    // ---------- DOANH THU NGÀY ----------
    const current = await DailyRevenue.findById(entry.targetId).lean();
    let result = null;

    if (!snap) {
      // Trạng thái đích là "chưa có dòng này" → xoá
      if (current) await DailyRevenue.deleteOne({ _id: entry.targetId });
    } else if (current) {
      result = await DailyRevenue.findOneAndReplace({ _id: entry.targetId }, stripId(snap), {
        new: true,
        runValidators: true,
      });
    } else {
      // Dòng đang không tồn tại → tạo lại đúng như ảnh chụp (giữ nguyên _id)
      const clash = await DailyRevenue.findOne({ reportId: snap.reportId, date: snap.date });
      if (clash) {
        return res.status(409).json({
          success: false,
          message: `Ngày ${snap.date} hiện đã có dữ liệu khác, không thể khôi phục đè lên.`,
        });
      }
      await DailyRevenue.collection.insertOne({
        ...stripId(snap),
        _id: new mongoose.Types.ObjectId(String(entry.targetId)),
        reportId: new mongoose.Types.ObjectId(String(snap.reportId)),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      result = await DailyRevenue.findById(entry.targetId).lean();
    }

    const beforeSnap = toSnapshot(current);
    const afterSnap = toSnapshot(result);
    await logHistory(req, {
      reportId: entry.reportId,
      entity: "daily",
      action: "restore",
      mode,
      targetId: entry.targetId,
      date: entry.date,
      before: beforeSnap,
      after: afterSnap,
      changes: diffDaily(beforeSnap, afterSnap),
      restoredFrom: entry._id,
    });

    return res.status(200).json({ success: true, message: okMessage });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: "Ngày này đã có dữ liệu khác, không thể khôi phục." });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};
