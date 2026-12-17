import { useState } from "react";
import { ArrowLeft, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { deleteData, postData, updateData } from "@/lib/fetch-util";
import type { Dish } from "./DishManagerDialog";
import { filterByName } from "./search";

export interface SetMenu {
  _id: string;
  name: string;
  price: number;
  dishIds: string[];
}

export const formatPrice = (price: number) => `${price.toLocaleString("vi-VN")}đ`;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sets: SetMenu[];
  dishes: Dish[];
  onChanged: () => Promise<unknown>;
}

type Draft = { _id?: string; name: string; price: number; dishIds: string[] };

export const SetManagerDialog = ({ open, onOpenChange, sets, dishes, onChanged }: Props) => {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      await onChanged();
      setDraft(null);
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Có lỗi xảy ra, vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  };

  const openDraft = (value: Draft) => {
    setSearch("");
    setDraft(value);
  };

  const handleSave = () => {
    if (!draft) return;
    const body = { name: draft.name.trim(), price: draft.price, dishIds: draft.dishIds };
    run(() => (draft._id ? updateData(`/set-menus/${draft._id}`, body) : postData("/set-menus", body)));
  };

  const handleDelete = (set: SetMenu) => {
    if (!window.confirm(`Xoá "${set.name}"?`)) return;
    run(() => deleteData(`/set-menus/${set._id}`));
  };

  const toggleDish = (id: string) =>
    setDraft((d) =>
      d && { ...d, dishIds: d.dishIds.includes(id) ? d.dishIds.filter((x) => x !== id) : [...d.dishIds, id] },
    );

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) setDraft(null);
        onOpenChange(value);
      }}
    >
      <DialogContent className="flex max-h-[85vh] flex-col">
        <DialogHeader>
          <DialogTitle>{draft ? (draft._id ? "Sửa set menu" : "Thêm set menu") : "Set menu"}</DialogTitle>
          <DialogDescription>
            {draft
              ? "Tích các món cố định của set. Các set cùng giá thì đổi món qua lại được."
              : "Mỗi set có giá và các món cố định."}
          </DialogDescription>
        </DialogHeader>

        {draft ? (
          <form
            className="flex min-h-0 flex-1 flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              handleSave();
            }}
          >
            <Input
              autoFocus
              maxLength={100}
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Tên set, ví dụ: Set Lunch I"
              aria-label="Tên set"
            />
            <div className="relative">
              <Input
                inputMode="numeric"
                value={draft.price ? draft.price.toLocaleString("vi-VN") : ""}
                onChange={(e) => setDraft({ ...draft, price: Number(e.target.value.replace(/\D/g, "").slice(0, 10)) })}
                placeholder="Giá set"
                aria-label="Giá set"
                className="pr-8"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">đ</span>
            </div>
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm món..." aria-label="Tìm món cho set" />
            <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-200 p-1">
              {dishes.length === 0 && <p className="p-6 text-center text-sm text-slate-500">Chưa có món nào trong danh sách món</p>}
              {filterByName(dishes, search).map((dish) => (
                <label key={dish._id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-slate-50">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-blue-600"
                    checked={draft.dishIds.includes(dish._id)}
                    onChange={() => toggleDish(dish._id)}
                  />
                  <span className="min-w-0 break-words">{dish.name}</span>
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setDraft(null)}>
                <ArrowLeft className="size-4" /> Quay lại
              </Button>
              <Button type="submit" className="flex-1" disabled={busy || !draft.name.trim() || !draft.price || !draft.dishIds.length}>
                {busy && <Loader2 className="size-4 animate-spin" />} Lưu set ({draft.dishIds.length} món)
              </Button>
            </div>
          </form>
        ) : (
          <>
            <Button onClick={() => openDraft({ name: "", price: 0, dishIds: [] })}>
              <Plus className="size-4" /> Thêm set
            </Button>
            <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              {sets.length === 0 && <li className="p-6 text-center text-sm text-slate-500">Chưa có set nào</li>}
              {sets.map((set) => (
                <li key={set._id} className="flex items-center gap-1 py-1 pl-3 pr-2">
                  <span className="min-w-0 flex-1 break-words text-sm text-slate-800">
                    {set.name} <span className="text-slate-500">· {formatPrice(set.price)} · {set.dishIds.length} món</span>
                  </span>
                  <Button size="icon" variant="ghost" onClick={() => openDraft(set)} aria-label={`Sửa ${set.name}`}>
                    <Pencil className="size-4 text-slate-500" />
                  </Button>
                  <Button size="icon" variant="ghost" disabled={busy} onClick={() => handleDelete(set)} aria-label={`Xoá ${set.name}`}>
                    <Trash2 className="size-4 text-red-500" />
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
