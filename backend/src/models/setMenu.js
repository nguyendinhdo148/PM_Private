import mongoose from "mongoose";
import { DISH_COLLATION } from "./dish.js";

const setMenuSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // Chỉ được đổi món qua lại giữa các set cùng giá
    price: { type: Number, required: true, min: 0 },
    // Món cố định của set
    dishIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Dish" }],
  },
  { timestamps: true },
);

setMenuSchema.index({ name: 1 }, { unique: true, collation: DISH_COLLATION });

export const SetMenu = mongoose.model("SetMenu", setMenuSchema);
