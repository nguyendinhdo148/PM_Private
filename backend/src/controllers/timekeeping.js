import mongoose from "mongoose";
import { TimeAdjustment, TimeEmployee, TimeHoliday, TimePunch, TimeScheduleDay, TimeSyncLog } from "../models/timekeeping.js";
import { readMitaco, SqlUnavailableError } from "../libs/mitaco-sql.js";

const handleError = (res, error) => {
  console.error("Timekeeping error:", error);
  res.status(500).json({ message: "Lỗi hệ thống" });
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Trạng thái dữ liệu: số bản ghi, ID lớn nhất (để máy I7 chỉ gửi phần mới), lần đồng bộ gần nhất
export const getStatus = async (req, res) => {
  try {
    const [punches, employees, last, range] = await Promise.all([
      TimePunch.countDocuments(),
      TimeEmployee.countDocuments(),
      TimeSyncLog.findOne().sort({ createdAt: -1 }).lean(),
      TimePunch.aggregate([{ $group: { _id: null, min: { $min: "$gioCham" }, max: { $max: "$gioCham" }, maxSqlId: { $max: "$sqlId" } } }]),
    ]);
    const r = range[0];
    res.json({
      punches,
      employees,
      maxSqlId: r?.maxSqlId ?? 0,
      minDate: r ? r.min.toISOString().slice(0, 10) : null,
      maxDate: r ? r.max.toISOString().slice(0, 10) : null,
      lastSync: last ? { at: last.createdAt, punchNew: last.punchNew, byName: last.by?.name } : null,
    });
  } catch (error) {
    handleError(res, error);
  }
};

// Lần chấm trong khoảng ngày [from, to] (YYYY-MM-DD), lọc theo tên / mã
export const getPunches = async (req, res) => {
  try {
    const { from, to, q = "" } = req.query;
    const end = new Date(`${to}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    const filter = { gioCham: { $gte: new Date(`${from}T00:00:00Z`), $lt: end } };

    const employees = await TimeEmployee.find().lean();
    const nameOf = new Map(employees.map((e) => [e._id, e.tenNhanVien]));
    const query = q.trim();
    if (query) {
      const re = new RegExp(escapeRegex(query), "i");
      filter.maChamCong = { $in: employees.filter((e) => re.test(e.tenNhanVien) || re.test(String(e._id))).map((e) => e._id) };
    }

    const [allPunches, manual] = await Promise.all([
      TimePunch.find(filter).sort({ maChamCong: 1, gioCham: 1 }).limit(100000).lean(),
      TimeAdjustment.find({ ...filter, type: "punch", deletedAt: null }).lean(),
    ]);
    // Lần chấm máy đã được sửa giờ (giờ mới có thể nằm ngoài khoảng ngày đang xem) → ẩn
    const replaced = new Set(
      (
        await TimeAdjustment.find({ type: "punch", deletedAt: null, replacesSqlId: { $in: allPunches.map((p) => p.sqlId) } }, { replacesSqlId: 1 }).lean()
      ).map((a) => a.replacesSqlId),
    );
    const punches = allPunches.filter((p) => !replaced.has(p.sqlId));
    const rows = punches.map((p) => ({
      id: p.sqlId,
      maChamCong: p.maChamCong,
      tenNhanVien: nameOf.get(p.maChamCong) ?? "",
      gioCham: p.gioCham.toISOString(),
      kieuCham: p.kieuCham,
      nguonCham: p.nguonCham,
      tenMay: p.tenMay,
    }));
    // Lần chấm bổ sung tay: id dạng chuỗi "m:<id>", kèm lý do / người sửa
    for (const a of manual) {
      rows.push({
        id: `m:${a._id}`,
        maChamCong: a.maChamCong,
        tenNhanVien: nameOf.get(a.maChamCong) ?? "",
        gioCham: a.gioCham.toISOString(),
        kieuCham: "",
        nguonCham: "Sửa tay",
        tenMay: "",
        manual: {
          adjId: String(a._id),
          reason: a.reason,
          byName: a.by?.name ?? "",
          at: a.createdAt,
          // Có nếu là sửa giờ của lần chấm máy (không phải bổ sung giờ thiếu)
          original: a.originalGioCham ? a.originalGioCham.toISOString() : null,
        },
      });
    }
    rows.sort((a, b) => a.maChamCong - b.maChamCong || a.gioCham.localeCompare(b.gioCham));
    res.json(rows);
  } catch (error) {
    handleError(res, error);
  }
};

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

async function writeLog(user, punchNew) {
  await TimeSyncLog.create({
    punchNew,
    punchTotal: await TimePunch.countDocuments(),
    employeeCount: await TimeEmployee.countDocuments(),
    by: { id: user._id, name: user.name },
  });
}

// Backend tự đọc SQL Server (khi chạy trên máy có SQL). Chỉ lấy lần chấm có ID lớn hơn ID đã có.
export const syncFromSql = async (req, res) => {
  try {
    const [r] = await TimePunch.aggregate([{ $group: { _id: null, maxSqlId: { $max: "$sqlId" } } }]);
    const afterId = r?.maxSqlId ?? 0;
    const { employees, punches } = await readMitaco(afterId);

    let punchNew = await saveBatch(employees, []);
    for (let i = 0; i < punches.length; i += 1000) punchNew += await saveBatch([], punches.slice(i, i + 1000));

    await writeLog(req.user, punchNew);
    res.json({ ok: true, source: "sql", punchNew, read: punches.length, employees: employees.length });
  } catch (error) {
    if (error instanceof SqlUnavailableError) return res.status(503).json({ code: "SQL_UNAVAILABLE", message: error.message });
    handleError(res, error);
  }
};

// Nhận dữ liệu máy I7 gửi lên (qua chamcong-web), dùng khi backend không đọc được SQL (vd. bản trên Render).
export const importData = async (req, res) => {
  try {
    const { employees = [], punches = [], done = true } = req.body;
    const punchNew = await saveBatch(employees, punches);
    // Gửi nhiều đợt: chỉ ghi nhật ký ở đợt cuối, cộng cả số mới của các đợt trước
    if (done) await writeLog(req.user, (req.body.previousNew ?? 0) + punchNew);
    res.json({ ok: true, punchNew });
  } catch (error) {
    handleError(res, error);
  }
};

// ===== Sửa tay: bổ sung giờ chấm / điều chỉnh OT =====
const toAdj = (a, nameOf) => ({
  id: String(a._id),
  type: a.type,
  maChamCong: a.maChamCong,
  tenNhanVien: nameOf.get(a.maChamCong) ?? "",
  gioCham: a.gioCham ? a.gioCham.toISOString() : null,
  day: a.day ?? null,
  minutes: a.minutes ?? null,
  reason: a.reason,
  byName: a.by?.name ?? "",
  at: a.createdAt,
});

// Điều chỉnh OT có ngày trong [from, to]
export const getAdjustments = async (req, res) => {
  try {
    const { from, to } = req.query;
    const [list, employees] = await Promise.all([
      TimeAdjustment.find({ type: "ot", deletedAt: null, day: { $gte: from, $lte: to } }).sort({ day: 1 }).lean(),
      TimeEmployee.find().lean(),
    ]);
    const nameOf = new Map(employees.map((e) => [e._id, e.tenNhanVien]));
    res.json(list.map((a) => toAdj(a, nameOf)));
  } catch (error) {
    handleError(res, error);
  }
};

export const createAdjustment = async (req, res) => {
  try {
    const { type, maChamCong, gioCham, day, minutes, reason, replaces } = req.body;
    const emp = await TimeEmployee.findById(maChamCong).lean();
    if (!emp) return res.status(400).json({ message: "Không tìm thấy nhân viên trên máy chấm công" });

    const doc = { type, maChamCong, reason: reason.trim(), by: { id: req.user._id, name: req.user.name } };
    if (type === "punch") {
      if (!gioCham) return res.status(400).json({ message: "Thiếu giờ chấm" });
      const at = new Date(gioCham);

      // Sửa giờ của lần chấm đã có: replaces = sqlId (lần chấm máy) hoặc "m:<id>" (lần sửa tay trước đó)
      let old = null;
      if (typeof replaces === "number") {
        const p = await TimePunch.findOne({ sqlId: replaces, maChamCong }).lean();
        if (!p) return res.status(400).json({ message: "Không tìm thấy lần chấm cần sửa" });
        doc.replacesSqlId = p.sqlId;
        doc.originalGioCham = p.gioCham;
        old = await TimeAdjustment.findOne({ type: "punch", deletedAt: null, replacesSqlId: p.sqlId });
      } else if (typeof replaces === "string") {
        const id = replaces.replace(/^m:/, "");
        if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Không tìm thấy lần chấm cần sửa" });
        old = await TimeAdjustment.findOne({ _id: id, type: "punch", deletedAt: null, maChamCong });
        if (!old) return res.status(400).json({ message: "Không tìm thấy lần chấm cần sửa" });
        doc.replacesSqlId = old.replacesSqlId;
        doc.originalGioCham = old.originalGioCham;
      }

      // Không cho trùng một lần chấm đã có (cách nhau dưới 1 phút), trừ chính lần đang sửa
      const near = { maChamCong, gioCham: { $gt: new Date(at.getTime() - 60000), $lt: new Date(at.getTime() + 60000) } };
      const dupSql = await TimePunch.findOne(near, { sqlId: 1 }).lean();
      const dupSqlHidden = dupSql && (dupSql.sqlId === doc.replacesSqlId || (await TimeAdjustment.exists({ type: "punch", deletedAt: null, replacesSqlId: dupSql.sqlId })));
      const dupAdj = await TimeAdjustment.exists({ ...near, type: "punch", deletedAt: null, ...(old ? { _id: { $ne: old._id } } : {}) });
      if ((dupSql && !dupSqlHidden) || dupAdj) return res.status(400).json({ message: "Đã có lần chấm ở giờ này" });
      doc.gioCham = at;

      // Lần sửa tay cũ của cùng lần chấm: đánh dấu đã thay
      if (old) {
        old.deletedAt = new Date();
        old.deletedBy = { id: req.user._id, name: req.user.name };
        old.deleteReason = `Sửa lại: ${reason.trim()}`;
        await old.save();
      }
    } else {
      if (!day || !minutes) return res.status(400).json({ message: "Thiếu ngày hoặc số phút OT" });
      doc.day = day;
      doc.minutes = Math.round(minutes);
    }
    const a = await TimeAdjustment.create(doc);
    res.status(201).json(toAdj(a.toObject(), new Map([[emp._id, emp.tenNhanVien]])));
  } catch (error) {
    handleError(res, error);
  }
};

// Xóa = đánh dấu đã xóa, giữ lại lịch sử
export const deleteAdjustment = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Không tìm thấy" });
    const a = await TimeAdjustment.findOneAndUpdate(
      { _id: req.params.id, deletedAt: null },
      { deletedAt: new Date(), deletedBy: { id: req.user._id, name: req.user.name }, deleteReason: req.query.reason ?? "" },
      { new: true },
    );
    if (!a) return res.status(404).json({ message: "Không tìm thấy" });
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
};

// ===== Phòng ban & lịch làm việc =====
// Phòng ban chọn trên trang chấm công (không lấy theo hồ sơ nhân sự)
export const getEmployees = async (req, res) => {
  try {
    const list = await TimeEmployee.find().sort({ _id: 1 }).lean();
    // Người chưa xếp tay nằm cuối (sort giữ nguyên thứ tự mã khi bằng nhau)
    const rank = (e) => e.sortOrder ?? Number.MAX_SAFE_INTEGER;
    list.sort((a, b) => rank(a) - rank(b));
    res.json(
      list.map((e) => ({
        maChamCong: e._id,
        maNhanVien: e.maNhanVien,
        tenNhanVien: e.tenNhanVien,
        department: e.department || "",
        position: e.position || "",
        sortOrder: e.sortOrder ?? null,
        onLeave: e.onLeave?.since ? { since: e.onLeave.since, note: e.onLeave.note || "" } : null,
        otOpening: typeof e.otOpening?.minutes === "number" ? { minutes: e.otOpening.minutes, note: e.otOpening.note || "" } : null,
        leaveOpening: e.leaveOpening?.month
          ? { days: e.leaveOpening.days, phDays: e.leaveOpening.phDays ?? 0, month: e.leaveOpening.month, note: e.leaveOpening.note || "" }
          : null,
      })),
    );
  } catch (error) {
    handleError(res, error);
  }
};

export const setEmployeeOrder = async (req, res) => {
  try {
    await TimeEmployee.bulkWrite(req.body.ids.map((_id, i) => ({ updateOne: { filter: { _id }, update: { $set: { sortOrder: i } } } })));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
};

export const updateEmployee = async (req, res) => {
  try {
    const set = {};
    for (const k of ["department", "position", "onLeave"] /* leaveOpening: đã khóa */) if (req.body[k] !== undefined) set[k] = req.body[k];
    // Sang phòng khác: xếp cuối phòng mới, không giữ vị trí của phòng cũ
    if (set.department !== undefined) set.sortOrder = null;
    const e = await TimeEmployee.findByIdAndUpdate(Number(req.params.ma), { $set: set }, { new: true, runValidators: true }).lean();
    if (!e) return res.status(404).json({ message: "Không tìm thấy nhân viên" });
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
};

// Lịch sửa riêng từng ngày trong [from, to]
export const getSchedule = async (req, res) => {
  try {
    const { from, to } = req.query;
    const days = await TimeScheduleDay.find({ date: { $gte: from, $lte: to } }).lean();
    res.json(days.map((d) => ({ maChamCong: d.maChamCong, date: d.date, status: d.status, half: Boolean(d.half), halfOff: d.halfOff ?? null, shiftTime: d.shiftTime, note: d.note, byName: d.by?.name ?? "" })));
  } catch (error) {
    handleError(res, error);
  }
};

// Đặt lịch 1 hoặc nhiều ô (nhân viên + ngày). reset = trả về lịch mặc định.
export const setSchedule = async (req, res) => {
  try {
    const { items, reset, status, half, halfOff, shiftTime, note = "" } = req.body;
    if (reset) {
      await TimeScheduleDay.deleteMany({ $or: items.map((i) => ({ maChamCong: i.maChamCong, date: i.date })) });
      return res.json({ ok: true });
    }
    await TimeScheduleDay.bulkWrite(
      items.map((i) => ({
        updateOne: {
          filter: { maChamCong: i.maChamCong, date: i.date },
          update: {
            $set: {
              status,
              half: status !== "WORK" && Boolean(half),
              halfOff: status !== "WORK" && half ? halfOff || null : null,
              shiftTime: status === "WORK" ? shiftTime || null : null,
              note,
              by: { id: req.user._id, name: req.user.name },
            },
          },
          upsert: true,
        },
      })),
    );
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
};

// ===== Ngày lễ & phép / OFF =====
// Mỗi kỳ công (vd. 26 tháng trước → 25 tháng này): 4 ngày OFF (không dùng hết thì mất) + 1 ngày phép (cộng dồn).
// Đi làm ngày lễ: cộng thêm `multiplier` ngày phép vào phép tồn.
export const OFF_PER_PERIOD = 4;
// Sổ phép / OT bắt đầu tính từ kỳ chứa ngày này (kỳ 26/12/2026 → 25/01/2027)
export const LEDGER_START_DATE = "2026-12-26";
export const LEAVE_PER_PERIOD = 1;

const isoDay = (d) => d.toISOString().slice(0, 10);
const addMonth = (m, n) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const periodRange = (m, sd) => {
  const [y, mo] = m.split("-").map(Number);
  if (sd === 1) return { from: `${m}-01`, to: isoDay(new Date(Date.UTC(y, mo, 0))) };
  return { from: isoDay(new Date(Date.UTC(y, mo - 2, sd))), to: isoDay(new Date(Date.UTC(y, mo - 1, sd - 1))) };
};
const monthOf = (day, sd) => {
  const [y, mo, dd] = day.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + (sd > 1 && dd >= sd ? 1 : 0), 1));
  return d.toISOString().slice(0, 7);
};

export const getHolidays = async (req, res) => {
  try {
    const list = await TimeHoliday.find().sort({ date: 1 }).lean();
    res.json(list.map((h) => ({ date: h.date, name: h.name, multiplier: h.multiplier, byName: h.by?.name ?? "" })));
  } catch (error) {
    handleError(res, error);
  }
};

export const setHoliday = async (req, res) => {
  try {
    const { date, name = "", multiplier } = req.body;
    await TimeHoliday.updateOne({ date }, { $set: { name, multiplier, by: { id: req.user._id, name: req.user.name } } }, { upsert: true, runValidators: true });
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
};

export const deleteHoliday = async (req, res) => {
  try {
    const r = await TimeHoliday.deleteOne({ date: req.params.date });
    if (!r.deletedCount) return res.status(404).json({ message: "Không có ngày lễ này" });
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
};

// Ai đi làm ngày lễ: có lần chấm (máy hoặc sửa tay) từ 06:00 ngày đó đến 06:00 hôm sau
async function holidayWorkers(dates) {
  const worked = new Map(); // date → Set(ma)
  if (!dates.length) return worked;
  const windows = dates.map((d) => {
    const from = new Date(`${d}T06:00:00Z`);
    return { d, from, to: new Date(from.getTime() + 86400000) };
  });
  const or = windows.map((w) => ({ gioCham: { $gte: w.from, $lt: w.to } }));
  const [punches, manual] = await Promise.all([
    TimePunch.find({ $or: or }, { sqlId: 1, maChamCong: 1, gioCham: 1 }).lean(),
    TimeAdjustment.find({ type: "punch", deletedAt: null, $or: or }, { maChamCong: 1, gioCham: 1 }).lean(),
  ]);
  const replaced = new Set(
    (await TimeAdjustment.find({ type: "punch", deletedAt: null, replacesSqlId: { $in: punches.map((p) => p.sqlId) } }, { replacesSqlId: 1 }).lean()).map(
      (a) => a.replacesSqlId,
    ),
  );
  for (const p of [...punches.filter((p) => !replaced.has(p.sqlId)), ...manual]) {
    const w = windows.find((w) => p.gioCham >= w.from && p.gioCham < w.to);
    if (!w) continue;
    if (!worked.has(w.d)) worked.set(w.d, new Set());
    worked.get(w.d).add(p.maChamCong);
  }
  return worked;
}

// Sổ phép kỳ `month`: phép đầu kỳ (cộng dồn từ số dư ban đầu), +1 phép của kỳ, + ngày lễ đi làm × hệ số, − ngày nghỉ P
// Sổ phép kỳ `month`, 2 sổ riêng hoàn toàn (cộng dồn từ kỳ 26/12/2026):
//  - Phép năm (AL): +1 mỗi kỳ, − ngày xếp AL
//  - Phép lễ (PH): + ngày lễ đi làm × hệ số, − ngày xếp PH
// OFF: 4 ngày / kỳ, không cộng dồn
export const getLeave = async (req, res) => {
  try {
    const month = req.query.month;
    const sd = Number(req.query.startDay) || 26;
    const { from, to } = periodRange(month, sd);
    const [employees, holidays, days] = await Promise.all([
      TimeEmployee.find().lean(),
      TimeHoliday.find({ date: { $lte: to } }).lean(),
      TimeScheduleDay.find({ status: { $in: ["P", "OFF", "HOLIDAY"] }, date: { $lte: to } }, { maChamCong: 1, date: 1, status: 1, half: 1 }).lean(),
    ]);
    const worked = await holidayWorkers(holidays.map((h) => h.date));

    // Số ngày AL (P) / PH (HOLIDAY) / OFF theo nhân viên + kỳ (nghỉ nửa ngày = 0,5)
    const count = { P: new Map(), OFF: new Map(), HOLIDAY: new Map() };
    for (const d of days) {
      const key = `${d.maChamCong}|${monthOf(d.date, sd)}`;
      count[d.status].set(key, (count[d.status].get(key) ?? 0) + (d.half ? 0.5 : 1));
    }
    const n = (status, ma, m) => count[status].get(`${ma}|${m}`) ?? 0;
    const holidaysOfMonth = new Map();
    for (const h of holidays) {
      const m = monthOf(h.date, sd);
      if (!holidaysOfMonth.has(m)) holidaysOfMonth.set(m, []);
      holidaysOfMonth.get(m).push(h);
    }
    const earnedIn = (ma, m) => {
      const list = (holidaysOfMonth.get(m) ?? []).filter((h) => worked.get(h.date)?.has(ma));
      return { days: list.reduce((a, h) => a + h.multiplier, 0), list: list.map((h) => ({ date: h.date, name: h.name, multiplier: h.multiplier })) };
    };
    const startMonth = monthOf(LEDGER_START_DATE, sd);

    const rows = employees.map((e) => {
      const ma = e._id;
      const o = e.leaveOpening?.month ? e.leaveOpening : null;
      const base = {
        maChamCong: ma,
        opening: o ? { days: o.days, phDays: o.phDays ?? 0, month: o.month, note: o.note || "" } : null,
        offUsed: n("OFF", ma, month),
        offQuota: OFF_PER_PERIOD,
      };
      if (month < startMonth) return { ...base, started: false, al: null, ph: null };
      let al = o ? o.days : 0;
      let ph = o ? (o.phDays ?? 0) : 0;
      let guard = 0;
      for (let m = startMonth; m < month && guard < 600; m = addMonth(m, 1), guard++) {
        al += LEAVE_PER_PERIOD - n("P", ma, m);
        ph += earnedIn(ma, m).days - n("HOLIDAY", ma, m);
      }
      const earned = earnedIn(ma, month);
      const alUsed = n("P", ma, month);
      const phUsed = n("HOLIDAY", ma, month);
      return {
        ...base,
        started: true,
        al: { start: al, accrue: LEAVE_PER_PERIOD, used: alUsed, end: al + LEAVE_PER_PERIOD - alUsed },
        ph: { start: ph, earned: earned.days, earnedList: earned.list, used: phUsed, end: ph + earned.days - phUsed },
      };
    });

    res.json({
      month,
      startMonth,
      from,
      to,
      offQuota: OFF_PER_PERIOD,
      leaveQuota: LEAVE_PER_PERIOD,
      holidays: (holidaysOfMonth.get(month) ?? []).map((h) => ({
        date: h.date,
        name: h.name,
        multiplier: h.multiplier,
        workers: [...(worked.get(h.date) ?? [])],
      })),
      rows,
    });
  } catch (error) {
    handleError(res, error);
  }
};
