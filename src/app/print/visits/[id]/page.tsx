import { notFound } from "next/navigation";
import { PrintButton } from "@/components/shared/print-button";
import { Km, Ltr, Money } from "@/components/ui/display";
import { formatDate } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { orNotFound } from "@/server/http/page";
import { getSettings } from "@/server/services/common";
import { getVisit } from "@/server/services/visits";

export const metadata = { title: "فاتورة صيانة" };
/** Paper invoice. Purchase costs and technician notes are internal and never printed. */
export default async function PrintVisit({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const v = orNotFound(() => getVisit(Number(id)), notFound);
  const s = getSettings();
  const lines = [...v.parts.map((p) => ({ key: `p${p.id}`, name: p.name, q: p.quantity as number | null, price: p.unitPrice as number | null, total: p.lineTotal })), ...[...v.labor.map((l) => ({ ...l, key: `l${l.id}` })), ...v.expenses.map((l) => ({ ...l, key: `e${l.id}` }))].map((l) => ({ key: l.key, name: l.description, q: null, price: null, total: l.amount }))];
  const cell = "border-b border-[#d5d7db] px-2 py-2 text-start";
  return (
    <div className="min-h-dvh bg-[#e9eaec] py-8 [color-scheme:light] print:bg-white print:p-0">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] justify-end px-4"><PrintButton /></div>
      <article className="mx-auto max-w-[210mm] bg-white p-6 text-[#16181c] sm:p-10 print:p-0">
        <header className="flex justify-between gap-6 border-b-2 border-[#16181c] pb-5"><div><h1 className="text-2xl font-semibold">{s.workshopName}</h1><p>{s.address}</p>{s.phone && <p><Ltr>{s.phone}</Ltr></p>}</div><div className="text-end"><p className="text-lg font-semibold">فاتورة صيانة</p><p>رقم {v.id}</p><p>{formatDate(v.visitDate)}</p></div></header>
        <section className="grid gap-4 py-5 sm:grid-cols-2 print:grid-cols-2"><div><p className="font-semibold">{v.customer.name}</p><p><Ltr>{v.customer.phone}</Ltr></p></div><div><p className="font-semibold">{v.vehicle.brand} {v.vehicle.model} {v.vehicle.year}</p><p>{v.vehicle.plate && <><bdi>{v.vehicle.plate}</bdi>، </>}<Km value={v.mileage} /></p></div></section>
        {v.repair && <p className="whitespace-pre-line pb-5"><span className="font-semibold">الأعمال:</span> {v.repair}</p>}
        <table className="w-full"><thead><tr className="bg-[#f1f2f4]"><th className={cell}>البند</th><th className={cell}>الكمية</th><th className={cell}>السعر</th><th className={cell}>الإجمالي</th></tr></thead>
          <tbody>{lines.map((l) => <tr key={l.key} className="break-inside-avoid"><td className={cell}>{l.name}</td><td className={cell}>{l.q ?? ""}</td><td className={cell}>{l.price !== null && <Money value={l.price} />}</td><td className={cell}><Money value={l.total} /></td></tr>)}</tbody></table>
        <p className="mt-5 flex justify-between border-t-2 border-[#16181c] pt-3 text-xl font-semibold"><span>الإجمالي</span><Money value={v.total} /></p>
      </article>
    </div>
  );
}
