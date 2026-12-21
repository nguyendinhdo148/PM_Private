import { KitchenTicket } from "../models/kitchenTicket.js";
import { SavedOrder } from "../models/savedOrder.js";

const handleError = (res, error) => {
  console.error("Kitchen ticket error:", error);
  res.status(500).json({ message: "Lỗi hệ thống" });
};

export const getTickets = async (req, res) => {
  try {
    const { from, to } = req.query;
    const tickets = await KitchenTicket.find({ createdAt: { $gte: new Date(from), $lt: new Date(to) } })
      .sort({ createdAt: -1 })
      .limit(1000)
      .lean();
    res.json(tickets);
  } catch (error) {
    handleError(res, error);
  }
};

export const createTicket = async (req, res) => {
  try {
    const { tableName, items } = req.body;
    const ticket = await KitchenTicket.create({
      tableName,
      items,
      createdBy: { id: req.user._id, name: req.user.name },
    });
    res.status(201).json(ticket);
  } catch (error) {
    handleError(res, error);
  }
};

export const getSavedOrders = async (req, res) => {
  try {
    res.json(await SavedOrder.find().sort({ updatedAt: -1 }).lean());
  } catch (error) {
    handleError(res, error);
  }
};

export const saveOrder = async (req, res) => {
  try {
    const { tableName, lines, action = "save", printedCount = 0, socketId } = req.body;
    const existed = await SavedOrder.exists({ tableId: req.params.tableId });
    const order = await SavedOrder.findOneAndUpdate(
      { tableId: req.params.tableId },
      { tableName, lines, savedBy: { id: req.user._id, name: req.user.name } },
      { new: true, upsert: true, runValidators: true },
    );
    res.json(order);
    // Báo cho mọi máy đang online (kể cả máy khác dùng chung tài khoản); tab vừa lưu tự bỏ qua theo socketId
    req.app.get("io")?.emit("kitchen:saved", {
      tableId: order.tableId,
      tableName,
      byName: req.user.name,
      isUpdate: Boolean(existed),
      action,
      printedCount,
      socketId,
    });
  } catch (error) {
    handleError(res, error);
  }
};

// Đóng bàn: khách về, bỏ phiếu đang mở của bàn
export const deleteSavedOrder = async (req, res) => {
  try {
    const { deletedCount } = await SavedOrder.deleteOne({ tableId: req.params.tableId });
    res.json({ ok: true });
    if (deletedCount) {
      req.app.get("io")?.emit("kitchen:cleared", {
        tableId: req.params.tableId,
        byName: req.user.name,
        socketId: req.query.socketId,
      });
    }
  } catch (error) {
    handleError(res, error);
  }
};
