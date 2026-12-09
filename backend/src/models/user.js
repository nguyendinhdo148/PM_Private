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
      enum: ["user", "cashier", "bar", "admin"],
      default: "user",
    },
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
