type Html2Canvas = (typeof import("html2canvas-pro"))["default"];
type CaptureOptions = NonNullable<Parameters<Html2Canvas>[1]>;

const withTimeout = (p: Promise<unknown>, ms: number) => Promise.race([p.catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);

const linksOf = (doc: Document) => [...doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].filter((l) => l.href);
const isLocal = (href: string) => new URL(href, location.href).origin === location.origin;

/** Nội dung các file CSS của app (trình duyệt đã có sẵn trong cache) */
async function readLocalCss() {
  const css = new Map<string, string>();
  await Promise.all(
    linksOf(document)
      .filter((l) => isLocal(l.href))
      .map(async (l) => {
        try {
          const res = await fetch(l.href);
          if (res.ok) css.set(l.href, await res.text());
        } catch {
          /* không đọc được thì chờ thẻ <link> tự tải */
        }
      }),
  );
  return css;
}

/** Chờ thẻ <link> trong bản sao tải xong (tối đa 4 giây) */
const linkLoaded = (link: HTMLLinkElement) =>
  link.sheet
    ? Promise.resolve()
    : withTimeout(
        new Promise<void>((resolve) => {
          link.addEventListener("load", () => resolve(), { once: true });
          link.addEventListener("error", () => resolve(), { once: true });
        }),
        4000,
      );

/**
 * html2canvas cho mọi trình duyệt. Safari (MacBook, iPhone) chụp bản sao của trang trước khi CSS tải xong nên ảnh
 * ra trắng đen, vỡ bố cục: ở đây nhúng thẳng CSS vào bản sao và chờ font rồi mới chụp.
 */
export async function captureElement(el: HTMLElement, options: CaptureOptions = {}) {
  const [{ default: html2canvas }, css] = await Promise.all([import("html2canvas-pro"), readLocalCss()]);
  return html2canvas(el, {
    ...options,
    onclone: async (doc, clone) => {
      const waits: Promise<unknown>[] = [];
      for (const link of linksOf(doc)) {
        const text = css.get(link.href);
        if (text === undefined) {
          waits.push(linkLoaded(link));
          continue;
        }
        const style = doc.createElement("style");
        style.textContent = text;
        link.replaceWith(style);
      }
      await Promise.all(waits);
      clone.getBoundingClientRect(); // tính lại bố cục để trình duyệt bắt đầu tải font
      if (doc.fonts) await withTimeout(doc.fonts.ready, 4000);
      await options.onclone?.(doc, clone);
    },
  });
}
