import mongoose from "mongoose";
import { TimeAdjustment, TimeAudit, TimeEmployee, TimeHoliday, TimePunch, TimeScheduleDay, TimeSyncLog, TimeSyncState } from "../models/timekeeping.js";
import { SqlUnavailableError } from "../libs/mitaco-sql.js";
import { syncMitaco } from "../libs/timekeeping-sync.js";

const handleError = (res, error) => {
  console.error("Timekeeping error:", error);
  res.status(500).json({ message: "Lỗi hệ thống" });
};

const actor = (req) => ({ id: req.user._id, name: req.user.name });
const scheduleState = (d) => (d ? { status: d.status, half: Boolean(d.half), halfOff: d.halfOff ?? null, shiftTime: d.shiftTime ?? null, note: d.note ?? "" } : null);
const holidayState = (h) => (h ? { name: h.name ?? "", multiplier: h.multiplier } : null);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Lưu vết các thay đổi (bỏ qua chỗ không đổi gì) */
const audit = async (req, changes) => {
  const docs = changes.filter((c) => !same(c.before, c.after)).map((c) => ({ ...c, by: actor(req) }));
  if (docs.length) await TimeAudit.insertMany(docs);
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Trạng thái dữ liệu: số bản ghi, ID lớn nhất, lần đồng bộ gần nhất
export const getStatus = async (req, res) => {
  try {
    const [punches, employees, last, auto, range] = await Promise.all([
      TimePunch.countDocuments(),
      TimeEmployee.countDocuments(),
      TimeSyncLog.findOne().sort({ createdAt: -1 }).lean(),
      TimeSyncState.findById("mitaco").lean(),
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
      // Chương trình tự đồng bộ trên máy có SQL Server (src/scripts/sync-timekeeping.js)
      autoSync: auto?.checkedAt ? { checkedAt: auto.checkedAt, error: auto.error || "" } : null,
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

// Backend tự đọc SQL Server (khi chạy trên máy có SQL). Chỉ lấy lần chấm có ID lớn hơn ID đã có.
export const syncFromSql = async (req, res) => {
  try {
    res.json({ ok: true, ...(await syncMitaco(req.user)) });
  } catch (error) {
    if (error instanceof SqlUnavailableError) return res.status(503).json({ code: "SQL_UNAVAILABLE", message: error.message });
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

/**
 * Lịch sử thao tác của kỳ from → to:
 *  - edits: sửa giờ, bổ sung giờ, điều chỉnh OT (kể cả lần đã sửa lại / xóa); giờ trước 6h sáng tính cho hôm trước
 *  - audits: xếp / sửa / xóa lịch và ngày lễ có ngày trong kỳ; đổi phòng ban, tạm nghỉ, thứ tự, đồng bộ làm trong kỳ
 */
export const getHistory = async (req, res) => {
  try {
    const { from, to } = req.query;
    const start = new Date(`${from}T06:00:00Z`);
    const end = new Date(`${to}T06:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    // Thời điểm thao tác là giờ thật → tính theo ngày Việt Nam
    const done = { $gte: new Date(`${from}T00:00:00+07:00`), $lte: new Date(`${to}T23:59:59.999+07:00`) };
    const [edits, audits, schedule, holidays, syncs] = await Promise.all([
      TimeAdjustment.find({
        $or: [
          { type: "punch", gioCham: { $gte: start, $lt: end } },
          { type: "ot", day: { $gte: from, $lte: to } },
        ],
      })
        .sort({ createdAt: -1 })
        .lean(),
      TimeAudit.find({ $or: [{ date: { $gte: from, $lte: to } }, { date: null, createdAt: done }] }).sort({ createdAt: 1 }).lean(),
      TimeScheduleDay.find({ date: { $gte: from, $lte: to } }).lean(),
      TimeHoliday.find({ date: { $gte: from, $lte: to } }).lean(),
      // Bỏ các lần máy tự đồng bộ (không có người làm)
      TimeSyncLog.find({ createdAt: done, "by.id": { $exists: true } }).lean(),
    ]);

    const row = (id, kind, x) => ({ id, kind, maChamCong: x.maChamCong ?? null, date: x.date ?? null, before: x.before, after: x.after, byName: x.by?.name ?? "", at: x.at });
    const out = audits.map((a) => row(String(a._id), a.kind, { ...a, at: a.createdAt }));
    // Lịch / ngày lễ nhập trước khi có lưu vết: chỉ còn người sửa cuối, không biết trước đó là gì (before không có)
    const traced = new Set(audits.filter((a) => a.date).map((a) => `${a.kind}|${a.maChamCong ?? ""}|${a.date}`));
    const legacy = (kind, list, state) => {
      for (const d of list)
        if (!traced.has(`${kind}|${d.maChamCong ?? ""}|${d.date}`)) out.push(row(String(d._id), kind, { ...d, before: undefined, after: state(d), at: d.updatedAt }));
    };
    legacy("schedule", schedule, scheduleState);
    legacy("holiday", holidays, holidayState);
    for (const s of syncs) out.push(row(String(s._id), "sync", { before: null, after: { punchNew: s.punchNew ?? 0 }, by: s.by, at: s.createdAt }));

    res.json({
      edits: edits.map((a) => ({
        id: String(a._id),
        type: a.type,
        maChamCong: a.maChamCong,
        day: a.type === "ot" ? a.day : new Date(a.gioCham.getTime() - 6 * 3600000).toISOString().slice(0, 10),
        gioCham: a.gioCham?.toISOString() ?? null,
        original: a.originalGioCham?.toISOString() ?? null,
        minutes: a.minutes ?? null,
        reason: a.reason,
        byName: a.by?.name ?? "",
        at: a.createdAt,
        removed: a.deletedAt ? { at: a.deletedAt, byName: a.deletedBy?.name ?? "", reason: a.deleteReason ?? "" } : null,
      })),
      audits: out,
    });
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
    const { ids } = req.body;
    const old = await TimeEmployee.find({ _id: { $in: ids } }, { sortOrder: 1, department: 1 }).lean();
    const rank = (e) => e.sortOrder ?? Number.MAX_SAFE_INTEGER;
    old.sort((a, b) => rank(a) - rank(b) || a._id - b._id);
    await TimeEmployee.bulkWrite(ids.map((_id, i) => ({ updateOne: { filter: { _id }, update: { $set: { sortOrder: i } } } })));
    const department = old[0]?.department ?? "";
    await audit(req, [{ kind: "order", before: { department, ids: old.map((e) => e._id) }, after: { department, ids } }]);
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
    const old = await TimeEmployee.findByIdAndUpdate(Number(req.params.ma), { $set: set }, { new: false, runValidators: true }).lean();
    if (!old) return res.status(404).json({ message: "Không tìm thấy nhân viên" });
    const leave = (v) => (v?.since ? { since: v.since, note: v.note ?? "" } : null);
    const state = { department: (v) => v || "", position: (v) => v || "", onLeave: leave };
    await audit(
      req,
      Object.keys(state)
        .filter((k) => k in set)
        .map((k) => ({ kind: k, maChamCong: old._id, before: state[k](old[k]), after: state[k](set[k]) })),
    );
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
    res.json(days.map((d) => ({ maChamCong: d.maChamCong, date: d.date, status: d.status, half: Boolean(d.half), halfOff: d.halfOff ?? null, shiftTime: d.shiftTime, note: d.note, byName: d.by?.name ?? "", at: d.updatedAt })));
  } catch (error) {
    handleError(res, error);
  }
};

// Đặt lịch 1 hoặc nhiều ô (nhân viên + ngày). reset = trả về lịch mặc định.
export const setSchedule = async (req, res) => {
  try {
    const { items, reset, status, half, halfOff, shiftTime, note = "" } = req.body;
    const olds = await TimeScheduleDay.find({ $or: items.map((i) => ({ maChamCong: i.maChamCong, date: i.date })) }).lean();
    const oldOf = new Map(olds.map((d) => [`${d.maChamCong}|${d.date}`, d]));
    // Ô xếp trước khi có lưu vết: ghi lại lần xếp đó (người + lúc sửa cuối) trước khi bị thay
    const traced = new Set(
      (await TimeAudit.find({ kind: "schedule", $or: items.map((i) => ({ maChamCong: i.maChamCong, date: i.date })) }, { maChamCong: 1, date: 1 }).lean()).map(
        (x) => `${x.maChamCong}|${x.date}`,
      ),
    );
    const track = async (after) => {
      const changed = items
        .map((i) => ({ kind: "schedule", maChamCong: i.maChamCong, date: i.date, before: scheduleState(oldOf.get(`${i.maChamCong}|${i.date}`)), after }))
        .filter((x) => !same(x.before, x.after));
      const first = changed.map((x) => oldOf.get(`${x.maChamCong}|${x.date}`)).filter((d) => d && !traced.has(`${d.maChamCong}|${d.date}`));
      if (first.length)
        await TimeAudit.insertMany(
          first.map((d) => ({ kind: "schedule", maChamCong: d.maChamCong, date: d.date, before: { unknown: true }, after: scheduleState(d), by: d.by, createdAt: d.updatedAt })),
        );
      await audit(req, changed);
    };
    if (reset) {
      await TimeScheduleDay.deleteMany({ $or: items.map((i) => ({ maChamCong: i.maChamCong, date: i.date })) });
      await track(null);
      return res.json({ ok: true });
    }
    const next = scheduleState({
      status,
      half: status !== "WORK" && Boolean(half),
      halfOff: status !== "WORK" && half ? halfOff || null : null,
      shiftTime: status === "WORK" ? shiftTime || null : null,
      note,
    });
    // Bấm lại đúng lịch cũ thì không đổi người / giờ sửa
    const writes = items.filter((i) => !same(scheduleState(oldOf.get(`${i.maChamCong}|${i.date}`)), next));
    if (!writes.length) return res.json({ ok: true });
    await TimeScheduleDay.bulkWrite(
      writes.map((i) => ({
        updateOne: {
          filter: { maChamCong: i.maChamCong, date: i.date },
          update: { $set: { ...next, by: actor(req) } },
          upsert: true,
        },
      })),
    );
    await track(next);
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
    const old = await TimeHoliday.findOneAndUpdate({ date }, { $set: { name, multiplier, by: actor(req) } }, { upsert: true, runValidators: true, new: false }).lean();
    await audit(req, [{ kind: "holiday", date, before: holidayState(old), after: { name: name ?? old?.name ?? "", multiplier } }]);
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
};

export const deleteHoliday = async (req, res) => {
  try {
    const old = await TimeHoliday.findOneAndDelete({ date: req.params.date }).lean();
    if (!old) return res.status(404).json({ message: "Không có ngày lễ này" });
    await audit(req, [{ kind: "holiday", date: old.date, before: holidayState(old), after: null }]);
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
