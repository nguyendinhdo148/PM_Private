// Tự đồng bộ máy chấm công: chạy ngầm trên máy có SQL Server (MITACO), mỗi phút đọc lần chấm mới và ghi lên
// MongoDB (MONGO_URI trong backend/.env). Bản chính trên Render đọc cùng MongoDB nên có dữ liệu ngay.
//   npm run sync:timekeeping            chạy liên tục
//   npm run sync:timekeeping -- --once  chạy 1 lần rồi thoát
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";

dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), "../../.env") });
const { syncMitaco } = await import("../libs/timekeeping-sync.js");
const { TimeSyncState } = await import("../models/timekeeping.js");

const EVERY_MS = 60_000;
const once = process.argv.includes("--once");
const log = (...a) => console.log(new Date().toLocaleString("vi-VN"), ...a);

async function run() {
  if (mongoose.connection.readyState !== 1) {
    await mongoose.disconnect();
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15_000 });
  }
  let error = "";
  try {
    const r = await syncMitaco({ name: "Tự động" }, { auto: true });
    if (r.punchNew || once) log(`${r.punchNew} lần chấm mới`);
  } catch (e) {
    error = e.message;
    log("Lỗi đồng bộ:", error);
  }
  // Báo cho bản chính biết máy này còn chạy
  await TimeSyncState.updateOne({ _id: "mitaco" }, { $set: { checkedAt: new Date(), error } }, { upsert: true });
  return !error;
}

for (;;) {
  let ok = false;
  try {
    ok = await run();
  } catch (e) {
    log("Không kết nối được MongoDB:", e.message);
  }
  if (once) {
    await mongoose.disconnect();
    process.exit(ok ? 0 : 1);
  }
  await new Promise((r) => setTimeout(r, EVERY_MS));
}
