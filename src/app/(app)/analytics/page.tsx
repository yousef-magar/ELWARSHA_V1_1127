import { counted } from "@/lib/count";
import { Car, Package, Scale, ShieldCheck, Store } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { FilterDate } from "@/components/shared/actions";
import { readParams, type Params } from "@/components/shared/tables";
import { ButtonLink } from "@/components/ui/button";
import { PerformanceTable } from "@/components/shared/performance";
import { RevenueChart } from "@/components/ui/charts";
import { DataTable, Empty, Money, PageHeader, Panel } from "@/components/ui/display";
import { CountUp } from "@/components/ui/motion";
import { addDays, addMonths, formatDate, isDate, monthStart, today } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { priceGaps, report } from "@/server/services/analytics";
import { partPerformance } from "@/server/services/installations";

export const metadata = { title: "التحليلات" };
const Ranked = ({ rows }: { rows: { key: string | number; href?: string; title: string; sub?: ReactNode; value: ReactNode; share: number }[] }) => (
  <ol className="divide-y divide-line">
    {rows.map((r) => <li key={r.key} className="px-5 py-3"><div className="flex items-baseline justify-between gap-3">{r.href ? <Link href={r.href} className="font-medium hover:text-amber-hi">{r.title}</Link> : <span className="font-medium">{r.title}</span>}<span className="whitespace-nowrap">{r.value}</span></div>{r.sub && <p className="text-sm text-faint">{r.sub}</p>}<div className="mt-2 h-1 rounded-full bg-hover"><div className="h-full rounded-full bg-s1" style={{ width: `${Math.max(2, r.share * 100)}%` }} /></div></li>)}
  </ol>
);

export default async function AnalyticsPage({ searchParams }: { searchParams: Params }) {
  await requireUser("finance.view");
  const { one } = await readParams(searchParams);
  const now = today();
  const pick = (k: string, d: string) => { const v = one(k); return v && isDate(v) ? v : d; };
  const to = pick("to", now);
  let from = pick("from", addMonths(monthStart(now), -5));
  if (from > to) from = monthStart(to);
  if (from < addMonths(to, -60)) from = addMonths(to, -60);
  const r = report(from, to);
  const gaps = priceGaps();
  const performance = partPerformance();
  const t = r.totals;
  const presets = [["هذا الشهر", monthStart(now), now], ["الشهر الماضي", addMonths(monthStart(now), -1), addDays(monthStart(now), -1)], ["هذه السنة", `${now.slice(0, 4)}-01-01`, now]] as const;
  const lines: [string, number, boolean?][] = [["الإيرادات (الزيارات المكتملة)", t.revenue], ["تكلفة القطع المركّبة", -t.partsCost], ["مصروفات إضافية", -t.expenses], ["صافي الربح", t.profit, true]];
  return (
    <>
      <PageHeader title="التحليلات" description={`من ${formatDate(from)} إلى ${formatDate(to)}`} actions={<>{presets.map(([l, a, b]) => <ButtonLink key={l} size="sm" variant={a === from && b === to ? "primary" : "secondary"} href={`?from=${a}&to=${b}`}>{l}</ButtonLink>)}</>} />
      <div className="mb-5 flex flex-wrap gap-4"><FilterDate name="from" label="من" fallback={from} /><FilterDate name="to" label="إلى" fallback={to} /></div>
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Panel title="الأرباح والخسائر">
          <dl className="divide-y divide-line">{lines.map(([k, v, big]) => <div key={k} className="flex items-baseline justify-between py-3"><dt className={big ? "font-semibold" : "text-muted"}>{k}</dt><dd className={big ? `text-xl font-semibold ${v < 0 ? "text-bad" : "text-good"}` : ""} dir="rtl">{big ? <CountUp key={`${from}${to}`} value={v} money /> : <Money value={v} />}</dd></div>)}</dl>
          <dl className="mt-3 space-y-2 border-t border-line-strong pt-4 text-sm text-muted">{([["منها المصنعية", t.labor], ["منها بيع القطع", t.parts], ["مشتريات القطع خلال الفترة", t.purchases]] as const).map(([k, v]) => <div key={k} className="flex justify-between"><dt>{k}</dt><dd><Money value={v} /></dd></div>)}<div className="flex justify-between"><dt>الزيارات المكتملة</dt><dd>{t.visits}</dd></div></dl>
          <p className="mt-4 text-sm text-faint">يُحسب الربح على القطع التي رُكّبت فعلًا، لا على جميع المشتريات. ولا يشمل الحساب الإيجار والرواتب.</p>
        </Panel>
        <Panel title="الإيرادات والتكاليف" className="lg:col-span-2"><RevenueChart data={r.months} /></Panel>
        <Panel title="فروق الأسعار بين المحلات" action={<span className="text-sm text-faint">حسب آخر سعر من كل محل</span>} flush className="lg:col-span-3">
          {gaps.length ? <DataTable caption="فروق الأسعار" rows={gaps} href={(g) => `/parts/${g.id}`} columns={[{ header: "القطعة", cell: (g) => [g.name, g.partBrand, g.compatibleVehicle].filter(Boolean).join("، ") }, { header: "المحلات", cell: (g) => g.stores }, { header: "أقل سعر", cell: (g) => <Money value={g.lowest} /> }, { header: "المتوسط", cell: (g) => <Money value={g.average} /> }, { header: "أعلى سعر", cell: (g) => <Money value={g.highest} /> }, { header: "الفرق", cell: (g) => <Money value={g.highest - g.lowest} />, numeric: true }]} /> : <Empty icon={Scale} title="لا توجد مقارنة بعد">عند شراء القطعة نفسها (الماركة والرقم نفسيهما) من محلين، تظهر المقارنة هنا.</Empty>}
        </Panel>
        <Panel title="مصدر القطع وأسعارها وأعمارها الفعلية" action={<ButtonLink size="sm" href="/compare"><Scale className="size-4" aria-hidden /> قارن حسب نوع السيارة</ButtonLink>} flush className="lg:col-span-3">
          {performance.length ? <PerformanceTable rows={performance} /> : <Empty icon={ShieldCheck} title="لا توجد قطع قيد المتابعة بعد">سجّل مصدر القطعة في الزيارة، وعند اكتمال الزيارة تبدأ متابعتها هنا.</Empty>}
        </Panel>
        <Panel title="أكثر القطع استخدامًا" flush>{r.topParts.length ? <Ranked rows={r.topParts.map((p) => ({ key: `${p.partId}-${p.name}`, href: p.partId ? `/parts/${p.partId}` : undefined, title: p.name, sub: p.compatibleVehicle, value: p.quantity, share: p.quantity / r.topParts[0].quantity }))} /> : <Empty icon={Package} title="لا توجد قطع في هذه الفترة" />}</Panel>
        <Panel title="أكثر السيارات صيانة" flush>{r.topVehicles.length ? <Ranked rows={r.topVehicles.map((v) => ({ key: v.id, href: `/vehicles/${v.id}`, title: `${v.brand} ${v.model} ${v.year ?? ""}`, sub: <>{v.customer}، <Money value={v.total} /></>, value: counted(v.visits, "visit"), share: v.visits / r.topVehicles[0].visits }))} /> : <Empty icon={Car} title="لا توجد زيارات في هذه الفترة" />}</Panel>
        <Panel title="أكبر الموردين" flush>{r.suppliers.length ? <Ranked rows={r.suppliers.map((s) => ({ key: s.id, href: `/suppliers/${s.id}`, title: s.name, sub: counted(s.purchases, "purchase"), value: <Money value={s.spent} />, share: s.spent / (r.suppliers[0].spent || 1) }))} /> : <Empty icon={Store} title="لا توجد مشتريات في هذه الفترة" />}</Panel>
      </div>
    </>
  );
}
