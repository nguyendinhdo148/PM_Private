import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { usePresence } from "@/provider/presence-context";

/** Báo cho mọi người đang online khi có bàn vừa được lưu phiếu, ở bất kỳ trang nào. */
export const KitchenSavedNotifier = () => {
  const { socket } = usePresence();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (!socket) return;
    const refresh = () => queryClient.invalidateQueries({ queryKey: ["saved-orders"] });
    const onSaved = (data: { tableId: string; tableName: string; byName?: string; isUpdate: boolean }) => {
      refresh();
      toast(`${data.isUpdate ? "Cập nhật phiếu" : "Đã đặt"} bàn ${data.tableName}`, {
        id: `kitchen-saved-${data.tableId}`,
        description: `${data.byName || "Có người"} vừa ${data.isUpdate ? "thêm / sửa món" : "lưu phiếu"}, chờ xuất PDF.`,
        duration: 10000,
        action: { label: "Mở bàn", onClick: () => navigate(`/kitchen-ticket?table=${encodeURIComponent(data.tableId)}`) },
      });
    };
    socket.on("kitchen:saved", onSaved);
    socket.on("kitchen:cleared", refresh);
    return () => {
      socket.off("kitchen:saved", onSaved);
      socket.off("kitchen:cleared", refresh);
    };
  }, [socket, queryClient, navigate]);

  return null;
};
