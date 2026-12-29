import type { Borders, Workbook } from "exceljs";
import { fmtDate, fmtMin, fmtNeg, todayKey } from "./shifts";
import { DEPT_ORDER, LEAVE_STATUSES, STATUS } from "./schedule";
import { newValue, oldValue, when, type EditRow, type LogRow } from "./report-history";
import { sum, type Row, type Sums } from "./report-view";

// File Excel của tab Báo cáo:
//  1. "Báo cáo ký tên": biểu mẫu in A4 ngang, có giờ sửa + lý do, chỗ nhân viên ký từng dòng và quản lý ký cuối bảng
//  2. "Nhân viên", "Phòng ban", "Lịch sử thao tác": số liệu để lọc / tính tiếp

const FONT = "Times New Roman";
const HEAD_FILL = "FFEDE7DA";
const line = { style: "thin", color: { argb: "FF000000" } } as const;
const BOX: Partial<Borders> = { top: line, bottom: line, left: line, right: line };

const day = (iso: string) => fmtDate(iso).slice(0, 5);
const editLine = (x: EditRow) =>
  `${day(x.day)}: ${x.type === "ot" ? `${x.kind} ${newValue(x)}` : `${x.kind} ${oldValue(x).toLowerCase()} → ${newValue(x)}`}. Lý do: ${x.reason}${x.byName ? ` (${x.byName} sửa)` : ""}`;

interface Input {
  rows: Row[];
  edits: EditRow[];
  log: LogRow[];
  from: string;
  to: string;
  periodLabel: string;
}

async function addLogo(wb: Workbook) {
  try {
    const res = await fetch("/logo/bieumau.png");
    if (!res.ok) return null;
    return wb.addImage({ buffer: (await res.arrayBuffer()) as never, extension: "png" });
  } catch {
    return null; // không có logo vẫn xuất được
  }
}

// ===== Sheet 1: biểu mẫu ký tên =====
const NOTE_WIDTH = 46;
const FORM: { head: string; width: number; value: (r: Row) => string | number; left?: boolean }[] = [
  { head: "Ngày công", width: 7, value: (r) => r.days },
  { head: "Giờ làm", width: 9, value: (r) => fmtMin(r.mins) },
  { head: "Đi trễ", width: 10, value: (r) => (r.late ? `${r.late} (${fmtMin(r.lateMin)})` : "") },
  { head: "Về sớm", width: 10, value: (r) => (r.early ? `${r.early} (${fmtMin(r.earlyMin)})` : "") },
  { head: "Vắng", width: 6.5, value: (r) => r.absent || "" },
  { head: "Thiếu chấm", width: 7, value: (r) => r.miss || "" },
  { head: "+OT", width: 8, value: (r) => fmtMin(r.plus) },
  { head: "−OT", width: 8, value: (r) => fmtNeg(r.minus) },
  { head: "Clear OT", width: 9, value: (r) => fmtMin(r.clear, true) },
  { head: "Tồn OT", width: 9, value: (r) => (r.end === null ? "" : fmtMin(r.end, true)) },
  ...LEAVE_STATUSES.map((s) => ({ head: STATUS[s].short, width: 5.5, value: (r: Row) => r[s] || "" })),
];

function addForm(wb: Workbook, { rows, edits, from, to, periodLabel }: Input, logo: number | null) {
  const ws = wb.addWorksheet("Báo cáo ký tên", {
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.5, header: 0.2, footer: 0.25 },
    },
    headerFooter: { oddFooter: "&R&\"Times New Roman\"&9Trang &P / &N" },
    views: [{ showGridLines: false, state: "frozen", ySplit: 5 }],
  });
  const widths = [5, 6.5, 25, ...FORM.map((c) => c.width), NOTE_WIDTH, 20];
  const last = widths.length;
  ws.columns = widths.map((width) => ({ width }));

  const banner = (row: number, text: string, size: number, bold: boolean, height: number) => {
    ws.mergeCells(row, 1, row, last);
    const c = ws.getCell(row, 1);
    c.value = text;
    c.font = { name: FONT, size, bold };
    c.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(row).height = height;
  };
  const today = todayKey();
  banner(1, "BÁO CÁO CHẤM CÔNG", 20, true, 34);
  banner(2, `${periodLabel}: từ ${fmtDate(from)} đến ${fmtDate(to)}`, 13, true, 20);
  banner(3, `${to >= today ? `Số liệu tính đến ngày ${fmtDate(today)}, kỳ chưa kết thúc. ` : ""}Nhân viên kiểm tra số liệu rồi ký xác nhận ở cột cuối.`, 11, false, 20);
  ws.getRow(4).height = 6;
  if (logo !== null) ws.addImage(logo, { tl: { col: 0.2, row: 0.1 } as never, ext: { width: 92, height: 92 }, editAs: "oneCell" });

  const head = ws.getRow(5);
  head.values = ["STT", "Mã", "Họ tên", ...FORM.map((c) => c.head), "Giờ đã sửa và lý do", "Nhân viên ký tên"];
  head.height = 34;
  for (let i = 1; i <= last; i++) {
    const c = head.getCell(i);
    c.font = { name: FONT, size: 11, bold: true };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    c.border = BOX;
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD_FILL } };
  }
  ws.pageSetup.printTitlesRow = "5:5";

  let at = 6;
  let stt = 0;
  for (const dept of DEPT_ORDER) {
    const list = rows.filter((r) => r.dept === dept);
    if (!list.length) continue;
    ws.mergeCells(at, 1, at, last);
    const title = ws.getCell(at, 1);
    title.value = `${dept.toUpperCase()} (${list.length} người)`;
    title.font = { name: FONT, size: 11, bold: true };
    title.alignment = { vertical: "middle", indent: 1 };
    title.border = BOX;
    ws.getRow(at).height = 20;
    at++;
    for (const r of list) {
      // Chỉ ghi lần sửa đang áp dụng; lần đã xóa / sửa lại xem ở sheet Lịch sử thao tác
      const notes = edits.filter((x) => x.maChamCong === r.ma && !x.removed).sort((a, b) => (a.day < b.day ? -1 : 1)).map(editLine);
      const row = ws.getRow(at++);
      row.values = [++stt, r.ma, r.ten, ...FORM.map((c) => c.value(r)), notes.join("\n"), ""];
      const noteLines = notes.reduce((n, t) => n + Math.ceil(t.length / (NOTE_WIDTH * 1.05)), 0);
      row.height = Math.min(400, Math.max(36, noteLines * 13.5 + 6));
      for (let i = 1; i <= last; i++) {
        const c = row.getCell(i);
        const text = i === 3 || i === last - 1;
        c.font = { name: FONT, size: i === last - 1 ? 10 : 11 };
        c.alignment = { horizontal: text ? "left" : "center", vertical: "middle", wrapText: text };
        c.border = BOX;
      }
    }
  }

  // Chỗ quản lý ký: gói trong 1 dòng cao để không bị cắt đôi sang trang khác
  ws.getRow(at).height = 8;
  at++;
  ws.getRow(at).height = 130;
  ws.mergeCells(at, last - 1, at, last);
  const sign = ws.getCell(at, last - 1);
  sign.value = {
    richText: [
      { text: "Ngày ...... tháng ...... năm 20......\n", font: { name: FONT, size: 11, italic: true } },
      { text: "QUẢN LÝ\n", font: { name: FONT, size: 12, bold: true } },
      { text: "(Ký, ghi rõ họ tên)", font: { name: FONT, size: 11, italic: true } },
    ],
  };
  sign.alignment = { horizontal: "center", vertical: "top", wrapText: true };
  ws.pageSetup.printArea = `A1:${ws.getColumn(last).letter}${at}`;
}

// ===== Sheet số liệu =====
const h = (mins: number) => Math.round((mins / 60) * 100) / 100;

export async function exportReport(input: Input) {
  const { default: ExcelJS } = await import("exceljs");
  const { rows, log, from, to, periodLabel } = input;
  const wb = new ExcelJS.Workbook();
  addForm(wb, input, await addLogo(wb));

  const add = (name: string, first: string[], widths: number[], heads: string[], body: (string | number | null)[][], boldLast: boolean) => {
    const ws = wb.addWorksheet(name, {
      views: [{ state: "frozen", xSplit: first.length, ySplit: 3 }],
      pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "3:3" },
    });
    ws.addRow([`${name} · ${periodLabel}`]).font = { bold: true, size: 14 };
    ws.addRow([]);
    const head = ws.addRow([...first, ...heads]);
    head.font = { bold: true };
    head.alignment = { wrapText: true, vertical: "middle", horizontal: "center" };
    head.eachCell((c) => {
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD_FILL } };
    });
    for (const r of body) ws.addRow(r).alignment = { wrapText: true, vertical: "top" };
    if (boldLast && ws.lastRow) ws.lastRow.font = { bold: true };
    ws.columns.forEach((c, i) => {
      c.width = widths[i] ?? 12;
    });
  };
  const heads = [
    "Ngày công", "Ca đủ vào/ra", "Giờ làm (giờ)", "Đi trễ (lượt)", "Đi trễ (phút)", "Về sớm (lượt)", "Về sớm (phút)", "Vắng (ngày)", "Thiếu chấm (ca)",
    "+OT (giờ)", "−OT (giờ)", "Clear OT (giờ)", "OT ngày OFF (giờ)", "Sửa tay (lần)", ...LEAVE_STATUSES.map((s) => `${STATUS[s].label} (ngày)`),
  ];
  const cells = (r: Sums) => [
    r.days, r.ca, h(r.mins), r.late, Math.round(r.lateMin), r.early, Math.round(r.earlyMin), r.absent, r.miss,
    h(r.plus), h(r.minus), h(r.plus - r.minus), h(r.offOt), r.edits, ...LEAVE_STATUSES.map((s) => r[s]),
  ];
  const total = sum(rows);
  const end = rows.some((r) => r.end !== null) ? h(rows.reduce((a, r) => a + (r.end ?? 0), 0)) : null;
  add(
    "Nhân viên",
    ["Mã", "Họ tên", "Phòng ban"],
    [8, 28, 14],
    [...heads, "Tồn OT cuối kỳ (giờ)"],
    [...rows.map((r) => [r.ma, r.ten, r.dept, ...cells(r), r.end === null ? null : h(r.end)]), ["", "Tổng", "", ...cells(total), end]],
    true,
  );
  add(
    "Phòng ban",
    ["Phòng ban", "Nhân viên"],
    [16, 12],
    heads,
    [
      ...DEPT_ORDER.map((d) => ({ d, list: rows.filter((r) => r.dept === d) }))
        .filter((x) => x.list.length)
        .map((x) => [x.d, x.list.length, ...cells(sum(x.list))]),
      ["Tổng", rows.length, ...cells(total)],
    ],
    true,
  );
  add(
    "Lịch sử thao tác",
    ["Mã", "Họ tên"],
    [8, 28, 18, 12, 24, 26, 26, 36, 24, 18, 14, 24, 18, 36],
    ["Nhóm", "Ngày", "Thao tác", "Trước", "Sau", "Lý do / ghi chú", "Người làm", "Lúc", "Trạng thái", "Người xóa / sửa lại", "Lúc xóa / sửa lại", "Lý do xóa / sửa lại"],
    log.map((x) => [
      x.ma, x.ten, x.group, x.day ? fmtDate(x.day) : "", x.action, x.before, x.after, x.reason, x.byName, when(x.at), x.status,
      x.removed?.byName ?? "", x.removed ? when(x.removed.at) : "", x.removed?.reason ?? "",
    ]),
    false,
  );

  const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `bao-cao-cham-cong-${from}_${to}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
