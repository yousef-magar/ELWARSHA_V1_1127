import { BellRing, ClipboardList, ScanLine, Wrench } from "lucide-react";
import Link from "next/link";
import { ReminderList } from "@/components/shared/reminder-list";
import { AddCustomer } from "@/components/shared/forms";
import { ButtonLink } from "@/components/ui/button";
import { ActivityChart, RevenueChart } from "@/components/ui/charts";
import { CarArt } from "@/components/ui/car";
import { Dial } from "@/components/ui/dial";
import { Empty, Money, PageHeader, Panel, Plate } from "@/components/ui/display";
import { CountUp } from "@/components/ui/motion";
import { cn } from "@/lib/cn";
import { counted } from "@/lib/count";
import { daysBetween, formatDate, formatStamp } from "@/lib/dates";
import { can, STATUS_LABEL, type VisitStatus } from "@/lib/domain";
import { formatCompact, toEgp } from "@/lib/money";
import { recordHref } from "@/lib/records";
import { requireUser } from "@/server/auth/session";
import { dashboard } from "@/server/services/analytics";

const LANES: [VisitStatus, string][] = [["pending", "bg-muted"], ["in_progress", "bg-info"], ["waiting_parts", "bg-warn"]];
const SHOWN = 3;
/** The dial's top mark: the next round figure above the best month, so its quarter marks stay whole. */
function roundUp(piasters: number) {
  const unit = 10 ** Math.max(5, Math.floor(Math.log10(Math.max(1, piasters))));
  return unit * ([1, 2, 4, 6, 8, 10].find((k) => k * unit >= piasters) ?? 10);
}

export const metadata = { title: "الملخص" };

export default async function Dashboard() {
  const user = await requireUser();
  const d = dashboard();
  const money = can(user.role, "finance.view");
  const counts: [string, number, string][] = [
    ["زيارات اليوم", d.counts.visitsToday, `/visits?from=${d.today}&to=${d.today}`], ["إجمالي الأعمال المنجزة", d.counts.completed, "/visits"],
    ["السيارات", d.counts.vehicles, "/vehicles"], ["العملاء", d.counts.customers, "/customers"],
  ];
  const openMax = Math.max(8, Math.ceil(d.counts.active / 4) * 4), alertMax = Math.max(8, Math.ceil(d.alerts / 4) * 4);
  const scale = (max: number) => [0, 1, 2, 3, 4].map((i) => String((max * i) / 4));
  const openDial = (big?: boolean) => <Dial value={d.counts.active} max={openMax} marks={scale(openMax)} tone={big ? "amber" : "info"} label="أعمال مفتوحة" small={!big} className={big ? "max-w-80" : "max-w-56"}><span className={big ? "text-5xl" : "text-3xl sm:text-4xl"}><CountUp value={d.counts.active} /></span></Dial>;
  const alertDial = <Dial value={d.alerts} max={alertMax} marks={scale(alertMax)} tone="warn" label="تذكيرات" small className="max-w-56"><span className="text-3xl sm:text-4xl"><CountUp value={d.alerts} /></span></Dial>;
  const best = Math.max(...d.months.map((m) => m.revenue));
  const top = roundUp(best);
  const margin = d.month.revenue > 0 ? Math.round((d.month.profit / d.month.revenue) * 100) : null;
  const main = !money ? openDial(true) : (
    <Dial value={d.month.revenue} max={top} marks={[0, 1, 2, 3, 4].map((i) => formatCompact(toEgp((top * i) / 4)))} label="إيرادات الشهر" className="max-w-[21rem]" note={<>الشهر الماضي <Money value={d.previousMonth.revenue} className="block text-sm text-muted" /></>}>
      <span className="text-3xl text-amber-hi"><CountUp value={d.month.revenue} money /></span>
    </Dial>
  );
  const first = !money ? alertDial : (
    <Dial value={margin ?? 0} max={100} marks={scale(100)} tone={margin !== null && margin < 0 ? "bad" : "good"} label="نسبة الربح" small className="max-w-56"><bdi dir="ltr" className={cn("text-3xl sm:text-4xl", margin !== null && margin < 0 && "text-bad")}>{margin === null ? "-" : `${margin}%`}</bdi></Dial>
  );
  const second = money ? openDial() : <Dial value={d.counts.visitsToday} max={Math.max(8, Math.ceil(d.counts.visitsToday / 4) * 4)} tone="info" label="زيارات اليوم" small className="max-w-56"><span className="text-3xl sm:text-4xl"><CountUp value={d.counts.visitsToday} /></span></Dial>;
  return (
    <>
      <PageHeader title={`أهلًا يا ${user.name.split(" ")[0]}`} description={formatDate(d.today)} actions={<>
        <AddCustomer today={d.today} variant="secondary" /><ButtonLink href="/invoices/scan"><ScanLine className="size-4 text-amber" aria-hidden /> تصوير فاتورة</ButtonLink><ButtonLink href="/visits/new" variant="primary"><Wrench className="size-4" aria-hidden /> زيارة جديدة</ButtonLink>
      </>} />

      <section aria-label="مؤشرات الورشة" className="panel cluster mb-5 overflow-hidden">
        <div className="grid grid-cols-2 items-center gap-x-3 px-4 pb-4 pt-6 md:grid-cols-[1fr_1.45fr_1fr] md:gap-x-8 md:px-10">
          <div className="col-span-2 md:order-2 md:col-span-1">{main}</div>
          <div className="md:order-1">{first}</div>
          <div className="md:order-3">{second}</div>
        </div>
        <dl className="grid grid-cols-2 border-t border-line bg-black/25 sm:grid-cols-4">
          {counts.map(([label, value, href], i) => (
            <div key={label} className={cn("relative flex items-baseline justify-between gap-3 border-line px-5 py-3.5 transition-colors hover:bg-hover/60", i % 2 === 1 && "border-s", i > 1 && "border-t sm:border-t-0", i === 2 && "sm:border-s")}>
              <dt className="text-sm text-muted"><Link href={href} className="after:absolute after:inset-0 after:content-['']">{label}</Link></dt>
              <dd className="text-2xl font-bold"><CountUp value={value} /></dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mb-5" aria-labelledby="floor">
        <div className="mb-3 flex items-center justify-between"><h2 id="floor" className="text-xl font-bold">السيارات داخل الورشة الآن</h2>{d.open.length > 0 && <Link href="/visits?status=active" className="link text-sm">عرض الكل</Link>}</div>
        {d.open.length ? (
          <div className="grid items-start gap-4 lg:grid-cols-3">
            {LANES.map(([status, tone]) => {
              const cars = d.open.filter((v) => v.status === status);
              return (
                <div key={status} className="panel p-3">
                  <h3 className="flex items-center justify-between px-1.5 pb-3 pt-1 font-semibold"><span className="flex items-center gap-2"><span className={cn("size-2.5 rounded-full", tone)} aria-hidden />{STATUS_LABEL[status]}</span><span className="text-muted">{cars.length}</span></h3>
                  {cars.length ? <ul className="space-y-2.5">{cars.slice(0, SHOWN).map((v, i) => {
                    const days = daysBetween(v.visitDate, d.today);
                    return (
                      <li key={v.id} className="rise" style={{ "--i": i } as React.CSSProperties}>
                        <Link href={`/visits/${v.id}`} className="bay">
                          <span className="flex items-center justify-between gap-3"><span className="min-w-0"><span className="block truncate font-semibold">{v.brand} {v.model} {v.year}</span><span className="block truncate text-sm text-muted">{v.customer}</span></span><CarArt color={v.color} className="w-28" /></span>
                          <span className="mt-2 block truncate text-sm text-muted">{v.complaint}</span>
                          <span className="mt-2.5 flex items-center justify-between gap-2 text-sm text-faint"><span>{days > 0 ? `منذ ${counted(days, "day", true)}` : "دخلت اليوم"}</span><Plate value={v.plate} /></span>
                        </Link>
                      </li>
                    );
                  })}</ul> : <p className="rounded-xl border border-dashed border-line-strong px-3 py-7 text-center text-sm text-faint">لا توجد سيارات في هذه المرحلة</p>}
                  {cars.length > SHOWN && <Link href={`/visits?status=${status}`} className="link mt-3 block text-center text-sm">عرض الباقي ({cars.length - SHOWN})</Link>}
                </div>
              );
            })}
          </div>
        ) : <div className="panel"><Empty icon={Wrench} title="لا توجد سيارات داخل الورشة" action={<ButtonLink href="/visits/new" variant="primary">تسجيل زيارة</ButtonLink>}>سجّل زيارة السيارة هنا فور دخولها الورشة.</Empty></div>}
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        {money && <>
          <Panel title="حساب الشهر" action={<Link href="/analytics" className="link text-sm">التحليلات</Link>}>
            <dl className="divide-y divide-line">
              {([["الإيرادات", d.month.revenue], ["منها المصنعية", d.month.labor], ["تكلفة القطع المركّبة", d.month.partsCost], ["مصروفات إضافية", d.month.expenses]] as const).map(([k, v]) => <div key={k} className="flex items-center justify-between py-2.5"><dt className="text-muted">{k}</dt><dd><Money value={v} /></dd></div>)}
              <div className="flex items-baseline justify-between py-3"><dt className="font-semibold">صافي الربح</dt><dd className={cn("text-2xl font-bold", d.month.profit < 0 ? "text-bad" : "text-good")}><Money value={d.month.profit} /></dd></div>
            </dl>
            <p className="border-t border-line-strong pt-3 text-sm text-muted">مشتريات قطع الغيار هذا الشهر: <Money value={d.month.purchases} /></p>
          </Panel>
          <Panel title="الإيرادات والتكاليف في آخر 6 أشهر" className="lg:col-span-2"><RevenueChart data={d.months} /></Panel>
        </>}
        <Panel title="تذكيرات الصيانة" flush action={d.reminders.length > 0 && <Link href="/reminders" className="link text-sm">الكل</Link>}>
          {d.reminders.length ? <ReminderList items={d.reminders} /> : <Empty icon={BellRing} title="لا توجد تذكيرات">حدّد عمرًا متوقعًا للقطع المركّبة، وسنذكّرك قبل موعدها.</Empty>}
        </Panel>
        <Panel title="حركة الورشة في آخر 14 يومًا" className="lg:col-span-2"><ActivityChart data={d.days} /></Panel>
        <Panel title="أحدث الأنشطة" flush>
          {d.activity.length ? (
            <ul className="divide-y divide-line">
              {d.activity.map((a) => <li key={a.id} className="px-5 py-3 text-sm">{a.action !== "delete" && recordHref(a.entity, a.entityId) ? <Link href={recordHref(a.entity, a.entityId)!} className="hover:text-amber-hi">{a.summary}</Link> : a.summary}<p className="text-faint">{[a.user, formatStamp(a.createdAt)].filter(Boolean).join("، ")}</p></li>)}
            </ul>
          ) : <Empty icon={ClipboardList} title="لا توجد أنشطة بعد" />}
        </Panel>
      </div>
    </>
  );
}
