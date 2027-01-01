"use client";
import { Search, Trash2, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { useFeedback } from "@/components/ui/overlay";
import { api, ApiError } from "@/lib/api";

export function DeleteButton({ url, title, body, back, label = "حذف", done = "تم الحذف. يمكنك الاستعادة من الإعدادات.", compact }: { url: string; title: string; body: string; back?: string; label?: string; done?: string; compact?: boolean }) {
  const { confirm, toast } = useFeedback();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!(await confirm({ title, body, confirm: label, danger: true }))) return;
    setBusy(true);
    try {
      await api("DELETE", url);
      toast(done);
      if (back) router.replace(back);
      router.refresh();
    } catch (e) { toast(e instanceof ApiError ? e.message : "حدث خطأ", true); }
    finally { setBusy(false); }
  };
  return compact
    ? <Button variant="ghost" size="icon" aria-label={label} loading={busy} onClick={go}>{!busy && <Trash2 className="size-4" />}</Button>
    : <Button variant="danger" loading={busy} onClick={go}>{!busy && <Trash2 className="size-4" aria-hidden />} {label}</Button>;
}

function useParam() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const set = (key: string, value: string, resets: string[] = []) => {
    const p = new URLSearchParams(params);
    if (value) p.set(key, value); else p.delete(key);
    for (const k of ["page", ...resets]) p.delete(k);
    start(() => router.replace(`${path}?${p}`, { scroll: false }));
  };
  return { params, set, pending };
}

export function SearchBox({ placeholder }: { placeholder: string }) {
  const { params, set, pending } = useParam();
  const [text, setText] = useState(params.get("q") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (v: string, wait = 250) => { setText(v); clearTimeout(timer.current); timer.current = setTimeout(() => set("q", v.trim()), wait); };
  return (
    <div className="relative min-w-0 flex-1 basis-60" aria-busy={pending}>
      <Search className={`pointer-events-none absolute start-3 top-3.5 size-4 ${pending ? "animate-pulse text-amber" : "text-faint"}`} aria-hidden />
      <input className="control ps-10 pe-10" aria-label={placeholder} placeholder={placeholder} value={text} onChange={(e) => change(e.target.value)} />
      {text && <button type="button" aria-label="مسح البحث" onClick={() => change("", 0)} className="absolute end-1 top-1 grid size-9 place-items-center rounded-md text-faint hover:text-ink"><X className="size-4" /></button>}
    </div>
  );
}

/** required: always one option, chosen by the page when the address has none. resets: filters that depend on this one. */
export function FilterSelect({ name, label, options, value, required, resets }: { name: string; label: string; options: { value: string; label: string }[]; value?: string; required?: boolean; resets?: string[] }) {
  const { params, set } = useParam();
  return <Select aria-label={label} className="w-auto max-w-full" value={value ?? params.get(name) ?? ""} onChange={(e) => set(name, e.target.value, resets)}>{!required && <option value="">{label}: الكل</option>}{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>;
}
export function FilterDate({ name, label, fallback = "" }: { name: string; label: string; fallback?: string }) {
  const { params, set } = useParam();
  return <label className="flex min-w-0 flex-[1_1_9rem] items-center gap-2 text-sm text-muted sm:flex-none">{label}<input type="date" className="control min-w-0 sm:w-auto" value={params.get(name) ?? fallback} onChange={(e) => set(name, e.target.value)} /></label>;
}
