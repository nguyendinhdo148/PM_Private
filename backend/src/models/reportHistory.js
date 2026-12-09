import mongoose from "mongoose";

// Lịch sử thay đổi của báo cáo tháng (doanh thu ngày + định phí)
const ChangeSchema = new mongoose.Schema(
  {
    field: String, // vd: "lunch.cash"
    label: String, // vd: "Trưa · Tiền mặt"
    from: mongoose.Schema.Types.Mixed,
    to: mongoose.Schema.Types.Mixed,
  },
  { _id: false },
);

const ReportHistorySchema = new mongoose.Schema(
  {
    reportId: { type: mongoose.Schema.Types.ObjectId, ref: "MonthlyReport", required: true, index: true },
    entity: { type: String, enum: ["daily", "expense"], required: true },
    action: { type: String, enum: ["create", "update", "delete", "import", "restore"], required: true },
    targetId: { type: mongoose.Schema.Types.ObjectId }, // _id của dòng ngày / báo cáo tháng
    date: { type: String }, // ngày của dòng doanh thu (YYYY-MM-DD)
    user: {
      id: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      name: { type: String, default: "Không rõ" },
    },
    before: { type: mongoose.Schema.Types.Mixed, default: null }, // ảnh chụp TRƯỚC khi sửa
    after: { type: mongoose.Schema.Types.Mixed, default: null }, // ảnh chụp SAU khi sửa
    changes: { type: [ChangeSchema], default: [] },
    summary: { type: String },
    restoredFrom: { type: mongoose.Schema.Types.ObjectId, ref: "ReportHistory" },
    // Với action "restore": "before" = về bản trước khi sửa, "after" = hoàn tác (áp lại bản sau)
    mode: { type: String, enum: ["before", "after"] },
  },
  { timestamps: true },
);

ReportHistorySchema.index({ reportId: 1, createdAt: -1 });

export default mongoose.model("ReportHistory", ReportHistorySchema);
