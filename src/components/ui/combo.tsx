"use client";
import { Check } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

interface Props<T> {
  value: string;
  onText: (text: string) => void;
  onPick: (option: T) => void;
  search: (q: string) => Promise<T[]> | T[];
  render: (option: T) => ReactNode;
  keyOf: (option: T) => string | number;
  placeholder?: string;
  /** Shown when nothing matches, e.g. a "create" button. */
  empty?: ReactNode;
  /** Always last in the open list, e.g. "add this name". */
  footer?: ReactNode;
  picked?: boolean;
  /** Show matches at once, without waiting for a click. */
  autoOpen?: boolean;
  field?: object;
  "aria-label"?: string;
}

/** Text box with suggestions. Free text is always allowed; callers decide whether a pick is required. */
export function Combo<T>({ value, onText, onPick, search, render, keyOf, placeholder, empty, footer, picked, autoOpen = false, field, ...rest }: Props<T>) {
  const [touched, setOpen] = useState<boolean | null>(null);
  const open = touched ?? (autoOpen && !picked);
  const [options, setOptions] = useState<T[] | null>(null);
  const [active, setActive] = useState(0);
  const list = useId();
  const box = useRef<HTMLDivElement>(null);
  const finder = useRef(search);
  useEffect(() => { finder.current = search; });

  useEffect(() => {
    if (!open) return;
    let live = true;
    const t = setTimeout(async () => {
      const found = await Promise.resolve(finder.current(picked ? "" : value)).catch(() => [] as T[]);
      if (live) { setOptions(found); setActive(0); }
    }, 160);
    return () => { live = false; clearTimeout(t); };
  }, [value, open, picked]);

  const pick = (o: T) => { onPick(o); setOpen(false); };
  const shown = open && options !== null && (options.length > 0 || !!footer || (!!empty && !picked));
  return (
    <div ref={box} className="relative" onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) setOpen(false); }}>
      <input
        {...field} {...rest} role="combobox" aria-expanded={shown} aria-controls={list} aria-autocomplete="list" autoComplete="off"
        aria-activedescendant={shown && options?.length ? `${list}-${active}` : undefined}
        className={cn("control", picked && "pe-9")} placeholder={placeholder} value={value}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        onChange={(e) => { onText(e.target.value); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault(); setOpen(true);
            if (options?.length) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
          } else if (e.key === "Enter" && shown && options?.[active]) { e.preventDefault(); pick(options[active]); }
          else if (e.key === "Escape" && shown) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
        }}
      />
      {picked && <Check className="pointer-events-none absolute end-3 top-3.5 size-4 text-good" aria-label="تم الاختيار" />}
      <AnimatePresence>
        {shown && (
          <motion.ul id={list} role="listbox" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.13 }}
            className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-line-strong bg-raised p-1 shadow-pop">
            {options!.map((o, i) => (
              <li key={keyOf(o)} id={`${list}-${i}`} role="option" aria-selected={i === active} onPointerEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}
                className={cn("cursor-pointer rounded-lg px-3 py-2", i === active && "bg-hover")}>{render(o)}</li>
            ))}
            {!options!.length && empty && <li className="px-3 py-2 text-sm text-muted">{empty}</li>}
            {footer && <li role="presentation" onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(false)}>{footer}</li>}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
