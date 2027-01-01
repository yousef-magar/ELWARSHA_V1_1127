import { counted } from "@/lib/count";
import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { STATUS_LABEL, type VisitStatus } from "@/lib/domain";
import { formatMoney } from "@/lib/money";

export function PageHeader({ title, description, actions, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
            <ChevronRight className="size-4" aria-hidden /> {back.label}
          </Link>
        )}
        <h1 className="text-[1.75rem] font-bold leading-tight sm:text-4xl">{title}</h1>
        {description && <div className="mt-2 text-muted">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ title, action, children, className, flush }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn("panel min-w-0", className)}>
      {title && (
        <div className="flex min-h-14 items-center justify-between gap-3 border-b border-line px-5 py-2">
          <h2 className="text-[1.05rem] font-semibold">{title}</h2>
          {action}
        </div>
      )}
      <div className={flush ? "" : "p-5"}>{children}</div>
    </section>
  );
}

export function Empty({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl border border-amber/30 bg-amber/10 text-amber"><Icon className="size-6" aria-hidden /></div>
      <p className="font-semibold">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

const statusTone: Record<VisitStatus, string> = {
  pending: "text-muted", in_progress: "text-info", waiting_parts: "text-warn", completed: "text-good", delivered: "text-faint",
};
export function StatusBadge({ status }: { status: VisitStatus }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-current/10 px-2.5 py-0.5 text-sm", statusTone[status])}>
      <span className="size-2 rounded-full bg-current" aria-hidden /> {STATUS_LABEL[status]}
    </span>
  );
}

/** Egyptian plate: identity at a glance, the way mechanics recognise a car. */
export function Plate({ value, className }: { value: string | null; className?: string }) {
  if (!value) return null;
  return (
    <bdi className={cn("inline-flex flex-col overflow-hidden rounded-md border border-[#c9ccd1] bg-gradient-to-b from-white to-[#d9dce0] shadow-[0_2px_8px_rgb(0_0_0/0.45)] text-center text-[#14161a]", className)}>
      <span className="h-1 bg-[#3b78c4]" aria-hidden />
      <span className="px-2 text-sm font-semibold leading-6 tracking-wide">{value}</span>
    </bdi>
  );
}

export const Money = ({ value, className }: { value: number; className?: string }) => <bdi className={cn("whitespace-nowrap", className)}>{formatMoney(value)}</bdi>;
/** Phones, VINs and part numbers always read left to right. */
export const Ltr = ({ children, className }: { children: ReactNode; className?: string }) => <bdi dir="ltr" className={className}>{children}</bdi>;
export const Km = ({ value }: { value: number }) => <bdi className="whitespace-nowrap">{value.toLocaleString("en-US")} كم</bdi>;

export function Details({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      {items.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => (
        <div key={k} className="min-w-0"><dt className="text-sm text-faint">{k}</dt><dd className="break-words">{v}</dd></div>
      ))}
    </dl>
  );
}

export interface Column<T> { header: string; cell: (row: T) => ReactNode; numeric?: boolean; /** Left out of the phone card. */ desktopOnly?: boolean }

/** A table on wide screens, a list of cards on phones. The first column is the row's title and link. */
export function DataTable<T extends { id: number | string }>({ rows, columns, href, caption }: { rows: T[]; columns: Column<T>[]; href?: (row: T) => string; caption: string }) {
  const [first, ...rest] = columns;
  const title = (r: T) => href
    ? <Link href={href(r)} className="font-medium text-ink after:absolute after:inset-0 after:content-['']">{first.cell(r)}</Link>
    : <span className="font-medium">{first.cell(r)}</span>;
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-start">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line bg-black/20 text-sm text-faint">
              {columns.map((c) => <th key={c.header} scope="col" className={cn("px-5 py-3 font-normal", c.numeric ? "text-end" : "text-start")}>{c.header}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className={cn("relative transition-colors", href && "hover:bg-raised hover:shadow-[inset_-3px_0_0_var(--color-amber)]")}>
                <td className="px-5 py-3.5">{title(r)}</td>
                {rest.map((c) => <td key={c.header} className={cn("px-5 py-3.5 text-muted", c.numeric && "text-end text-ink")}>{c.cell(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line md:hidden">
        {rows.map((r) => (
          <li key={r.id} className="relative px-4 py-4 active:bg-raised">
            {title(r)}
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {rest.filter((c) => !c.desktopOnly).map((c) => <div key={c.header} className="min-w-0"><dt className="text-faint">{c.header}</dt><dd className="break-words text-muted">{c.cell(r) ?? "-"}</dd></div>)}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

export function Pagination({ page, pages, total, params }: { page: number; pages: number; total: number; params: Record<string, string | undefined> }) {
  const to = (p: number) => `?${new URLSearchParams(Object.entries({ ...params, page: String(p) }).filter((e): e is [string, string] => !!e[1]))}`;
  const cls = "grid size-10 place-items-center rounded-lg border border-line-strong";
  const arrow = (p: number, label: string, icon: ReactNode) => p < 1 || p > pages
    ? <span className={cn(cls, "opacity-30")} aria-hidden>{icon}</span>
    : <Link href={to(p)} aria-label={label} className={cn(cls, "hover:bg-hover")}>{icon}</Link>;
  return (
    <nav aria-label="الصفحات" className="flex items-center justify-between border-t border-line px-5 py-3 text-sm text-muted">
      <span>{counted(total, "record")}</span>
      {pages > 1 && (
        <div className="flex items-center gap-3">
          {arrow(page - 1, "السابق", <ChevronRight className="size-4" />)}
          <span>{page} من {pages}</span>
          {arrow(page + 1, "التالي", <ChevronLeft className="size-4" />)}
        </div>
      )}
    </nav>
  );
}

/** Dial showing how much of a part's estimated life is used. */
export function Gauge({ ratio, tone, size = 52 }: { ratio: number; tone: "good" | "warn" | "bad" | "none"; size?: number }) {
  const r = 20;
  const arc = Math.PI * 2 * r * 0.75;
  const color = { good: "var(--color-good)", warn: "var(--color-warn)", bad: "var(--color-bad)", none: "var(--color-line-strong)" }[tone];
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="shrink-0">
      <g transform="rotate(135 24 24)" fill="none" strokeWidth="4" strokeLinecap="round">
        <circle cx="24" cy="24" r={r} stroke="var(--color-line)" strokeDasharray={`${arc} 999`} />
        {ratio > 0 && <circle cx="24" cy="24" r={r} stroke={color} strokeDasharray={`${arc * ratio} 999`} style={{ filter: `drop-shadow(0 0 2.5px ${color})` }} />}
      </g>
      <text x="24" y="28" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--color-ink)">{tone === "none" ? "-" : `${Math.round(ratio * 100)}%`}</text>
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <path d="M20 2.5 35.2 11.2v17.6L20 37.5 4.8 28.8V11.2Z" fill="var(--color-amber)" />
      <path d="M11.5 24.5a9.5 9.5 0 1 1 17 0" fill="none" stroke="var(--color-amber-ink)" strokeWidth="3" strokeLinecap="round" />
      <path d="m20 22.5 5-7" stroke="var(--color-amber-ink)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="20" cy="22.5" r="2.6" fill="var(--color-amber-ink)" />
    </svg>
  );
}
