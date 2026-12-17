import mongoose from "mongoose";

// Lưu nguyên tên món tại thời điểm gửi: sửa / xoá món sau này không làm đổi lịch sử
const kitchenTicketSchema = new mongoose.Schema(
  {
    tableName: { type: String, required: true, trim: true },
    items: [
      {
        _id: false,
        name: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        note: { type: String, default: "" },
        // Rỗng / 0 = món lẻ
        setName: { type: String, default: "" },
        setQuantity: { type: Number, default: 0 },
        // Phần thứ mấy trong setQuantity phần; mỗi phần in một phiếu
        setNo: { type: Number, default: 0 },
      },
    ],
    status: { type: String, enum: ["unsent", "sent"], default: "unsent" },
    sentAt: { type: Date, default: null },
    createdBy: {
      id: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      name: String,
    },
  },
  { timestamps: true },
);

kitchenTicketSchema.index({ createdAt: -1 });

export const KitchenTicket = mongoose.model("KitchenTicket", kitchenTicketSchema);
