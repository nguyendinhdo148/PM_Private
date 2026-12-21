import mongoose from "mongoose";

// Phiếu đã lưu nhưng chưa xuất: mỗi bàn một phiếu, máy khác mở bàn ra để xuất PDF
const savedOrderSchema = new mongoose.Schema(
  {
    tableId: { type: String, required: true, unique: true },
    tableName: { type: String, required: true },
    // Giữ nguyên các dòng đang chọn (set, món đổi, ghi chú) để mở lại sửa tiếp được
    lines: [
      {
        _id: false,
        id: { type: String, required: true },
        dishId: { type: String, required: true },
        groupId: { type: String, default: null },
        setId: { type: String, default: null },
        setName: { type: String, default: "" },
        swappedFrom: { type: { _id: false, dishId: String, name: String }, default: undefined },
        name: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        note: { type: String, default: "" },
      },
    ],
    savedBy: {
      id: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      name: String,
    },
  },
  { timestamps: true },
);

export const SavedOrder = mongoose.model("SavedOrder", savedOrderSchema);
