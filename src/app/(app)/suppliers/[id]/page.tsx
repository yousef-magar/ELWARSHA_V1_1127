import { Package } from "lucide-react";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/shared/actions";
import { EditSupplier } from "@/components/shared/forms";
import { PerformanceTable } from "@/components/shared/performance";
import { DataTable, Details, Empty, Ltr, Money, PageHeader, Panel } from "@/components/ui/display";
import { formatDate } from "@/lib/dates";
import { can } from "@/lib/domain";
import { lineTotal } from "@/lib/money";
import { requireUser } from "@/server/auth/session";
import { orNotFound } from "@/server/http/page";
import { partPerformance } from "@/server/services/installations";
import { supplierProfile } from "@/server/services/suppliers";

export const metadata = { title: "ملف المورد" };
export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { supplier: s, purchases, invoices } = orNotFound(() => supplierProfile(Number(id)), notFound);
  const performance = partPerformance(s.id);
  return (
    <>
      <PageHeader back={{ href: "/suppliers", label: "الموردون" }} title={s.name} actions={<><EditSupplier supplier={s} />{can(user.role, "records.delete") && <DeleteButton url={`/api/suppliers/${s.id}`} back="/suppliers" title={`هل تريد حذف ${s.name}؟`} body="سيبقى سجل المشتريات منه محفوظًا في أسعار القطع. يمكنك استعادته من الإعدادات." />}</>} />
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Panel title="بيانات المورد"><Details items={[["الهاتف", s.phone && <Ltr>{s.phone}</Ltr>], ["العنوان", s.address], ["إجمالي المشتريات", <Money key="t" value={purchases.reduce((a, p) => a + lineTotal(p.quantity, p.unitPrice), 0)} />], ["ملاحظات", s.notes]]} /></Panel>
        <Panel title="سجل المشتريات" flush className="lg:col-span-2">{purchases.length ? <DataTable caption="سجل المشتريات" rows={purchases} href={(p) => `/parts/${p.partId}`} columns={[{ header: "القطعة", cell: (p) => [p.part, p.partBrand, p.compatibleVehicle].filter(Boolean).join("، ") }, { header: "التاريخ", cell: (p) => formatDate(p.purchasedAt) }, { header: "الكمية", cell: (p) => p.quantity }, { header: "السعر", cell: (p) => <Money value={p.unitPrice} />, numeric: true }]} /> : <Empty icon={Package} title="لا توجد مشتريات من هذا المحل" />}</Panel>
        {performance.length > 0 && <Panel title="كفاءة القطع المشتراة منه" flush className="lg:col-span-3"><PerformanceTable rows={performance} show="part" /></Panel>}
        {invoices.length > 0 && <Panel title="الفواتير" flush className="lg:col-span-3"><DataTable caption="الفواتير" rows={invoices} href={(i) => `/invoices/${i.id}`} columns={[{ header: "الفاتورة", cell: (i) => `رقم ${i.invoiceNumber ?? i.id}` }, { header: "التاريخ", cell: (i) => formatDate(i.invoiceDate) }, { header: "الإجمالي", cell: (i) => <Money value={i.itemsTotal} />, numeric: true }]} /></Panel>}
      </div>
    </>
  );
}
