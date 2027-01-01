"use client";
import { animate, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatMoney, formatNumber } from "@/lib/money";

/** Counts up once on arrival. The real value is in the HTML from the start. */
export function CountUp({ value, money }: { value: number; money?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const text = (n: number) => (money ? formatMoney(Math.round(n / 100) * 100) : formatNumber(Math.round(n)));
  const final = money ? formatMoney(value) : formatNumber(value);
  useEffect(() => {
    if (reduced || !value || !ref.current) return;
    const el = ref.current;
    const c = animate(0, value, { duration: 0.7, ease: [0.22, 1, 0.36, 1], onUpdate: (n) => { el.textContent = text(n); }, onComplete: () => { el.textContent = final; } });
    return () => { c.stop(); el.textContent = final; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <bdi ref={ref} className="whitespace-nowrap">{final}</bdi>;
}

export function Tabs({ tabs }: { tabs: { id: string; label: string; count?: number; content: ReactNode }[] }) {
  const [active, setActive] = useState(tabs[0].id);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const move = (d: number) => {
    const next = tabs[(tabs.findIndex((t) => t.id === active) + d + tabs.length) % tabs.length].id;
    setActive(next);
    refs.current[next]?.focus();
  };
  return (
    <div className="panel">
      <div role="tablist" className="flex overflow-x-auto border-b border-line px-2" onKeyDown={(e) => { if (e.key === "ArrowLeft") move(1); if (e.key === "ArrowRight") move(-1); }}>
        {tabs.map((t) => (
          <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} role="tab" id={`tab-${t.id}`} aria-selected={t.id === active} aria-controls={`panel-${t.id}`} tabIndex={t.id === active ? 0 : -1} onClick={() => setActive(t.id)}
            className={`relative min-h-13 whitespace-nowrap px-4 transition-colors ${t.id === active ? "text-ink" : "text-muted hover:text-ink"}`}>
            {t.label}{t.count !== undefined && <span className="ms-1.5 text-sm text-faint">{t.count}</span>}
            {t.id === active && <motion.span layoutId="tab-line" className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-amber shadow-[0_0_12px_var(--color-amber)]" />}
          </button>
        ))}
      </div>
      {tabs.map((t) => t.id === active && <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} className="page-enter">{t.content}</div>)}
    </div>
  );
}
