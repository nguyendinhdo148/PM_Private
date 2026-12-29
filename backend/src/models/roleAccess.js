import mongoose from "mongoose";

// Quyền mặc định của từng nhóm (foh / boh / user). Chưa có bản ghi thì dùng DEFAULT_GROUPS trong libs/access.js
const roleAccessSchema = new mongoose.Schema(
  {
    _id: { type: String, enum: ["foh", "boh", "user"] },
    permissions: { type: [String], default: [] },
  },
  { timestamps: true },
);

export const RoleAccess = mongoose.model("RoleAccess", roleAccessSchema);
