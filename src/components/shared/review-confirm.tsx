"use client";
import { counted } from "@/lib/count";
import { Plus, ScanEye, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, NumberInput, Select, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/cn";

export interface ReviewField {
  key: string;
  label: string;
  type?: "text" | "number" | "date" | "textarea" | "select";
  options?: { value: string; label: string }[];
  /** Required fields can be edited but not removed. */
  required?: boolean;
  /** Custom control, e.g. a picker. */
  control?: (props: object) => ReactNode;
  wide?: boolean;
}

interface Props {
  title: ReactNode;
  /** Where the data came from; omitted for plain manual entry. */
  source?: string;
  fields: ReviewField[];
  values: Record<string, string>;
  uncertain: ReadonlySet<string>;
  errors: Record<string, string>;
  removed?: ReadonlySet<string>;
  onChange: (key: string, value: string) => void;
  onToggle?: (key: string, removed: boolean) => void;
  warnings?: string[];
  children?: ReactNode;
  onCancel: () => void;
  onConfirm: () => void;
  saving?: boolean;
  blocked?: boolean;
  confirmLabel?: string;
  sticky?: boolean;
}

/**
 * The one gate between extracted data and the database. Voice, OCR and AI results
 * all pass through here: everything is editable, doubts are marked, and only
 * "Confirm & Save" calls onConfirm.
 */
export function ReviewConfirm({ title, source, fields, values, uncertain, errors, removed, onChange, onToggle, warnings = [], children, onCancel, onConfirm, saving, blocked, confirmLabel = "تأكيد الحفظ", sticky }: Props) {
  const doubts = uncertain.size;
  return (
    <section className="panel">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3.5">
        <h3 className="font-semibold">{title}</h3>
        {source && <span className="flex items-center gap-1.5 text-sm text-muted"><ScanEye className="size-4 text-amber" aria-hidden /> {source}، لم تُحفظ بعد</span>}
        {doubts > 0 && <span className="text-sm text-warn">{counted(doubts, "value")} للمراجعة</span>}
      </header>
      <div className="p-5">
        {warnings.length > 0 && (
          <ul className="mb-5 space-y-1 rounded-lg border border-warn/40 bg-warn/8 px-4 py-3 text-sm text-warn">
            {warnings.map((w) => <li key={w} className="flex gap-2"><TriangleAlert className="mt-1 size-4 shrink-0" aria-hidden /> {w}</li>)}
          </ul>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.filter((f) => !removed?.has(f.key)).map((f) => (
            <div key={f.key} className={cn("flex items-start gap-1", (f.wide || f.type === "textarea") && "sm:col-span-2")}>
              <Field className="flex-1" label={f.label} optional={!f.required} error={errors[f.key]} uncertain={uncertain.has(f.key)}>
                {(p) => {
                  const bind = { ...p, value: values[f.key] ?? "", onChange: (e: { target: { value: string } }) => onChange(f.key, e.target.value) };
                  if (f.control) return f.control(p);
                  if (f.type === "select") return <Select {...bind}>{f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>;
                  if (f.type === "textarea") return <Textarea {...bind} />;
                  if (f.type === "number") return <NumberInput {...bind} />;
                  return <Input {...bind} type={f.type ?? "text"} />;
                }}
              </Field>
              {onToggle && !f.required && <Button variant="ghost" size="icon" className="mt-7" aria-label={`إزالة ${f.label}`} onClick={() => onToggle(f.key, true)}><X className="size-4" /></Button>}
            </div>
          ))}
        </div>
        {onToggle && !!removed?.size && (
          <div className="mt-4 flex flex-wrap gap-2">
            {fields.filter((f) => removed.has(f.key)).map((f) => <Button key={f.key} size="sm" variant="ghost" onClick={() => onToggle(f.key, false)}><Plus className="size-3.5" aria-hidden /> إضافة {f.label}</Button>)}
          </div>
        )}
        {children}
      </div>
      <footer className={cn("flex justify-end gap-2 rounded-b-xl border-t border-line bg-panel px-5 py-3.5", sticky && "sticky bottom-16 z-10 md:bottom-0")}>
        <Button onClick={onCancel} disabled={saving}>إلغاء</Button>
        <Button variant="primary" onClick={onConfirm} loading={saving} disabled={blocked}>{confirmLabel}</Button>
      </footer>
    </section>
  );
}
