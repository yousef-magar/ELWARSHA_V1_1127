"use client";
import { useCallback, useEffect, useId, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useFeedback } from "./overlay";

interface Ids { id: string; "aria-invalid"?: true; "aria-describedby"?: string; "data-uncertain"?: true }
export function Field({ label, error, hint, uncertain, optional, className, children }: { label: ReactNode; error?: string; hint?: ReactNode; uncertain?: boolean; optional?: boolean; className?: string; children: (p: Ids) => ReactNode }) {
  const id = useId();
  const note = error ?? (uncertain ? "راجع هذه القيمة، فهي غير مؤكدة" : hint);
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 flex items-baseline gap-2 text-sm text-muted">{label}{optional && <span className="text-xs text-faint">اختياري</span>}</label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": note ? `${id}-n` : undefined, "data-uncertain": uncertain && !error ? true : undefined })}
      {note && <p id={`${id}-n`} className={cn("mt-1 text-sm", error ? "text-bad" : uncertain ? "text-warn" : "text-faint")}>{note}</p>}
    </div>
  );
}

export const Input = ({ className, ...p }: ComponentProps<"input">) => <input autoComplete="off" className={cn("control", className)} {...p} />;
/** Digits typed on an Arabic keyboard are accepted; the server normalises them. */
export const NumberInput = ({ className, ...p }: ComponentProps<"input">) => <Input inputMode="decimal" className={cn("text-start", className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea rows={3} className={cn("control resize-y", className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select className={cn("control", className)} {...p} />;

export function useForm<T extends object>(initial: T) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uncertain, setUncertain] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [rejected, setRejected] = useState(0);
  const busy = useRef(false);
  const { toast } = useFeedback();

  useEffect(() => {
    if (!rejected) return;
    // Wait for a closing dialog to hand focus back, then go to the first problem.
    const t = setTimeout(() => {
      const el = document.querySelector<HTMLElement>('[aria-invalid="true"]');
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center" });
    }, 400);
    return () => clearTimeout(t);
  }, [rejected]);

  const clear = useCallback((keys: string[]) => {
    const keep = (k: string) => !keys.some((x) => k === x || k.startsWith(`${x}.`));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => keep(k))));
    setUncertain((u) => new Set([...u].filter(keep)));
  }, []);
  const set = useCallback((patch: Partial<T>) => { setValues((v) => ({ ...v, ...patch })); clear(Object.keys(patch)); setDirty(true); }, [clear]);
  /** Fill from AI or voice: same fields, flagged where unsure. */
  const fill = useCallback((patch: Partial<T>, doubts: string[] = []) => { set(patch); setUncertain((u) => new Set([...u, ...doubts])); }, [set]);

  const run = async (fn: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try { await fn(); setDirty(false); }
    catch (e) {
      if (!(e instanceof ApiError)) throw e;
      setErrors(e.fields);
      toast(e.message, true);
      if (Object.keys(e.fields).length) setRejected((n) => n + 1);
    } finally { busy.current = false; setSaving(false); }
  };
  const bind = (key: keyof T & string) => ({ value: String(values[key] ?? ""), onChange: (e: { target: { value: string } }) => set({ [key]: e.target.value } as Partial<T>) });
  const state = (key: string) => ({ error: errors[key], uncertain: uncertain.has(key) });
  const submit = (fn: () => Promise<void>) => (e: FormEvent) => { e.preventDefault(); e.stopPropagation(); void run(fn); };
  return { values, set, fill, errors, uncertain, saving, dirty, bind, state, submit, run };
}
