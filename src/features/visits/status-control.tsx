"use client";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { useFeedback } from "@/components/ui/overlay";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { STATUS_LABEL, VISIT_STATUSES, type VisitStatus } from "@/lib/domain";

/** The job's path through the workshop, clickable at every step. */
export function StatusControl({ id, status }: { id: number; status: VisitStatus }) {
  const router = useRouter();
  const { toast } = useFeedback();
  const [pending, start] = useTransition();
  const [shown, show] = useOptimistic(status);
  const at = VISIT_STATUSES.indexOf(shown);
  const change = (s: VisitStatus) => start(async () => {
    show(s);
    try { await api("POST", `/api/visits/${id}/status`, { status: s }); router.refresh(); toast(`الحالة: ${STATUS_LABEL[s]}`); }
    catch (e) { toast(e instanceof ApiError ? e.message : "حدث خطأ", true); }
  });
  return (
    <div role="group" aria-label="حالة الزيارة" className="panel grid grid-cols-5 px-1 py-4 sm:px-4">
      {VISIT_STATUSES.map((s, i) => (
        <button key={s} type="button" disabled={pending} aria-pressed={s === shown} onClick={() => s !== shown && change(s)}
          className={cn("group relative flex flex-col items-center gap-2 rounded-xl px-1 text-xs leading-snug transition disabled:opacity-70 sm:text-sm", i > 0 && "before:absolute before:-start-1/2 before:end-1/2 before:top-[1.3rem] before:h-0.5 before:content-['']", i > 0 && (i <= at ? "before:bg-amber" : "before:bg-line-strong"), s === shown ? "font-semibold text-amber-hi" : i < at ? "text-ink" : "text-faint hover:text-ink")}>
          <span className={cn("relative z-10 grid size-11 place-items-center rounded-full border-2 text-base font-bold transition", s === shown ? "mic-glow border-amber text-amber-ink" : i < at ? "border-amber bg-[#2a1a0c] text-amber-hi" : "border-line-strong bg-raised group-hover:border-amber")} aria-hidden>{i < at ? <Check className="size-5" /> : i + 1}</span>{STATUS_LABEL[s]}
        </button>
      ))}
    </div>
  );
}
