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

/** Trong cùng một phiếu, món trùng và cùng ghi chú thì cộng dồn. */
export const toTicketItems = (lines: TicketLine[]): TicketItem[] =>
  groupLines(lines).flatMap(({ lines: groupedLines, setName, setNo, setQuantity }) => {
    const merged = new Map<string, TicketItem>();
    for (const { dishId, name, quantity, note: rawNote } of groupedLines) {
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
  .ticket + .ticket { break-before: page; }
  .row { display: flex; gap: 1.5mm; padding: 0.7mm 0; border-bottom: 1px dashed #000; break-inside: avoid; }
  .row:last-child { border-bottom: 0; }
  .head { padding: 0; border-bottom: 1.5px solid #000; font-size: 10px; line-height: 1.2; font-weight: 700; }
  .table { font-size: 22px; line-height: 1.05; font-weight: 700; text-align: center; }
  .set { margin-bottom: 0.5mm; font-size: 18px; line-height: 1.1; font-weight: 700; text-align: center; overflow-wrap: anywhere; }
  .no { flex: none; min-width: 6mm; }
  .main { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .qty { flex: none; min-width: 8mm; text-align: right; }
  .item { font-size: 17px; line-height: 1.15; font-weight: 700; }
  .item .qty { font-size: 19px; line-height: 1.03; }
  .note { font-size: 14px; line-height: 1.15; font-weight: 400; white-space: pre-wrap; }
`;

/** Vẽ các phiếu vào `doc`, mỗi phiếu một trang: ngang 80mm, dọc dài theo nội dung. */
export const renderTicket = (doc: Document, tableName: string, items: TicketItem[]) => {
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
    row.append(el("no", `${index + 1}.`), main, el("qty", String(quantity)));
    return row;
  };
  const tickets = splitTickets(items).map((ticket) => {
    const page = el("ticket");
    const head = el("row head");
    head.append(el("main", "TÊN MÓN"), el("qty", "SL"));
    page.append(
      el("table", `Bàn ${tableName}`),
      el("set", ticket.title.toLocaleUpperCase("vi")),
      head,
      ...ticket.items.map(toRow),
    );
    return page;
  });
  doc.body.replaceChildren(...tickets);

  // CSS không hỗ trợ "80mm auto" nên phải đo chiều cao thật (+0,5mm để không tràn sang trang trắng).
  // Máy in chỉ nhận một khổ giấy cho cả lượt in → các phiếu cùng lượt dùng chiều dài của phiếu dài nhất.
  const tallest = Math.max(...tickets.map((t) => t.getBoundingClientRect().height));
  const contentMm = Math.ceil((tallest * MM_PER_PX + 0.5) * 10) / 10;
  addStyle(`@page { size: ${PAPER_WIDTH_MM}mm ${Math.max(contentMm, MIN_HEIGHT_MM)}mm; margin: 0; }`);
};

const FRAME_ID = "kitchen-ticket-frame";

/** In phiếu qua iframe ẩn để không dính giao diện web. */
export const printTicket = (tableName: string, items: TicketItem[]) => {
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

  renderTicket(win.document, tableName, items);
  win.focus();
  win.print();
};
