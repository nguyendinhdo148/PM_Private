/**
 * Chụp 1 vùng bảng thành PNG và tải về (html2canvas-pro).
 * Trong vùng chụp: [data-capture-root] là gốc, [data-capture-scroll] là khung cuộn (bung hết khi chụp),
 * [data-no-capture] bị ẩn, [data-only-capture] chỉ hiện trên ảnh (vd. tiêu đề).
 */
export async function captureTable(el: HTMLElement, filename: string) {
  const { default: html2canvas } = await import("html2canvas-pro");
  const table = el.querySelector("table");
  const width = (table?.scrollWidth ?? el.scrollWidth) + 32;
  const canvas = await html2canvas(el, {
    backgroundColor: "#ffffff",
    scale: 2,
    width,
    windowWidth: Math.max(window.innerWidth, width),
    onclone: (doc) => {
      const root = doc.querySelector<HTMLElement>("[data-capture-root]");
      if (root) {
        root.style.width = `${width}px`;
        root.style.overflow = "visible";
      }
      doc.querySelectorAll<HTMLElement>("[data-capture-scroll]").forEach((n) => {
        n.style.overflow = "visible";
        n.style.maxHeight = "none";
      });
      doc.querySelectorAll<HTMLElement>("[data-no-capture]").forEach((n) => (n.style.display = "none"));
      doc.querySelectorAll<HTMLElement>("[data-only-capture]").forEach((n) => (n.style.display = "block"));
      doc.querySelectorAll<HTMLElement>(".sticky").forEach((n) => (n.style.position = "static"));
    },
  });
  const a = document.createElement("a");
  a.download = filename;
  a.href = canvas.toDataURL("image/png");
  a.click();
}
