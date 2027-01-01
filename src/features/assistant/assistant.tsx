"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMileageGuard } from "@/components/shared/forms";
import { CustomerPicker, PartPicker, SupplierInput, vehicleName, VehiclePicker, type CustomerOption } from "@/components/shared/pickers";
import { ReviewConfirm, type ReviewField } from "@/components/shared/review-confirm";
import { VoiceInput } from "@/components/shared/voice";
import { Button, ButtonLink } from "@/components/ui/button";
import { Km, Money, StatusBadge } from "@/components/ui/display";
import { Field, Select, useForm } from "@/components/ui/form";
import { Sheet, useFeedback } from "@/components/ui/overlay";
import { VISIT_DRAFT_KEY } from "@/features/visits/visit-form";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { INTENT_LABEL, type FieldKey, type VoiceAction, type VoiceDraft } from "@/lib/drafts";
import type { comparePrices } from "@/lib/prices";
import type { PartOption } from "@/server/services/parts";
import type { VehicleOption } from "@/server/services/vehicles";
import type { listVisits, VisitDetail } from "@/server/services/visits";

const LABEL: Partial<Record<FieldKey, string>> = {
  name: "الاسم", phone: "رقم الهاتف", address: "العنوان", occupation: "الوظيفة", notes: "ملاحظات", brand: "الماركة", model: "الموديل", year: "سنة الصنع", color: "اللون", plate: "رقم اللوحة", vin: "رقم الشاسيه",
  mileage: "قراءة العداد (كم)", partBrand: "ماركة القطعة", partNumber: "رقم القطعة", category: "الفئة", compatibleVehicle: "السيارة المتوافقة", price: "سعر الشراء (ج.م)", quantity: "الكمية", supplier: "المحل", amount: "القيمة (ج.م)", description: "الوصف",
};
const SHAPE: Record<"create_customer" | "create_vehicle" | "add_part" | "add_labor" | "update_mileage", { required: FieldKey[]; optional: FieldKey[] }> = {
  create_customer: { required: ["name", "phone"], optional: ["address", "occupation", "notes"] },
  create_vehicle: { required: ["brand", "model", "year", "mileage"], optional: ["color", "plate", "vin", "notes"] },
  add_part: { required: ["name", "price", "quantity", "supplier"], optional: ["compatibleVehicle", "partBrand", "partNumber", "category", "notes"] },
  add_labor: { required: ["description", "amount"], optional: [] },
  update_mileage: { required: ["mileage"], optional: [] },
};
const NUMERIC = new Set<FieldKey>(["year", "mileage", "price", "quantity", "amount"]);
type OpenVisit = ReturnType<typeof listVisits>["rows"][number];

function ActionReview({ action, today, customer, onCustomer, onDone, onCancel }: { action: VoiceAction & { intent: keyof typeof SHAPE }; today: string; customer: CustomerOption | null; onCustomer: (c: CustomerOption) => void; onDone: (text: string, href: string) => void; onCancel: () => void }) {
  const { toast } = useFeedback();
  const guard = useMileageGuard();
  const shape = SHAPE[action.intent];
  const keys = [...shape.required, ...shape.optional];
  const f = useForm<Record<string, string>>({ ...Object.fromEntries(keys.map((k) => [k, action.fields[k]?.value ?? ""])), registeredAt: today, purchasedAt: today });
  const [doubts, setDoubts] = useState<ReadonlySet<string>>(new Set(keys.filter((k) => action.fields[k]?.uncertain)));
  // Optional fields that weren't spoken start hidden; they can be brought back.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set(shape.optional.filter((k) => !action.fields[k])));
  const [owner, setOwner] = useState<CustomerOption | null>(null);
  const [vehicle, setVehicle] = useState<VehicleOption | null>(null);
  const [visits, setVisits] = useState<OpenVisit[] | null>(null);
  const [visitId, setVisitId] = useState("");
  const who = owner ?? customer;
  const v = Object.fromEntries(Object.entries(f.values).map(([k, x]) => [k, removed.has(k) ? "" : x]));
  const change = (k: string, x: string) => { f.set({ [k]: x }); setDoubts((d) => new Set([...d].filter((y) => y !== k))); };

  const fields: ReviewField[] = [
    ...(action.intent === "create_vehicle" ? [{ key: "customerId", label: "المالك", required: true, wide: true, control: (p: object) => <CustomerPicker field={p} value={who} onChange={setOwner} /> }] : []),
    ...(action.intent === "update_mileage" ? [{ key: "vehicleId", label: "السيارة", required: true, wide: true, control: (p: object) => <VehiclePicker field={p} value={vehicle} onChange={setVehicle} /> }] : []),
    ...(action.intent === "add_labor" ? [{ key: "visitId", label: "الزيارة المفتوحة", required: true, wide: true, control: (p: object) => (
      <Select {...p} value={visitId} onFocus={() => { if (!visits) api<OpenVisit[]>("GET", "/api/visits").then(setVisits).catch(() => toast("تعذّر تحميل الزيارات", true)); }} onChange={(e) => setVisitId(e.target.value)}>
        <option value="">{visits?.length === 0 ? "لا توجد زيارات مفتوحة الآن" : "اختر الزيارة"}</option>
        {visits?.map((x) => <option key={x.id} value={x.id}>{vehicleName(x)} - {x.customer}</option>)}
      </Select>) }] : []),
    ...keys.map((k): ReviewField => ({
      key: k, label: LABEL[k]!, required: shape.required.includes(k), type: NUMERIC.has(k) ? "number" : k === "notes" ? "textarea" : "text",
      ...(k === "supplier" && { control: (p: object) => <SupplierInput field={p} value={f.values.supplier} onChange={(x) => change("supplier", x)} /> }),
    })),
    ...(action.intent === "add_part" ? [{ key: "purchasedAt", label: "تاريخ الشراء", type: "date" as const, required: true }] : []),
  ];

  const save = () => f.run(async () => {
    switch (action.intent) {
      case "create_customer": {
        const c = await api<CustomerOption>("POST", "/api/customers", v);
        onCustomer(c);
        return onDone(`سُجّل العميل ${c.name}`, `/customers/${c.id}`);
      }
      case "create_vehicle": {
        const r = await api<{ id: number }>("POST", "/api/vehicles", { ...v, customerId: who?.id, currentMileage: v.mileage });
        return onDone("سُجّلت السيارة", `/vehicles/${r.id}`);
      }
      case "add_part": {
        const r = await api<{ id: number }>("POST", "/api/parts", { ...v, purchase: { supplierName: v.supplier, unitPrice: v.price, quantity: v.quantity, purchasedAt: v.purchasedAt } });
        return onDone("سُجّلت القطعة وسعرها", `/parts/${r.id}`);
      }
      case "add_labor":
        if (!visitId) return toast("اختر الزيارة أولًا", true);
        await api("POST", `/api/visits/${visitId}/labor`, { description: v.description, amount: v.amount });
        return onDone("أُضيفت المصنعية إلى الزيارة", `/visits/${visitId}`);
      case "update_mileage":
        if (!vehicle) return toast("اختر السيارة أولًا", true);
        if (await guard((confirmMileage) => api("POST", `/api/vehicles/${vehicle.id}/mileage`, { mileage: v.mileage, confirmMileage }))) onDone("سُجّلت قراءة العداد", `/vehicles/${vehicle.id}`);
    }
  });
  // The API names some fields differently from speech; show its errors on the right box.
  const e = f.errors;
  const errors = { ...e, mileage: e.mileage ?? e.currentMileage, supplier: e["purchase.supplierName"], price: e["purchase.unitPrice"], quantity: e["purchase.quantity"], purchasedAt: e["purchase.purchasedAt"] } as Record<string, string>;
  return <ReviewConfirm title={INTENT_LABEL[action.intent]} source="بيانات من الصوت" fields={fields} values={f.values} uncertain={new Set([...doubts].filter((k) => !removed.has(k)))} errors={errors} removed={removed}
    onChange={change} onToggle={(k, gone) => setRemoved((r) => { const n = new Set(r); if (gone) n.add(k); else n.delete(k); return n; })} onCancel={onCancel} onConfirm={save} saving={f.saving} />;
}

/** A question that matches exactly one record is answered straight away; otherwise the choices are shown. */
function useOnlyMatch<T>(url: string | null, pick: (only: T) => void) {
  const latest = useRef(pick);
  useEffect(() => { latest.current = pick; });
  useEffect(() => {
    let live = true;
    if (url) api<T[]>("GET", url).then((found) => { if (live && found.length === 1) latest.current(found[0]); }).catch(() => {});
    return () => { live = false; };
  }, [url]);
}

function LastVisit({ query }: { query: string }) {
  const [vehicle, setVehicle] = useState<VehicleOption | null>(null);
  const [visit, setVisit] = useState<VisitDetail | null | undefined>();
  const { toast } = useFeedback();
  const pick = async (v: VehicleOption | null) => {
    setVehicle(v); setVisit(undefined);
    if (v) try { setVisit((await api<{ visit: VisitDetail | null }>("GET", `/api/vehicles/${v.id}/last-visit`)).visit); } catch (e) { toast(e instanceof ApiError ? e.message : "حدث خطأ", true); }
  };
  useOnlyMatch<VehicleOption>(query ? `/api/vehicles?q=${encodeURIComponent(query)}` : null, pick);
  return (
    <section className="panel space-y-4 p-5">
      <Field label="آخر صيانة لسيارة">{(p) => <VehiclePicker field={p} value={vehicle} onChange={pick} autoOpen initialText={query} />}</Field>
      {visit === null && <p className="text-muted">لا توجد زيارات مسجّلة لهذه السيارة.</p>}
      {visit && (
        <div className="space-y-2">
          <div className="flex justify-between"><span>{formatDate(visit.visitDate)}، <Km value={visit.mileage} /></span><StatusBadge status={visit.status} /></div>
          <p className="text-muted">{visit.repair || visit.complaint}</p>
          {visit.parts.length > 0 && <p className="text-sm text-muted">القطع: {visit.parts.map((p) => p.name).join("، ")}</p>}
          <div className="flex items-center justify-between"><Money value={visit.total} className="font-semibold" /><ButtonLink size="sm" href={`/visits/${visit.id}`}>فتح الزيارة</ButtonLink></div>
        </div>
      )}
    </section>
  );
}

function ComparePrice({ query }: { query: string }) {
  const [asked] = useState(() => query.replace(/(^|\s)ال(?=\S{3})/g, "$1"));
  const [text, setText] = useState(asked);
  const [id, setId] = useState<number | null>(null);
  const [prices, setPrices] = useState<ReturnType<typeof comparePrices> | undefined>();
  const { toast } = useFeedback();
  const choose = async (o: PartOption) => {
    setText(o.name); setId(o.id);
    try { setPrices((await api<{ prices: ReturnType<typeof comparePrices> }>("GET", `/api/parts/${o.id}`)).prices); } catch (e) { toast(e instanceof ApiError ? e.message : "حدث خطأ", true); }
  };
  useOnlyMatch<PartOption>(asked ? `/api/parts?q=${encodeURIComponent(asked)}` : null, choose);
  return (
    <section className="panel space-y-4 p-5">
      <Field label="مقارنة سعر قطعة" hint="اختر القطعة المحددة، لأن الماركات المختلفة لا تُقارَن بعضها ببعض.">{(p) => <PartPicker field={p} value={text} picked={!!id} onText={(t) => { setText(t); setId(null); setPrices(undefined); }} onPick={choose} autoOpen />}</Field>
      {prices === null && <p className="text-muted">لا توجد مشتريات مسجّلة لهذه القطعة.</p>}
      {prices && <>
        <ul className="divide-y divide-line">{prices.bySupplier.map((s, i) => <li key={s.supplierId} className="flex justify-between py-2.5"><span>{s.supplier}{i === 0 && prices.bySupplier.length > 1 && <span className="ms-2 text-sm text-good">الأرخص حاليًا</span>}</span><Money value={s.latest} /></li>)}</ul>
        <div className="flex items-center justify-between text-sm text-muted"><span>المتوسط <Money value={prices.average} /></span><ButtonLink size="sm" href={`/parts/${id}`}>التفاصيل</ButtonLink></div>
      </>}
    </section>
  );
}

export function Assistant({ open, onClose, today }: { open: boolean; onClose: () => void; today: string }) {
  const router = useRouter();
  const { toast } = useFeedback();
  const [draft, setDraft] = useState<(VoiceDraft & { key: number }) | null>(null);
  const [closed, setClosed] = useState<Record<number, { text: string; href?: string }>>({});
  const [customer, setCustomer] = useState<CustomerOption | null>(null);
  const openCount = draft ? draft.actions.length - Object.keys(closed).length : 0;
  const notes = draft?.actions.filter((a) => a.intent === "visit_notes") ?? [];
  return (
    <Sheet open={open} onClose={onClose} side="end" title="المساعد الصوتي" guard={openCount > 0}>
      <VoiceInput examples={["سجل عميل جديد اسمه أحمد محمد ورقم هاتفه 01012345678", "فلتر زيت لانسر 2017 بسعر 350 جنيه من محل أحمد", "اعرض آخر صيانة للانسر", "قارن سعر فلتر الزيت بين المحلات"]}
        onDraft={(d) => { setDraft({ ...d, key: Date.now() }); setClosed({}); }} />
      {draft && (
        <div key={draft.key} className="page-enter mt-6 space-y-4 border-t border-line pt-5">
          {draft.notice && <p className="text-sm text-warn">{draft.notice}</p>}
          {draft.actions.map((a, i) => {
            const end = (text: string, href?: string) => { setClosed((c) => ({ ...c, [i]: { text, href } })); if (href) { toast(text); router.refresh(); } };
            if (closed[i]) return <div key={i} className="flex items-center justify-between rounded-lg border border-line px-4 py-3 text-sm text-muted"><span>{closed[i].text}</span>{closed[i].href && <ButtonLink size="sm" href={closed[i].href!} onClick={onClose}>فتح</ButtonLink>}</div>;
            if (a.intent === "show_last_visit") return <LastVisit key={i} query={a.fields.query?.value ?? ""} />;
            if (a.intent === "compare_price") return <ComparePrice key={i} query={a.fields.query?.value ?? ""} />;
            if (a.intent === "visit_notes") return a === notes[0] && (
              <section key={i} className="panel p-5"><p className="mb-4">هذه بيانات زيارة. افتح بها زيارة جديدة وراجعها قبل الحفظ.</p>
                <Button variant="primary" onClick={() => { sessionStorage.setItem(VISIT_DRAFT_KEY, JSON.stringify(draft.actions.filter((x) => x.intent === "visit_notes"))); onClose(); location.assign("/visits/new"); }}>فتح زيارة جديدة</Button></section>
            );
            return <ActionReview key={i} action={{ intent: a.intent, fields: a.fields }} today={today} customer={customer} onCustomer={setCustomer} onDone={end} onCancel={() => end(`${INTENT_LABEL[a.intent]}: أُلغيت ولم تُحفظ`)} />;
          })}
        </div>
      )}
    </Sheet>
  );
}
