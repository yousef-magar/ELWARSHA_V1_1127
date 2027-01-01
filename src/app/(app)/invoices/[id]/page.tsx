import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/shared/actions";
import { ButtonLink } from "@/components/ui/button";
import { DataTable, Details, Money, PageHeader, Panel } from "@/components/ui/display";
import { formatDate, formatStamp } from "@/lib/dates";
import { can } from "@/lib/domain";
import { requireUser } from "@/server/auth/session";
import { orNotFound } from "@/server/http/page";
import { getInvoice } from "@/server/services/invoices";

export const metadata = { title: "فاتورة شراء" };
export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const i = orNotFound(() => getInvoice(Number(id)), notFound);
  return (
    <>
      <PageHeader back={{ href: "/invoices", label: "فواتير الشراء" }} title={`فاتورة ${i.supplier.name}`} description={formatDate(i.invoiceDate)} actions={<><ButtonLink href={`/invoices/${i.id}/edit`}>تعديل</ButtonLink>{can(user.role, "records.delete") && <DeleteButton url={`/api/invoices/${i.id}`} back="/invoices" title="هل تريد حذف الفاتورة؟" body="ستخرج أسعارها من سجل الأسعار، وتبقى صورتها محفوظة. يمكنك استعادتها من الإعدادات." />}</>} />
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Panel title="القطع" flush><DataTable caption="قطع الفاتورة" rows={i.items} href={(x) => `/parts/${x.partId}`} columns={[{ header: "القطعة", cell: (x) => x.name }, { header: "الماركة", cell: (x) => x.partBrand ?? "-" }, { header: "الكمية", cell: (x) => x.quantity }, { header: "السعر", cell: (x) => <Money value={x.unitPrice} /> }, { header: "الإجمالي", cell: (x) => <Money value={x.lineTotal} />, numeric: true }]} /><p className="flex justify-between border-t border-line px-5 py-4"><span>الإجمالي</span><Money value={i.itemsTotal} className="text-lg font-semibold text-amber-hi" /></p></Panel>
          {i.statedTotal !== null && i.statedTotal !== i.itemsTotal && <p className="text-sm text-warn">الإجمالي المكتوب في الورقة <Money value={i.statedTotal} />، وهو مختلف عن مجموع القطع.</p>}
          <Panel title="البيانات"><Details items={[["المورد", <Link key="s" className="link" href={`/suppliers/${i.supplierId}`}>{i.supplier.name}</Link>], ["رقم الفاتورة", i.invoiceNumber], ["السيارة", i.vehicle && <Link key="v" className="link" href={`/vehicles/${i.vehicle.id}`}>{i.vehicle.brand} {i.vehicle.model} {i.vehicle.year}</Link>], ["طريقة الإدخال", i.source === "scan" ? "مقروءة من الصورة وتمت مراجعتها" : "يدويًا"], ["تاريخ التأكيد", formatStamp(i.confirmedAt)], ["ملاحظات", i.notes]]} /></Panel>
        </div>
        <Panel title="الصورة الأصلية" flush>{i.uploadId
          // eslint-disable-next-line @next/next/no-img-element -- private, authenticated image
          ? <a href={`/api/uploads/${i.uploadId}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-b-xl"><img src={`/api/uploads/${i.uploadId}`} alt="صورة الفاتورة الأصلية" className="w-full transition-transform duration-300 hover:scale-[1.02]" /></a>
          : <p className="p-5 text-sm text-muted">سُجّلت هذه الفاتورة من دون صورة.</p>}</Panel>
      </div>
    </>
  );
}
