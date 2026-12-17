import { SetMenu } from "../models/setMenu.js";

const handleError = (res, error) => {
  if (error.code === 11000) {
    return res.status(409).json({ message: "Tên set này đã có." });
  }
  console.error("Set menu error:", error);
  return res.status(500).json({ message: "Lỗi hệ thống" });
};

const toSetData = ({ name, price, dishIds }) => ({
  name: name.normalize("NFC"),
  price,
  dishIds: [...new Set(dishIds)],
});

export const getSetMenus = async (req, res) => {
  try {
    res.json(await SetMenu.find().sort({ createdAt: 1 }).lean());
  } catch (error) {
    handleError(res, error);
  }
};

export const createSetMenu = async (req, res) => {
  try {
    res.status(201).json(await SetMenu.create(toSetData(req.body)));
  } catch (error) {
    handleError(res, error);
  }
};

export const updateSetMenu = async (req, res) => {
  try {
    const set = await SetMenu.findByIdAndUpdate(req.params.id, toSetData(req.body), { new: true });
    if (!set) return res.status(404).json({ message: "Không tìm thấy set." });
    res.json(set);
  } catch (error) {
    handleError(res, error);
  }
};

export const deleteSetMenu = async (req, res) => {
  try {
    const set = await SetMenu.findByIdAndDelete(req.params.id);
    if (!set) return res.status(404).json({ message: "Không tìm thấy set." });
    res.json({ message: "Đã xoá set." });
  } catch (error) {
    handleError(res, error);
  }
};
