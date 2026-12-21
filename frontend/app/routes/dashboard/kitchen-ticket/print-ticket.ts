export interface TicketLine {
  id: string;
  dishId: string;
  /** Mỗi set khách gọi là một nhóm riêng (in phiếu riêng); null = món lẻ */
  groupId: string | null;
  setId: string | null;
  setName: string;
  /** Món gốc của set nếu dòng này là món đã đổi (để trả lại được) */
  swappedFrom?: { dishId: string; name: string };
  name: string;
  quantity: number;
  note: string;
  /** Lúc món này được xuất xuống bếp (ISO); null / không có = chưa xuất */
  printedAt?: string | null;
}

/** Một dòng trên phiếu in và trong lịch sử. */
export interface TicketItem {
  name: string;
  quantity: number;
  note: string;
  /** Rỗng = món lẻ */
  setName?: string;
  /** Tổng số phần của set này và đây là phần thứ mấy */
  setQuantity?: number;
  setNo?: number;
}

/** Gom các dòng theo từng set khách gọi, giữ thứ tự chọn, món lẻ nằm cuối. */
export const groupLines = (lines: TicketLine[]) => {
  const byGroup = new Map<string | null, TicketLine[]>();
  for (const line of lines) byGroup.set(line.groupId, [...(byGroup.get(line.groupId) ?? []), line]);

  const totals = new Map<string | null, number>();
  const groups = [...byGroup].map(([groupId, groupLines]) => {
    const { setId, setName } = groupLines[0];
    const setNo = groupId ? (totals.get(setId) ?? 0) + 1 : 0;
    totals.set(setId, setNo);
    return { groupId, setId, setName, setNo, lines: groupLines };
  });
  return groups
    .map((g) => ({ ...g, setQuantity: totals.get(g.setId) ?? 0 }))
    .sort((a, b) => Number(a.groupId === null) - Number(b.groupId === null));
};

export const isPrinted = (line: TicketLine) => Boolean(line.printedAt);

/**
 * Trong cùng một phiếu, món trùng và cùng ghi chú thì cộng dồn.
 * `only` chọn ra một phần món (vd. món chưa xuất) nhưng vẫn giữ số thứ tự set như cả bàn (Set A 3/3).
 */
export const toTicketItems = (lines: TicketLine[], only: (line: TicketLine) => boolean = () => true): TicketItem[] =>
  groupLines(lines).flatMap(({ lines: groupedLines, setName, setNo, setQuantity }) => {
    const merged = new Map<string, TicketItem>();
    for (const { dishId, name, quantity, note: rawNote } of groupedLines.filter(only)) {
      const note = rawNote.trim();
      const key = `${dishId}|${note}`;
      const same = merged.get(key);
      if (same) same.quantity += quantity;
      else merged.set(key, { name, quantity, note, setName, setNo, setQuantity });
    }
    return [...merged.values()];
  });

export const setTitle = (setName: string, setNo = 0, setQuantity = 0) =>
  setNo && setQuantity > 1 ? `${setName} (${setNo}/${setQuantity})` : setName;

/** Chia món thành từng phiếu: mỗi set một phiếu, món lẻ một phiếu. */
export const splitTickets = (items: TicketItem[]) => {
  const tickets = new Map<string, { title: string; items: TicketItem[] }>();
  for (const item of items) {
    const key = `${item.setName ?? ""}|${item.setNo ?? 0}`;
    const ticket = tickets.get(key);
    if (ticket) ticket.items.push(item);
    else {
      const title = item.setName ? setTitle(item.setName, item.setNo, item.setQuantity) : "Món lẻ";
      tickets.set(key, { title, items: [item] });
    }
  }
  return [...tickets.values()];
};

const PAPER_WIDTH_MM = 80;
// Giấy thấp hơn bề ngang sẽ bị trình duyệt / máy in hiểu là giấy ngang và xoay phiếu 90°
const MIN_HEIGHT_MM = PAPER_WIDTH_MM + 1;
const MM_PER_PX = 25.4 / 96;

// Vùng in thực của máy in nhiệt 80mm là khoảng 72mm → chừa lề 4mm mỗi bên
const TICKET_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${PAPER_WIDTH_MM}mm; background: #fff; color: #000; }
  body { font-family: Arial, Helvetica, sans-serif; }
  .ticket { padding: 1mm 4mm; }
  /* Máy in không tự cắt: in liền một tờ, cuối mỗi phiếu có vết cắt để cắt tay */
  .cut { display: flex; align-items: center; gap: 1.5mm; margin: 2.5mm -2mm 1.5mm; font-size: 13px; line-height: 1; }
  .cut::before, .cut::after { content: ""; flex: 1; border-top: 1.5px dashed #000; }
  .row { display: flex; gap: 1.5mm; padding: 0.7mm 0; border-bottom: 1px dashed #000; break-inside: avoid; }
  .row:last-child { border-bottom: 0; }
  .head { padding: 0; border-bottom: 1.5px solid #000; font-size: 10px; line-height: 1.2; font-weight: 700; }
  .table { font-size: 22px; line-height: 1.05; font-weight: 700; text-align: center; }
  .set { font-size: 18px; line-height: 1.1; font-weight: 700; text-align: center; overflow-wrap: anywhere; }
  .time { margin: 0.5mm 0; font-size: 13px; line-height: 1.15; font-weight: 700; text-align: center; }
  .no { flex: none; width: 7mm; text-align: center; }
  .main { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .qty { flex: none; min-width: 8mm; text-align: right; }
  .item { font-size: 17px; line-height: 1.15; font-weight: 700; }
  .item .qty { font-size: 19px; line-height: 1.03; }
  .note { font-size: 14px; line-height: 1.15; font-weight: 400; white-space: pre-wrap; }
`;

/** Nội dung một lượt gửi: in ra một hay nhiều phiếu của cùng một bàn. */
export interface TicketBatch {
  tableName: string;
  items: TicketItem[];
  sentAt: Date;
}

const formatSentAt = (date: Date) => {
  const time = date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${time} ${date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" })}`;
};

const heightMm = (el: HTMLElement) => el.getBoundingClientRect().height * MM_PER_PX;

/** Chiều dài cả tờ giấy cho tất cả phiếu (+0,5mm để không tràn sang trang trắng). */
const sheetHeightMm = (tickets: HTMLElement[]) => {
  const contentMm = Math.ceil((tickets.reduce((sum, t) => sum + heightMm(t), 0) + 0.5) * 10) / 10;
  return Math.max(contentMm, MIN_HEIGHT_MM);
};

/** Vẽ các phiếu vào `doc`, nối liền trên một tờ 80mm, cuối mỗi phiếu có vết cắt. */
export const renderTicket = (doc: Document, { tableName, items, sentAt }: TicketBatch) => {
  const el = (className: string, text = "") => {
    const node = doc.createElement("div");
    node.className = className;
    node.textContent = text;
    return node;
  };
  const addStyle = (css: string) => {
    const style = doc.createElement("style");
    style.textContent = css;
    doc.head.append(style);
  };

  addStyle(TICKET_CSS);

  const toRow = ({ name, quantity, note }: TicketItem, index: number) => {
    const row = el("row item");
    const main = el("main", name);
    if (note) main.append(el("note", `Ghi chú: ${note}`));
    row.append(el("no", `${index + 1}`), main, el("qty", String(quantity)));
    return row;
  };
  const tickets = splitTickets(items).map((ticket) => {
    const page = el("ticket");
    const head = el("row head");
    head.append(el("no", "STT"), el("main", "TÊN MÓN"), el("qty", "SL"));
    page.append(
      el("table", `Bàn ${tableName}`),
      el("set", ticket.title.toLocaleUpperCase("vi")),
      el("time", formatSentAt(sentAt)),
      head,
      ...ticket.items.map(toRow),
      el("cut", "✂"),
    );
    return page;
  });
  doc.body.replaceChildren(...tickets);

  // CSS không hỗ trợ "80mm auto" nên phải đo chiều cao thật: cả lượt là một trang dài bằng tổng các phiếu
  addStyle(`@page { size: ${PAPER_WIDTH_MM}mm ${sheetHeightMm(tickets)}mm; margin: 0; }`);
  return tickets;
};

const FRAME_ID = "kitchen-ticket-frame";

/** Vẽ phiếu trong iframe ẩn để không dính giao diện web. */
const renderInFrame = (batch: TicketBatch) => {
  // Chỉ dọn khung của lần in TRƯỚC. Không xoá ở "afterprint": khi chuyển sang hộp thoại in
  // của Windows, sự kiện này có thể chạy trước lúc in thật và làm mất phiếu.
  document.getElementById(FRAME_ID)?.remove();
  const iframe = document.createElement("iframe");
  iframe.id = FRAME_ID;
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = `position:fixed;left:-10000px;top:0;width:${PAPER_WIDTH_MM}mm;height:100mm;border:0`;
  document.body.append(iframe);

  const win = iframe.contentWindow;
  if (!win) {
    iframe.remove();
    throw new Error("Không mở được khung in");
  }
  win.document.open();
  win.document.write(
    '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu bếp</title></head><body></body></html>',
  );
  win.document.close();

  return { win, tickets: renderTicket(win.document, batch) };
};

export const printTicket = (batch: TicketBatch) => {
  const { win } = renderInFrame(batch);
  win.focus();
  win.print();
};

/** Một file PDF cho cả lượt: một trang 80mm, các phiếu nối liền nhau, có vết cắt giữa các phiếu. */
export const createTicketPdf = async (batch: TicketBatch) => {
  const [{ default: html2canvas }, { PDFDocument }] = await Promise.all([import("html2canvas-pro"), import("pdf-lib")]);
  const { win, tickets } = renderInFrame(batch);
  await win.document.fonts.ready;

  const PT_PER_MM = 72 / 25.4;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Phiếu bếp - Bàn ${batch.tableName}`);
  const width = PAPER_WIDTH_MM * PT_PER_MM;
  const page = pdf.addPage([width, sheetHeightMm(tickets) * PT_PER_MM]);
  // Chụp từng phiếu riêng (ảnh quá dài sẽ vượt giới hạn canvas) rồi xếp nối nhau từ trên xuống
  let top = page.getHeight();
  for (const ticket of tickets) {
    // Gấp 4 lần 96dpi, dư nét cho máy in nhiệt 203dpi
    const canvas = await html2canvas(ticket, { scale: 4, backgroundColor: "#ffffff", logging: false });
    const image = await pdf.embedPng(canvas.toDataURL("image/png"));
    const imageHeight = (image.height / image.width) * width;
    page.drawImage(image, { x: 0, y: top - imageHeight, width, height: imageHeight });
    top -= imageHeight;
  }
  return pdf.save();
};

export const downloadTicketPdf = async (batch: TicketBatch) => {
  const bytes = await createTicketPdf(batch);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const time = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).replace(/\D/g, "");
  const link = document.createElement("a");
  link.href = url;
  link.download = `Ban-${batch.tableName.replace(/\s+/g, "")}-${time}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};
