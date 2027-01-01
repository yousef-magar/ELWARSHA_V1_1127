"use client";
import { type ReactNode, useSyncExternalStore } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatDate, formatMonth } from "@/lib/dates";
import { formatCompact, formatMoney, toEgp } from "@/lib/money";

const SERIES = ["var(--color-s1)", "var(--color-s2)", "var(--color-s3)", "var(--color-s4)"];
const axis = { stroke: "var(--color-line-strong)", tick: { fill: "var(--color-faint)", fontSize: 12 }, tickLine: false, axisLine: false } as const;
const grid = <CartesianGrid vertical={false} stroke="var(--color-line)" />;

const noop = () => () => {};
const query = "(prefers-reduced-motion: reduce)";
const useAnimate = () => !useSyncExternalStore((cb) => { const m = matchMedia(query); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); }, () => matchMedia(query).matches, () => true);
const useMounted = () => useSyncExternalStore(noop, () => true, () => false);

interface Frame { label: string; height?: number; legend?: { name: string; color: string }[]; head: string[]; rows: ReactNode[][]; children: ReactNode }
/** Time runs right to left, like the rest of the page. Every chart carries its numbers as a table. */
function Frame({ label, height = 240, legend, head, rows, children }: Frame) {
  const mounted = useMounted();
  return (
    <figure>
      {legend && <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">{legend.map((l) => <li key={l.name} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: l.color }} />{l.name}</li>)}</ul>}
      <div role="img" aria-label={label} dir="ltr" style={{ height }}>
        {mounted ? <ResponsiveContainer width="100%" height="100%">{children as React.ReactElement}</ResponsiveContainer> : <div className="skeleton h-full" />}
      </div>
      <details className="mt-3 text-sm text-muted">
        <summary className="w-fit hover:text-ink">عرض الأرقام في جدول</summary>
        <div className="mt-2 max-h-60 overflow-auto">
          <table className="w-full"><thead><tr>{head.map((h) => <th key={h} className="border-b border-line py-1.5 pe-3 text-start font-normal text-faint">{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border-b border-line py-1.5 pe-3">{c}</td>)}</tr>)}</tbody></table>
        </div>
      </details>
    </figure>
  );
}

interface TipProps { active?: boolean; label?: string | number; payload?: readonly { name?: string | number; value?: unknown; color?: string; dataKey?: unknown }[] }
const tip = (title: (l: string | number) => string, value: (v: number) => string) => function Tip({ active, label, payload }: TipProps) {
  const rows = payload?.filter((p) => p.value != null) ?? [];
  if (!active || !rows.length || label === undefined) return null;
  return (
    <div dir="rtl" className="rounded-lg border border-line-strong bg-raised px-3 py-2 text-sm shadow-pop">
      <div className="mb-1 text-faint">{title(label)}</div>
      {rows.map((p) => <div key={String(p.dataKey)} className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: p.color }} /><span className="text-muted">{p.name}</span><bdi className="ms-auto ps-3 font-medium text-ink">{value(Number(p.value))}</bdi></div>)}
    </div>
  );
};
const cursorBar = { fill: "rgb(255 255 255 / 0.04)" };
const cursorLine = { stroke: "var(--color-line-strong)" };
const egpTick = (v: number) => formatCompact(toEgp(v));

const RevenueTip = tip((l) => formatMonth(String(l)), formatMoney);
export function RevenueChart({ data }: { data: { month: string; revenue: number; cost: number }[] }) {
  const anim = useAnimate();
  if (data.every((d) => !d.revenue && !d.cost)) return <p className="grid h-[260px] place-items-center text-center text-faint">سيظهر الرسم بعد اكتمال أول زيارة.</p>;
  return (
    <Frame label="الإيرادات والتكاليف شهريًا" height={260} legend={[{ name: "الإيرادات", color: SERIES[0] }, { name: "التكاليف", color: SERIES[1] }]}
      head={["الشهر", "الإيرادات", "التكاليف"]} rows={data.map((d) => [d.month, formatMoney(d.revenue), formatMoney(d.cost)])}>
      <BarChart data={data} barGap={2} margin={{ top: 4, left: 4, right: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="month" reversed tickFormatter={formatMonth} {...axis} />
        <YAxis orientation="right" tickFormatter={egpTick} width={48} {...axis} />
        <Tooltip content={<RevenueTip />} cursor={cursorBar} />
        <Bar dataKey="revenue" name="الإيرادات" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={anim} animationDuration={600} />
        <Bar dataKey="cost" name="التكاليف" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={anim} animationDuration={600} />
      </BarChart>
    </Frame>
  );
}

const DayTip = tip((l) => formatDate(String(l)), (v) => `${v}`);
export function ActivityChart({ data }: { data: { day: string; visits: number }[] }) {
  const anim = useAnimate();
  return (
    <Frame label="عدد الزيارات اليومية في آخر 14 يومًا" height={170} head={["اليوم", "الزيارات"]} rows={data.map((d) => [formatDate(d.day), d.visits])}>
      <BarChart data={data} margin={{ top: 4, left: 4, right: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="day" reversed tickFormatter={(d: string) => String(Number(d.slice(8)))} {...axis} />
        <YAxis orientation="right" allowDecimals={false} width={28} {...axis} />
        <Tooltip content={<DayTip />} cursor={cursorBar} />
        <Bar dataKey="visits" name="زيارات" fill={SERIES[2]} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={anim} animationDuration={600} />
      </BarChart>
    </Frame>
  );
}

const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const day = (t: number | string) => formatDate(new Date(Number(t)).toISOString());
const PriceTip = tip(day, formatMoney);
export function PriceChart({ purchases }: { purchases: { supplierId: number; supplier: string; unitPrice: number; purchasedAt: string }[] }) {
  const anim = useAnimate();
  const names = [...new Map(purchases.map((p) => [p.supplierId, p.supplier])).entries()].sort((a, b) => a[0] - b[0]);
  const own = new Set(names.slice(0, names.length > 4 ? 3 : 4).map((n) => n[0]));
  const keys = [...names.filter((n) => own.has(n[0])).map(([id, name]) => ({ key: `s${id}`, name })), ...(names.length > 4 ? [{ key: "other", name: "محلات أخرى" }] : [])];
  const points = new Map<number, Record<string, number>>();
  for (const p of [...purchases].reverse()) {
    const t = ms(p.purchasedAt);
    points.set(t, { ...(points.get(t) ?? { t }), [own.has(p.supplierId) ? `s${p.supplierId}` : "other"]: p.unitPrice });
  }
  const data = [...points.values()].sort((a, b) => a.t - b.t);
  return (
    <Frame label="تغيّر سعر الشراء مع الوقت لكل محل" legend={keys.map((k, i) => ({ name: k.name, color: SERIES[i] }))}
      head={["التاريخ", "المحل", "السعر"]} rows={purchases.map((p) => [formatDate(p.purchasedAt), p.supplier, formatMoney(p.unitPrice)])}>
      <LineChart data={data} margin={{ top: 8, left: 12, right: 4, bottom: 0 }}>
        {grid}
        <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} reversed tickFormatter={day} minTickGap={40} {...axis} />
        <YAxis orientation="right" tickFormatter={egpTick} width={48} domain={["auto", "auto"]} {...axis} />
        <Tooltip content={<PriceTip />} cursor={cursorLine} />
        {keys.map((k, i) => <Line key={k.key} dataKey={k.key} name={k.name} stroke={SERIES[i]} strokeWidth={2} connectNulls dot={{ r: 4, fill: SERIES[i], stroke: "var(--color-panel)", strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={anim} animationDuration={600} />)}
      </LineChart>
    </Frame>
  );
}

const MileTip = tip(day, (v) => `${v.toLocaleString("en-US")} كم`);
export function MileageChart({ data }: { data: { mileage: number; recordedAt: string }[] }) {
  const anim = useAnimate();
  return (
    <Frame label="قراءات العداد مع الوقت" height={200} head={["التاريخ", "القراءة"]} rows={[...data].reverse().map((d) => [formatDate(d.recordedAt), `${d.mileage.toLocaleString("en-US")} كم`])}>
      <LineChart data={data.map((d) => ({ t: ms(d.recordedAt), mileage: d.mileage }))} margin={{ top: 8, left: 12, right: 4, bottom: 0 }}>
        {grid}
        <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} reversed tickFormatter={day} minTickGap={40} {...axis} />
        <YAxis orientation="right" tickFormatter={formatCompact} width={48} domain={["auto", "auto"]} {...axis} />
        <Tooltip content={<MileTip />} cursor={cursorLine} />
        <Line dataKey="mileage" name="العداد" stroke={SERIES[0]} strokeWidth={2} dot={{ r: 4, fill: SERIES[0], stroke: "var(--color-panel)", strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={anim} animationDuration={600} />
      </LineChart>
    </Frame>
  );
}
