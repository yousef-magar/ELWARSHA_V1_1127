import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/display";
import { InvoiceEditor } from "@/features/invoices/invoice-editor";
import { today } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { orNotFound } from "@/server/http/page";
import { getInvoice } from "@/server/services/invoices";

export const metadata = { title: "تعديل فاتورة" };
export default async function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const invoice = orNotFound(() => getInvoice(Number(id)), notFound);
  return <><PageHeader back={{ href: `/invoices/${id}`, label: "الفاتورة" }} title="تعديل الفاتورة" /><InvoiceEditor today={today()} invoice={invoice} uploadId={invoice.uploadId} /></>;
}
