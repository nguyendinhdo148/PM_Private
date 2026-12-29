import { User } from "../models/user.js";
import { RoleAccess } from "../models/roleAccess.js";
import { accessOf, ALL_KEYS, CATALOG, groupPermissions, GROUPS } from "../libs/access.js";

const FIELDS = "name email profilePicture role permissions lastSeen";
const fail = (res, error) => {
  console.error("Access error:", error);
  res.status(500).json({ message: "Internal server error" });
};
const toRow = async (u) => ({
  _id: u._id,
  name: u.name,
  email: u.email,
  profilePicture: u.profilePicture,
  lastSeen: u.lastSeen,
  role: u.role,
  custom: u.role !== "admin" && Array.isArray(u.permissions),
  permissions: (await accessOf(u)).permissions,
});

export const getAccess = async (req, res) => {
  try {
    const users = await User.find().select(FIELDS).sort({ name: 1 });
    const groups = {};
    for (const g of GROUPS) groups[g] = await groupPermissions(g);
    res.json({ catalog: CATALOG, groups, users: await Promise.all(users.map(toRow)) });
  } catch (error) {
    fail(res, error);
  }
};

// permissions = null: theo quyền của nhóm
export const setUserAccess = async (req, res) => {
  try {
    // Không tự sửa mình: luôn còn ít nhất 1 admin
    if (String(req.user._id) === req.params.id) {
      return res.status(400).json({ message: "Không tự đổi quyền của chính mình được. Nhờ một admin khác." });
    }
    const user = await User.findById(req.params.id).select(FIELDS);
    if (!user) return res.status(404).json({ message: "Không tìm thấy tài khoản." });
    const { role, permissions } = req.body;
    user.role = role;
    user.permissions = role === "admin" || !permissions ? undefined : ALL_KEYS.filter((k) => permissions.includes(k));
    await user.save();
    res.json(await toRow(user));
  } catch (error) {
    fail(res, error);
  }
};

export const setGroupAccess = async (req, res) => {
  try {
    const permissions = ALL_KEYS.filter((k) => req.body.permissions.includes(k));
    await RoleAccess.findByIdAndUpdate(req.params.role, { permissions }, { upsert: true });
    res.json({ role: req.params.role, permissions });
  } catch (error) {
    fail(res, error);
  }
};
