import mongoose from "mongoose";

// Dữ liệu chấm công lấy từ máy chấm công MITACO (SQL Server trên máy I7, qua src/scripts/sync-timekeeping.js).
// Giờ lưu theo "giờ đồng hồ" của máy chấm công, ghi như UTC (22:05 tại quán = 22:05Z), không đổi múi giờ.

// Mỗi lần chấm: _id = "sql:<ID>" để đồng bộ lại không bị trùng
const timePunchSchema = new mongoose.Schema(
  {
    _id: { type: String },
    sqlId: { type: Number, required: true },
    maChamCong: { type: Number, required: true },
    gioCham: { type: Date, required: true },
    // Máy tự ghi Vào/Ra, thường sai: chỉ để xem, không dùng để ghép ca
    kieuCham: { type: String, default: "" },
    nguonCham: { type: String, default: "" },
    tenMay: { type: String, default: "" },
  },
  { timestamps: true },
);
timePunchSchema.index({ gioCham: 1 });
timePunchSchema.index({ maChamCong: 1, gioCham: 1 });

// Nhân viên trên máy chấm công: _id = MaChamCong
const timeEmployeeSchema = new mongoose.Schema(
  {
    _id: { type: Number },
    maNhanVien: { type: String, default: "" },
    tenNhanVien: { type: String, default: "" },
    // Nhập trên hệ thống (đồng bộ máy chấm công không ghi đè các trường này)
    department: { type: String, enum: ["", "Văn phòng", "Bar", "FOH", "BOH"], default: "" },
    position: { type: String, trim: true, default: "" },
    // Thứ tự xếp tay trong phòng ban (0 = đầu). null = chưa xếp, nằm cuối theo mã chấm công
    sortOrder: { type: Number, default: null },
    // Số phép tồn khi bắt đầu dùng hệ thống (tổ chức đã có phép dồn từ trước):
    // days = số phép còn lại vào ĐẦU kỳ công tháng `month` (YYYY-MM), trước khi cộng phép của kỳ đó
    // Tạm nghỉ dài hạn (vd. tai nạn): ẩn khỏi lịch / bảng công, không tính vắng. null = đang đi làm
    onLeave: { type: { since: { type: String }, note: { type: String, default: "" } }, default: null },
    // Số phút OT tồn đã chốt đến 25/12/2026 (có thể âm). Nhập 1 lần trong DB, API không cho sửa.
    otOpening: { type: { minutes: { type: Number }, note: { type: String, default: "" } }, default: null },
    leaveOpening: {
      // days = phép năm (AL), phDays = phép lễ (PH) — 2 sổ riêng
      type: { days: { type: Number }, phDays: { type: Number, default: 0 }, month: { type: String, match: /^\d{4}-\d{2}$/ }, note: { type: String, default: "" } },
      default: null,
    },
  },
  { timestamps: true },
);

const timeSyncLogSchema = new mongoose.Schema(
  {
    punchNew: Number,
    punchTotal: Number,
    employeeCount: Number,
    by: { id: mongoose.Schema.Types.ObjectId, name: String },
  },
  { timestamps: true },
);

// Chương trình tự đồng bộ còn chạy không: _id = "mitaco", cập nhật mỗi phút
const timeSyncStateSchema = new mongoose.Schema({ _id: { type: String }, checkedAt: { type: Date }, error: { type: String, default: "" } });

// Sửa tay trên hệ thống (không đụng SQL của máy chấm công), luôn có lý do và người sửa:
//  - type "punch": bổ sung lần chấm bị thiếu (quên chấm giờ vào / giờ ra), gioCham theo giờ máy chấm công
//  - type "ot": cộng / trừ phút OT cho 1 ngày công (vd. ca gãy, vào sớm hơn nhưng máy chỉ chấm 2 lần)
// Xóa = đánh dấu deletedAt (giữ lịch sử).
const timeAdjustmentSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["punch", "ot"], required: true },
    maChamCong: { type: Number, required: true },
    gioCham: { type: Date },
    // Sửa giờ của 1 lần chấm máy: lần chấm gốc (sqlId) bị ẩn, dùng giờ này thay. Xóa sửa tay → hiện lại giờ gốc.
    replacesSqlId: { type: Number, default: null },
    originalGioCham: { type: Date, default: null },
    day: { type: String },
    minutes: { type: Number },
    reason: { type: String, required: true, trim: true },
    by: { id: mongoose.Schema.Types.ObjectId, name: String },
    deletedAt: { type: Date, default: null },
    deletedBy: { id: mongoose.Schema.Types.ObjectId, name: String },
    deleteReason: { type: String },
  },
  { timestamps: true },
);
timeAdjustmentSchema.index({ type: 1, gioCham: 1 });
timeAdjustmentSchema.index({ type: 1, day: 1 });
timeAdjustmentSchema.index({ replacesSqlId: 1 });

// Lịch làm việc sửa riêng từng ngày (ghi đè lịch mặc định theo thứ)
const timeScheduleDaySchema = new mongoose.Schema(
  {
    maChamCong: { type: Number, required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    status: { type: String, enum: ["WORK", "OFF", "P", "ABSENT", "HOLIDAY"], required: true },
    // Nghỉ nửa ngày (chỉ với trạng thái nghỉ): trừ 0,5 ngày phép / OFF, ngày đó không tính OT
    half: { type: Boolean, default: false },
    // Nghỉ nửa nào: START = nghỉ đầu giờ, END = nghỉ cuối giờ (null = không rõ, dữ liệu cũ)
    halfOff: { type: String, enum: ["START", "END", null], default: null },
    // Mã ca (THANG | GAY | HC | CHIEU) hoặc khoảng giờ "HH:mm-HH:mm"
    shiftTime: { type: String, default: null },
    note: { type: String, trim: true, default: "" },
    by: { id: mongoose.Schema.Types.ObjectId, name: String },
  },
  { timestamps: true },
);
timeScheduleDaySchema.index({ maChamCong: 1, date: 1 }, { unique: true });
timeScheduleDaySchema.index({ date: 1 });

// Ngày lễ chung cho toàn hệ thống: ai đi làm ngày đó được cộng `multiplier` ngày vào phép tồn
const timeHolidaySchema = new mongoose.Schema(
  {
    date: { type: String, required: true, unique: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    name: { type: String, trim: true, default: "" },
    multiplier: { type: Number, required: true, min: 0, max: 10 },
    by: { id: mongoose.Schema.Types.ObjectId, name: String },
  },
  { timestamps: true },
);

// Lưu vết mọi thao tác trên trang Quản lý Chấm công: ai làm, lúc nào (createdAt), trước → sau. Chỉ thêm, không sửa / xóa.
// Riêng sửa giờ / OT nằm ở TimeAdjustment, đồng bộ nằm ở TimeSyncLog (đã có sẵn người làm và thời gian).
const timeAuditSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ["schedule", "holiday", "department", "position", "onLeave", "order"], required: true },
    maChamCong: { type: Number, default: null },
    // Ngày công / ngày lễ bị tác động
    date: { type: String, default: null },
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },
    by: { id: mongoose.Schema.Types.ObjectId, name: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
timeAuditSchema.index({ date: 1 });
timeAuditSchema.index({ createdAt: 1 });

export const TimeAudit = mongoose.model("TimeAudit", timeAuditSchema);
export const TimeHoliday = mongoose.model("TimeHoliday", timeHolidaySchema);
export const TimePunch = mongoose.model("TimePunch", timePunchSchema);
export const TimeScheduleDay = mongoose.model("TimeScheduleDay", timeScheduleDaySchema);
export const TimeAdjustment = mongoose.model("TimeAdjustment", timeAdjustmentSchema);
export const TimeEmployee = mongoose.model("TimeEmployee", timeEmployeeSchema);
export const TimeSyncLog = mongoose.model("TimeSyncLog", timeSyncLogSchema);
export const TimeSyncState = mongoose.model("TimeSyncState", timeSyncStateSchema);
