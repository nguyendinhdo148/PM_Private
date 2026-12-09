import MonthlyReport from "../models/monthlyReport.js";
import DailyRevenue from "../models/dailyRevenue.js";
import { diffExpense, logHistory, pickExpense } from "../libs/report-history.js";

// [POST] Tạo tháng mới
export const create = async (req, res) => {
  try {
    const { monthKey } = req.body;
    const [year, month] = String(monthKey || "").split("-");
    const title = year && month ? `Tháng ${month}/${year}` : "";
    const newReport = new MonthlyReport({ monthKey, title });
    await newReport.save();
    res.status(201).json({ success: true, data: newReport });
  } catch (error) {
    if (error.code === 11000) return res.status(400).json({ success: false, message: "Tháng này đã tồn tại!" });
    res.status(500).json({ success: false, message: error.message });
  }
};

// [GET] Lấy danh sách các tháng (Tự động cộng dồn doanh thu các ngày bên trong)
export const getAll = async (req, res) => {
  try {
    const reports = await MonthlyReport.aggregate([
      {
        $lookup: {
          from: "dailyrevenues", // Tên collection con trong MongoDB (chữ thường, có 's')
          localField: "_id",
          foreignField: "reportId",
          as: "dailyData"
        }
      },
      {
        $addFields: {
          totalGross: {
            $sum: {
              $map: {
                input: "$dailyData",
                as: "day",
                in: {
                  $add: [
                    { $ifNull: ["$$day.cash", 0] },
                    { $ifNull: ["$$day.transfer", 0] },
                    { $ifNull: ["$$day.card", 0] },
                    { $ifNull: ["$$day.debt", 0] },
                    { $ifNull: ["$$day.founderPoints", 0] }
                  ]
                }
              }
            }
          },
          preTaxRevenue: { $sum: "$dailyData.preTaxRevenue" },
          guestCount: { $sum: "$dailyData.guestCount" },
          billCount: { $sum: "$dailyData.billCount" },
          daysCount: { $size: "$dailyData" } // Đếm số ngày đã nhập
        }
      },
      { $project: { dailyData: 0 } }, // Ẩn mảng chi tiết đi cho nhẹ API
      { $sort: { monthKey: -1 } } // Sắp xếp tháng mới nhất lên đầu
    ]);
    res.status(200).json({ success: true, data: reports });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// [GET] Lấy chi tiết 1 tháng theo ID
export const getById = async (req, res) => {
  try {
    const report = await MonthlyReport.findById(req.params.id);

    if (!report) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy báo cáo tháng!",
      });
    }

    return res.status(200).json({ success: true, data: report });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};


// [PUT] Cập nhật chi phí và khoản thu khác tháng
export const update = async (req, res) => {
  try {
    const reportId = req.params.id;

    const allowedFields = [
      "rent",
      "electricity",
      "water",
      "internet",
      "telephone",
      "garbage",
      "employeeSalary",
      "otherExpense",
      "additionalRevenue", // Khoản thu linh tinh chung của tháng
    ];

    const updateData = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updateData[field] = Number(req.body[field]) || 0;
      }
    });

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        success: false,
        message: "Không có trường dữ liệu hợp lệ để cập nhật",
      });
    }

    const beforeReport = await MonthlyReport.findById(reportId).lean();

    const updatedReport = await MonthlyReport.findByIdAndUpdate(
      reportId,
      updateData,
      { new: true, runValidators: true }
    );

    if (!updatedReport) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy báo cáo tháng!",
      });
    }

    const changes = diffExpense(beforeReport, updatedReport);
    if (changes.length > 0) {
      await logHistory(req, {
        reportId,
        entity: "expense",
        action: "update",
        targetId: updatedReport._id,
        before: pickExpense(beforeReport),
        after: pickExpense(updatedReport),
        changes,
      });
    }

    return res.status(200).json({
      success: true,
      data: updatedReport,
    });
  } catch (error) {
    console.error("Lỗi cập nhật báo cáo tháng:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};


// [DELETE] XOÁ THÁNG LÀ XOÁ SẠCH DỮ LIỆU NGÀY BÊN TRONG
export const remove = async (req, res) => {
  try {
    const reportId = req.params.id;
    await MonthlyReport.findByIdAndDelete(reportId);
    // Lệnh này quét sạch các báo cáo ngày thuộc tháng này
    await DailyRevenue.deleteMany({ reportId: reportId }); 
    
    res.status(200).json({ success: true, message: "Đã xoá tháng và toàn bộ dữ liệu ngày bên trong." });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};