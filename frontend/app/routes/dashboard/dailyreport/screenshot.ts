import { captureElement } from "@/lib/capture-element";

// Logic chụp ảnh báo cáo (#report-container) bằng html2canvas.

export type ScreenshotSnapshot = {
  compact: boolean;
  founder: boolean;
  note: boolean;
  actions: boolean;
  week: string;
};

type CaptureOptions = {
  snapshot: ScreenshotSnapshot;
  setScreenshotSnapshot: (snapshot: ScreenshotSnapshot | null) => void;
  setIsScreenshotMode: (value: boolean) => void;
};

export const injectScreenshotCSS = () => {
  const style = document.createElement('style');
  style.id = 'screenshot-fix';
  style.innerHTML = `
    #report-container table th,
    #report-container table td {
      white-space: nowrap !important;
      vertical-align: middle !important;
      min-width: max-content !important;
      width: auto !important;
      max-width: none !important;
    }
    #report-container table td > div,
    #report-container table td > span,
    #report-container table td > input,
    #report-container table td > textarea {
      min-width: max-content !important;
      width: auto !important;
      max-width: none !important;
      white-space: nowrap !important;
    }
    #report-container table td > div.justify-end {
      justify-content: flex-end !important;
    }
    #report-container table td > div.justify-center {
      justify-content: center !important;
    }
    #report-container table {
      table-layout: auto !important;
      width: max-content !important;
    }
    #report-container table td.note-cell,
    #report-container table td.note-cell > textarea,
    #report-container table td.note-cell > div {
      white-space: pre-wrap !important;
      word-break: break-word !important;
      min-width: 220px !important;
      max-width: 400px !important;
      width: 220px !important;
    }
  `;
  document.head.appendChild(style);
};

export const removeScreenshotCSS = () => {
  const existing = document.getElementById('screenshot-fix');
  if (existing) existing.remove();
};

export const captureReportScreenshot = async ({
  snapshot,
  setScreenshotSnapshot,
  setIsScreenshotMode,
}: CaptureOptions) => {
  const element = document.getElementById("report-container");
  if (!element) {
    alert("Không tìm thấy nội dung báo cáo để chụp!");
    return;
  }

  setScreenshotSnapshot(snapshot);

  const scrollWrapper = element.querySelector(".overflow-x-auto") as HTMLElement | null;
  const footer = element.querySelector("tfoot") as HTMLElement | null;
  const tableCard = element.querySelector(".overflow-hidden") as HTMLElement | null;

  const savedStyles = {
    element: {
      width: element.style.width,
      minWidth: element.style.minWidth,
      maxWidth: element.style.maxWidth,
      padding: element.style.padding,
      position: element.style.position,
    },
    wrapper: scrollWrapper
      ? {
          overflow: scrollWrapper.style.overflow,
          overflowX: scrollWrapper.style.overflowX,
          width: scrollWrapper.style.width,
          minWidth: scrollWrapper.style.minWidth,
          maxWidth: scrollWrapper.style.maxWidth,
        }
      : null,
    tableCard: tableCard
      ? {
          width: tableCard.style.width,
          minWidth: tableCard.style.minWidth,
          maxWidth: tableCard.style.maxWidth,
        }
      : null,
    footerClass: footer?.className || "",
  };

  try {
    setIsScreenshotMode(true);
    injectScreenshotCSS();
    await new Promise((resolve) => setTimeout(resolve, 500));

    const freshElement = document.getElementById("report-container");
    if (!freshElement) {
      throw new Error("Không tìm thấy element sau khi render screenshot");
    }

    const freshWrapper = freshElement.querySelector(".overflow-x-auto") as HTMLElement | null;
    const freshFooter = freshElement.querySelector("tfoot") as HTMLElement | null;
    const freshTable = freshElement.querySelector("table") as HTMLElement | null;
    const freshTableCard = freshElement.querySelector(".overflow-hidden") as HTMLElement | null;

    if (!freshTable) {
      throw new Error("Không tìm thấy bảng báo cáo");
    }

    freshTable.style.tableLayout = "auto";
    freshTable.style.width = "max-content";
    freshTable.style.minWidth = "max-content";

    const cols = freshTable.querySelectorAll("colgroup col");
    cols.forEach((col) => {
      (col as HTMLElement).style.width = "auto";
      (col as HTMLElement).style.minWidth = "auto";
      (col as HTMLElement).style.maxWidth = "none";
    });

    if (freshWrapper) {
      freshWrapper.style.overflow = "visible";
      freshWrapper.style.overflowX = "visible";
      freshWrapper.style.width = "max-content";
      freshWrapper.style.minWidth = "max-content";
      freshWrapper.style.maxWidth = "none";
    }

    if (freshFooter) {
      freshFooter.classList.remove("sticky", "bottom-0");
    }

    freshElement.style.width = "max-content";
    freshElement.style.position = "relative";
    freshElement.style.padding = "0";

    await new Promise((resolve) => setTimeout(resolve, 400));

    const tableWidth = Math.ceil(freshTable.scrollWidth);

    const computedStyle = window.getComputedStyle(element);
    const paddingLeft = parseFloat(computedStyle.paddingLeft) || 0;
    const paddingRight = parseFloat(computedStyle.paddingRight) || 0;

    const contentWidth = tableWidth + paddingLeft + paddingRight;

    if (freshTableCard) {
      freshTableCard.style.width = `${tableWidth}px`;
      freshTableCard.style.minWidth = `${tableWidth}px`;
      freshTableCard.style.maxWidth = `${tableWidth}px`;
    }

    if (freshWrapper) {
      freshWrapper.style.width = `${tableWidth}px`;
      freshWrapper.style.minWidth = `${tableWidth}px`;
      freshWrapper.style.maxWidth = `${tableWidth}px`;
    }

    freshElement.style.width = `${contentWidth}px`;
    freshElement.style.minWidth = `${contentWidth}px`;
    freshElement.style.maxWidth = `${contentWidth}px`;
    freshElement.style.padding = `${paddingLeft}px ${paddingRight}px`;

    const canvas = await captureElement(freshElement, {
      scale: 2.5,
      useCORS: true,
      allowTaint: false,
      backgroundColor: "#ffffff",
      logging: false,

      width: contentWidth,
      height: freshElement.scrollHeight,

      windowWidth: contentWidth,
      windowHeight: freshElement.scrollHeight,

      scrollX: 0,
      scrollY: 0,

      onclone: (clonedDoc, clonedElement) => {
        const originalElements = [
          freshElement,
          ...Array.from(freshElement.querySelectorAll("*")),
        ];

        const clonedElements = [
          clonedElement,
          ...Array.from(clonedElement.querySelectorAll("*")),
        ];

        const length = Math.min(
          originalElements.length,
          clonedElements.length
        );

        for (let i = 0; i < length; i++) {
          const original = originalElements[i] as HTMLElement;
          const cloned = clonedElements[i] as HTMLElement;

          try {
            const computed = window.getComputedStyle(original);

            const properties = [
              "display", "position", "top", "right", "bottom", "left",
              "width", "min-width", "max-width", "height", "min-height", "max-height",
              "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
              "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
              "box-sizing",
              "font-family", "font-size", "font-weight", "font-style", "line-height",
              "letter-spacing", "text-align", "text-transform", "text-decoration",
              "font-variant-numeric", "white-space",
              "color", "background", "background-color", "background-image",
              "border", "border-width", "border-style", "border-color",
              "border-top", "border-right", "border-bottom", "border-left", "border-radius",
              "box-shadow",
              "overflow", "overflow-x", "overflow-y",
              "vertical-align",
              "opacity",
              "flex", "flex-direction", "flex-wrap", "flex-grow", "flex-shrink",
              "align-items", "align-content", "align-self",
              "justify-content", "justify-items",
              "gap", "row-gap", "column-gap",
              "grid", "grid-template-columns", "grid-template-rows",
              "visibility", "z-index",
              "transform", "white-space",
            ];

            properties.forEach((property) => {
              const value = computed.getPropertyValue(property);

              if (value) {
                cloned.style.setProperty(property, value, "important");
              }
            });

            if (
              cloned.tagName === "INPUT" ||
              cloned.tagName === "TEXTAREA" ||
              cloned.tagName === "BUTTON"
            ) {
              cloned.style.caretColor = "transparent";
              cloned.style.outline = "none";
            }
          } catch (error) {
            console.warn("Không copy được style:", error);
          }
        }

        // html2canvas không hỗ trợ font-variant-numeric (tabular-nums): nó lấy vị trí
        // của cả cụm số từ DOM nhưng vẽ chữ số theo độ rộng tự nhiên → đuôi số bị
        // "thụt ra thụt vô". Khi letter-spacing khác 0, html2canvas tách từng ký tự
        // và đặt mỗi ký tự đúng vị trí trình duyệt đã dàn (theo tabular-nums) → thẳng hàng.
        clonedElement
          .querySelectorAll<HTMLElement>(".tabular-nums, .tabular-nums *")
          .forEach((el) => {
            el.style.setProperty("letter-spacing", "0.01px", "important");
          });

        const screenshotStyle = clonedDoc.createElement("style");

        screenshotStyle.textContent = `
          * { box-sizing: border-box !important; }
          html, body { margin: 0 !important; padding: 0 !important; background: #ffffff !important; }

          #report-container {
            width: ${contentWidth}px !important;
            min-width: ${contentWidth}px !important;
            max-width: ${contentWidth}px !important;
            padding: ${paddingLeft}px ${paddingRight}px !important;
            position: relative !important;
            overflow: visible !important;
            background: #ffffff !important;
          }

          #report-container .overflow-x-auto {
            overflow: visible !important;
            overflow-x: visible !important;
            width: ${tableWidth}px !important;
            min-width: ${tableWidth}px !important;
            max-width: ${tableWidth}px !important;
          }

          #report-container .overflow-hidden {
            width: ${tableWidth}px !important;
            min-width: ${tableWidth}px !important;
            max-width: ${tableWidth}px !important;
          }

          #report-container table {
            border-collapse: collapse !important;
            table-layout: auto !important;
            width: max-content !important;
          }

          #report-container th,
          #report-container td {
            vertical-align: middle !important;
            white-space: nowrap !important;
            min-width: max-content !important;
            width: auto !important;
            max-width: none !important;
          }

          #report-container td > div,
          #report-container td > span,
          #report-container td > input,
          #report-container td > textarea {
            min-width: max-content !important;
            width: auto !important;
            max-width: none !important;
            white-space: nowrap !important;
          }

          #report-container td.note-cell,
          #report-container td.note-cell > textarea,
          #report-container td.note-cell > div {
            white-space: pre-wrap !important;
            word-break: break-word !important;
            min-width: 220px !important;
            max-width: 400px !important;
            width: 220px !important;
          }

          #report-container tfoot { position: static !important; }
          textarea { resize: none !important; }
          input, textarea, button { caret-color: transparent !important; }
        `;

        clonedDoc.head.appendChild(screenshotStyle);

        clonedElement.style.width = `${contentWidth}px`;
        clonedElement.style.minWidth = `${contentWidth}px`;
        clonedElement.style.maxWidth = `${contentWidth}px`;
        clonedElement.style.padding = `${paddingLeft}px ${paddingRight}px`;
        clonedElement.style.overflow = "visible";
      },
    });

    const image = canvas.toDataURL("image/png");

    const link = document.createElement("a");
    link.href = image;
    link.download = `Bao_Cao_Doanh_Thu_${new Date().getTime()}.png`;

    document.body.appendChild(link);
    link.click();
    link.remove();

  } catch (error) {
    console.error("Lỗi khi chụp ảnh:", error);
    alert("❌ Có lỗi xảy ra khi chụp ảnh báo cáo!");
  } finally {
    removeScreenshotCSS();

    setIsScreenshotMode(false);
    setScreenshotSnapshot(null);

    const finalElement = document.getElementById("report-container");
    if (finalElement) {
      finalElement.style.width = savedStyles.element.width;
      finalElement.style.minWidth = savedStyles.element.minWidth;
      finalElement.style.maxWidth = savedStyles.element.maxWidth;
      finalElement.style.padding = savedStyles.element.padding;
      finalElement.style.position = savedStyles.element.position;

      const finalWrapper = finalElement.querySelector(".overflow-x-auto") as HTMLElement | null;
      if (finalWrapper && savedStyles.wrapper) {
        finalWrapper.style.overflow = savedStyles.wrapper.overflow;
        finalWrapper.style.overflowX = savedStyles.wrapper.overflowX;
        finalWrapper.style.width = savedStyles.wrapper.width;
        finalWrapper.style.minWidth = savedStyles.wrapper.minWidth;
        finalWrapper.style.maxWidth = savedStyles.wrapper.maxWidth;
      }

      const finalTableCard = finalElement.querySelector(".overflow-hidden") as HTMLElement | null;
      if (finalTableCard && savedStyles.tableCard) {
        finalTableCard.style.width = savedStyles.tableCard.width;
        finalTableCard.style.minWidth = savedStyles.tableCard.minWidth;
        finalTableCard.style.maxWidth = savedStyles.tableCard.maxWidth;
      }

      const finalFooter = finalElement.querySelector("tfoot") as HTMLElement | null;
      if (finalFooter) {
        finalFooter.className = savedStyles.footerClass;
      }

      const finalTable = finalElement.querySelector("table") as HTMLElement | null;
      if (finalTable) {
        finalTable.style.tableLayout = "";
        finalTable.style.width = "";
        finalTable.style.minWidth = "";
      }
    }
  }
};
