import { Store } from "lucide-react";
import { SearchBox } from "@/components/shared/actions";
import { AddSupplier } from "@/components/shared/forms";
import { readParams, type Params } from "@/components/shared/tables";
import { DataTable, Empty, Ltr, Money, PageHeader, Pagination } from "@/components/ui/display";
import { formatDate } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { listSuppliers } from "@/server/services/suppliers";

export const metadata = { title: "الموردون" };
export default async function SuppliersPage({ searchParams }: { searchParams: Params }) {
  await requireUser();
  const { q, page } = await readParams(searchParams);
  const r = listSuppliers({ q, page });
  return (
    <>
      <PageHeader title="الموردون ومحلات قطع الغيار" actions={<AddSupplier />} />
      <div className="mb-4 flex"><SearchBox placeholder="اسم المحل أو رقم الهاتف" /></div>
      <div className="panel">{r.rows.length ? <><DataTable caption="الموردون" rows={r.rows} href={(s) => `/suppliers/${s.id}`} columns={[{ header: "المحل", cell: (s) => s.name }, { header: "الهاتف", cell: (s) => (s.phone ? <Ltr>{s.phone}</Ltr> : "-") }, { header: "عمليات الشراء", cell: (s) => s.purchases }, { header: "آخر شراء", cell: (s) => (s.last ? formatDate(s.last) : "-") }, { header: "إجمالي المشتريات", cell: (s) => <Money value={s.spent} />, numeric: true }]} /><Pagination {...r} params={{ q }} /></> : q ? <Empty icon={Store} title="لا يوجد مورد بهذا الاسم" /> : <Empty icon={Store} title="لا يوجد موردون بعد" action={<AddSupplier />}>يُسجَّل المحل تلقائيًا عند أول عملية شراء منه.</Empty>}</div>
    </>
  );
}
