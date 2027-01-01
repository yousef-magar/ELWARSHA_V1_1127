"use client";
import { counted } from "@/lib/count";
import { Link2, Plus, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PartPicker, SupplierInput, VehiclePicker } from "@/components/shared/pickers";
import { rowKey } from "@/lib/row-key";
import { SpellText } from "@/components/shared/spell";
import { ReviewConfirm, type ReviewField } from "@/components/shared/review-confirm";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/display";
import { Field, Input, NumberInput, useForm } from "@/components/ui/form";
import { useFeedback } from "@/components/ui/overlay";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { DraftField, InvoiceDraft } from "@/lib/drafts";
import { formatMoney, lineTotal, toEgp, toPiasters } from "@/lib/money";
import { latinDigits } from "@/lib/text";
import type { InvoiceDetail, PartSuggestion } from "@/server/services/invoices";
import type { VehicleOption } from "@/server/services/vehicles";

interface Item { key: string; partId: number | null; name: string; partBrand: string; partNumber: string; compatibleVehicle: string; category: string; quantity: string; unitPrice: string; similar: PartSuggestion[] }
interface Values { supplierName: string; invoiceNumber: string; invoiceDate: string; statedTotal: string; notes: string; items: Item[] }
export interface Scan { draft: InvoiceDraft; suggestions: { exactId: number | null; similar: PartSuggestion[] }[] }

const blank = (): Item => ({ key: rowKey(), partId: null, name: "", partBrand: "", partNumber: "", compatibleVehicle: "", category: "", quantity: "1", unitPrice: "", similar: [] });
const num = (v: string) => { const n = Number(latinDigits(v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n > 0 ? n : 0; };
const link = (p: PartSuggestion) => ({ partId: p.id, name: p.name, partBrand: p.partBrand ?? "", partNumber: p.partNumber ?? "", compatibleVehicle: p.compatibleVehicle ?? "", category: p.category });

function start(today: string, scan?: Scan, invoice?: InvoiceDetail): { values: Values; doubts: string[] } {
  if (invoice) return {
    doubts: [],
    values: {
      supplierName: invoice.supplier.name, invoiceNumber: invoice.invoiceNumber ?? "", invoiceDate: invoice.invoiceDate, statedTotal: invoice.statedTotal === null ? "" : String(toEgp(invoice.statedTotal)), notes: invoice.notes ?? "",
      items: invoice.items.map((i) => ({ key: String(i.id), partId: i.partId, name: i.name, partBrand: i.partBrand ?? "", partNumber: i.partNumber ?? "", compatibleVehicle: i.compatibleVehicle ?? "", category: i.category, quantity: String(i.quantity), unitPrice: String(toEgp(i.unitPrice)), similar: [] })),
    },
  };
  if (!scan) return { doubts: [], values: { supplierName: "", invoiceNumber: "", invoiceDate: today, statedTotal: "", notes: "", items: [blank()] } };
  const d = scan.draft;
  const doubts: string[] = [];
  const take = (path: string, f: DraftField) => { if (f.uncertain) doubts.push(path); return f.value; };
  return {
    doubts,
    values: {
      supplierName: take("supplierName", d.supplierName), invoiceNumber: take("invoiceNumber", d.invoiceNumber), invoiceDate: take("invoiceDate", d.invoiceDate), statedTotal: take("statedTotal", d.statedTotal), notes: "",
      items: d.items.map((i, n) => {
        const s = scan.suggestions[n];
        const exact = s.similar.find((x) => x.id === s.exactId);
        const at = (k: string) => `items.${n}.${k}`;
        return {
          ...blank(), name: take(at("name"), i.name), partBrand: take(at("partBrand"), i.partBrand), partNumber: take(at("partNumber"), i.partNumber), compatibleVehicle: take(at("compatibleVehicle"), i.compatibleVehicle),
          quantity: take(at("quantity"), i.quantity), unitPrice: take(at("unitPrice"), i.unitPrice), similar: s.similar, ...(exact ? { partId: exact.id, category: exact.category } : {}),
        };
      }),
    },
  };
}

function Photo({ id }: { id: string }) {
  const [zoom, setZoom] = useState(1);
  return (
    <aside className="panel overflow-hidden xl:sticky xl:top-20">
      <div className="flex items-center justify-between border-b border-line px-4 py-2">
        <span className="text-sm text-muted">صورة الفاتورة الأصلية</span>
        <div className="flex">
          <Button variant="ghost" size="icon" aria-label="تصغير" disabled={zoom <= 1} onClick={() => setZoom((z) => z - 0.5)}><ZoomOut className="size-5" /></Button>
          <Button variant="ghost" size="icon" aria-label="تكبير" disabled={zoom >= 4} onClick={() => setZoom((z) => z + 0.5)}><ZoomIn className="size-5" /></Button>
        </div>
      </div>
      <div className="max-h-[38dvh] overflow-auto bg-bg xl:max-h-[calc(100dvh-11rem)]" tabIndex={0} aria-label="صورة الفاتورة، مرّر لرؤية بقية الصورة">
        {/* eslint-disable-next-line @next/next/no-img-element -- private, authenticated image */}
        <img src={`/api/uploads/${id}`} alt="الفاتورة الأصلية" className="max-w-none transition-[width] duration-200" style={{ width: `${zoom * 100}%` }} />
      </div>
    </aside>
  );
}

export function InvoiceEditor({ today, uploadId, scan, invoice, notice, onCancel }: { today: string; uploadId?: string | null; scan?: Scan; invoice?: InvoiceDetail; notice?: string; onCancel?: () => void }) {
  const router = useRouter();
  const { toast, confirm } = useFeedback();
  const [begin] = useState(() => start(today, scan, invoice));
  const [vehicle, setVehicle] = useState<VehicleOption | null>(invoice?.vehicle ? { ...invoice.vehicle, customer: "", phone: "" } : null);
  const f = useForm<Values>(begin.values);
  const [doubts, setDoubts] = useState<ReadonlySet<string>>(new Set(begin.doubts));
  const v = f.values;
  const settle = (...paths: string[]) => setDoubts((d) => new Set([...d].filter((x) => !paths.includes(x))));

  const patch = (i: number, p: Partial<Item>) => { f.set({ items: v.items.map((x, j) => (j === i ? { ...x, ...p } : x)) }); settle(...Object.keys(p).map((k) => `items.${i}.${k}`)); };
  const removeItem = (i: number) => {
    f.set({ items: v.items.filter((_, j) => j !== i) });
    // Doubts are keyed by position, so those after the removed row move up.
    setDoubts((d) => new Set([...d].flatMap((x) => {
      const m = /^items\.(\d+)\.(.+)$/.exec(x);
      if (!m) return [x];
      const n = Number(m[1]);
      return n === i ? [] : [`items.${n > i ? n - 1 : n}.${m[2]}`];
    })));
  };
  const sum = v.items.reduce((s, i) => s + lineTotal(num(i.quantity), toPiasters(num(i.unitPrice))), 0);
  const stated = toPiasters(num(v.statedTotal));
  const warnings = [...(notice ? [notice] : []), ...(scan?.draft.warnings ?? []), ...(stated && stated !== sum ? [`مجموع القطع ${formatMoney(sum)} يختلف عن الإجمالي المكتوب ${formatMoney(stated)}.`] : [])];

  const save = () => f.run(async () => {
    if (doubts.size && !(await confirm({ title: "ما زالت هناك قيم تحتاج إلى مراجعة", body: `${counted(doubts.size, "value")} غير مؤكدة في القراءة. هل راجعتها على الصورة؟`, confirm: "راجعتها، احفظ" }))) return;
    const body = { ...v, items: v.items.map(({ similar: _s, key: _k, ...i }) => i), vehicleId: vehicle?.id ?? null, uploadId: uploadId ?? null, source: scan ? "scan" : "manual", confirmed: true };
    const saved = await api<{ id: number }>(invoice ? "PUT" : "POST", invoice ? `/api/invoices/${invoice.id}` : "/api/invoices", body);
    toast("حُفظت الفاتورة، وسُجّلت القطع وأسعارها");
    router.push(`/invoices/${saved.id}`);
    router.refresh();
  });

  const fields: ReviewField[] = [
    { key: "supplierName", label: "المحل / المورد", required: true, control: (p) => <><SupplierInput field={p} value={v.supplierName} onChange={(x) => { f.set({ supplierName: x }); settle("supplierName"); }} /><SpellText kind="supplier" value={v.supplierName} onFix={(x) => { f.set({ supplierName: x }); settle("supplierName"); }} /></> },
    { key: "invoiceDate", label: "تاريخ الفاتورة", type: "date", required: true },
    { key: "invoiceNumber", label: "رقم الفاتورة" },
    { key: "statedTotal", label: "الإجمالي المكتوب في الفاتورة (ج.م)", type: "number" },
    { key: "vehicle", label: "السيارة التي اشتُريت لها القطع", wide: true, control: (p) => <VehiclePicker field={p} value={vehicle} onChange={setVehicle} placeholder="اتركها فارغة إذا كانت مشتريات عامة للورشة" /> },
    { key: "notes", label: "ملاحظات", type: "textarea" },
  ];
  const st = (k: string) => ({ error: f.errors[k], uncertain: doubts.has(k) });

  return (
    <div className={cn("grid items-start gap-5", uploadId && "xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]")}>
      {uploadId && <Photo id={uploadId} />}
      <ReviewConfirm
        sticky title={invoice ? "تعديل الفاتورة" : "بيانات الفاتورة"} source={scan ? "بيانات مقروءة من الصورة" : undefined}
        fields={fields} values={v as unknown as Record<string, string>} uncertain={doubts} errors={f.errors} warnings={warnings}
        onChange={(k, x) => { f.set({ [k]: x }); settle(k); }} onCancel={onCancel ?? (() => router.back())} onConfirm={save} saving={f.saving}
      >
        <div className="mt-6 border-t border-line pt-5">
          <div className="mb-3 flex items-center justify-between"><h4 className="font-semibold">القطع ({v.items.length})</h4><Button size="sm" onClick={() => f.set({ items: [...v.items, blank()] })}><Plus className="size-4" aria-hidden /> إضافة قطعة</Button></div>
          {f.errors.items && <p className="mb-3 text-sm text-bad">{f.errors.items}</p>}
          <ol className="space-y-4">
            {v.items.map((i, n) => (
              <li key={i.key} className="rounded-lg border border-line-strong bg-bg p-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_5.5rem_8rem_2.75rem]">
                  <Field label={`القطعة ${n + 1}`} className="col-span-2 sm:col-span-1" {...st(`items.${n}.name`)}>
                    {(p) => <><PartPicker field={p} value={i.name} picked={!!i.partId} onText={(name) => patch(n, { name, partId: null })} onPick={(o) => patch(n, link(o))} />{!i.partId && <SpellText kind="part" value={i.name} onFix={(name) => patch(n, { name })} />}</>}
                  </Field>
                  <Field label="الكمية" {...st(`items.${n}.quantity`)}>{(p) => <NumberInput {...p} value={i.quantity} onChange={(e) => patch(n, { quantity: e.target.value })} />}</Field>
                  <Field label="سعر الوحدة" {...st(`items.${n}.unitPrice`)}>{(p) => <NumberInput {...p} value={i.unitPrice} onChange={(e) => patch(n, { unitPrice: e.target.value })} />}</Field>
                  <Button variant="ghost" size="icon" className="col-span-2 w-full sm:col-span-1 sm:mt-7 sm:w-11" aria-label={`إزالة القطعة ${n + 1}`} onClick={() => removeItem(n)}><Trash2 className="size-4" /></Button>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <Field label="ماركة القطعة" optional {...st(`items.${n}.partBrand`)}>{(p) => <Input {...p} disabled={!!i.partId} value={i.partBrand} onChange={(e) => patch(n, { partBrand: e.target.value })} />}</Field>
                  <Field label="رقم القطعة" optional {...st(`items.${n}.partNumber`)}>{(p) => <Input {...p} dir="ltr" disabled={!!i.partId} value={i.partNumber} onChange={(e) => patch(n, { partNumber: e.target.value })} />}</Field>
                  <Field label="السيارة المتوافقة" optional {...st(`items.${n}.compatibleVehicle`)}>{(p) => <Input {...p} disabled={!!i.partId} value={i.compatibleVehicle} onChange={(e) => patch(n, { compatibleVehicle: e.target.value })} />}</Field>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  {i.partId
                    ? <span className="flex items-center gap-2 text-good"><Link2 className="size-4" aria-hidden /> سيُضاف السعر إلى سجل قطعة مسجّلة <button type="button" className="link" onClick={() => patch(n, { partId: null })}>إلغاء الربط</button></span>
                    : <span className="flex flex-wrap items-center gap-2 text-faint">{i.similar.length ? "ربما تكون:" : "ستُسجَّل كقطعة جديدة"}{i.similar.slice(0, 3).map((x) => <button key={x.id} type="button" onClick={() => patch(n, link(x))} className="rounded-full border border-line-strong px-3 py-1 text-muted hover:bg-hover hover:text-ink">{[x.name, x.partBrand, x.compatibleVehicle].filter(Boolean).join("، ")}</button>)}</span>}
                  <span className="text-muted">الإجمالي <Money value={lineTotal(num(i.quantity), toPiasters(num(i.unitPrice)))} className="text-ink" /></span>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 flex justify-between border-t border-line pt-4"><span className="text-muted">مجموع القطع</span><Money value={sum} className="text-lg font-semibold" /></p>
        </div>
      </ReviewConfirm>
    </div>
  );
}
