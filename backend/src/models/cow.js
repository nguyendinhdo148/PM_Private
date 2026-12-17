import mongoose from "mongoose";

const stat = { type: Number, default: 70, min: 0, max: 100 };

// Một con bò. Chỉ số đúng tại farm.settledAt, sau đó tính tụt dần.
const oneCow = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 20 },
  coat: { type: String, default: "milk" },
  xp: { type: Number, default: 0 },
  milk: { type: Number, default: 0 },
  stats: { food: stat, water: stat, clean: stat, joy: stat },
  sleeping: { type: Boolean, default: false },
  using: [String], // đồ đang mặc
});

// Trò nuôi bò: mỗi người một nông trại, nuôi được mấy con. Bảng riêng, không liên quan dữ liệu doanh thu.
const cowSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    cows: [oneCow],
    week: { type: String, default: "" },
    weekXp: { type: Number, default: 0 },
    coins: { type: Number, default: 20 },
    grass: { type: Number, default: 6 },
    plots: [Date], // lần cắt gần nhất của từng luống cỏ
    fish: [{ _id: false, kind: String, at: Date }], // at: lúc thả, cho ăn thì lùi lại để lớn nhanh hơn
    fishFedAt: Date,
    settledAt: { type: Date, default: Date.now },
    owned: [String],
    using: [String], // đồ trang trí đang bày
    lastSteal: { type: String, default: "" },
    log: [
      {
        _id: false,
        at: { type: Date, default: Date.now },
        by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        byName: String,
        kind: String, // food | water | clean | joy | harvest | fish | sleep | wake | steal | note
        text: String,
      },
    ],
  },
  // Hai người chăm cùng lúc thì lượt sau tự làm lại, không ghi đè nhau
  { timestamps: true, optimisticConcurrency: true },
);

export const Cow = mongoose.model("Cow", cowSchema);
