import { Users } from "lucide-react";
import { SearchBox } from "@/components/shared/actions";
import { AddCustomer } from "@/components/shared/forms";
import { readParams, type Params } from "@/components/shared/tables";
import { DataTable, Empty, Ltr, PageHeader, Pagination } from "@/components/ui/display";
import { formatDate, today } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { listCustomers } from "@/server/services/customers";

export const metadata = { title: "العملاء" };
export default async function CustomersPage({ searchParams }: { searchParams: Params }) {
  await requireUser();
  const { q, page } = await readParams(searchParams);
  const r = listCustomers({ q, page });
  return (
    <>
      <PageHeader title="العملاء" actions={<AddCustomer today={today()} />} />
      <div className="mb-4 flex"><SearchBox placeholder="ابحث بالاسم أو رقم الهاتف" /></div>
      <div className="panel">
        {r.rows.length ? <><DataTable caption="العملاء" rows={r.rows} href={(c) => `/customers/${c.id}`} columns={[
          { header: "الاسم", cell: (c) => c.name }, { header: "الهاتف", cell: (c) => <Ltr>{c.phone}</Ltr> }, { header: "السيارات", cell: (c) => c.vehicles }, { header: "الزيارات", cell: (c) => c.visits },
          { header: "آخر زيارة", cell: (c) => (c.lastVisit ? formatDate(c.lastVisit) : "-") }, { header: "مسجّل منذ", cell: (c) => formatDate(c.registeredAt), desktopOnly: true },
        ]} /><Pagination {...r} params={{ q }} /></> : q ? <Empty icon={Users} title="لا يوجد عميل بهذه البيانات">جرّب جزءًا من الاسم أو رقم الهاتف.</Empty> : <Empty icon={Users} title="لا يوجد عملاء بعد" action={<AddCustomer today={today()} />}>سجّل أول عميل، ثم أضف سيارته.</Empty>}
      </div>
    </>
  );
}
