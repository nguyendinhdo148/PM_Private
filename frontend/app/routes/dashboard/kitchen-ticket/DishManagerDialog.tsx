import { useState } from "react";
import { Check, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { deleteData, postData, updateData } from "@/lib/fetch-util";

export interface Dish {
  _id: string;
  name: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dishes: Dish[];
  onChanged: () => Promise<unknown>;
}

export const DishManagerDialog = ({ open, onOpenChange, dishes, onChanged }: Props) => {
  const [newNames, setNewNames] = useState("");
  const [editing, setEditing] = useState<Dish | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      await onChanged();
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Có lỗi xảy ra, vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = () =>
    run(async () => {
      const names = newNames.split("\n").map((n) => n.trim()).filter(Boolean);
      const res = await postData<{ added: number; skipped: number }>("/dishes", { names });
      setNewNames("");
      toast.success(`Đã thêm ${res.added} món${res.skipped ? `, bỏ qua ${res.skipped} món đã có` : ""}`);
    });

  const handleRename = () =>
    run(async () => {
      if (!editing) return;
      await updateData(`/dishes/${editing._id}`, { name: editing.name });
      setEditing(null);
    });

  const handleDelete = (dish: Dish) => {
    if (!window.confirm(`Xoá món "${dish.name}" khỏi danh sách?`)) return;
    run(async () => {
      await deleteData(`/dishes/${dish._id}`);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col">
        <DialogHeader>
          <DialogTitle>Danh sách món</DialogTitle>
          <DialogDescription>Mỗi dòng là một món, có thể dán nhiều món cùng lúc.</DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Textarea
            value={newNames}
            onChange={(e) => setNewNames(e.target.value)}
            placeholder={"Tên món 1\nTên món 2"}
            aria-label="Tên các món cần thêm"
            className="max-h-40 min-h-24"
          />
          <Button onClick={handleAdd} disabled={busy || !newNames.trim()} className="w-full">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Thêm món
          </Button>
        </div>

        <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {dishes.length === 0 && <li className="p-6 text-center text-sm text-slate-500">Chưa có món nào</li>}
          {dishes.map((dish) =>
            editing?._id === dish._id ? (
              <li key={dish._id}>
                <form
                  className="flex items-center gap-1 p-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleRename();
                  }}
                >
                  <Input
                    autoFocus
                    maxLength={150}
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    aria-label="Tên món"
                  />
                  <Button type="submit" size="icon" variant="ghost" disabled={busy || !editing.name.trim()} aria-label="Lưu">
                    <Check className="size-4 text-emerald-600" />
                  </Button>
                  <Button type="button" size="icon" variant="ghost" onClick={() => setEditing(null)} aria-label="Huỷ">
                    <X className="size-4" />
                  </Button>
                </form>
              </li>
            ) : (
              <li key={dish._id} className="flex items-center gap-1 py-1 pl-3 pr-2">
                <span className="min-w-0 flex-1 break-words text-sm text-slate-800">{dish.name}</span>
                <Button size="icon" variant="ghost" onClick={() => setEditing(dish)} aria-label={`Sửa ${dish.name}`}>
                  <Pencil className="size-4 text-slate-500" />
                </Button>
                <Button size="icon" variant="ghost" disabled={busy} onClick={() => handleDelete(dish)} aria-label={`Xoá ${dish.name}`}>
                  <Trash2 className="size-4 text-red-500" />
                </Button>
              </li>
            ),
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
};
