import { TimeEmployee, TimePunch, TimeSyncLog } from "../models/timekeeping.js";
import { readMitaco } from "./mitaco-sql.js";

// Ghi nhân viên (cập nhật tên) và lần chấm (chỉ THÊM mới, không ghi đè lần chấm đã có). Trả về số lần chấm mới.
async function saveBatch(employees = [], punches = []) {
  if (employees.length) {
    await TimeEmployee.bulkWrite(
      employees.map((e) => ({
        updateOne: {
          filter: { _id: e.maChamCong },
          update: { $set: { maNhanVien: e.maNhanVien ?? "", tenNhanVien: e.tenNhanVien ?? "" } },
          upsert: true,
        },
      })),
    );
  }
  if (!punches.length) return 0;
  const r = await TimePunch.bulkWrite(
    punches.map((p) => ({
      updateOne: {
        filter: { _id: `sql:${p.id}` },
        update: {
          $setOnInsert: {
            sqlId: p.id,
            maChamCong: p.maChamCong,
            gioCham: new Date(p.gioCham),
            kieuCham: p.kieuCham ?? "",
            nguonCham: p.nguonCham ?? "",
            tenMay: p.tenMay ?? "",
          },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );
  return r.upsertedCount;
}

/**
 * Đọc SQL Server của máy chấm công, ghi phần mới lên MongoDB. Chỉ chạy được trên máy có SQL Server.
 * auto = chạy ngầm mỗi phút: không có lần chấm mới thì không ghi nhân viên / nhật ký.
 */
export async function syncMitaco(user, { auto = false } = {}) {
  const [r] = await TimePunch.aggregate([{ $group: { _id: null, maxSqlId: { $max: "$sqlId" } } }]);
  const { employees, punches } = await readMitaco(r?.maxSqlId ?? 0);

  let punchNew = 0;
  if (!auto || punches.length) await saveBatch(employees);
  for (let i = 0; i < punches.length; i += 1000) punchNew += await saveBatch([], punches.slice(i, i + 1000));

  if (!auto || punchNew) {
    await TimeSyncLog.create({
      punchNew,
      punchTotal: await TimePunch.countDocuments(),
      employeeCount: await TimeEmployee.countDocuments(),
      by: { id: user._id, name: user.name },
    });
  }
  return { punchNew, read: punches.length, employees: employees.length };
}
