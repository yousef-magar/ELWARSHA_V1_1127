"use client";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { fromDraft, useMileageGuard, VehicleForm } from "@/components/shared/forms";
import { CarScan } from "@/components/shared/car-scan";
import { SupplierInput, VehiclePicker, VisitPartPicker, vehicleName } from "@/components/shared/pickers";
import { refreshVocabulary, SpellText } from "@/components/shared/spell";
import { VoiceFill } from "@/components/shared/voice";
import { Button } from "@/components/ui/button";
import { Money, Panel } from "@/components/ui/display";
import { Field, Input, NumberInput, Select, Textarea, useForm } from "@/components/ui/form";
import { Sheet, useFeedback } from "@/components/ui/overlay";
import { api } from "@/lib/api";
import { STATUS_LABEL, VISIT_STATUSES, type VisitStatus } from "@/lib/domain";
import type { VoiceAction } from "@/lib/drafts";
import { toEgp, toPiasters, visitTotals } from "@/lib/money";
import { rowKey as key } from "@/lib/row-key";
import { latinDigits } from "@/lib/text";
import type { VehicleOption } from "@/server/services/vehicles";
import type { FittedPart, VehicleReview, VisitDetail } from "@/server/services/visits";
import { AlreadyFitted, HistoryReview, RepeatWarning, type Answers } from "./history-review";

interface PartLine { key: string; id: number | null; partId: number | null; supplierName: string; name: string; quantity: string; unitPrice: string; unitCost: string; lifespanKm: string; lifespanMonths: string }
interface CostLine { key: string; description: string; amount: string }
interface Values { vehicleId: string; visitDate: string; mileage: string; complaint: string; diagnosis: string; repair: string; technicianNotes: string; status: VisitStatus; parts: PartLine[]; labor: CostLine[]; expenses: CostLine[] }

const str = (v: number | string | null | undefined) => (v == null ? "" : String(v));
const num = (v: string) => { const n = Number(latinDigits(v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n > 0 ? n : 0; };
const blankPart = (): PartLine => ({ key: key(), id: null, partId: null, supplierName: "", name: "", quantity: "1", unitPrice: "", unitCost: "", lifespanKm: "", lifespanMonths: "" });
const blankCost = (description = "", amount = ""): CostLine => ({ key: key(), description, amount });
export const VISIT_DRAFT_KEY = "elwarsha:visit-draft";

function initial(visit: VisitDetail | undefined, vehicle: VehicleOption | undefined, today: string): Values {
  if (!visit) return { vehicleId: str(vehicle?.id), visitDate: today, mileage: "", complaint: "", diagnosis: "", repair: "", technicianNotes: "", status: "pending", parts: [], labor: [], expenses: [] };
  const cost = (c: { id: number; description: string; amount: number }): CostLine => ({ key: str(c.id), description: c.description, amount: str(toEgp(c.amount)) });
  return {
    vehicleId: str(visit.vehicleId), visitDate: visit.visitDate, mileage: str(visit.mileage), complaint: visit.complaint, diagnosis: str(visit.diagnosis), repair: str(visit.repair), technicianNotes: str(visit.technicianNotes), status: visit.status,
    parts: visit.parts.map((p) => ({ key: str(p.id), id: p.id, partId: p.partId, supplierName: p.supplier ?? "", name: p.name, quantity: str(p.quantity), unitPrice: str(toEgp(p.unitPrice)), unitCost: str(toEgp(p.unitCost)), lifespanKm: str(p.lifespanKm), lifespanMonths: str(p.lifespanMonths) })),
    labor: visit.labor.map(cost), expenses: visit.expenses.map(cost),
  };
}

const row = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } };

export function VisitForm({ visit, vehicle: given, today, scan = false }: { visit?: VisitDetail; vehicle?: VehicleOption; today: string; scan?: boolean }) {
  const router = useRouter();
  const { toast, confirm } = useFeedback();
  const guard = useMileageGuard();
  const [vehicle, setVehicle] = useState<VehicleOption | null>(given ?? null);
  const [adding, setAdding] = useState<Record<string, string> | true | null>(null);
  const [fetched, setReview] = useState<{ vehicleId: number; data: VehicleReview } | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const review = vehicle && fetched?.vehicleId === vehicle.id ? fetched.data : null;
  const [openLife, setOpenLife] = useState<string | null>(null);
  const f = useForm<Values>(initial(visit, given, today));
  const v = f.values;

  const reviewId = visit ? null : vehicle?.id ?? null;
  useEffect(() => {
    if (!reviewId) return;
    let live = true;
    api<VehicleReview>("GET", `/api/vehicles/${reviewId}/review`).then((data) => { if (live) setReview({ vehicleId: reviewId, data }); }).catch(() => { if (live) toast("تعذّر تحميل تاريخ السيارة. حدّث الصفحة.", true); });
    return () => { live = false; };
  }, [reviewId, toast]);
  const choose = (x: VehicleOption | null) => { setVehicle(x); setAnswers({}); f.set({ vehicleId: str(x?.id) }); };

  useEffect(() => {
    if (!f.dirty || f.saving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [f.dirty, f.saving]);

  const applyVoice = (actions: VoiceAction[]) => {
    const patch: Partial<Values> = {};
    const doubts: string[] = [];
    let n = 0;
    const parts = [...v.parts];
    const labor = [...v.labor];
    for (const a of actions) {
      if (a.intent === "add_part") {
        const g = (k: "name" | "quantity" | "price" | "supplier") => a.fields[k]?.value ?? "";
        parts.push({ ...blankPart(), name: g("name"), quantity: g("quantity") || "1", unitPrice: g("price"), unitCost: g("price"), supplierName: g("supplier") });
        // One spoken price fills both boxes; the workshop's own cost is a guess until checked.
        doubts.push(`parts.${parts.length - 1}.unitCost`);
        for (const [from, to] of [["name", "name"], ["price", "unitPrice"], ["quantity", "quantity"], ["supplier", "supplierName"]] as const) if (a.fields[from]?.uncertain) doubts.push(`parts.${parts.length - 1}.${to}`);
        n++;
      } else if (a.intent === "add_labor") {
        labor.push(blankCost(a.fields.description?.value ?? "مصنعية", a.fields.amount?.value ?? ""));
        if (a.fields.amount?.uncertain) doubts.push(`labor.${labor.length - 1}.amount`);
        n++;
      } else if (a.intent === "update_mileage" || a.intent === "visit_notes") {
        const d = fromDraft(a.fields, { mileage: "mileage", complaint: "complaint", diagnosis: "diagnosis", repair: "repair", notes: "technicianNotes" });
        Object.assign(patch, d.patch);
        doubts.push(...d.doubts);
        n++;
      }
    }
    if (n) f.fill({ ...patch, ...(parts.length > v.parts.length && { parts }), ...(labor.length > v.labor.length && { labor }) }, doubts);
    return n;
  };
  // Notes dictated to the global assistant arrive here to be reviewed like any other input.
  const loaded = useRef(false);
  useEffect(() => {
    if (loaded.current || visit) return;
    loaded.current = true;
    const raw = sessionStorage.getItem(VISIT_DRAFT_KEY);
    if (!raw) return;
    sessionStorage.removeItem(VISIT_DRAFT_KEY);
    applyVoice(JSON.parse(raw) as VoiceAction[]);
  });

  const patchPart = (i: number, p: Partial<PartLine>) => f.set({ parts: v.parts.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  /** Same part as on an earlier car. Its prices are from that day, so they are flagged for a look. */
  const pickFitted = (i: number, o: FittedPart) => {
    const l = v.parts[i];
    f.fill({ parts: v.parts.map((x, j) => (j === i ? { ...x, partId: o.partId, name: o.name, supplierName: o.supplier ?? x.supplierName, unitPrice: l.unitPrice || str(toEgp(o.unitPrice)), unitCost: str(toEgp(o.unitCost)), lifespanKm: str(o.lifespanKm), lifespanMonths: str(o.lifespanMonths) } : x)) },
      [`parts.${i}.unitCost`, ...(l.unitPrice ? [] : [`parts.${i}.unitPrice`])]);
  };
  const totals = visitTotals({
    parts: v.parts.map((p) => ({ quantity: num(p.quantity), unitPrice: toPiasters(num(p.unitPrice)), unitCost: 0 })),
    labor: v.labor.map((l) => ({ amount: toPiasters(num(l.amount)) })), expenses: v.expenses.map((l) => ({ amount: toPiasters(num(l.amount)) })),
  });

  const now = { at: v.visitDate, km: num(v.mileage) || null };
  const save = f.submit(async () => {
    const silent = review?.installed.filter((p) => !answers[p.id]) ?? [];
    if (silent.length && !(await confirm({ title: "لم تسأل العميل بعد", body: `${silent.map((p) => p.partName).join("، ")}: هل ما زالت تعمل أم استُبدلت؟ تُحسب كفاءة القطعة من هذه الإجابة.`, confirm: "حفظ من دون إجابة" }))) return;
    const checks = review ? review.installed.flatMap((p) => (answers[p.id] ? [{ installationId: p.id, answer: answers[p.id] }] : [])) : [];
    const saved = await guard((confirmMileage) => api<{ id: number }>(visit ? "PUT" : "POST", visit ? `/api/visits/${visit.id}` : "/api/visits", { ...v, checks, confirmMileage }));
    if (!saved) return;
    refreshVocabulary();
    toast(visit ? "عُدّلت الزيارة" : "سُجّلت الزيارة في ملف السيارة");
    router.push(`/visits/${saved.id}`);
    router.refresh();
  });

  const costLines = (name: "labor" | "expenses", title: string, add: string, placeholder: string) => (
    <Panel title={title} action={<Button size="sm" onClick={() => f.set({ [name]: [...v[name], blankCost()] })}><Plus className="size-4" aria-hidden /> {add}</Button>}>
      {!v[name].length && <p className="text-sm text-faint">لا توجد بيانات {title} في هذه الزيارة بعد.</p>}
      <AnimatePresence initial={false}>
        {v[name].map((l, i) => {
          const patch = (p: Partial<CostLine>) => f.set({ [name]: v[name].map((x, j) => (j === i ? { ...x, ...p } : x)) });
          return (
            <motion.div key={l.key} {...row}>
              <div className="flex items-start gap-3 py-2">
                <Field label="الوصف" className="flex-1" {...f.state(`${name}.${i}.description`)}>{(p) => <><Input {...p} value={l.description} placeholder={placeholder} onChange={(e) => patch({ description: e.target.value })} /><SpellText value={l.description} onFix={(description) => patch({ description })} /></>}</Field>
                <Field label="القيمة (ج.م)" className="w-28 sm:w-36" {...f.state(`${name}.${i}.amount`)}>{(p) => <NumberInput {...p} value={l.amount} onChange={(e) => patch({ amount: e.target.value })} />}</Field>
                <Button variant="ghost" size="icon" className="mt-7" aria-label="إزالة السطر" onClick={() => f.set({ [name]: v[name].filter((x) => x.key !== l.key) })}><Trash2 className="size-4" /></Button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </Panel>
  );

  return (
    <>
      {!visit && !vehicle && <CarScan startOpen={scan} onMatch={choose} onAccept={setAdding} />}
      <form onSubmit={save} noValidate className="space-y-5 pb-28 md:pb-24">
        <VoiceFill onActions={applyVoice} examples={["الشكوى صوت في الفرامل", "عداد السيارة 120 ألف كم", "أضف طقم تيل فرامل بسعر 900 جنيه وسجل مصنعية 500 جنيه"]} />
        <Panel title="السيارة والاستقبال">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="السيارة" className="sm:col-span-2" {...f.state("vehicleId")} hint={vehicle ? `آخر قراءة: ${vehicle.currentMileage.toLocaleString("en-US")} كم` : undefined}>
              {(p) => visit
                ? <Input {...p} disabled value={`${vehicleName(visit.vehicle)} - ${visit.customer.name}`} />
                : <VehiclePicker field={p} value={vehicle} onChange={choose} empty={<button type="button" className="link" onClick={() => setAdding(true)}>لا توجد نتائج. تسجيل سيارة جديدة</button>} />}
            </Field>
            <Field label="تاريخ الزيارة" {...f.state("visitDate")}>{(p) => <Input {...p} type="date" {...f.bind("visitDate")} />}</Field>
            <Field label="العداد عند الدخول (كم)" {...f.state("mileage")}>{(p) => <NumberInput {...p} {...f.bind("mileage")} />}</Field>
          </div>
        </Panel>
        {review && vehicle && <HistoryReview key={vehicle.id} review={review} now={now} answers={answers} onAnswer={setAnswers} />}
        <Panel title="العطل الجديد">
          <Field label="شكوى العميل" {...f.state("complaint")}>{(p) => <><Textarea {...p} rows={2} {...f.bind("complaint")} /><SpellText value={v.complaint} onFix={(complaint) => f.set({ complaint })} />{review && <RepeatWarning complaint={v.complaint} review={review} now={now} />}</>}</Field>
        </Panel>
        <Panel title="الفحص والإصلاح">
          <div className="grid gap-4 lg:grid-cols-2">
            <Field label="التشخيص الفني" optional {...f.state("diagnosis")}>{(p) => <><Textarea {...p} {...f.bind("diagnosis")} /><SpellText value={v.diagnosis} onFix={(diagnosis) => f.set({ diagnosis })} /></>}</Field>
            <Field label="الأعمال المنفّذة" optional {...f.state("repair")}>{(p) => <><Textarea {...p} {...f.bind("repair")} /><SpellText value={v.repair} onFix={(repair) => f.set({ repair })} /></>}</Field>
            <Field label="ملاحظات الفني" optional {...f.state("technicianNotes")}>{(p) => <><Textarea {...p} {...f.bind("technicianNotes")} /><SpellText value={v.technicianNotes} onFix={(technicianNotes) => f.set({ technicianNotes })} /></>}</Field>
            <Field label="حالة الزيارة" hint="تُسجَّل القطع كمركّبة ويُحسب الإيراد عند إتمام الإصلاح" {...f.state("status")}>{(p) => <Select {...p} {...f.bind("status")}>{VISIT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</Select>}</Field>
          </div>
        </Panel>
        <Panel title="قطع الغيار" action={<Button size="sm" onClick={() => f.set({ parts: [...v.parts, blankPart()] })}><Plus className="size-4" aria-hidden /> إضافة قطعة</Button>}>
          {!v.parts.length && <p className="text-sm text-faint">لا توجد قطع غيار في هذه الزيارة بعد.</p>}
          {v.parts.map((l, i) => (
            <div key={l.key} className="border-b border-line py-4 first:pt-0 last:border-0 last:pb-0">
              <div className="grid grid-cols-6 items-start gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_4.5rem_7rem_7rem_auto]">
                <Field label="القطعة" className="col-span-6 lg:col-span-1" {...f.state(`parts.${i}.name`)}>
                  {(p) => <><VisitPartPicker field={p} value={l.name} picked={!!l.partId} vehicleId={num(v.vehicleId) || null} visitId={visit?.id}
                    onFitted={(o) => pickFitted(i, o)} placeholder="ابحث أو اكتب اسم القطعة" onText={(name) => patchPart(i, { name, partId: null })}
                    onPick={(o) => { const price = o.currentPrice === null ? "" : str(toEgp(o.currentPrice)); patchPart(i, { partId: o.id, supplierName: l.supplierName || (o.supplier ?? ""), name: [o.name, o.partBrand].filter(Boolean).join(" "), unitPrice: l.unitPrice || price, unitCost: price || l.unitCost, lifespanKm: str(o.lifespanKm), lifespanMonths: str(o.lifespanMonths) }); }} />{!l.partId && <SpellText kind="part" value={l.name} onFix={(name) => patchPart(i, { name })} />}{review && !l.id && <AlreadyFitted name={l.name} review={review} now={now} />}</>}
                </Field>
                <Field label="ما مصدرها؟" className="col-span-6 lg:col-span-1" {...f.state(`parts.${i}.supplierName`)}>{(p) => <><SupplierInput field={p} value={l.supplierName} onChange={(supplierName) => patchPart(i, { supplierName })} /><SpellText kind="supplier" value={l.supplierName} onFix={(supplierName) => patchPart(i, { supplierName })} /></>}</Field>
                <Field label="الكمية" className="col-span-2 lg:col-span-1" {...f.state(`parts.${i}.quantity`)}>{(p) => <NumberInput {...p} value={l.quantity} onChange={(e) => patchPart(i, { quantity: e.target.value })} />}</Field>
                <Field label="سعر البيع" className="col-span-2 lg:col-span-1" {...f.state(`parts.${i}.unitPrice`)}>{(p) => <NumberInput {...p} value={l.unitPrice} onChange={(e) => patchPart(i, { unitPrice: e.target.value })} />}</Field>
                <Field label="سعر الشراء" className="col-span-2 lg:col-span-1" {...f.state(`parts.${i}.unitCost`)}>{(p) => <NumberInput {...p} value={l.unitCost} onChange={(e) => patchPart(i, { unitCost: e.target.value })} />}</Field>
                <div className="col-span-6 flex items-center justify-between gap-1 lg:col-span-1 lg:mt-7">
                  <Button size="sm" variant="ghost" aria-expanded={openLife === l.key} onClick={() => setOpenLife(openLife === l.key ? null : l.key)}>العمر المتوقع <ChevronDown className={`size-4 transition-transform ${openLife === l.key ? "rotate-180" : ""}`} aria-hidden /></Button>
                  <Button variant="ghost" size="icon" aria-label="إزالة القطعة" onClick={() => f.set({ parts: v.parts.filter((x) => x.key !== l.key) })}><Trash2 className="size-4" /></Button>
                </div>
              </div>
              {(openLife === l.key || f.errors[`parts.${i}.lifespanKm`] || f.errors[`parts.${i}.lifespanMonths`]) && (
                <div className="page-enter mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
                  <Field label="بالكيلومتر" optional {...f.state(`parts.${i}.lifespanKm`)}>{(p) => <NumberInput {...p} value={l.lifespanKm} onChange={(e) => patchPart(i, { lifespanKm: e.target.value })} />}</Field>
                  <Field label="بالأشهر" optional {...f.state(`parts.${i}.lifespanMonths`)}>{(p) => <NumberInput {...p} value={l.lifespanMonths} onChange={(e) => patchPart(i, { lifespanMonths: e.target.value })} />}</Field>
                </div>
              )}
            </div>
          ))}
        </Panel>
        <div className="grid items-start gap-5 xl:grid-cols-2">
          {costLines("labor", "مصنعية", "إضافة مصنعية", "مثال: تغيير تيل فرامل")}
          {costLines("expenses", "مصروفات إضافية", "إضافة مصروف", "مثال: سحب السيارة أو خراطة")}
        </div>
        <div className="fixed inset-x-0 bottom-16 z-20 border-t border-line-strong bg-raised/95 px-4 py-3 backdrop-blur md:bottom-0 md:ps-4 lg:px-8">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-end gap-x-6 gap-y-2">
            <div className="hidden gap-5 text-sm text-muted sm:flex"><span>قطع: <Money value={totals.partsTotal} /></span><span>مصنعية: <Money value={totals.laborTotal} /></span><span>مصروفات: <Money value={totals.expensesTotal} /></span></div>
            <div className="me-auto sm:me-0"><span className="text-sm text-muted">الإجمالي</span> <Money value={totals.total} className="text-xl font-semibold text-amber-hi" /></div>
            <Button type="submit" variant="primary" loading={f.saving}>{visit ? "حفظ التعديلات" : "حفظ الزيارة"}</Button>
          </div>
        </div>
      </form>
      <Sheet open={!!adding} onClose={() => setAdding(null)} title="سيارة جديدة">
        <VehicleForm today={today} initial={adding === true || !adding ? undefined : adding} onCancel={() => setAdding(null)} onDone={async (x) => {
          setAdding(null);
          const found = (await api<VehicleOption[]>("GET", "/api/vehicles?q=")).find((o) => o.id === x.id);
          if (found) choose(found);
        }} />
      </Sheet>
    </>
  );
}
