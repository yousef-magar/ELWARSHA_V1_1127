import { counted } from "@/lib/count";
import { Scale, Store, Wrench } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/shared/actions";
import { AddPurchase, EditPart } from "@/components/shared/forms";
import { PerformanceTable } from "@/components/shared/performance";
import { ButtonLink } from "@/components/ui/button";
import { PriceChart } from "@/components/ui/charts";
import { DataTable, Details, Empty, Km, Ltr, Money, PageHeader, Panel } from "@/components/ui/display";
import { formatDate, today } from "@/lib/dates";
import { can } from "@/lib/domain";
import { requireUser } from "@/server/auth/session";
import { orNotFound } from "@/server/http/page";
import { partKind } from "@/server/services/compare";
import { partPerformance } from "@/server/services/installations";
import { partProfile } from "@/server/services/parts";

export const metadata = { title: "قطعة غيار" };
export default async function PartPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { part: p, purchases, prices, usage } = orNotFound(() => partProfile(Number(id)), notFound);
  const now = today();
  const performance = partPerformance(undefined, p.id);
  const del = can(user.role, "records.delete");
  const life = [p.lifespanKm && `${p.lifespanKm.toLocaleString("en-US")} كم`, p.lifespanMonths && counted(p.lifespanMonths, "month")].filter(Boolean).join(" أو ");
  return (
    <>
      <PageHeader back={{ href: "/parts", label: "قطع الغيار" }} title={p.name} description={[p.partBrand, p.compatibleVehicle].filter(Boolean).join("، ") || p.category}
        actions={<>{performance.length > 0 && <ButtonLink href={`/compare?part=${encodeURIComponent(partKind(p.name))}`}><Scale className="size-4" aria-hidden /> مقارنة العمر</ButtonLink>}<AddPurchase partId={p.id} price={p.currentPrice} today={now} /><EditPart part={p} today={now} />{del && <DeleteButton url={`/api/parts/${p.id}`} back="/parts" title="هل تريد حذف القطعة؟" body="ستُزال من القوائم، ويبقى سجل أسعارها وزياراتها محفوظًا. يمكنك استعادتها من الإعدادات." />}</>} />
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Panel title="بيانات القطعة"><Details items={[["الفئة", p.category], ["رقم القطعة", p.partNumber && <Ltr>{p.partNumber}</Ltr>], ["آخر سعر شراء", p.currentPrice !== null && <Money value={p.currentPrice} />], ["العمر المتوقع", life], ["ملاحظات", p.notes]]} /></Panel>
        <Panel title="مقارنة المحلات" className="lg:col-span-2" flush>
          {prices ? <>
            <dl className="grid grid-cols-3 border-b border-line">{([["أقل سعر", prices.lowest.unitPrice, prices.lowest.supplier], ["المتوسط", prices.average, counted(prices.count, "purchase")], ["أعلى سعر", prices.highest.unitPrice, prices.highest.supplier]] as const).map(([k, v, s], i) => <div key={k} className={`px-4 py-4 sm:px-5 ${i ? "border-s border-line" : ""}`}><dt className="text-sm text-muted">{k}</dt><dd className="mt-1 text-lg font-semibold sm:text-xl"><Money value={v} /></dd><p className="truncate text-sm text-faint">{s}</p></div>)}</dl>
            <ul className="divide-y divide-line">{prices.bySupplier.map((s, i) => (
              <li key={s.supplierId} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3.5"><div><Link href={`/suppliers/${s.supplierId}`} className="font-medium hover:text-amber-hi">{s.supplier}</Link>{i === 0 && prices.bySupplier.length > 1 && <span className="ms-3 text-sm text-good">الأرخص وفق آخر سعر</span>}<p className="text-sm text-faint">{s.count > 1 ? <>من <Money value={s.min} /> إلى <Money value={s.max} />، بمتوسط <Money value={s.average} /></> : "عملية شراء واحدة"}</p></div><div className="text-end"><Money value={s.latest} className="font-semibold" /><p className="text-sm text-faint">{formatDate(s.latestAt)}</p></div></li>
            ))}</ul>
          </> : <Empty icon={Store} title="لا توجد مشتريات مسجّلة" action={<AddPurchase partId={p.id} price={null} today={now} />}>سجّل سعر الشراء من كل محل، وسنقارن بينها.</Empty>}
        </Panel>
        {purchases.length > 1 && <Panel title="تغيّر السعر مع الوقت" className="lg:col-span-3" action={prices?.change != null && <span className="text-sm text-muted">{prices.change === 0 ? "السعر ثابت" : `${prices.change > 0 ? "ارتفع" : "انخفض"} ${Math.abs(Math.round(prices.change * 100))}% منذ أول شراء`}</span>}><PriceChart purchases={purchases} /></Panel>}
        {purchases.length > 0 && <Panel title="سجل المشتريات" className="lg:col-span-3" flush><DataTable caption="سجل المشتريات" rows={purchases} columns={[{ header: "التاريخ", cell: (x) => formatDate(x.purchasedAt) }, { header: "المحل", cell: (x) => x.supplier }, { header: "الكمية", cell: (x) => x.quantity }, { header: "السعر", cell: (x) => <Money value={x.unitPrice} /> }, { header: "المصدر", cell: (x) => x.invoiceId ? <Link className="link" href={`/invoices/${x.invoiceId}`}>فاتورة رقم {x.invoiceId}</Link> : del ? <DeleteButton compact url={`/api/purchases/${x.id}`} label="إلغاء عملية الشراء" title="هل تريد إلغاء عملية الشراء هذه؟" body="استخدم هذا الخيار إذا سُجّل السعر خطأً. ستخرج العملية من مقارنة الأسعار." done="أُلغيت عملية الشراء" /> : "يدويًا" }]} /></Panel>}
        {performance.length > 0 && <Panel title="كفاءتها لدى كل مورد" flush className="lg:col-span-3"><PerformanceTable rows={performance} show="supplier" /></Panel>}
        <Panel title="السيارات التي رُكّبت عليها" className="lg:col-span-3" flush>{usage.length ? <DataTable caption="استخدام القطعة" rows={usage} href={(u) => `/visits/${u.visitId}`} columns={[{ header: "السيارة", cell: (u) => `${u.brand} ${u.model} ${u.year ?? ""}` }, { header: "العميل", cell: (u) => u.customer }, { header: "التاريخ", cell: (u) => formatDate(u.visitDate) }, { header: "العداد", cell: (u) => <Km value={u.mileage} /> }, { header: "الكمية", cell: (u) => u.quantity }]} /> : <Empty icon={Wrench} title="لم تُستخدم في أي زيارة بعد" />}</Panel>
      </div>
    </>
  );
}
