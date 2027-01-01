"use client";
import { SpellCheck2 } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { didYouMean, freeWords, listWords } from "@/lib/spelling";
import type { Vocabulary } from "@/server/services/catalog";

type Shared = Vocabulary & { ai: boolean };
const EMPTY: Shared = { catalog: [], parts: [], suppliers: [], ai: true };
let cache = EMPTY;
let loading = false;
let loadedAt = 0;
const listeners = new Set<() => void>();
function load() {
  if (loading || Date.now() - loadedAt < 30_000) return;
  loading = true;
  api<Shared>("GET", "/api/vocabulary").then((v) => { cache = v; loadedAt = Date.now(); listeners.forEach((l) => l()); }).catch(() => {}).finally(() => { loading = false; });
}
export function refreshVocabulary() { loadedAt = 0; load(); }
/** Names this workshop uses, shared by every form on the page. */
export function useVocabulary() {
  useEffect(load, []);
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => cache, () => EMPTY);
}

const KEY = "elwarsha:spelling-ok";
const accepted = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]; } catch { return []; } };

/** "Did you mean ...?" under a box. It never changes the text until the person says yes. */
export function Spell({ value, onFix, suggest }: { value: string; onFix: (v: string) => void; suggest: (v: string) => string | null }) {
  const [settled, setSettled] = useState("");
  const [ignored, setIgnored] = useState<string[]>([]);
  // Wait for a pause so a half-typed word is not questioned.
  useEffect(() => { const t = setTimeout(() => { setIgnored(accepted()); setSettled(value); }, 700); return () => clearTimeout(t); }, [value]);
  const fix = settled === value && value.trim() && !ignored.includes(value.trim()) ? suggest(value) : null;
  if (!fix || fix === value) return null;
  const keep = () => { const next = [...accepted(), value.trim()].slice(-300); localStorage.setItem(KEY, JSON.stringify(next)); setIgnored(next); };
  return (
    <div role="status" className="page-enter mt-1.5 flex flex-wrap items-center gap-x-3 text-sm">
      <span className="flex min-w-0 items-center gap-1.5 text-warn"><SpellCheck2 className="size-4 shrink-0" aria-hidden /> <span>هل تقصد: <b className="font-semibold text-ink">{fix}</b>؟</span></span>
      <button type="button" className="link min-h-9" onClick={() => onFix(fix)}>نعم، صحّحها</button>
      <button type="button" className="min-h-9 text-faint hover:text-ink" onClick={keep}>لا، هي صحيحة</button>
    </div>
  );
}
type Kind = "text" | "part" | "supplier";
export function SpellText({ kind = "text", ...p }: { value: string; onFix: (v: string) => void; kind?: Kind }) {
  const own = useVocabulary();
  const words = useMemo(() => (kind === "supplier" ? listWords(own.suppliers) : freeWords(own.parts)), [own, kind]);
  return <Spell {...p} suggest={(v) => didYouMean(v, words)} />;
}
