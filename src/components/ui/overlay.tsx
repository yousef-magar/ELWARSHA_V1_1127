"use client";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";

interface SheetProps { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; side?: "center" | "end"; wide?: boolean; /** Blocks Esc/backdrop while there is unsaved work. */ guard?: boolean }

/** Modal or side drawer on the native dialog: focus trap, Esc and top layer come from the browser. */
export function Sheet(p: SheetProps) {
  return <AnimatePresence>{p.open && <SheetBody {...p} />}</AnimatePresence>;
}

function SheetBody({ onClose, title, children, side = "center", wide, guard }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const downOnBackdrop = useRef(false);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    const opener = document.activeElement;
    if (!d.open) d.showModal();
    document.documentElement.style.overflow = "hidden";
    return () => {
      if (!document.querySelector("dialog[open]:not([data-leaving])")) document.documentElement.style.overflow = "";
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);
  const center = side === "center";
  return (
    <motion.dialog
      ref={ref} aria-labelledby={id}
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); if (!guard) onClose(); }}
      onPointerDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnBackdrop.current && !guard) onClose(); }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
      className={cn("fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none bg-black/65 backdrop:bg-transparent", center ? "items-end justify-center sm:items-center sm:p-6" : "justify-end")}
    >
      <motion.div
        initial={center ? { y: 28, scale: 0.98 } : { x: "-100%" }} animate={center ? { y: 0, scale: 1 } : { x: 0 }} exit={center ? { y: 16, scale: 0.98 } : { x: "-100%" }}
        transition={{ type: "spring", damping: 32, stiffness: 340 }}
        className={cn("flex flex-col border-line-strong bg-panel shadow-pop",
          center ? cn("max-h-[94dvh] w-full rounded-t-2xl border sm:max-h-[88dvh] sm:rounded-2xl", wide ? "sm:max-w-3xl" : "sm:max-w-xl") : "h-full w-full border-e sm:max-w-lg")}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line py-3 pe-3 ps-5">
          <h2 id={id} className="text-lg font-semibold">{title}</h2>
          <Button variant="ghost" size="icon" aria-label="إغلاق" onClick={onClose}><X className="size-5" /></Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
      </motion.div>
    </motion.dialog>
  );
}

interface ConfirmOptions { title: string; body?: ReactNode; confirm?: string; danger?: boolean }
interface Toast { id: number; text: string; bad?: boolean }
const Ctx = createContext<{ toast: (text: string, bad?: boolean) => void; confirm: (o: ConfirmOptions) => Promise<boolean> } | null>(null);
export function useFeedback() {
  const c = useContext(Ctx);
  if (!c) throw new Error("FeedbackProvider missing");
  return c;
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [ask, setAsk] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  const toast = useCallback((text: string, bad = false) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-2), { id, text, bad }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 7000 : 3800);
    // Re-entering the top layer puts toasts above any open dialog.
    const el = layer.current;
    if (el?.matches(":popover-open")) el.hidePopover();
    el?.showPopover();
  }, []);
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setAsk({ ...o, resolve })), []);
  const answer = (v: boolean) => { ask?.resolve(v); setAsk(null); };
  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <MotionConfig reducedMotion="user">
      <Ctx value={value}>
        {children}
        <Sheet open={!!ask} onClose={() => answer(false)} title={ask?.title}>
          {ask?.body && <div className="text-muted">{ask.body}</div>}
          <div className="mt-6 flex justify-end gap-2">
            <Button onClick={() => answer(false)}>رجوع</Button>
            <Button variant={ask?.danger ? "danger" : "primary"} onClick={() => answer(true)}>{ask?.confirm ?? "تأكيد"}</Button>
          </div>
        </Sheet>
        <div ref={layer} popover="manual" role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-36 top-auto m-auto w-full max-w-md space-y-2 bg-transparent px-4 md:bottom-24">
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div key={t.id} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }}
                className={cn("flex items-start gap-3 rounded-xl border bg-raised px-4 py-3 text-ink shadow-pop", t.bad ? "border-bad/50" : "border-line-strong")}>
                {t.bad ? <CircleAlert className="mt-0.5 size-5 shrink-0 text-bad" aria-hidden /> : <CircleCheck className="mt-0.5 size-5 shrink-0 text-good" aria-hidden />}
                <span>{t.text}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </Ctx>
    </MotionConfig>
  );
}
