"use client";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, NumberInput, Select, Textarea, useForm } from "@/components/ui/form";
import { Sheet, useFeedback } from "@/components/ui/overlay";
import { api, ApiError } from "@/lib/api";
import { PART_CATEGORIES, type Role } from "@/lib/domain";
import type { DraftFields, FieldKey } from "@/lib/drafts";
import { toEgp } from "@/lib/money";
import { brandNames, modelNames, suggestBrand, suggestColor, suggestModel } from "@/lib/spelling";
import { COLORS } from "@/lib/vehicles-catalog";
import type { InstallationView } from "@/server/services/installations";
import type { spareParts, suppliers, vehicles, customers } from "@/server/db/schema";
import { CustomerPicker, SuggestInput, SupplierInput, type CustomerOption } from "./pickers";
import { CarScan } from "./car-scan";
import { refreshVocabulary, Spell, SpellText, useVocabulary } from "./spell";
import { VoiceFill } from "./voice";

type Row<T extends { $inferSelect: unknown }> = T["$inferSelect"];
type Look = { variant?: "primary" | "secondary" | "ghost"; size?: "md" | "sm" };
type Done<T> = (row: T) => void;
const s = (v: string | number | null | undefined) => (v == null ? "" : String(v));

/** Button that opens a form in a dialog and refreshes the page when it saves. */
export function FormDialog({ label, title, wide, children, ...look }: Look & { label: ReactNode; title: string; wide?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button {...look} onClick={() => setOpen(true)}>{label}</Button>
      <Sheet open={open} onClose={close} title={title} wide={wide}>{children(close)}</Sheet>
    </>
  );
}

function Footer({ saving, onCancel, label = "حفظ" }: { saving: boolean; onCancel: () => void; label?: string }) {
  return <div className="mt-6 flex justify-end gap-2"><Button onClick={onCancel}>إلغاء</Button><Button type="submit" variant="primary" loading={saving}>{label}</Button></div>;
}

/** Maps spoken fields onto a form's own keys. */
export function fromDraft(f: DraftFields, map: Partial<Record<FieldKey, string>>) {
  const patch: Record<string, string> = {};
  const doubts: string[] = [];
  for (const [from, to] of Object.entries(map)) {
    const v = f[from as FieldKey];
    if (v) { patch[to] = v.value; if (v.uncertain) doubts.push(to); }
  }
  return { patch, doubts };
}

export function CustomerForm({ customer, today, onDone, onCancel, initialName = "" }: { customer?: Row<typeof customers>; today: string; onDone: Done<CustomerOption>; onCancel: () => void; initialName?: string }) {
  const { toast, confirm } = useFeedback();
  const f = useForm({ name: customer?.name ?? initialName, phone: s(customer?.phone), address: s(customer?.address), occupation: s(customer?.occupation), notes: s(customer?.notes), registeredAt: customer?.registeredAt ?? today });
  const save = f.submit(async () => {
    const send = (dup = "") => api<CustomerOption>(customer ? "PUT" : "POST", customer ? `/api/customers/${customer.id}` : `/api/customers${dup}`, f.values);
    let row: CustomerOption;
    try { row = await send(); }
    catch (e) {
      if (!(e instanceof ApiError) || e.code !== "DUPLICATE_PHONE") throw e;
      if (!(await confirm({ title: "هذا الرقم مسجّل من قبل", body: `${e.message}. هل تريد تسجيل عميل جديد بالرقم نفسه؟`, confirm: "تسجيل عميل جديد" }))) return;
      row = await send("?allowDuplicate=1");
    }
    toast(customer ? "عُدّلت بيانات العميل" : "سُجّل العميل");
    onDone(row);
  });
  return (
    <form onSubmit={save} noValidate>
      {!customer && <VoiceFill examples={["سجل عميل جديد اسمه أحمد محمد ورقم هاتفه 01012345678"]} onActions={(as) => {
        const a = as.find((x) => x.intent === "create_customer");
        if (!a) return 0;
        const { patch, doubts } = fromDraft(a.fields, { name: "name", phone: "phone", address: "address", occupation: "occupation", notes: "notes" });
        f.fill(patch, doubts);
        return Object.keys(patch).length;
      }} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="الاسم الكامل" {...f.state("name")}>{(p) => <Input {...p} {...f.bind("name")} />}</Field>
        <Field label="رقم الهاتف" {...f.state("phone")}>{(p) => <Input {...p} {...f.bind("phone")} type="tel" dir="ltr" className="text-end" />}</Field>
        <Field label="العنوان" optional {...f.state("address")}>{(p) => <Input {...p} {...f.bind("address")} />}</Field>
        <Field label="الوظيفة" optional {...f.state("occupation")}>{(p) => <Input {...p} {...f.bind("occupation")} />}</Field>
        <Field label="تاريخ التسجيل" {...f.state("registeredAt")}>{(p) => <Input {...p} {...f.bind("registeredAt")} type="date" />}</Field>
        <Field label="ملاحظات" optional className="sm:col-span-2" {...f.state("notes")}>{(p) => <Textarea {...p} {...f.bind("notes")} />}</Field>
      </div>
      <Footer saving={f.saving} onCancel={onCancel} />
    </form>
  );
}

export function VehicleForm({ vehicle, customer, today, onDone, onCancel, initial }: { /** Values already confirmed by the person, e.g. from photos. */ initial?: Record<string, string>; vehicle?: Row<typeof vehicles>; customer?: CustomerOption; today: string; onDone: Done<Row<typeof vehicles>>; onCancel: () => void }) {
  const { toast } = useFeedback();
  const [owner, setOwner] = useState<CustomerOption | null>(customer ?? null);
  const [adding, setAdding] = useState(false);
  const f = useForm({ customerId: s(customer?.id), brand: s(vehicle?.brand), model: s(vehicle?.model), year: s(vehicle?.year), color: s(vehicle?.color), plate: s(vehicle?.plate), vin: s(vehicle?.vin), currentMileage: s(vehicle?.currentMileage), notes: s(vehicle?.notes), ...initial });
  const { catalog } = useVocabulary();
  const pickOwner = (c: CustomerOption | null) => { setOwner(c); f.set({ customerId: s(c?.id) }); };
  const save = f.submit(async () => {
    const row = await api<Row<typeof vehicles>>(vehicle ? "PUT" : "POST", vehicle ? `/api/vehicles/${vehicle.id}` : "/api/vehicles", f.values);
    refreshVocabulary();
    toast(vehicle ? "عُدّلت بيانات السيارة" : "سُجّلت السيارة");
    onDone(row);
  });
  const addName = async (brand: string, model = "") => {
    try {
      const saved = await api<{ brand: string; model: string }>("POST", "/api/catalog", { brand, model });
      refreshVocabulary();
      f.set(model ? { brand: saved.brand, model: saved.model } : { brand: saved.brand });
      toast(`${model ? "الموديل" : "الماركة"} «${model ? saved.model : saved.brand}» في القائمة الآن`);
    } catch (e) { toast(e instanceof ApiError ? e.message : "حدث خطأ", true); }
  };
  return (
    <>
      {!initial && <CarScan onAccept={(v) => f.fill(v)} />}
      <form onSubmit={save} noValidate>
        {!vehicle && <VoiceFill examples={["أضف سيارة لانسر موديل 2017 لون فضي عداد 120 ألف كم"]} onActions={(as) => {
          const a = as.find((x) => x.intent === "create_vehicle") ?? as.find((x) => x.intent === "update_mileage");
          if (!a) return 0;
          const { patch, doubts } = fromDraft(a.fields, { brand: "brand", model: "model", year: "year", color: "color", plate: "plate", vin: "vin", mileage: "currentMileage", notes: "notes" });
          f.fill(patch, doubts);
          return Object.keys(patch).length;
        }} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="العميل (المالك)" className="sm:col-span-2" {...f.state("customerId")} hint={vehicle && "إذا بيعت السيارة فاختر المالك الجديد، وستبقى الزيارات القديمة باسم المالك السابق."}>
            {(p) => <CustomerPicker field={p} value={owner} onChange={pickOwner} empty={<button type="button" className="link" onClick={() => setAdding(true)}>لا توجد نتائج. تسجيل عميل جديد</button>} />}
          </Field>
          <Field label="الماركة" {...f.state("brand")}>{(p) => <><SuggestInput field={p} value={f.values.brand} onChange={(brand) => f.set({ brand })} options={brandNames(catalog)} onAdd={(b) => void addName(b)} /><Spell value={f.values.brand} suggest={(v) => suggestBrand(v, catalog)} onFix={(brand) => f.set({ brand })} /></>}</Field>
          <Field label="الموديل" {...f.state("model")}>{(p) => <><SuggestInput field={p} value={f.values.model} onChange={(model) => f.set({ model })} options={modelNames(f.values.brand, catalog)} onAdd={f.values.brand.trim() ? (m) => void addName(f.values.brand, m) : undefined} /><Spell value={f.values.model} suggest={(v) => suggestModel(v, f.values.brand, catalog)} onFix={(model) => f.set({ model })} /></>}</Field>
          <Field label="سنة الصنع" {...f.state("year")}>{(p) => <NumberInput {...p} {...f.bind("year")} />}</Field>
          <Field label="اللون" optional {...f.state("color")}>{(p) => <><SuggestInput field={p} value={f.values.color} onChange={(color) => f.set({ color })} options={COLORS} /><Spell value={f.values.color} suggest={suggestColor} onFix={(color) => f.set({ color })} /></>}</Field>
          <Field label="رقم اللوحة" optional {...f.state("plate")}>{(p) => <Input {...p} {...f.bind("plate")} placeholder="أ ب ج 1234" />}</Field>
          <Field label="قراءة العداد (كم)" {...f.state("currentMileage")}>{(p) => <NumberInput {...p} {...f.bind("currentMileage")} />}</Field>
          <Field label="رقم الشاسيه" optional className="sm:col-span-2" {...f.state("vin")}>{(p) => <Input {...p} {...f.bind("vin")} dir="ltr" />}</Field>
          <Field label="ملاحظات" optional className="sm:col-span-2" {...f.state("notes")}>{(p) => <Textarea {...p} {...f.bind("notes")} />}</Field>
        </div>
        <Footer saving={f.saving} onCancel={onCancel} />
      </form>
      <Sheet open={adding} onClose={() => setAdding(false)} title="عميل جديد"><CustomerForm today={today} onCancel={() => setAdding(false)} onDone={(c) => { pickOwner(c); setAdding(false); }} /></Sheet>
    </>
  );
}

export function PartForm({ part, today, onDone, onCancel }: { part?: Row<typeof spareParts>; today: string; onDone: Done<{ id: number; existed?: boolean }>; onCancel: () => void }) {
  const { toast } = useFeedback();
  const f = useForm({
    name: s(part?.name), partBrand: s(part?.partBrand), partNumber: s(part?.partNumber), category: part?.category ?? "أخرى", compatibleVehicle: s(part?.compatibleVehicle),
    lifespanKm: s(part?.lifespanKm), lifespanMonths: s(part?.lifespanMonths), notes: s(part?.notes), supplierName: "", unitPrice: "", quantity: "1", purchasedAt: today,
  });
  const save = f.submit(async () => {
    const { supplierName, unitPrice, quantity, purchasedAt, ...fields } = f.values;
    const purchase = !part ? { supplierName, unitPrice, quantity, purchasedAt } : undefined;
    const row = await api<{ id: number; existed?: boolean }>(part ? "PUT" : "POST", part ? `/api/parts/${part.id}` : "/api/parts", { ...fields, purchase });
    toast(part ? "عُدّلت بيانات القطعة" : row.existed ? "القطعة مسجّلة من قبل، وأُضيف الشراء الجديد إلى سجل أسعارها" : "سُجّلت القطعة");
    onDone(row);
  });
  const buy = (k: string) => { const x = f.state(k); return { ...x, error: f.errors[`purchase.${k}`] }; };
  return (
    <form onSubmit={save} noValidate>
      {!part && <VoiceFill examples={["فلتر زيت لانسر 2017 بسعر 350 جنيه من محل أحمد"]} onActions={(as) => {
        const a = as.find((x) => x.intent === "add_part");
        if (!a) return 0;
        const { patch, doubts } = fromDraft(a.fields, { name: "name", partBrand: "partBrand", partNumber: "partNumber", category: "category", compatibleVehicle: "compatibleVehicle", price: "unitPrice", quantity: "quantity", supplier: "supplierName", notes: "notes" });
        f.fill(patch, doubts);
        return Object.keys(patch).length;
      }} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="اسم القطعة" {...f.state("name")}>{(p) => <><Input {...p} {...f.bind("name")} /><SpellText kind="part" value={f.values.name} onFix={(name) => f.set({ name })} /></>}</Field>
        <Field label="السيارة المتوافقة" optional {...f.state("compatibleVehicle")}>{(p) => <Input {...p} {...f.bind("compatibleVehicle")} placeholder="ميتسوبيشي لانسر 2017" />}</Field>
        <Field label="ماركة القطعة" optional hint="تُقارَن الأسعار ضمن الماركة نفسها فقط" {...f.state("partBrand")}>{(p) => <Input {...p} {...f.bind("partBrand")} />}</Field>
        <Field label="رقم القطعة" optional {...f.state("partNumber")}>{(p) => <Input {...p} {...f.bind("partNumber")} dir="ltr" />}</Field>
        <Field label="الفئة" {...f.state("category")}>{(p) => <SuggestInput field={p} value={f.values.category} onChange={(category) => f.set({ category })} options={[...PART_CATEGORIES]} />}</Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="العمر (بالكيلومتر)" optional {...f.state("lifespanKm")}>{(p) => <NumberInput {...p} {...f.bind("lifespanKm")} placeholder="10000" />}</Field>
          <Field label="العمر (بالأشهر)" optional {...f.state("lifespanMonths")}>{(p) => <NumberInput {...p} {...f.bind("lifespanMonths")} placeholder="6" />}</Field>
        </div>
        {!part && (
          <fieldset className="grid gap-4 border-t border-line pt-4 sm:col-span-2 sm:grid-cols-2">
            <legend className="float-start mb-3 w-full font-semibold sm:col-span-2">ما مصدرها وسعرها؟</legend>
            <Field label="المحل / المورد" {...buy("supplierName")}>{(p) => <><SupplierInput field={p} value={f.values.supplierName} onChange={(supplierName) => f.set({ supplierName })} /><SpellText kind="supplier" value={f.values.supplierName} onFix={(supplierName) => f.set({ supplierName })} /></>}</Field>
            <Field label="سعر شراء القطعة (ج.م)" {...buy("unitPrice")}>{(p) => <NumberInput {...p} {...f.bind("unitPrice")} />}</Field>
            <Field label="الكمية" {...buy("quantity")}>{(p) => <NumberInput {...p} {...f.bind("quantity")} />}</Field>
            <Field label="تاريخ الشراء" {...buy("purchasedAt")}>{(p) => <Input {...p} {...f.bind("purchasedAt")} type="date" />}</Field>
          </fieldset>
        )}
        <Field label="ملاحظات" optional className="sm:col-span-2" {...f.state("notes")}>{(p) => <Textarea {...p} {...f.bind("notes")} />}</Field>
      </div>
      <Footer saving={f.saving} onCancel={onCancel} />
    </form>
  );
}

export function PurchaseForm({ partId, price, today, onDone, onCancel }: { partId: number; price: number | null; today: string; onDone: () => void; onCancel: () => void }) {
  const { toast } = useFeedback();
  const f = useForm({ supplierName: "", unitPrice: price === null ? "" : s(toEgp(price)), quantity: "1", purchasedAt: today, notes: "" });
  const save = f.submit(async () => { await api("POST", `/api/parts/${partId}/purchases`, f.values); toast("سُجّل الشراء، والأسعار السابقة محفوظة"); onDone(); });
  return (
    <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
      <Field label="المحل / المورد" {...f.state("supplierName")}>{(p) => <><SupplierInput field={p} value={f.values.supplierName} onChange={(supplierName) => f.set({ supplierName })} /><SpellText kind="supplier" value={f.values.supplierName} onFix={(supplierName) => f.set({ supplierName })} /></>}</Field>
      <Field label="سعر القطعة (ج.م)" {...f.state("unitPrice")}>{(p) => <NumberInput {...p} {...f.bind("unitPrice")} />}</Field>
      <Field label="الكمية" {...f.state("quantity")}>{(p) => <NumberInput {...p} {...f.bind("quantity")} />}</Field>
      <Field label="تاريخ الشراء" {...f.state("purchasedAt")}>{(p) => <Input {...p} {...f.bind("purchasedAt")} type="date" />}</Field>
      <div className="sm:col-span-2"><Footer saving={f.saving} onCancel={onCancel} /></div>
    </form>
  );
}

export function SupplierForm({ supplier, onDone, onCancel }: { supplier?: Row<typeof suppliers>; onDone: Done<{ id: number }>; onCancel: () => void }) {
  const { toast } = useFeedback();
  const f = useForm({ name: s(supplier?.name), phone: s(supplier?.phone), address: s(supplier?.address), notes: s(supplier?.notes) });
  const save = f.submit(async () => { const r = await api<{ id: number }>(supplier ? "PUT" : "POST", supplier ? `/api/suppliers/${supplier.id}` : "/api/suppliers", f.values); toast("حُفظت بيانات المورد"); onDone(r); });
  return (
    <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
      <Field label="اسم المحل" {...f.state("name")}>{(p) => <Input {...p} {...f.bind("name")} />}</Field>
      <Field label="الهاتف" optional {...f.state("phone")}>{(p) => <Input {...p} {...f.bind("phone")} type="tel" dir="ltr" className="text-end" />}</Field>
      <Field label="العنوان" optional className="sm:col-span-2" {...f.state("address")}>{(p) => <Input {...p} {...f.bind("address")} />}</Field>
      <Field label="ملاحظات" optional className="sm:col-span-2" {...f.state("notes")}>{(p) => <Textarea {...p} {...f.bind("notes")} />}</Field>
      <div className="sm:col-span-2"><Footer saving={f.saving} onCancel={onCancel} /></div>
    </form>
  );
}

/** Posts, and if the odometer contradicts history asks before insisting. */
export function useMileageGuard() {
  const { confirm } = useFeedback();
  return async <T,>(send: (confirmMileage: boolean) => Promise<T>): Promise<T | null> => {
    try { return await send(false); }
    catch (e) {
      if (!(e instanceof ApiError) || e.code !== "MILEAGE_CHECK") throw e;
      return (await confirm({ title: "راجع قراءة العداد", body: `${e.message} هل أنت متأكد من صحتها؟`, confirm: "القراءة صحيحة، احفظ" })) ? send(true) : null;
    }
  };
}

export function MileageForm({ vehicleId, current, onDone, onCancel }: { vehicleId: number; current: number; onDone: () => void; onCancel: () => void }) {
  const { toast } = useFeedback();
  const guard = useMileageGuard();
  const f = useForm({ mileage: s(current) });
  const save = f.submit(async () => { if (await guard((confirmMileage) => api("POST", `/api/vehicles/${vehicleId}/mileage`, { ...f.values, confirmMileage }))) { toast("سُجّلت قراءة العداد"); onDone(); } });
  return <form onSubmit={save} noValidate><Field label="قراءة العداد الحالية (كم)" {...f.state("mileage")}>{(p) => <NumberInput {...p} {...f.bind("mileage")} />}</Field><Footer saving={f.saving} onCancel={onCancel} /></form>;
}

export function InstallationForm({ vehicleId, mileage, today, item, onDone, onCancel }: { vehicleId: number; mileage: number; today: string; item?: InstallationView; onDone: () => void; onCancel: () => void }) {
  const { toast } = useFeedback();
  const f = useForm({ partName: s(item?.partName), installedAt: item?.installedAt ?? today, installedMileage: s(item?.installedMileage ?? mileage), lifespanKm: s(item?.lifespanKm), lifespanMonths: s(item?.lifespanMonths), closed: item?.closedAt ? "1" : "" });
  const save = f.submit(async () => {
    if (item) await api("PUT", `/api/installations/${item.id}`, { lifespanKm: f.values.lifespanKm, lifespanMonths: f.values.lifespanMonths, closed: !!f.values.closed });
    else await api("POST", "/api/installations", { ...f.values, vehicleId });
    toast("حُفظت متابعة القطعة");
    onDone();
  });
  return (
    <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
      {!item && <>
        <Field label="القطعة" className="sm:col-span-2" {...f.state("partName")}>{(p) => <Input {...p} {...f.bind("partName")} />}</Field>
        <Field label="تاريخ التركيب" {...f.state("installedAt")}>{(p) => <Input {...p} {...f.bind("installedAt")} type="date" />}</Field>
        <Field label="العداد عند التركيب" {...f.state("installedMileage")}>{(p) => <NumberInput {...p} {...f.bind("installedMileage")} />}</Field>
      </>}
      <Field label="العمر المتوقع (كم)" optional {...f.state("lifespanKm")}>{(p) => <NumberInput {...p} {...f.bind("lifespanKm")} />}</Field>
      <Field label="العمر المتوقع (بالأشهر)" optional {...f.state("lifespanMonths")}>{(p) => <NumberInput {...p} {...f.bind("lifespanMonths")} />}</Field>
      {item && <label className="flex items-center gap-3 sm:col-span-2"><input type="checkbox" className="size-5 accent-amber" checked={!!f.values.closed} onChange={(e) => f.set({ closed: e.target.checked ? "1" : "" })} /> إيقاف متابعة هذه القطعة</label>}
      <p className="text-sm text-faint sm:col-span-2">العمر المتوقع تقدير منك لأغراض التذكير فقط، وليس ضمانًا. يختلف الاستهلاك الفعلي باختلاف القيادة والظروف.</p>
      <div className="sm:col-span-2"><Footer saving={f.saving} onCancel={onCancel} /></div>
    </form>
  );
}

export function UserForm({ user, onDone, onCancel }: { user?: { id: number; name: string; username: string; role: Role; active: boolean }; onDone: () => void; onCancel: () => void }) {
  const { toast } = useFeedback();
  const f = useForm({ name: s(user?.name), username: s(user?.username), password: "", role: user?.role ?? "staff", active: user?.active === false ? "" : "1" });
  const save = f.submit(async () => { await api(user ? "PUT" : "POST", user ? `/api/users/${user.id}` : "/api/users", { ...f.values, active: !!f.values.active }); toast("حُفظ المستخدم"); onDone(); });
  return (
    <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
      <Field label="الاسم" {...f.state("name")}>{(p) => <Input {...p} {...f.bind("name")} />}</Field>
      <Field label="الصلاحية" {...f.state("role")} hint="لا يستطيع الموظف الحذف أو الاطلاع على الأرباح">{(p) => <Select {...p} {...f.bind("role")}><option value="staff">موظف</option><option value="owner">صاحب الورشة</option></Select>}</Field>
      {!user && <Field label="اسم المستخدم (بالإنجليزية)" {...f.state("username")}>{(p) => <Input {...p} {...f.bind("username")} dir="ltr" />}</Field>}
      <Field label={user ? "كلمة مرور جديدة" : "كلمة المرور"} optional={!!user} {...f.state("password")} hint="8 أحرف على الأقل">{(p) => <Input {...p} {...f.bind("password")} type="password" autoComplete="new-password" dir="ltr" />}</Field>
      {user && <label className="flex items-center gap-3 sm:col-span-2"><input type="checkbox" className="size-5 accent-amber" checked={!!f.values.active} onChange={(e) => f.set({ active: e.target.checked ? "1" : "" })} /> الحساب نشط</label>}
      <div className="sm:col-span-2"><Footer saving={f.saving} onCancel={onCancel} /></div>
    </form>
  );
}

/* Ready-made dialog buttons, so server pages can drop them in. */
export function AddCustomer({ today, ...look }: Look & { today: string }) {
  const router = useRouter();
  return <FormDialog variant="primary" {...look} label="عميل جديد" title="عميل جديد">{(close) => <CustomerForm today={today} onCancel={close} onDone={(c) => router.push(`/customers/${c.id}`)} />}</FormDialog>;
}
export function EditCustomer({ customer, today }: { customer: Row<typeof customers>; today: string }) {
  const router = useRouter();
  return <FormDialog label="تعديل" title="تعديل بيانات العميل">{(close) => <CustomerForm customer={customer} today={today} onCancel={close} onDone={() => { close(); router.refresh(); }} />}</FormDialog>;
}
export function AddVehicle({ customer, today, ...look }: Look & { customer?: CustomerOption; today: string }) {
  const router = useRouter();
  return <FormDialog variant="primary" {...look} label="سيارة جديدة" title="سيارة جديدة">{(close) => <VehicleForm customer={customer} today={today} onCancel={close} onDone={(v) => router.push(`/vehicles/${v.id}`)} />}</FormDialog>;
}
export function EditVehicle({ vehicle, customer, today }: { vehicle: Row<typeof vehicles>; customer: CustomerOption; today: string }) {
  const router = useRouter();
  return <FormDialog label="تعديل" title="تعديل بيانات السيارة">{(close) => <VehicleForm vehicle={vehicle} customer={customer} today={today} onCancel={close} onDone={() => { close(); router.refresh(); }} />}</FormDialog>;
}
export function UpdateMileage({ vehicleId, current }: { vehicleId: number; current: number }) {
  const router = useRouter();
  return <FormDialog size="sm" label="تحديث العداد" title="تحديث قراءة العداد">{(close) => <MileageForm vehicleId={vehicleId} current={current} onCancel={close} onDone={() => { close(); router.refresh(); }} />}</FormDialog>;
}
export function TrackPart(p: { vehicleId: number; mileage: number; today: string; item?: InstallationView }) {
  const router = useRouter();
  return <FormDialog size="sm" variant={p.item ? "ghost" : "secondary"} label={p.item ? "ضبط" : "متابعة قطعة مركّبة"} title={p.item ? `عمر ${p.item.partName}` : "متابعة قطعة مركّبة"}>{(close) => <InstallationForm {...p} onCancel={close} onDone={() => { close(); router.refresh(); }} />}</FormDialog>;
}
export function AddPart({ today }: { today: string }) {
  const router = useRouter();
  return <FormDialog variant="primary" wide label="قطعة جديدة" title="قطعة غيار جديدة">{(close) => <PartForm today={today} onCancel={close} onDone={(r) => router.push(`/parts/${r.id}`)} />}</FormDialog>;
}
export function EditPart({ part, today }: { part: Row<typeof spareParts>; today: string }) {
  const router = useRouter();
  return <FormDialog wide label="تعديل" title="تعديل بيانات القطعة">{(close) => <PartForm part={part} today={today} onCancel={close} onDone={() => { close(); router.refresh(); }} />}</FormDialog>;
}
export function AddPurchase({ partId, price, today }: { partId: number; price: number | null; today: string }) {
  const router = useRouter();
  return <FormDialog variant="primary" label="تسجيل شراء" title="عملية شراء جديدة">{(close) => <PurchaseForm partId={partId} price={price} today={today} onCancel={close} onDone={() => { close(); router.refresh(); }} />}</FormDialog>;
}
export function AddSupplier() {
  const router = useRouter();
  return <FormDialog variant="primary" label="مورد جديد" title="مورد جديد">{(close) => <SupplierForm onCancel={close} onDone={(r) => router.push(`/suppliers/${r.id}`)} />}</FormDialog>;
}
export function EditSupplier({ supplier }: { supplier: Row<typeof suppliers> }) {
  const router = useRouter();
  return <FormDialog label="تعديل" title="تعديل بيانات المورد">{(close) => <SupplierForm supplier={supplier} onCancel={close} onDone={() => { close(); router.refresh(); }} />}</FormDialog>;
}
export function UserDialog({ user }: { user?: Parameters<typeof UserForm>[0]["user"] }) {
  const router = useRouter();
  return <FormDialog size="sm" label={user ? "تعديل" : "مستخدم جديد"} title={user ? "تعديل مستخدم" : "مستخدم جديد"}>{(close) => <UserForm user={user} onCancel={close} onDone={() => { close(); router.refresh(); }} />}</FormDialog>;
}
