import { Dish, DISH_COLLATION } from "../models/dish.js";
import { SetMenu } from "../models/setMenu.js";

const cleanName = (name) => name.normalize("NFC").replace(/\s+/g, " ").trim();

const handleError = (res, error) => {
  if (error.code === 11000) {
    return res.status(409).json({ message: "Món này đã có trong danh sách." });
  }
  console.error("Dish error:", error);
  return res.status(500).json({ message: "Lỗi hệ thống" });
};

export const getDishes = async (req, res) => {
  try {
    res.json(await Dish.find().collation(DISH_COLLATION).sort({ name: 1 }).lean());
  } catch (error) {
    handleError(res, error);
  }
};

// Thêm một hoặc nhiều món; món trùng tên thì bỏ qua
export const addDishes = async (req, res) => {
  try {
    const unique = new Map();
    for (const raw of req.body.names) {
      const name = cleanName(raw);
      const key = name.toLocaleLowerCase("vi");
      if (name && !unique.has(key)) unique.set(key, name);
    }
    if (!unique.size) return res.status(400).json({ message: "Vui lòng nhập tên món." });

    const existing = await Dish.find({ name: { $in: [...unique.values()] } })
      .collation(DISH_COLLATION)
      .lean();
    for (const dish of existing) unique.delete(dish.name.toLocaleLowerCase("vi"));

    const created = await Dish.insertMany([...unique.values()].map((name) => ({ name })));
    res.status(201).json({ added: created.length, skipped: existing.length });
  } catch (error) {
    handleError(res, error);
  }
};

export const updateDish = async (req, res) => {
  try {
    const name = cleanName(req.body.name);
    if (!name) return res.status(400).json({ message: "Vui lòng nhập tên món." });
    const dish = await Dish.findByIdAndUpdate(req.params.id, { name }, { new: true });
    if (!dish) return res.status(404).json({ message: "Không tìm thấy món." });
    res.json(dish);
  } catch (error) {
    handleError(res, error);
  }
};

export const deleteDish = async (req, res) => {
  try {
    const dish = await Dish.findByIdAndDelete(req.params.id);
    if (!dish) return res.status(404).json({ message: "Không tìm thấy món." });
    await SetMenu.updateMany({ dishIds: dish._id }, { $pull: { dishIds: dish._id } });
    res.json({ message: "Đã xoá món." });
  } catch (error) {
    handleError(res, error);
  }
};
