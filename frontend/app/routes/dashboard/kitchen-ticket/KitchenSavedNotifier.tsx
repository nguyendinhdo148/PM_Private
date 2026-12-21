import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { usePresence } from "@/provider/presence-context";

interface SavedEvent {
  tableId: string;
  tableName: string;
  byName?: string;
  isUpdate: boolean;
  action?: "save" | "print";
  printedCount?: number;
  socketId?: string;
}

/** Báo realtime cho mọi máy đang online khi có bàn được lưu / xuất / đóng, ở bất kỳ trang nào. */
export const KitchenSavedNotifier = () => {
  const { socket } = usePresence();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (!socket) return;
    // Sơ đồ bàn tự cập nhật theo, không cần F5
    const refresh = () => queryClient.invalidateQueries({ queryKey: ["saved-orders"] });
    const onSaved = (data: SavedEvent) => {
      refresh();
      // Tab vừa bấm lưu đã tự báo rồi; máy khác (kể cả dùng chung tài khoản) mới cần thông báo
      if (data.socketId && data.socketId === socket.id) return;
      const by = data.byName || "Có người";
      const open = { label: "Mở bàn", onClick: () => navigate(`/kitchen-ticket?table=${encodeURIComponent(data.tableId)}`) };
      if (data.action === "print") {
        toast(`Bàn ${data.tableName} đã xuất phiếu`, {
          id: `kitchen-saved-${data.tableId}`,
          description: `${by} vừa xuất ${data.printedCount ? `${data.printedCount} ` : ""}phiếu xuống bếp.`,
          duration: 6000,
          action: open,
        });
        return;
      }
      toast(`${data.isUpdate ? "Cập nhật phiếu" : "Đã đặt"} bàn ${data.tableName}`, {
        id: `kitchen-saved-${data.tableId}`,
        description: `${by} vừa ${data.isUpdate ? "thêm / sửa món" : "lưu phiếu"}, chờ xuất.`,
        duration: 10000,
        action: open,
      });
    };
    socket.on("kitchen:saved", onSaved);
    socket.on("kitchen:cleared", refresh);
    // Mất kết nối rồi nối lại thì tải lại để không sót thay đổi lúc mất mạng
    socket.on("connect", refresh);
    return () => {
      socket.off("kitchen:saved", onSaved);
      socket.off("kitchen:cleared", refresh);
      socket.off("connect", refresh);
    };
  }, [socket, queryClient, navigate]);

  return null;
};
