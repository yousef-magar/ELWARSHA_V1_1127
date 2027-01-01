import { Package } from "lucide-react";
import { FilterSelect, SearchBox } from "@/components/shared/actions";
import { AddPart } from "@/components/shared/forms";
import { readParams, type Params } from "@/components/shared/tables";
import { DataTable, Empty, Money, PageHeader, Pagination } from "@/components/ui/display";
import { formatDate, today } from "@/lib/dates";
import { PART_CATEGORIES } from "@/lib/domain";
import { requireUser } from "@/server/auth/session";
import { listParts } from "@/server/services/parts";

export const metadata = { title: "قطع الغيار" };
export default async function PartsPage({ searchParams }: { searchParams: Params }) {
  await requireUser();
  const { q, page, one } = await readParams(searchParams);
  const category = one("category");
  const r = listParts({ q, page, category });
  return (
    <>
      <PageHeader title="قطع الغيار" actions={<AddPart today={today()} />} />
      <div className="mb-4 flex flex-wrap gap-3"><SearchBox placeholder="اسم القطعة أو الماركة أو الرقم أو السيارة" /><FilterSelect name="category" label="الفئة" options={PART_CATEGORIES.map((c) => ({ value: c, label: c }))} /></div>
      <div className="panel">
        {r.rows.length ? <><DataTable caption="قطع الغيار" rows={r.rows} href={(p) => `/parts/${p.id}`} columns={[
          { header: "القطعة", cell: (p) => p.name }, { header: "الماركة", cell: (p) => p.partBrand ?? "-" }, { header: "متوافقة مع", cell: (p) => p.compatibleVehicle ?? "-" }, { header: "الفئة", cell: (p) => p.category, desktopOnly: true },
          { header: "كمية الشراء", cell: (p) => p.purchased }, { header: "آخر شراء", cell: (p) => (p.lastPurchase ? formatDate(p.lastPurchase) : "-") }, { header: "آخر سعر", cell: (p) => (p.currentPrice === null ? "-" : <Money value={p.currentPrice} />), numeric: true },
        ]} /><Pagination {...r} params={{ q, category }} /></> : q || category ? <Empty icon={Package} title="لا توجد قطع مطابقة للبحث" /> : <Empty icon={Package} title="لا توجد قطع غيار بعد" action={<AddPart today={today()} />}>أضف قطعة بالكتابة أو بالصوت، أو صوّر فاتورة شراء.</Empty>}
      </div>
    </>
  );
}
