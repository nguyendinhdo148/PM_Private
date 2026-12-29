import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    password: { type: String, required: true, select: false },
    name: { type: String, required: true, trim: true },
    profilePicture: { type: String },
    profilePicturePublicId: { type: String, select: false },
    role: {
      type: String,
      // cashier / bar: nhóm cũ, tài khoản chưa được xếp nhóm mới
      enum: ["user", "foh", "boh", "admin", "cashier", "bar"],
      default: "user",
    },
    // Quyền riêng của tài khoản; không có = theo nhóm (xem libs/access.js)
    permissions: { type: [String], default: undefined },
    isEmailVerified: { type: Boolean, default: false },
    lastLogin: { type: Date },
    lastSeen: { type: Date },
    is2FAEnabled: { type: Boolean, default: false },
    twoFAOtp: { type: String, select: false },
    twoFAOtpExpires: { type: Date, select: false },
  },
  { timestamps: true },
);

export const User = mongoose.model("User", userSchema);
