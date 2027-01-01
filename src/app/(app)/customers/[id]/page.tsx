import { Car, Wrench } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/shared/actions";
import { AddVehicle, EditCustomer } from "@/components/shared/forms";
import { visitColumns } from "@/components/shared/tables";
import { CarArt, CarName } from "@/components/ui/car";
import { DataTable, Details, Empty, Km, Ltr, PageHeader, Panel, Plate } from "@/components/ui/display";
import { formatDate, today } from "@/lib/dates";
import { can } from "@/lib/domain";
import { requireUser } from "@/server/auth/session";
import { orNotFound } from "@/server/http/page";
import { customerProfile } from "@/server/services/customers";

export const metadata = { title: "ملف العميل" };
export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { customer: c, vehicles, visits } = orNotFound(() => customerProfile(Number(id)), notFound);
  const now = today();
  return (
    <>
      <PageHeader back={{ href: "/customers", label: "العملاء" }} title={c.name} description={<a className="hover:text-ink" href={`tel:${c.phone}`}><Ltr>{c.phone}</Ltr></a>}
        actions={<><AddVehicle customer={c} today={now} /><EditCustomer customer={c} today={now} />{can(user.role, "records.delete") && <DeleteButton url={`/api/customers/${c.id}`} back="/customers" title={`هل تريد حذف ${c.name}؟`} body="سيُزال العميل من القوائم، ويمكنك استعادته من الإعدادات." />}</>} />
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Panel title="بيانات العميل"><Details items={[["العنوان", c.address], ["الوظيفة", c.occupation], ["تاريخ التسجيل", formatDate(c.registeredAt)], ["ملاحظات", c.notes]]} /></Panel>
        <Panel title="السيارات" flush className="lg:col-span-2">
          {vehicles.length ? <ul className="divide-y divide-line">{vehicles.map((v) => <li key={v.id} className="relative flex items-center gap-4 px-5 py-4 transition-colors hover:bg-raised"><CarArt color={v.color} className="w-24" /><div className="flex-1"><Link href={`/vehicles/${v.id}`} className="font-medium after:absolute after:inset-0 after:content-['']">{v.brand} {v.model} {v.year}</Link><p className="text-sm text-muted">{v.color && `${v.color}، `}<Km value={v.currentMileage} /></p></div><Plate value={v.plate} /></li>)}</ul>
            : <Empty icon={Car} title="لا توجد سيارات لهذا العميل" action={<AddVehicle customer={c} today={now} />} />}
        </Panel>
        <Panel title="سجل الصيانة" flush className="lg:col-span-3">
          {visits.length ? <DataTable caption="سجل الصيانة" rows={visits} href={(v) => `/visits/${v.id}`} columns={visitColumns<(typeof visits)[number]>([{ header: "السيارة", cell: (v) => <CarName car={v} /> }])} /> : <Empty icon={Wrench} title="لا توجد زيارات بعد" />}
        </Panel>
      </div>
    </>
  );
}
