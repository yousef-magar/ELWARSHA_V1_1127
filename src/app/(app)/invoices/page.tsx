import { ReceiptText, ScanLine } from "lucide-react";
import { SearchBox } from "@/components/shared/actions";
import { readParams, type Params } from "@/components/shared/tables";
import { ButtonLink } from "@/components/ui/button";
import { DataTable, Empty, Money, PageHeader, Pagination } from "@/components/ui/display";
import { formatDate } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { listInvoices } from "@/server/services/invoices";

export const metadata = { title: "فواتير الشراء" };
export default async function InvoicesPage({ searchParams }: { searchParams: Params }) {
  await requireUser();
  const { q, page } = await readParams(searchParams);
  const r = listInvoices({ q, page });
  const scan = <ButtonLink href="/invoices/scan" variant="primary"><ScanLine className="size-4" aria-hidden /> فاتورة جديدة</ButtonLink>;
  return (
    <>
      <PageHeader title="فواتير الشراء" actions={scan} />
      <div className="mb-4 flex"><SearchBox placeholder="اسم المحل أو رقم الفاتورة" /></div>
      <div className="panel">{r.rows.length ? <><DataTable caption="فواتير الشراء" rows={r.rows} href={(i) => `/invoices/${i.id}`} columns={[{ header: "المحل", cell: (i) => i.supplier }, { header: "التاريخ", cell: (i) => formatDate(i.invoiceDate) }, { header: "رقم الفاتورة", cell: (i) => i.invoiceNumber ?? "-", desktopOnly: true }, { header: "القطع", cell: (i) => i.items }, { header: "الصورة", cell: (i) => (i.uploadId ? "مرفقة" : "-") }, { header: "الإجمالي", cell: (i) => <Money value={i.itemsTotal} />, numeric: true }]} /><Pagination {...r} params={{ q }} /></> : q ? <Empty icon={ReceiptText} title="لا توجد فاتورة مطابقة للبحث" /> : <Empty icon={ReceiptText} title="لا توجد فواتير بعد" action={scan}>صوّر فاتورة الشراء وراجعها، فتُسجَّل القطع وأسعارها دفعة واحدة.</Empty>}</div>
    </>
  );
}
