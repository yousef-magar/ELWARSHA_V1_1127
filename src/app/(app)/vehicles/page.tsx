import { Car } from "lucide-react";
import { SearchBox } from "@/components/shared/actions";
import { AddVehicle } from "@/components/shared/forms";
import { readParams, type Params } from "@/components/shared/tables";
import { CarName } from "@/components/ui/car";
import { DataTable, Empty, Km, PageHeader, Pagination, Plate } from "@/components/ui/display";
import { formatDate, today } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { listVehicles } from "@/server/services/vehicles";

export const metadata = { title: "السيارات" };
export default async function VehiclesPage({ searchParams }: { searchParams: Params }) {
  await requireUser();
  const { q, page } = await readParams(searchParams);
  const r = listVehicles({ q, page });
  return (
    <>
      <PageHeader title="السيارات" actions={<AddVehicle today={today()} />} />
      <div className="mb-4 flex"><SearchBox placeholder="رقم اللوحة أو الموديل أو اسم العميل أو هاتفه" /></div>
      <div className="panel">
        {r.rows.length ? <><DataTable caption="السيارات" rows={r.rows} href={(v) => `/vehicles/${v.id}`} columns={[
          { header: "السيارة", cell: (v) => <CarName car={v} /> }, { header: "اللوحة", cell: (v) => <Plate value={v.plate} /> }, { header: "العميل", cell: (v) => v.customer }, { header: "العداد", cell: (v) => <Km value={v.currentMileage} /> },
          { header: "الزيارات", cell: (v) => v.visits, desktopOnly: true }, { header: "آخر زيارة", cell: (v) => (v.lastVisit ? formatDate(v.lastVisit) : "-") },
        ]} /><Pagination {...r} params={{ q }} /></> : q ? <Empty icon={Car} title="لا توجد سيارة بهذه البيانات">جرّب رقم اللوحة أو هاتف العميل.</Empty> : <Empty icon={Car} title="لا توجد سيارات بعد" action={<AddVehicle today={today()} />}>لكل سيارة ملف كامل يضم زياراتها وقطعها وفواتيرها.</Empty>}
      </div>
    </>
  );
}
