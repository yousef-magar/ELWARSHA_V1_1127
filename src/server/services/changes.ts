import "server-only";
import { counted } from "@/lib/count";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

/** One line of "what changed". from is null for something new, to is null for something removed. */
export interface Change { label: string; from: string | null; to: string | null }

type Spec<T> = { [K in keyof T]?: string | [label: string, show: (v: NonNullable<T[K]>) => string] };
export const km = (n: number) => `${n.toLocaleString("en-US")} كم`;
export const months = (n: number) => counted(n, "month");
export const egp = formatMoney;
export const day = formatDate;

/** Compares two versions of a record. With no earlier version, lists what was entered. */
export function changed<T extends object>(spec: Spec<T>, before: T | null, after: T): Change[] {
  return (Object.keys(spec) as (keyof T)[]).flatMap((k) => {
    const s = spec[k]!;
    const [label, show] = typeof s === "string" ? [s, String] : [s[0], s[1] as (v: unknown) => string];
    const text = (r: T | null) => (r === null || r[k] === null || r[k] === undefined || r[k] === "" ? null : show(r[k]));
    const from = text(before), to = text(after);
    return from === to ? [] : [{ label, from, to }];
  });
}

/** For lines that are rewritten on every save: what disappeared and what appeared. */
export function changedLines(label: string, before: string[], after: string[]): Change[] {
  const left = [...after];
  const gone = before.filter((b) => { const i = left.indexOf(b); if (i >= 0) left.splice(i, 1); return i < 0; });
  return [...gone.map((from) => ({ label, from, to: null })), ...left.map((to) => ({ label, from: null, to }))];
}

export const LIFE = { lifespanKm: ["العمر بالكيلومتر", km] as [string, (n: number) => string], lifespanMonths: ["العمر بالأشهر", months] as [string, (n: number) => string] };
