import { FileImage, Gauge as GaugeIcon, Package, Wrench } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/shared/actions";
import { EditVehicle, TrackPart, UpdateMileage } from "@/components/shared/forms";
import { lifeText, lifeTone } from "@/components/shared/reminder-list";
import { visitColumns } from "@/components/shared/tables";
import { ButtonLink } from "@/components/ui/button";
import { MileageChart } from "@/components/ui/charts";
import { CarArt } from "@/components/ui/car";
import { Odometer } from "@/components/ui/dial";
import { DataTable, Details, Empty, Gauge, Km, Ltr, Money, PageHeader, Panel, Plate } from "@/components/ui/display";
import { Tabs } from "@/components/ui/motion";
import { formatDate, today } from "@/lib/dates";
import { can } from "@/lib/domain";
import { requireUser } from "@/server/auth/session";
import { orNotFound } from "@/server/http/page";
import { vehicleProfile } from "@/server/services/vehicles";

export const metadata = { title: "ملف السيارة" };
export default async function VehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const p = orNotFound(() => vehicleProfile(Number(id)), notFound);
  const { vehicle: v, customer: c } = p;
  const now = today();
  const spent = p.visits.reduce((s, x) => s + x.total, 0);
  const active = p.installations.filter((i) => i.active);
  const costs = [...p.labor.map((l) => ({ ...l, id: `l${l.id}`, kind: "مصنعية" })), ...p.expenses.map((l) => ({ ...l, id: `e${l.id}`, kind: "مصروف إضافي" }))].sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  return (
    <>
      <PageHeader back={{ href: "/vehicles", label: "السيارات" }} title={<span className="flex flex-wrap items-center gap-4">{v.brand} {v.model} {v.year}<Plate value={v.plate} /></span>}
        description={<><Link href={`/customers/${c.id}`} className="link">{c.name}</Link> <Ltr className="ms-2">{c.phone}</Ltr></>}
        actions={<><ButtonLink href={`/visits/new?vehicle=${v.id}`} variant="primary"><Wrench className="size-4" aria-hidden /> زيارة جديدة</ButtonLink><EditVehicle vehicle={v} customer={c} today={now} />{can(user.role, "records.delete") && <DeleteButton url={`/api/vehicles/${v.id}`} back="/vehicles" title="هل تريد حذف السيارة؟" body="ستُزال السيارة من القوائم، ويمكنك استعادتها من الإعدادات." />}</>} />
      <div className="mb-5 grid items-start gap-5 lg:grid-cols-3">
        <Panel title="بيانات السيارة" action={<UpdateMileage vehicleId={v.id} current={v.currentMileage} />}>
          <div className="cluster -mx-5 -mt-5 mb-5 overflow-hidden border-b border-line px-5 pb-5 pt-6"><CarArt color={v.color} lights className="mb-5 w-full" /><Odometer value={v.currentMileage} className="text-center" /></div>
          <Details items={[["اللون", v.color], ["رقم الشاسيه", v.vin && <Ltr>{v.vin}</Ltr>], ["عدد الزيارات", p.visits.length], ["إجمالي الصيانة", <Money key="m" value={spent} />], ["ملاحظات", v.notes]]} />
        </Panel>
        <Panel title="عمر القطع المركّبة" flush className="lg:col-span-2" action={<TrackPart vehicleId={v.id} mileage={v.currentMileage} today={now} />}>
          {active.length ? <>
            <ul className="grid sm:grid-cols-2">{active.map((i) => <li key={i.id} className="flex items-center gap-3 border-b border-line px-5 py-3"><Gauge ratio={i.life.usedRatio} tone={lifeTone(i.life.state)} /><div className="min-w-0 flex-1"><p className="truncate font-medium">{i.partName}{i.supplier && <span className="font-normal text-muted"> من {i.supplier}</span>}</p><p className={`text-sm ${i.life.state === "due" ? "text-bad" : i.life.state === "soon" ? "text-warn" : "text-muted"}`}>{lifeText(i)}</p><p className="text-sm text-faint">رُكّبت {formatDate(i.installedAt)} عند <Km value={i.installedMileage} /></p></div><TrackPart vehicleId={v.id} mileage={v.currentMileage} today={now} item={i} /></li>)}</ul>
            <p className="px-5 py-3 text-sm text-faint">العمر تقديري وفق الأرقام التي سجّلتها وآخر قراءة للعداد، وليس موعدًا مؤكدًا للتغيير.</p>
          </> : <Empty icon={GaugeIcon} title="لا توجد قطع قيد المتابعة">تظهر القطع هنا عند اكتمال زيارة تتضمن قطعًا.</Empty>}
        </Panel>
      </div>
      <Tabs tabs={[
        { id: "visits", label: "الزيارات", count: p.visits.length, content: p.visits.length ? <DataTable caption="زيارات السيارة" rows={p.visits} href={(x) => `/visits/${x.id}`} columns={visitColumns()} /> : <Empty icon={Wrench} title="لا توجد زيارات بعد" action={<ButtonLink href={`/visits/new?vehicle=${v.id}`} variant="primary">تسجيل أول زيارة</ButtonLink>} /> },
        { id: "parts", label: "القطع", count: p.parts.length, content: p.parts.length ? <DataTable caption="القطع المستخدمة" rows={p.parts} href={(x) => `/visits/${x.visitId}`} columns={[{ header: "القطعة", cell: (x) => x.name }, { header: "التاريخ", cell: (x) => formatDate(x.visitDate) }, { header: "الكمية", cell: (x) => x.quantity }, { header: "المورد", cell: (x) => x.supplier ?? "-" }, { header: "سعر الشراء", cell: (x) => <Money value={x.unitCost} /> }, { header: "إجمالي البيع", cell: (x) => <Money value={x.lineTotal} />, numeric: true }]} /> : <Empty icon={Package} title="لم تُركّب أي قطع بعد" /> },
        { id: "costs", label: "المصنعية والمصروفات", count: costs.length, content: costs.length ? <DataTable caption="المصنعية والمصروفات" rows={costs} href={(x) => `/visits/${x.visitId}`} columns={[{ header: "الوصف", cell: (x) => x.description }, { header: "النوع", cell: (x) => x.kind }, { header: "التاريخ", cell: (x) => formatDate(x.visitDate) }, { header: "القيمة", cell: (x) => <Money value={x.amount} />, numeric: true }]} /> : <Empty icon={Wrench} title="لا توجد مصنعية أو مصروفات بعد" /> },
        { id: "invoices", label: "فواتير الشراء", count: p.invoices.length, content: p.invoices.length ? <DataTable caption="فواتير الشراء" rows={p.invoices} href={(x) => `/invoices/${x.id}`} columns={[{ header: "المورد", cell: (x) => x.supplier }, { header: "التاريخ", cell: (x) => formatDate(x.invoiceDate) }, { header: "الصورة", cell: (x) => (x.uploadId ? "مرفقة" : "-") }, { header: "الإجمالي", cell: (x) => <Money value={x.itemsTotal} />, numeric: true }]} /> : <Empty icon={FileImage} title="لا توجد فواتير مرتبطة بالسيارة">اختر السيارة عند تسجيل فاتورة الشراء لتظهر الفاتورة هنا.</Empty> },
        { id: "mileage", label: "العداد", count: p.mileage.length, content: <div className="p-5"><MileageChart data={p.mileage} /></div> },
      ]} />
    </>
  );
}
