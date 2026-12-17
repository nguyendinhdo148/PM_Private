import { Check, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Props {
  /** null = đang đóng */
  tableName: string | null;
  onPrintAgain: () => void;
  onAnswer: (printed: boolean) => void;
}

/** Trình duyệt không cho biết phiếu đã in hay bị huỷ nên phải hỏi lại. */
export const PrintConfirmDialog = ({ tableName, onPrintAgain, onAnswer }: Props) => (
  <Dialog open={tableName !== null} onOpenChange={(open) => !open && onAnswer(false)}>
    <DialogContent className="sm:max-w-sm" onInteractOutside={(e) => e.preventDefault()}>
      <DialogHeader>
        <DialogTitle>Phiếu bàn {tableName} đã in ra hết chưa?</DialogTitle>
        <DialogDescription>Nếu chưa in, phiếu nằm trong Lịch sử với trạng thái “Chưa gửi”.</DialogDescription>
      </DialogHeader>
      <Button autoFocus onClick={() => onAnswer(true)} className="h-11 bg-blue-600 text-base hover:bg-blue-700">
        <Check className="size-5" /> Đã in
      </Button>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={onPrintAgain}>
          <Printer className="size-4" /> In lại
        </Button>
        <Button variant="outline" onClick={() => onAnswer(false)}>Chưa in</Button>
      </div>
    </DialogContent>
  </Dialog>
);
