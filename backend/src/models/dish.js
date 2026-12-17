import mongoose from "mongoose";

// So tên không phân biệt hoa/thường nhưng vẫn phân biệt dấu ("Bò" ≠ "Bơ")
export const DISH_COLLATION = { locale: "vi", strength: 2 };

const dishSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

dishSchema.index({ name: 1 }, { unique: true, collation: DISH_COLLATION });

export const Dish = mongoose.model("Dish", dishSchema);
