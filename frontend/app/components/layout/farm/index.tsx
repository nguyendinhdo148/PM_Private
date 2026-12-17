import { lazy, Suspense, useCallback, useEffect, useState } from "react";

// Nút logo con bò ở góc. Phần nông trại chỉ tải khi mở lần đầu cho nhẹ web.
const Farm = lazy(() => import("./farm"));
const OPEN_EVENT = "farm:open";

/** Mở nông trại từ bất kỳ đâu trong khung trang */
export const openFarm = () => window.dispatchEvent(new Event(OPEN_EVENT));

export const FarmLauncher = () => {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Nuôi bò"
        title="Vào nông trại nuôi bò"
        className="soft-raised-sm soft-press fixed bottom-[94px] left-[30px] z-40 hidden size-12 cursor-pointer place-items-center rounded-full min-[651px]:grid print:hidden [@media(max-height:760px)]:bottom-[56px] [@media(max-height:760px)]:left-[54px] [@media(max-height:760px)]:size-9"
      >
        <svg viewBox="-50 -56 100 100" className="size-[78%]" aria-hidden="true">
          <path d="M-34 -20 C-54 -34 -58 -8 -36 -8Z M34 -20 C54 -34 58 -8 36 -8Z" fill="#40363a" />
          <path d="M-24 -38 C-36 -44 -36 -54 -30 -56 C-28 -48 -20 -46 -12 -44Z M24 -38 C36 -44 36 -54 30 -56 C28 -48 20 -46 12 -44Z" fill="#e6cf9c" />
          <path d="M-34 -18 C-34 -50 34 -50 34 -18 C36 10 28 30 20 40 H-20 C-28 30 -36 10 -34 -18Z" fill="#40363a" />
          <path d="M-8 -42 C-4 -16 -14 4 -20 24 H20 C14 4 4 -16 8 -42Z" fill="#fffaf1" />
          <circle cx="-18" cy="-8" r="7.5" fill="#fff" /><circle cx="18" cy="-8" r="7.5" fill="#fff" /><circle cx="-17" cy="-7" r="4.6" fill="#2a1f21" /><circle cx="17" cy="-7" r="4.6" fill="#2a1f21" />
          <path d="M-30 24 C-30 8 30 8 30 24 C30 42 16 46 0 46 C-16 46 -30 42 -30 24Z" fill="#f8cbbd" />
          <ellipse cx="-11" cy="22" rx="3.6" ry="4.6" fill="#b96f66" /><ellipse cx="11" cy="22" rx="3.6" ry="4.6" fill="#b96f66" />
          <path d="M-11 33 Q0 41 11 33" fill="none" stroke="#9c5750" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      </button>
      {open && <Suspense fallback={null}><Farm onClose={close} /></Suspense>}
    </>
  );
};
