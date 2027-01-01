import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const TONE = { amber: "var(--color-amber)", good: "var(--color-good)", warn: "var(--color-warn)", bad: "var(--color-bad)", info: "var(--color-info)" };
const START = -130, SWEEP = 260;
const at = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return [100 + r * Math.cos(a), 100 + r * Math.sin(a)].map((n) => n.toFixed(2)); };
const arc = (from: number, to: number, r: number) => `M${at(from, r)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to, r)}`;

/** An instrument-cluster dial. The needle points at `value` on a 0..max scale; the number itself is always written out. */
export function Dial({ value, max, marks, tone = "amber", label, children, note, small, className }: { value: number; max: number; /** Scale labels, evenly spaced from 0 to max. */ marks?: string[]; tone?: keyof typeof TONE; label: string; children: ReactNode; note?: ReactNode; /** Side dial: loses its scale labels on phones. */ small?: boolean; className?: string }) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const needle = START + SWEEP * ratio;
  const steps = 40;
  return (
    <div className={cn("relative mx-auto aspect-square w-full", className)} style={{ "--tone": TONE[tone] } as React.CSSProperties}>
      <svg viewBox="0 0 200 200" className="dial absolute inset-0 size-full" aria-hidden>
        <circle cx="100" cy="100" r="97" className="dial-face" />
        <path d={arc(START, START + SWEEP, 88)} fill="none" stroke="var(--color-line-strong)" strokeWidth="5" strokeLinecap="round" />
        {ratio > 0 && <path d={arc(START, needle, 88)} pathLength={1} className="dial-arc" fill="none" stroke="var(--tone)" strokeWidth="5" strokeLinecap="round" />}
        {Array.from({ length: steps + 1 }, (_, i) => {
          const deg = START + (SWEEP * i) / steps, major = i % 10 === 0;
          const [x1, y1] = at(deg, 80), [x2, y2] = at(deg, major ? 69 : 75);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={i / steps <= ratio && ratio > 0 ? "var(--tone)" : major ? "var(--color-muted)" : "var(--color-line-strong)"} strokeWidth={major ? 2.4 : 1.2} strokeLinecap="round" />;
        })}
        {marks?.map((m, i) => { const [x, y] = at(START + (SWEEP * i) / (marks.length - 1), 57); return <text key={i} className={small ? "max-sm:hidden" : undefined} x={x} y={Number(y) + 3} textAnchor="middle" direction="ltr" fontSize="8.5" fill="var(--color-muted)">{m}</text>; })}
        <g className="dial-needle" style={{ "--to": `${needle}deg` } as React.CSSProperties}><path d="M98.6 52 100 20 101.4 52Z" fill="var(--tone)" /></g>
      </svg>
      <div className="absolute inset-x-[20%] inset-y-[30%] flex flex-col items-center justify-center text-center">
        <p className={cn("text-muted", small ? "text-xs sm:text-sm" : "text-sm")}>{label}</p>
        <div className="font-bold leading-tight">{children}</div>
      </div>
      {note && <p className="absolute inset-x-[16%] bottom-[7%] text-center text-xs leading-snug text-faint">{note}</p>}
    </div>
  );
}

/** Rolling-drum odometer. */
export function Odometer({ value, className }: { value: number; className?: string }) {
  const digits = String(Math.max(0, Math.round(value))).padStart(6, "0").split("").map(Number);
  const lead = digits.findIndex((d) => d > 0);
  return (
    <div className={className}>
      <span className="sr-only">{value.toLocaleString("en-US")} كم</span>
      <div dir="ltr" aria-hidden className="inline-flex items-end gap-1">
        {digits.map((d, i) => (
          <span key={i} className={cn("odo-cell", (lead < 0 ? i < digits.length - 1 : i < lead) && "opacity-35")}>
            <span className="odo-drum" style={{ "--d": d } as React.CSSProperties}>{Array.from({ length: 10 }, (_, n) => <span key={n}>{n}</span>)}</span>
          </span>
        ))}
        <span className="ms-2 pb-1 text-muted">كم</span>
      </div>
    </div>
  );
}
