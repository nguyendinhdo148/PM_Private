import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { ArrowLeftRight, Pencil, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { deleteData, postData } from "@/lib/fetch-util";
import { cn } from "@/lib/utils";
import { addDays, anchor, dow, fmtDate, fmtMin, fmtNeg, fmtTime, type Punch, type Shift, EARLY_OT_MIN } from "./shifts";

const FIELD =
  "h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100";
const BTN = "h-9 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50";

export const errMsg = (e: unknown) =>
  (axios.isAxiosError(e) && (e.response?.data?.message || e.response?.data?.[0]?.errors?.issues?.[0]?.message)) || "Lưu không được, thử lại.";

/** "2:30" | "2" | "150p" → phút */
function parseDuration(v: string) {
  const x = v.trim().toLowerCase();
  if (!x) return 0;
  if (/^\d+\s*p$/.test(x)) return Number(x.replace(/\D/g, ""));
  const m = x.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2] ?? 0);
}

/** Gõ giờ kiểu 24h: chỉ nhận số, tự chèn dấu ":" ("2240" → "22:40"). Không dùng ô time của trình duyệt vì hay hiện SA/CH. */
const toHm = (raw: string) => {
  const d = raw.replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
};
/** Hoàn chỉnh khi rời ô: "9" → "09:00", "22" → "22:00", "22:4" → "22:40" */
const finishHm = (v: string) => {
  const d = v.replace(/\D/g, "");
  if (!d) return "";
  if (d.length <= 2) return `${d.padStart(2, "0")}:00`;
  return `${d.slice(0, 2)}:${d.slice(2).padEnd(2, "0")}`;
};
export const isHm = (v: string | null): v is string => {
  const m = v?.match(/^(\d{2}):(\d{2})$/);
  return !!m && Number(m[1]) <= 23 && Number(m[2]) <= 59;
};

export function TimeInput({ value, onChange, className, ...rest }: { value: string; onChange: (v: string) => void; className?: string; autoFocus?: boolean; "aria-label"?: string }) {
  const bad = value.length === 5 && !isHm(value);
  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      placeholder="hh:mm"
      maxLength={5}
      value={value}
      onChange={(e) => onChange(toHm(e.target.value))}
      onBlur={() => value && onChange(finishHm(value))}
      onFocus={(e) => e.target.select()}
      title="Giờ 24h, vd. 22:40 (gõ 2240)"
      className={cn(className, bad && "border-rose-400 text-rose-600")}
    />
  );
}

const Who = ({ p }: { p: Punch }) =>
  p.manual ? (
    <span className="ml-1.5 rounded bg-blue-100 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700" title={`${p.manual.reason} — ${p.manual.byName}`}>
      sửa tay
    </span>
  ) : null;

export function EditShiftDialog({ shift, maxHours, onClose }: { shift: Shift | null; maxHours: number; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [punchReason, setPunchReason] = useState("");
  const [sign, setSign] = useState<1 | -1>(1);
  const [dur, setDur] = useState("");
  const [otReason, setOtReason] = useState("");
  const [busy, setBusy] = useState(false);
  /** Lần chấm lẻ: đổi vai giờ vào ↔ giờ ra khi hệ thống đoán sai */
  const [swapped, setSwapped] = useState(false);
  /** Giờ đang sửa ("HH:mm"); null = không sửa ô đó */
  const [draft, setDraft] = useState<{ in: string | null; out: string | null }>({ in: null, out: null });

  const key = shift ? `${shift.ma}:${shift.day}:${anchor(shift).id}` : "";
  useEffect(() => {
    setPunchReason("");
    setSign(1);
    setDur("");
    setOtReason("");
    setSwapped(false);
    setDraft({ in: null, out: null });
  }, [key]);

  if (!shift) return null;
  const s = shift;
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["timekeeping-punches"] });
    queryClient.invalidateQueries({ queryKey: ["timekeeping-adjust"] });
    queryClient.invalidateQueries({ queryKey: ["timekeeping-carry"] });
  };

  const [inP, outP] = swapped ? [s.out, s.in] : [s.in, s.out];
  const valid = isHm;
  const hmOf = (p: Punch) => p.gioCham.slice(11, 16);
  // Ô nào thay đổi: ô thiếu có nhập giờ → bổ sung; ô đã có mà sửa khác giờ cũ → sửa
  const inChange = valid(draft.in) && (!inP || draft.in !== hmOf(inP)) ? draft.in : null;
  const outChange = valid(draft.out) && (!outP || draft.out !== hmOf(outP)) ? draft.out : null;

  // Ngày của giờ mới: giờ vào cùng ngày giờ vào cũ (hoặc trước giờ ra; lớn hơn giờ ra thì hôm trước);
  // giờ ra sau giờ vào (nhỏ hơn giờ vào thì hôm sau)
  let inIso = inP?.gioCham ?? null;
  if (inChange) {
    const base = (inP ?? outP)!.gioCham.slice(0, 10);
    inIso = `${!inP && outP && inChange > hmOf(outP) ? addDays(base, -1) : base}T${inChange}:00.000Z`;
  }
  let outIso = outP?.gioCham ?? null;
  if (outChange) {
    if (inIso) outIso = `${outChange < inIso.slice(11, 16) ? addDays(inIso.slice(0, 10), 1) : inIso.slice(0, 10)}T${outChange}:00.000Z`;
    else outIso = `${outP!.gioCham.slice(0, 10)}T${outChange}:00.000Z`;
  }

  let punchError = "";
  if ((inChange || outChange) && inIso && outIso) {
    const h = (new Date(outIso).getTime() - new Date(inIso).getTime()) / 3600000;
    if (h > maxHours) punchError = `Ca dài ${h.toFixed(1)} giờ, quá ${maxHours} giờ cho phép.`;
    else if (h < 0.5) punchError = "Giờ ra phải sau giờ vào ít nhất 30 phút.";
    else if (outIso.slice(0, 10) > inIso.slice(0, 10) && Number(outIso.slice(11, 13)) >= 6) punchError = "Ca qua đêm phải ra trước 6h sáng hôm sau.";
  }
  const changes = [
    ...(inChange ? [{ what: "vào", iso: inIso!, old: inP }] : []),
    ...(outChange ? [{ what: "ra", iso: outIso!, old: outP }] : []),
  ];

  const savePunch = async () => {
    setBusy(true);
    try {
      for (const c of changes)
        await postData("/timekeeping/adjustments", {
          type: "punch",
          maChamCong: s.ma,
          gioCham: c.iso,
          reason: punchReason.trim(),
          ...(c.old ? { replaces: c.old.id } : {}),
        });
      toast.success(changes.map((c) => `${c.old ? "Sửa" : "Bổ sung"} giờ ${c.what} ${c.iso.slice(11, 16)}`).join(" · "));
      refresh();
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
      refresh();
    }
    setBusy(false);
  };

  const minutes = parseDuration(dur);
  const saveOt = async () => {
    setBusy(true);
    try {
      await postData("/timekeeping/adjustments", { type: "ot", maChamCong: s.ma, day: s.day, minutes: sign * minutes, reason: otReason.trim() });
      toast.success(`Đã điều chỉnh OT ${sign > 0 ? "+" : "−"}${fmtMin(minutes)}`);
      refresh();
      setDur("");
      setOtReason("");
    } catch (e) {
      toast.error(errMsg(e));
    }
    setBusy(false);
  };

  const remove = async (adjId: string, what: string) => {
    const reason = window.prompt(`Xóa ${what}? Nhập lý do xóa:`);
    if (reason === null) return;
    try {
      await deleteData(`/timekeeping/adjustments/${adjId}?${new URLSearchParams({ reason })}`);
      toast.success("Đã xóa");
      refresh();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const manualPunches = [s.in, s.out].filter((p): p is Punch => Boolean(p?.manual));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="size-4 text-blue-600" /> {s.ten}
          </DialogTitle>
          <DialogDescription>
            Mã {s.ma} · {dow(s.day)} {fmtDate(s.day)}
            {s.plan && (
              <>
                {" "}
                · <b className="text-slate-700">{s.plan.label}</b> {s.plan.detail}
                {s.plan.auto && s.plan.start && <span className="text-amber-700"> (chưa xếp lịch, tự nhận theo giờ vào)</span>}
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
          {(
            [
              ["in", "Giờ vào", inP, "text-emerald-700"],
              ["out", "Giờ ra", outP, "text-rose-600"],
            ] as const
          ).map(([side, label, p, tone]) => {
            const editing = !p || draft[side] !== null;
            return (
              <div
                key={side}
                className={cn("rounded-lg border p-2.5", !p ? "border-amber-300 bg-amber-50" : editing ? "border-blue-300 bg-blue-50/50" : "border-slate-200 bg-slate-50")}
              >
                <p className="mb-1 flex items-center justify-between text-xs font-medium text-slate-500">
                  {label}
                  {!p && <span className="rounded bg-amber-400 px-1.5 text-[10px] font-bold text-white">THIẾU</span>}
                </p>
                {editing ? (
                  <div className="flex items-center gap-1">
                    <TimeInput
                      value={draft[side] ?? ""}
                      onChange={(v) => setDraft((d) => ({ ...d, [side]: v }))}
                      autoFocus={!p || draft[side] !== null}
                      aria-label={label}
                      className={cn(FIELD, "h-9 px-2 font-mono text-base font-bold", tone)}
                    />
                    {p && (
                      <button
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, [side]: null }))}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                        aria-label="Hủy sửa"
                        title={`Giữ giờ cũ ${hmOf(p)}`}
                      >
                        <X className="size-4" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-1">
                    <span className={cn("font-mono text-lg font-bold", tone)}>{hmOf(p!)}</span>
                    {p!.gioCham.slice(0, 10) !== s.day && <span className="text-xs text-violet-600">({fmtDate(p!.gioCham)})</span>}
                    <Who p={p!} />
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, [side]: hmOf(p!) }))}
                      className="ml-auto rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-blue-700"
                      aria-label={`Sửa ${label.toLowerCase()}`}
                      title={`Sửa ${label.toLowerCase()}`}
                    >
                      <Pencil className="size-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <p className="mb-1 text-xs font-medium text-slate-500">OT</p>
            <p className="font-mono text-lg font-bold">
              {s.ot ? (s.ot.plus > 0 ? <span className="text-emerald-700">{fmtMin(s.ot.plus, true)}</span> : <span className="text-rose-600">{fmtNeg(s.ot.minus)}</span>) : "–"}
            </p>
            {s.ot && s.plan?.start && (
              <p className="text-[11px] leading-tight text-slate-500">
                vào {s.ot.early >= 0 ? "sớm" : "trễ"} {fmtMin(Math.abs(s.ot.early))}
                {s.ot.early > 0 && s.ot.early < EARLY_OT_MIN && " (dưới 30p, không tính OT)"} · ra {s.ot.late >= 0 ? "muộn" : "sớm"} {fmtMin(Math.abs(s.ot.late))}
              </p>
            )}
            {s.adjMin !== 0 && <p className="text-xs font-semibold text-blue-700">{fmtMin(s.adjMin, true)} sửa tay</p>}
          </div>
        </div>

        {s.missing && (
          <button
            type="button"
            onClick={() => {
              setSwapped((v) => !v);
              setDraft({ in: null, out: null });
            }}
            className="-mt-2 flex items-center gap-1.5 self-start text-xs font-medium text-blue-700 hover:underline"
          >
            <ArrowLeftRight className="size-3.5" />
            Hệ thống đoán sai? Đổi {hmOf(s.in ?? s.out!)} thành giờ {inP ? "ra" : "vào"}
          </button>
        )}

        {changes.length > 0 && (
          <section className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
            <p className="text-sm text-slate-700">
              {changes.map((c, i) => (
                <span key={c.what}>
                  {i > 0 && " · "}
                  {c.old ? "Sửa" : "Bổ sung"} giờ {c.what}
                  {c.old && <span className="text-slate-400 line-through"> {hmOf(c.old)}</span>} → <b>{fmtDate(c.iso)} {c.iso.slice(11, 16)}</b>
                </span>
              ))}
            </p>
            {punchError && <p className="text-xs font-medium text-rose-600">{punchError}</p>}
            <div className="flex gap-2">
              <input
                value={punchReason}
                onChange={(e) => setPunchReason(e.target.value)}
                placeholder="Lý do (bắt buộc), vd. quên chấm"
                className={FIELD}
                onKeyDown={(e) => e.key === "Enter" && !busy && !punchError && punchReason.trim().length >= 3 && savePunch()}
              />
              <button type="button" disabled={busy || !!punchError || punchReason.trim().length < 3} onClick={savePunch} className={cn(BTN, "shrink-0")}>
                Lưu
              </button>
            </div>
          </section>
        )}

        <section className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
          <h4 className="text-sm font-semibold text-slate-900">Điều chỉnh OT ngày này</h4>
          <p className="text-xs text-slate-500">OT đã tự tính theo ca. Chỉ dùng khi cần cộng / trừ thêm, vd. được duyệt thêm giờ.</p>
          <div className="grid grid-cols-[auto_90px_1fr] gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
              {([1, -1] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSign(v)}
                  className={cn(
                    "w-9 rounded-md text-sm font-bold",
                    sign === v ? (v > 0 ? "bg-emerald-600 text-white" : "bg-rose-600 text-white") : "text-slate-500",
                  )}
                >
                  {v > 0 ? "+" : "−"}
                </button>
              ))}
            </div>
            <input value={dur} onChange={(e) => setDur(e.target.value)} placeholder="2:00" className={cn(FIELD, "font-mono")} />
            <input value={otReason} onChange={(e) => setOtReason(e.target.value)} placeholder="Lý do (bắt buộc), vd. ca gãy, chiều vào sớm 2 tiếng" className={FIELD} />
          </div>
          {dur && Number.isNaN(minutes) && <p className="text-xs font-medium text-rose-600">Nhập dạng giờ:phút, vd. 2:00 hoặc 1:30</p>}
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy || !minutes || Number.isNaN(minutes) || minutes > 960 || otReason.trim().length < 3}
              onClick={saveOt}
              className={BTN}
            >
              Lưu điều chỉnh OT
            </button>
          </div>
        </section>

        {(manualPunches.length > 0 || s.adj.length > 0) && (
          <section className="space-y-1.5">
            <h4 className="text-sm font-semibold text-slate-900">Đã sửa tay</h4>
            {manualPunches.map((p) => (
              <div key={String(p.id)} className="flex items-start gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm">
                <div className="flex-1">
                  <p>
                    {p.manual!.original ? "Sửa" : "Bổ sung"} giờ {p === s.in ? "vào" : "ra"}{" "}
                    {p.manual!.original && <span className="font-mono text-slate-400 line-through">{fmtTime(p.manual!.original).slice(0, 5)}</span>}{" "}
                    <b className="font-mono">
                      {fmtDate(p.gioCham)} {fmtTime(p.gioCham).slice(0, 5)}
                    </b>
                  </p>
                  <p className="text-xs text-slate-500">
                    {p.manual!.reason} · {p.manual!.byName} · {new Date(p.manual!.at).toLocaleString("vi-VN")}
                  </p>
                </div>
                <button type="button" onClick={() => remove(p.manual!.adjId, p.manual!.original ? `giờ sửa (sẽ trả lại giờ máy chấm ${fmtTime(p.manual!.original).slice(0, 5)})` : "giờ chấm bổ sung")} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Xóa">
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
            {s.adj.map((a) => (
              <div key={a.id} className="flex items-start gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm">
                <div className="flex-1">
                  <p>
                    Điều chỉnh OT <b className={cn("font-mono", a.minutes > 0 ? "text-emerald-700" : "text-rose-600")}>{fmtMin(a.minutes, true)}</b>
                  </p>
                  <p className="text-xs text-slate-500">
                    {a.reason} · {a.byName} · {new Date(a.at).toLocaleString("vi-VN")}
                  </p>
                </div>
                <button type="button" onClick={() => remove(a.id, "điều chỉnh OT")} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Xóa">
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
