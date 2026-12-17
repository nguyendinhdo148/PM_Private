import { useState } from "react";
import { ArrowLeftRight, Undo2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Dish } from "./DishManagerDialog";
import type { TicketLine } from "./print-ticket";
import { formatPrice, type SetMenu } from "./SetManagerDialog";

interface Props {
  line: TicketLine;
  sets: SetMenu[];
  dishById: Map<string, Dish>;
  onSwap: (dish: Dish) => void;
}

/** Đổi món trong set sang món của set khác CÙNG GIÁ. */
export const SwapDishPopover = ({ line, sets, dishById, onSwap }: Props) => {
  const [open, setOpen] = useState(false);
  const currentSet = sets.find((s) => s._id === line.setId);
  if (!currentSet) return null;

  const options = sets
    .filter((s) => s._id !== currentSet._id && s.price === currentSet.price)
    .map((set) => ({
      set,
      dishes: set.dishIds.flatMap((id) => dishById.get(id) ?? []).filter((d) => d._id !== line.dishId),
    }))
    .filter((o) => o.dishes.length > 0);

  const choose = (dish: Dish) => {
    onSwap(dish);
    setOpen(false);
  };
  const original = line.swappedFrom;
  const itemClass = "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-blue-50 hover:text-blue-700";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Đổi món ${line.name}`}
          className="flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold text-blue-700 ring-1 ring-blue-200 hover:bg-blue-50"
        >
          <ArrowLeftRight className="size-3.5" /> Đổi món
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-80 w-72 overflow-y-auto p-2">
        <p className="px-2 pb-2 text-xs text-slate-500">
          Món từ các set cùng giá {formatPrice(currentSet.price)}
        </p>
        {original && (
          <button type="button" onClick={() => choose({ _id: original.dishId, name: original.name })} className={itemClass}>
            <Undo2 className="size-4 shrink-0" /> Trả lại {original.name}
          </button>
        )}
        {options.length === 0 && (
          <p className="px-2 py-4 text-center text-sm text-slate-500">Không có set nào khác cùng giá để đổi.</p>
        )}
        {options.map(({ set, dishes }) => (
          <div key={set._id} className="mt-1">
            <p className="px-2 py-1 text-xs font-bold text-slate-700">{set.name}</p>
            {dishes.map((dish) => (
              <button key={dish._id} type="button" onClick={() => choose(dish)} className={itemClass}>
                {dish.name}
              </button>
            ))}
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
};
