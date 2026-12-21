import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ChefHat, DoorOpen, FileDown, History, Layers, ListPlus, Loader2, Minus, Plus, Printer, RotateCcw, Save, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteData, fetchData, postData, updateData } from "@/lib/fetch-util";
import { DishManagerDialog, type Dish } from "./DishManagerDialog";
import { usePresence } from "@/provider/presence-context";
import { downloadTicketPdf, groupLines, isPrinted, printTicket, setTitle, splitTickets, toTicketItems, type TicketBatch, type TicketLine } from "./print-ticket";
import { filterByName } from "./search";
import { formatPrice, SetManagerDialog, type SetMenu } from "./SetManagerDialog";
import { SetTicketCard } from "./SetTicketCard";
import { TABLES, TableMap, type DiningTable } from "./TableMap";
import { TicketHistoryDialog } from "./TicketHistoryDialog";
import { useSavedOrders, type SavedOrder } from "./use-kitchen-tickets";

const newLineId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

type PrintMode = "pdf" | "direct";
const PRINT_MODE_KEY = "kitchen-print-mode";

const NO_LINES: TicketLine[] = [];
// So theo thứ tự khoá cố định: dòng từ máy chủ trả về có thứ tự khoá khác dòng tạo trên máy
const lineKey = (l: TicketLine) =>
  [l.id, l.dishId, l.groupId, l.setId, l.setName, l.swappedFrom?.dishId, l.swappedFrom?.name, l.name, l.quantity, l.note, l.printedAt ?? null];
const sameLines = (a: TicketLine[], b: TicketLine[]) => JSON.stringify(a.map(lineKey)) === JSON.stringify(b.map(lineKey));
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
const notPrinted = (line: TicketLine) => !isPrinted(line);
/** Số phiếu in ra nếu chỉ xuất các món thoả `only`. */
const countTickets = (lines: TicketLine[], only?: (line: TicketLine) => boolean) => splitTickets(toTicketItems(lines, only)).length;

/** Trạng thái xuất của một phiếu (một set / món lẻ). */
const PrintStatus = ({ lines }: { lines: TicketLine[] }) => {
  const printed = lines.filter(isPrinted);
  if (!printed.length) return <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">Chưa xuất</span>;
  if (printed.length < lines.length)
    return <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Thêm {lines.length - printed.length} món chưa xuất</span>;
  const last = printed.map((l) => l.printedAt as string).sort().at(-1) as string;
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
      <Check className="size-3" /> Đã xuất {timeOf(last)}
    </span>
  );
};

export default function KitchenTicket() {
  const [search, setSearch] = useState("");
  const [activeTable, setActiveTable] = useState<DiningTable | null>(null);
  // Món đang chọn dở của từng bàn (chưa gửi)
  const [drafts, setDrafts] = useState<Record<string, TicketLine[]>>({});
  // Phiếu set đang mở để xem / đổi món; các phiếu khác thu gọn
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  // Bản phiếu đã lưu mà máy này đang sửa tiếp, để biết món nào chưa lưu và phiếu trên máy chủ có mới hơn không
  const [bases, setBases] = useState<Record<string, { updatedAt: string; lines: TicketLine[] }>>({});
  // Nhớ theo từng máy: máy POS này xuất PDF, máy khác có thể in trực tiếp
  const [printMode, setPrintMode] = useState<PrintMode>(() =>
    typeof window !== "undefined" && localStorage.getItem(PRINT_MODE_KEY) === "direct" ? "direct" : "pdf",
  );
  const changePrintMode = (mode: PrintMode) => {
    localStorage.setItem(PRINT_MODE_KEY, mode);
    setPrintMode(mode);
  };
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isManaging, setIsManaging] = useState(false);
  const [isManagingSets, setIsManagingSets] = useState(false);
  const [tab, setTab] = useState<"set" | "single">("set");

  const queryClient = useQueryClient();
  // Gửi kèm khi lưu để tab này không tự nhận lại thông báo của chính mình
  const { socket } = usePresence();
  const socketId = socket?.id;
  const tableId = activeTable?.id ?? "";
  const lines = drafts[tableId] ?? NO_LINES;
  const setLines = (update: (lines: TicketLine[]) => TicketLine[]) =>
    setDrafts((prev) => ({ ...prev, [tableId]: update(prev[tableId] ?? NO_LINES) }));

  const { data: savedOrders = [], isSuccess: isSavedLoaded } = useSavedOrders();
  const savedByTable = useMemo(() => new Map(savedOrders.map((o) => [o.tableId, o])), [savedOrders]);
  const savedOrder = savedByTable.get(tableId);
  const refreshSaved = () => queryClient.invalidateQueries({ queryKey: ["saved-orders"] });
  const setBase = (id: string, order: SavedOrder | null) =>
    setBases((prev) => {
      const next = { ...prev };
      if (order) next[id] = { updatedAt: order.updatedAt, lines: order.lines };
      else delete next[id];
      return next;
    });

  // Bàn có món chưa lưu / chưa gửi (khác với phiếu đã lưu)
  const pendingByTable = useMemo(
    () =>
      new Map(
        Object.entries(drafts)
          .filter(([id, draft]) => !sameLines(draft, bases[id]?.lines ?? NO_LINES))
          .map(([id, draft]) => [id, groupLines(draft).length] as const)
          .filter(([, count]) => count > 0),
      ),
    [drafts, bases],
  );

  // Máy khác vừa lưu / xuất / đóng bàn: bàn nào máy này chưa sửa gì thì tự cập nhật theo, không cần F5
  useEffect(() => {
    if (!isSavedLoaded) return;
    const changed = Object.entries(bases).filter(([id, base]) => {
      const saved = savedByTable.get(id);
      return saved?.updatedAt !== base.updatedAt && sameLines(drafts[id] ?? NO_LINES, base.lines);
    });
    if (!changed.length) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const [id] of changed) next[id] = savedByTable.get(id)?.lines ?? NO_LINES;
      return next;
    });
    setBases((prev) => {
      const next = { ...prev };
      for (const [id] of changed) {
        const saved = savedByTable.get(id);
        if (saved) next[id] = { updatedAt: saved.updatedAt, lines: saved.lines };
        else delete next[id];
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedByTable, isSavedLoaded]);

  const { data: dishes = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["dishes"],
    queryFn: () => fetchData<Dish[]>("/dishes"),
  });

  const { data: sets = [], isLoading: isSetsLoading, isError: isSetsError, refetch: refetchSets } = useQuery({
    queryKey: ["set-menus"],
    queryFn: () => fetchData<SetMenu[]>("/set-menus"),
  });
  const dishById = useMemo(() => new Map(dishes.map((d) => [d._id, d])), [dishes]);
  const visibleDishes = useMemo(() => filterByName(dishes, search), [dishes, search]);

  // Số phần của từng món lẻ
  const quantityByDish = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lines) {
      if (l.groupId === null) map.set(l.dishId, (map.get(l.dishId) || 0) + l.quantity);
    }
    return map;
  }, [lines]);

  const groups = useMemo(() => groupLines(lines), [lines]);
  const setCountById = new Map(groups.map((g) => [g.setId, g.setQuantity]));

  const openTable = (table: DiningTable) => {
    const saved = savedByTable.get(table.id);
    const draft = drafts[table.id] ?? NO_LINES;
    const base = bases[table.id];
    if (saved && base?.updatedAt !== saved.updatedAt) {
      // Phiếu đã lưu (hoặc vừa được máy khác sửa): mở ra đúng bản mới nhất
      if (draft.length && !sameLines(draft, base?.lines ?? NO_LINES)) toast.info(`Bàn ${table.name} vừa được cập nhật, đã tải phiếu mới nhất.`);
      setDrafts((prev) => ({ ...prev, [table.id]: saved.lines }));
      setBase(table.id, saved);
    } else if (!saved && base) {
      // Máy khác đã đóng bàn này: bỏ bản cũ, giữ món mới thêm chưa lưu (nếu có)
      if (sameLines(draft, base.lines)) setDrafts((prev) => ({ ...prev, [table.id]: NO_LINES }));
      setBase(table.id, null);
    }
    setTab("set");
    setSearch("");
    setActiveTable(table);
  };

  const createLine = (dish: Dish, set: SetMenu | null, groupId: string | null): TicketLine => ({
    id: newLineId(),
    groupId,
    dishId: dish._id,
    setId: set?._id ?? null,
    setName: set?.name ?? "",
    name: dish.name,
    quantity: 1,
    note: "",
    printedAt: null,
  });

  // Món lẻ: bấm lại thì tăng số phần; dòng đã có ghi chú hoặc đã xuất xuống bếp thì giữ riêng (thêm dòng mới để xuất bổ sung)
  const addDish = (dish: Dish) =>
    setLines((prev) => {
      const same = prev.find((l) => l.groupId === null && l.dishId === dish._id && !l.note.trim() && !isPrinted(l));
      if (same) return prev.map((l) => (l === same ? { ...l, quantity: l.quantity + 1 } : l));
      return [...prev, createLine(dish, null, null)];
    });

  // Mỗi lần bấm set là thêm một phiếu riêng
  const addSet = (set: SetMenu) => {
    const setDishes = set.dishIds.flatMap((id) => dishById.get(id) ?? []);
    if (!setDishes.length) {
      toast.error(`${set.name} chưa có món nào.`);
      return;
    }
    const groupId = newLineId();
    setLines((prev) => [...prev, ...setDishes.map((dish) => createLine(dish, set, groupId))]);
    setOpenGroupId(groupId);
  };

  const swapDish = (line: TicketLine, dish: Dish) => {
    const original = line.swappedFrom ?? { dishId: line.dishId, name: line.name };
    updateLine(line.id, {
      dishId: dish._id,
      name: dish.name,
      note: "",
      swappedFrom: dish._id === original.dishId ? undefined : original,
    });
  };

  const removeGroup = (groupId: string | null) => setLines((prev) => prev.filter((l) => l.groupId !== groupId));

  // Sửa món đã xuất (đổi món, ghi chú, số phần) thì món đó thành chưa xuất để bếp nhận lại
  const updateLine = (id: string, patch: Partial<TicketLine>) =>
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch, printedAt: null } : l)));

  const removeLine = (id: string) => setLines((prev) => prev.filter((l) => l.id !== id));

  /** Trả về false nếu không xuất / in được. */
  const print = async (batch: TicketBatch) => {
    try {
      if (printMode === "pdf") await downloadTicketPdf(batch);
      else printTicket(batch);
      return true;
    } catch (error) {
      console.error("Print error:", error);
      toast.error(printMode === "pdf" ? "Không tạo được file PDF, vui lòng thử lại." : "Không mở được cửa sổ in, vui lòng thử lại.");
      return false;
    }
  };

  // Lưu lịch sử chạy nền: mạng chậm hay lỗi cũng không được chặn việc in xuống bếp
  const saveHistory = async ({ tableName, items }: TicketBatch) => {
    try {
      await postData("/kitchen-tickets", { tableName, items });
      queryClient.invalidateQueries({ queryKey: ["kitchen-tickets"] });
    } catch {
      toast.error(`Không lưu được phiếu bàn ${tableName} vào lịch sử.`);
    }
  };

  // Mở thẳng bàn từ thông báo (?table=B5), đợi tải xong phiếu đã lưu để mở đúng bản mới nhất
  const [searchParams, setSearchParams] = useSearchParams();
  const tableParam = searchParams.get("table");
  useEffect(() => {
    if (!tableParam || !isSavedLoaded) return;
    const table = TABLES.find((t) => t.id === tableParam);
    if (table) openTable(table);
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableParam, isSavedLoaded]);

  const saveOrder = (id: string, name: string, orderLines: TicketLine[], extra?: { action: "print"; printedCount: number }) =>
    updateData<SavedOrder>(`/kitchen-tickets/saved/${encodeURIComponent(id)}`, { tableName: name, lines: orderLines, socketId, ...extra });

  const closeTable = async (id: string, name: string) => {
    await deleteData(`/kitchen-tickets/saved/${encodeURIComponent(id)}${socketId ? `?socketId=${encodeURIComponent(socketId)}` : ""}`);
    setBase(id, null);
    setDrafts((prev) => ({ ...prev, [id]: NO_LINES }));
    refreshSaved();
    toast.success(`Đã đóng bàn ${name}.`);
    setActiveTable((current) => (current?.id === id ? null : current));
  };

  const handleSave = async () => {
    if (!activeTable || isSaving) return;
    const { id, name } = activeTable;
    setIsSaving(true);
    try {
      if (lines.length) {
        setBase(id, await saveOrder(id, name, lines));
        refreshSaved();
        toast.success(`Đã lưu phiếu bàn ${name}.`);
        setActiveTable((current) => (current?.id === id ? null : current));
      } else {
        await closeTable(id, name);
      }
    } catch {
      toast.error(`Không lưu được phiếu bàn ${name}, vui lòng thử lại.`);
    }
    setIsSaving(false);
  };

  const handleClose = async () => {
    if (!activeTable || isSaving) return;
    const { id, name } = activeTable;
    const unprinted = countTickets(lines, notPrinted);
    if (!window.confirm(`Đóng bàn ${name}? Phiếu của bàn sẽ được xoá khỏi sơ đồ${unprinted ? ` (còn ${unprinted} phiếu chưa xuất)` : ""}.`)) return;
    setIsSaving(true);
    try {
      await closeTable(id, name);
    } catch {
      toast.error(`Không đóng được bàn ${name}, vui lòng thử lại.`);
    }
    setIsSaving(false);
  };

  /** "new": chỉ các món chưa xuất lần nào; "all": xuất lại nguyên phiếu của bàn. */
  const handleExport = async (scope: "new" | "all") => {
    if (!activeTable || isSending) return;
    const { id, name } = activeTable;
    const items = toTicketItems(lines, scope === "new" ? notPrinted : undefined);
    if (!items.length) return;
    const batch: TicketBatch = { tableName: name, items, sentAt: new Date() };
    setIsSending(true);
    // In trước, in được mới ghi nhận đã xuất: lỗi thì món vẫn là chưa xuất để bấm lại
    if (await print(batch)) {
      saveHistory(batch);
      const printedAt = batch.sentAt.toISOString();
      // Món xuất lại vẫn giữ giờ xuất lần đầu
      const printedLines = lines.map((l) => (isPrinted(l) ? l : { ...l, printedAt }));
      setDrafts((prev) => ({ ...prev, [id]: printedLines }));
      try {
        setBase(id, await saveOrder(id, name, printedLines, { action: "print", printedCount: splitTickets(items).length }));
        refreshSaved();
        setActiveTable((current) => (current?.id === id ? null : current));
      } catch {
        toast.error(`Đã xuất phiếu nhưng chưa lưu được trạng thái bàn ${name}, vui lòng bấm Lưu phiếu.`);
      }
    }
    setIsSending(false);
  };

  const newTicketCount = countTickets(lines, notPrinted);
  const hasPrinted = lines.some(isPrinted);

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {activeTable && (
            <Button variant="outline" onClick={() => setActiveTable(null)}>
              <ArrowLeft className="size-4" /> Sơ đồ bàn
            </Button>
          )}
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {activeTable ? `Bàn ${activeTable.name}` : "Phiếu Bếp"}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {!activeTable
                ? "Chọn bàn để gọi món."
                : savedOrder
                  ? `Đang phục vụ · ${savedOrder.savedBy?.name ? `${savedOrder.savedBy.name} cập nhật` : "Cập nhật"} lúc ${timeOf(savedOrder.updatedAt)}. Gọi thêm món rồi xuất phần mới, hoặc xuất lại cả phiếu.`
                  : "Bấm vào set hoặc món lẻ rồi lưu phiếu, hoặc xuất phiếu xuống bếp."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setIsHistoryOpen(true)}>
            <History className="size-4" /> Lịch sử phiếu
          </Button>
          <Button variant="outline" onClick={() => setIsManagingSets(true)}>
            <Layers className="size-4" /> Set menu
          </Button>
          <Button variant="outline" onClick={() => setIsManaging(true)}>
            <ListPlus className="size-4" /> Danh sách món
          </Button>
        </div>
      </div>

      {activeTable ? (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* CHỌN MÓN */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-4 inline-flex rounded-lg bg-slate-100 p-1">
              {(["set", "single"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={tab === value}
                  onClick={() => setTab(value)}
                  className={`cursor-pointer rounded-md px-5 py-1.5 text-sm font-semibold transition ${
                    tab === value ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {value === "set" ? "Set menu" : "Món lẻ"}
                </button>
              ))}
            </div>

            {isLoading || isSetsLoading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="size-6 animate-spin text-slate-400" />
              </div>
            ) : isError || isSetsError ? (
              <div className="py-16 text-center text-sm text-slate-500">
                <p className="mb-3">Không tải được dữ liệu.</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    refetch();
                    refetchSets();
                  }}
                >
                  Thử lại
                </Button>
              </div>
            ) : tab === "set" ? (
              sets.length === 0 ? (
                <div className="py-16 text-center text-sm text-slate-500">
                  <p className="mb-3">Chưa có set nào.</p>
                  <Button onClick={() => setIsManagingSets(true)}>
                    <Plus className="size-4" /> Thêm set
                  </Button>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {sets.map((set) => (
                    <button
                      key={set._id}
                      type="button"
                      onClick={() => addSet(set)}
                      className={`flex cursor-pointer flex-col rounded-xl border p-4 text-left transition active:scale-[0.99] ${
                        setCountById.get(set._id)
                          ? "border-blue-300 bg-blue-50"
                          : "border-slate-200 hover:border-blue-200 hover:bg-slate-50"
                      }`}
                    >
                      <span className="flex w-full items-baseline justify-between gap-2">
                        <span className="min-w-0 break-words font-bold text-slate-900">
                                {set.name}
                                {setCountById.has(set._id) && (
                                  <span className="ml-2 rounded-full bg-blue-600 px-2 py-0.5 text-xs text-white">{setCountById.get(set._id)}</span>
                                )}
                              </span>
                        <span className="shrink-0 text-sm font-semibold text-blue-700">{formatPrice(set.price)}</span>
                      </span>
                      <span className="mt-2 text-sm leading-relaxed text-slate-600">
                        {set.dishIds.flatMap((id) => dishById.get(id)?.name ?? []).join(" · ") || "Set chưa có món"}
                      </span>
                    </button>
                  ))}
                </div>
              )
            ) : (
              <>
                <div className="relative mb-4">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm món..."
                    aria-label="Tìm món"
                    className="pl-9"
                  />
                </div>

                {visibleDishes.length === 0 ? (
                  <div className="py-16 text-center text-sm text-slate-500">
                    {dishes.length ? (
                      "Không tìm thấy món phù hợp."
                    ) : (
                      <>
                        <p className="mb-3">Chưa có món nào trong danh sách.</p>
                        <Button onClick={() => setIsManaging(true)}>
                          <Plus className="size-4" /> Thêm món
                        </Button>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                    {visibleDishes.map((dish) => {
                      const quantity = quantityByDish.get(dish._id);
                      return (
                        <button
                          key={dish._id}
                          type="button"
                          onClick={() => addDish(dish)}
                          className={`flex min-h-16 cursor-pointer items-center justify-between gap-2 rounded-xl border p-3 text-left text-sm font-medium transition active:scale-[0.98] ${
                            quantity
                              ? "border-blue-300 bg-blue-50 text-blue-800"
                              : "border-slate-200 text-slate-700 hover:border-blue-200 hover:bg-slate-50"
                          }`}
                        >
                          <span className="min-w-0 break-words">{dish.name}</span>
                          {quantity && (
                            <span className="shrink-0 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">{quantity}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </section>

          {/* PHIẾU */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-4">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <h2 className="font-semibold text-slate-900">
                Phiếu đang chọn{groups.length > 0 && <span className="text-slate-500"> · {groups.length} phiếu</span>}
              </h2>
              {savedOrder ? (
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={isSaving}
                  className="flex cursor-pointer items-center gap-1 text-sm font-medium text-slate-500 hover:text-red-600 disabled:opacity-50"
                >
                  <DoorOpen className="size-4" /> Đóng bàn
                </button>
              ) : (
                lines.length > 0 && (
                  <button type="button" onClick={() => setLines(() => NO_LINES)} className="cursor-pointer text-sm text-slate-500 hover:text-red-600">
                    Xoá hết
                  </button>
                )
              )}
            </div>

            {lines.length === 0 ? (
              <div className="px-4 py-12 text-center text-sm text-slate-500">
                <ChefHat className="mx-auto mb-2 size-8 text-slate-300" />
                Bấm vào món để thêm vào phiếu
              </div>
            ) : (
              <div className="max-h-[55vh] overflow-y-auto">
                {groups.map((group) =>
                  group.groupId ? (
                    <SetTicketCard
                      key={group.groupId}
                      title={setTitle(group.setName, group.setNo, group.setQuantity)}
                      lines={group.lines}
                      status={<PrintStatus lines={group.lines} />}
                      isOpen={openGroupId === group.groupId}
                      onToggle={() => setOpenGroupId(openGroupId === group.groupId ? null : group.groupId)}
                      sets={sets}
                      dishById={dishById}
                      onSwap={swapDish}
                      onNote={(line, note) => updateLine(line.id, { note })}
                      onRemoveLine={(line) => removeLine(line.id)}
                      onRemove={() => removeGroup(group.groupId)}
                    />
                  ) : (
                    <div key="single">
                      <div className="flex items-center gap-1 bg-slate-50 py-1 pl-4 pr-3">
                        <span className="flex-1 text-sm font-bold text-slate-900">Món lẻ</span>
                        <PrintStatus lines={group.lines} />
                        <Button size="icon" variant="ghost" className="size-8" onClick={() => removeGroup(null)} aria-label="Bỏ món lẻ">
                          <Trash2 className="size-4 text-red-500" />
                        </Button>
                      </div>
                      <ul className="divide-y divide-slate-100">
                        {group.lines.map((line) => (
                          <li key={line.id} className="space-y-2 px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="min-w-0 flex-1 break-words text-sm font-medium text-slate-900">
                                {line.name}
                                {line.printedAt ? (
                                  <span className="ml-1.5 text-xs font-normal text-emerald-700">· đã xuất {timeOf(line.printedAt)}</span>
                                ) : (
                                  hasPrinted && <span className="ml-1.5 text-xs font-normal text-red-600">· mới</span>
                                )}
                              </span>
                              <Button
                                size="icon"
                                variant="outline"
                                className="size-8"
                                disabled={line.quantity <= 1}
                                onClick={() => updateLine(line.id, { quantity: line.quantity - 1 })}
                                aria-label={`Giảm số phần ${line.name}`}
                              >
                                <Minus className="size-3.5" />
                              </Button>
                              <span className="w-6 text-center text-sm font-bold tabular-nums">{line.quantity}</span>
                              <Button
                                size="icon"
                                variant="outline"
                                className="size-8"
                                onClick={() => updateLine(line.id, { quantity: line.quantity + 1 })}
                                aria-label={`Tăng số phần ${line.name}`}
                              >
                                <Plus className="size-3.5" />
                              </Button>
                              <Button size="icon" variant="ghost" className="size-8" onClick={() => removeLine(line.id)} aria-label={`Bỏ ${line.name}`}>
                                <Trash2 className="size-4 text-slate-400" />
                              </Button>
                            </div>
                            <Input
                              value={line.note}
                              maxLength={200}
                              onChange={(e) => updateLine(line.id, { note: e.target.value })}
                              placeholder="Ghi chú"
                              aria-label={`Ghi chú cho ${line.name}`}
                              className="h-8 text-sm"
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ),
                )}
              </div>
            )}

            <div className="space-y-2 border-t border-slate-100 p-4">
              <Button
                variant="outline"
                onClick={handleSave}
                disabled={isSaving || (!lines.length && !savedOrder) || (savedOrder !== undefined && sameLines(lines, savedOrder.lines))}
                className="h-10 w-full border-[#84622a] text-[#6f5222] hover:bg-[#84622a]/10"
              >
                {isSaving ? <Loader2 className="size-4 animate-spin" /> : lines.length ? <Save className="size-4" /> : <Trash2 className="size-4" />}
                {lines.length ? (savedOrder ? "Lưu thay đổi" : "Lưu phiếu") : "Đóng bàn"}
              </Button>
              <Button
                onClick={() => handleExport("new")}
                disabled={!newTicketCount || isSending}
                className="h-11 w-full bg-blue-600 text-base hover:bg-blue-700"
              >
                {isSending ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : printMode === "pdf" ? (
                  <FileDown className="size-5" />
                ) : (
                  <Printer className="size-5" />
                )}
                {!lines.length || newTicketCount
                  ? [printMode === "pdf" ? "Xuất PDF" : "In", hasPrinted && "món mới", newTicketCount > 1 ? `${newTicketCount} phiếu` : "phiếu"].filter(Boolean).join(" ")
                  : "Đã xuất hết"}
              </Button>
              {hasPrinted && (
                <Button variant="outline" onClick={() => handleExport("all")} disabled={isSending} className="h-10 w-full">
                  <RotateCcw className="size-4" /> {printMode === "pdf" ? "Xuất" : "In"} lại nguyên phiếu ({groups.length} phiếu)
                </Button>
              )}
              <div className="flex items-center justify-center gap-3 text-xs text-slate-600" role="radiogroup" aria-label="Cách in">
                {(
                  [
                    ["pdf", "Xuất PDF"],
                    ["direct", "In trực tiếp"],
                  ] as const
                ).map(([mode, label]) => (
                  <label key={mode} className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name="print-mode"
                      className="accent-blue-600"
                      checked={printMode === mode}
                      onChange={() => changePrintMode(mode)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          </section>
        </div>
      ) : (
        <TableMap pendingByTable={pendingByTable} savedByTable={savedByTable} onSelect={openTable} />
      )}

      {isHistoryOpen && (
        <TicketHistoryDialog
          onClose={() => setIsHistoryOpen(false)}
          onPrint={(ticket, items) => print({ tableName: ticket.tableName, items, sentAt: new Date(ticket.createdAt) })}
        />
      )}
      <DishManagerDialog open={isManaging} onOpenChange={setIsManaging} dishes={dishes} onChanged={refetch} />
      <SetManagerDialog
        open={isManagingSets}
        onOpenChange={setIsManagingSets}
        sets={sets}
        dishes={dishes}
        onChanged={refetchSets}
      />
    </div>
  );
}
