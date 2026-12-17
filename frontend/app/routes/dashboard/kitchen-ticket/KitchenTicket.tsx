import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChefHat, FileDown, History, Layers, ListPlus, Loader2, Minus, Plus, Printer, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchData, patchData, postData } from "@/lib/fetch-util";
import { DishManagerDialog, type Dish } from "./DishManagerDialog";
import { PrintConfirmDialog } from "./PrintConfirmDialog";
import { downloadTicketPdf, groupLines, printTicket, setTitle, toTicketItems, type TicketItem, type TicketLine } from "./print-ticket";
import { filterByName } from "./search";
import { formatPrice, SetManagerDialog, type SetMenu } from "./SetManagerDialog";
import { SetTicketCard } from "./SetTicketCard";
import { TableMap, type DiningTable } from "./TableMap";
import { TicketHistoryDialog } from "./TicketHistoryDialog";
import { todayKey, useKitchenTickets, type KitchenTicketRecord } from "./use-kitchen-tickets";

const newLineId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Phiếu vừa mở cửa sổ in, đang chờ xác nhận đã in hay chưa. */
interface PrintJob {
  tableName: string;
  items: TicketItem[];
  /** Id trong lịch sử; null nếu không lưu được */
  savedId: Promise<string | null>;
  /** Có khi gửi phiếu mới, để xoá phần chọn dở của bàn */
  draftTableId?: string;
}

type PrintMode = "pdf" | "direct";
const PRINT_MODE_KEY = "kitchen-print-mode";

const NO_LINES: TicketLine[] = [];

export default function KitchenTicket() {
  const [search, setSearch] = useState("");
  const [activeTable, setActiveTable] = useState<DiningTable | null>(null);
  // Món đang chọn dở của từng bàn (chưa gửi)
  const [drafts, setDrafts] = useState<Record<string, TicketLine[]>>({});
  // Phiếu set đang mở để xem / đổi món; các phiếu khác thu gọn
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);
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
  const refreshHistory = () => queryClient.invalidateQueries({ queryKey: ["kitchen-tickets"] });
  const { data: todayTickets = [] } = useKitchenTickets(todayKey());
  const unsentCount = todayTickets.filter((t) => t.status === "unsent").length;

  const tableId = activeTable?.id ?? "";
  const lines = drafts[tableId] ?? NO_LINES;
  const setLines = (update: (lines: TicketLine[]) => TicketLine[]) =>
    setDrafts((prev) => ({ ...prev, [tableId]: update(prev[tableId] ?? NO_LINES) }));

  const pendingByTable = useMemo(
    () =>
      new Map(
        Object.entries(drafts)
          .map(([id, draft]) => [id, groupLines(draft).length] as const)
          .filter(([, count]) => count > 0),
      ),
    [drafts],
  );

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
  });

  // Món lẻ: bấm lại thì tăng số phần; dòng đã có ghi chú thì giữ riêng
  const addDish = (dish: Dish) =>
    setLines((prev) => {
      const same = prev.find((l) => l.groupId === null && l.dishId === dish._id && !l.note.trim());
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

  const updateLine = (id: string, patch: Partial<TicketLine>) =>
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const removeLine = (id: string) => setLines((prev) => prev.filter((l) => l.id !== id));

  const print = async (tableName: string, items: TicketItem[]) => {
    try {
      if (printMode === "pdf") {
        await downloadTicketPdf(tableName, items);
        toast.success("Đã tải PDF. Mở file rồi bấm Ctrl + P một lần để in hết.");
      } else {
        printTicket(tableName, items);
      }
    } catch (error) {
      console.error("Print error:", error);
      toast.error(printMode === "pdf" ? "Không tạo được file PDF, vui lòng thử lại." : "Không mở được cửa sổ in, vui lòng thử lại.");
    }
  };

  const markSent = async (id: string) => {
    try {
      await patchData(`/kitchen-tickets/${id}/sent`, {});
    } catch {
      toast.error("Chưa cập nhật được trạng thái phiếu. Mở Lịch sử để đánh dấu lại.");
    }
    refreshHistory();
  };

  // Lưu "Chưa gửi" trước, rồi in, rồi hỏi lại để chuyển thành "Đã gửi".
  // Mạng chậm hay lỗi cũng không được chặn việc in xuống bếp.
  const handleSend = () => {
    if (!activeTable || !lines.length || printJob) return;
    const { id: draftTableId, name: tableName } = activeTable;
    const items = toTicketItems(lines);
    const savedId = postData<KitchenTicketRecord>("/kitchen-tickets", { tableName, items }).then(
      (ticket) => ticket._id,
      () => null,
    );
    setPrintJob({ tableName, items, savedId, draftTableId });
    // Cửa sổ in làm trang đứng lại → chờ một nhịp cho yêu cầu lưu kịp đi
    setTimeout(() => print(tableName, items), 150);
  };

  const handleHistoryPrint = (ticket: KitchenTicketRecord) => {
    if (ticket.status === "unsent") {
      setPrintJob({ tableName: ticket.tableName, items: ticket.items, savedId: Promise.resolve(ticket._id) });
    }
    print(ticket.tableName, ticket.items);
  };

  const handlePrintAnswer = async (printed: boolean) => {
    if (!printJob) return;
    const { savedId, draftTableId } = printJob;
    setPrintJob(null);
    // In xong thì dọn bàn ngay, không chờ mạng
    const clearDraft = () => {
      if (!draftTableId) return;
      setDrafts((prev) => ({ ...prev, [draftTableId]: NO_LINES }));
      setActiveTable((current) => (current?.id === draftTableId ? null : current));
    };
    if (printed) clearDraft();

    const id = await savedId;
    if (id && printed) await markSent(id);
    else if (id) {
      clearDraft();
      refreshHistory();
    } else {
      toast.error(
        printed ? "Phiếu đã in nhưng không lưu được vào lịch sử." : "Không lưu được phiếu, món vẫn còn ở bàn để gửi lại.",
      );
    }
  };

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
              {activeTable ? "Bấm vào set hoặc món lẻ rồi gửi phiếu in xuống bếp." : "Chọn bàn để gọi món."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setIsHistoryOpen(true)}>
            <History className="size-4" /> Lịch sử phiếu
            {unsentCount > 0 && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">{unsentCount} chưa gửi</span>
            )}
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
              {lines.length > 0 && (
                <button type="button" onClick={() => setLines(() => NO_LINES)} className="cursor-pointer text-sm text-slate-500 hover:text-red-600">
                  Xoá hết
                </button>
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
                        <Button size="icon" variant="ghost" className="size-8" onClick={() => removeGroup(null)} aria-label="Bỏ món lẻ">
                          <Trash2 className="size-4 text-red-500" />
                        </Button>
                      </div>
                      <ul className="divide-y divide-slate-100">
                        {group.lines.map((line) => (
                          <li key={line.id} className="space-y-2 px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="min-w-0 flex-1 break-words text-sm font-medium text-slate-900">{line.name}</span>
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
              <Button onClick={handleSend} disabled={!lines.length || printJob !== null} className="h-11 w-full bg-blue-600 text-base hover:bg-blue-700">
                {printMode === "pdf" ? <FileDown className="size-5" /> : <Printer className="size-5" />}
                {printMode === "pdf" ? "Xuất PDF" : "Gửi"} {groups.length > 1 ? `${groups.length} phiếu` : "phiếu"}
              </Button>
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
        <TableMap pendingByTable={pendingByTable} onSelect={openTable} />
      )}

      {isHistoryOpen && (
        <TicketHistoryDialog
          onClose={() => setIsHistoryOpen(false)}
          onPrint={handleHistoryPrint}
          onPrintOne={print}
          onMarkSent={(ticket) => markSent(ticket._id)}
        />
      )}
      <PrintConfirmDialog
        tableName={printJob?.tableName ?? null}
        onPrintAgain={() => printJob && print(printJob.tableName, printJob.items)}
        onAnswer={handlePrintAnswer}
      />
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
