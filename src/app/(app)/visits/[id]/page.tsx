import { Printer } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/shared/actions";
import { ButtonLink } from "@/components/ui/button";
import { CarArt } from "@/components/ui/car";
import { DataTable, Details, Km, Money, PageHeader, Panel, Plate } from "@/components/ui/display";
import { StatusControl } from "@/features/visits/status-control";
import { formatDate } from "@/lib/dates";
import { can } from "@/lib/domain";
import { requireUser } from "@/server/auth/session";
import { orNotFound } from "@/server/http/page";
import { getVisit } from "@/server/services/visits";

export const metadata = { title: "زيارة صيانة" };
export default async function VisitPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const v = orNotFound(() => getVisit(Number(id)), notFound);
  const cost = (title: string, rows: { id: number; description: string; amount: number }[]) => rows.length > 0 && (
    <Panel title={title} flush><ul className="divide-y divide-line">{rows.map((r) => <li key={r.id} className="flex justify-between gap-4 px-5 py-3"><span>{r.description}</span><Money value={r.amount} /></li>)}</ul></Panel>
  );
  return (
    <>
      <PageHeader back={{ href: `/vehicles/${v.vehicleId}`, label: "ملف السيارة" }} title={<span className="flex flex-wrap items-center gap-4"><CarArt color={v.vehicle.color} className="w-28" />{v.vehicle.brand} {v.vehicle.model} {v.vehicle.year}<Plate value={v.vehicle.plate} /></span>}
        description={<>زيارة رقم {v.id}، {formatDate(v.visitDate)}، <Link className="link" href={`/customers/${v.customerId}`}>{v.customer.name}</Link></>}
        actions={<><ButtonLink href={`/print/visits/${v.id}`} target="_blank"><Printer className="size-4" aria-hidden /> طباعة الفاتورة</ButtonLink><ButtonLink href={`/visits/${v.id}/edit`} variant="primary">تعديل</ButtonLink>{can(user.role, "records.delete") && <DeleteButton url={`/api/visits/${v.id}`} back="/visits" title="هل تريد حذف الزيارة؟" body="ستُزال من تاريخ السيارة ومن الإيرادات وأعمار القطع. يمكنك استعادتها من الإعدادات." />}</>} />
      <StatusControl id={v.id} status={v.status} />
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Panel title="تفاصيل الزيارة"><Details items={[["شكوى العميل", v.complaint], ["العداد عند الدخول", <Km key="k" value={v.mileage} />], ["التشخيص الفني", v.diagnosis], ["الأعمال المنفّذة", v.repair], ["ملاحظات الفني", v.technicianNotes]]} /></Panel>
          {v.parts.length > 0 && <Panel title="قطع الغيار" flush><DataTable caption="قطع الغيار" rows={v.parts} columns={[{ header: "القطعة", cell: (p) => (p.partId ? <Link href={`/parts/${p.partId}`} className="hover:text-amber-hi">{p.name}</Link> : p.name) }, { header: "الكمية", cell: (p) => p.quantity }, { header: "المورد", cell: (p) => p.supplier ?? "-" }, { header: "سعر الشراء", cell: (p) => <Money value={p.unitCost} /> }, { header: "سعر البيع", cell: (p) => <Money value={p.unitPrice} /> }, { header: "الإجمالي", cell: (p) => <Money value={p.lineTotal} />, numeric: true }]} /></Panel>}
          {cost("المصنعية", v.labor)}{cost("مصروفات إضافية", v.expenses)}
        </div>
        <Panel title="حساب الزيارة" className="lg:sticky lg:top-20">
          <dl className="space-y-3">
            {([["قطع الغيار", v.partsTotal], ["المصنعية", v.laborTotal], ["مصروفات إضافية", v.expensesTotal]] as const).map(([k, x]) => <div key={k} className="flex justify-between"><dt className="text-muted">{k}</dt><dd><Money value={x} /></dd></div>)}
            <div className="flex items-baseline justify-between border-t border-line pt-4"><dt>الإجمالي</dt><dd className="text-3xl font-bold text-amber-hi"><Money value={v.total} /></dd></div>
            {can(user.role, "finance.view") && <div className="flex justify-between text-sm text-faint"><dt>ربح الورشة</dt><dd><Money value={v.total - v.partsCost - v.expensesTotal} /></dd></div>}
          </dl>
        </Panel>
      </div>
    </>
  );
}
