import { KitchenTicket } from "../models/kitchenTicket.js";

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

export const markTicketSent = async (req, res) => {
  try {
    const ticket = await KitchenTicket.findByIdAndUpdate(
      req.params.id,
      { status: "sent", sentAt: new Date() },
      { new: true },
    );
    if (!ticket) return res.status(404).json({ message: "Không tìm thấy phiếu." });
    res.json(ticket);
  } catch (error) {
    handleError(res, error);
  }
};
