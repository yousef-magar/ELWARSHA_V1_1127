"use client";
import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, NumberInput, useForm } from "@/components/ui/form";
import { Sheet, useFeedback } from "@/components/ui/overlay";
import { api, ApiError } from "@/lib/api";
import { RESET_WORD } from "@/lib/schemas";

export function WorkshopForm({ settings }: { settings: { workshopName: string; phone: string | null; address: string | null; warnKm: number; warnDays: number } }) {
  const router = useRouter();
  const { toast } = useFeedback();
  const f = useForm({ workshopName: settings.workshopName, phone: settings.phone ?? "", address: settings.address ?? "", warnKm: String(settings.warnKm), warnDays: String(settings.warnDays) });
  return (
    <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={f.submit(async () => { await api("PUT", "/api/settings", f.values); toast("حُفظت الإعدادات"); router.refresh(); })}>
      <Field label="اسم الورشة" {...f.state("workshopName")}>{(p) => <Input {...p} {...f.bind("workshopName")} />}</Field>
      <Field label="هاتف الورشة" optional hint="يظهر في الفاتورة المطبوعة" {...f.state("phone")}>{(p) => <Input {...p} {...f.bind("phone")} dir="ltr" className="text-end" />}</Field>
      <Field label="العنوان" optional className="sm:col-span-2" {...f.state("address")}>{(p) => <Input {...p} {...f.bind("address")} />}</Field>
      <Field label="ذكّرني عندما يتبقى (كم)" {...f.state("warnKm")}>{(p) => <NumberInput {...p} {...f.bind("warnKm")} />}</Field>
      <Field label="أو عندما يتبقى (يوم)" {...f.state("warnDays")}>{(p) => <NumberInput {...p} {...f.bind("warnDays")} />}</Field>
      <div className="sm:col-span-2"><Button type="submit" variant="primary" loading={f.saving}>حفظ الإعدادات</Button></div>
    </form>
  );
}

function usePost() {
  const router = useRouter();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const post = async (url: string, body: unknown, done: string) => {
    setBusy(true);
    try { await api("POST", url, body); toast(done); router.refresh(); } catch (e) { toast(e instanceof ApiError ? e.message : "حدث خطأ", true); } finally { setBusy(false); }
  };
  return { busy, post };
}
export function RestoreButton(target: { entity: string; id: number }) {
  const { busy, post } = usePost();
  return <Button size="sm" loading={busy} onClick={() => post("/api/trash/restore", target, "استُعيد السجل")}>{!busy && <RotateCcw className="size-4" aria-hidden />} استعادة</Button>;
}
export function BackupButton() {
  const { busy, post } = usePost();
  return <Button size="sm" loading={busy} onClick={() => post("/api/backup", {}, "أُنشئت النسخة الاحتياطية")}>إنشاء نسخة الآن</Button>;
}

export function ResetButton({ backups }: { backups: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>إعادة التعيين</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="إعادة تعيين البرنامج"><ResetForm backups={backups} onClose={() => setOpen(false)} /></Sheet>
    </>
  );
}
function ResetForm({ backups, onClose }: { backups: number; onClose: () => void }) {
  const router = useRouter();
  const { toast } = useFeedback();
  const f = useForm({ confirm: "" });
  const [wipe, setWipe] = useState<boolean | null>(null);
  const choices = [
    { value: false, label: "لا، احتفظ بالنسخ", hint: "وسنأخذ نسخة جديدة من بياناتك قبل المسح." },
    { value: true, label: `نعم، احذف جميع النسخ${backups ? ` (${backups})` : ""}`, hint: "التلقائية واليدوية. ولن تكون هناك بعدها أي طريقة لاستعادة بياناتك." },
  ];
  return (
    <form noValidate className="space-y-5" onSubmit={f.submit(async () => {
      await api("POST", "/api/reset", { confirm: f.values.confirm, deleteBackups: wipe });
      toast(wipe ? "أُعيد تعيين البرنامج وحُذفت النسخ" : "أُعيد تعيين البرنامج والنسخ محفوظة");
      onClose();
      router.push("/visits");
      router.refresh();
    })}>
      <p className="text-muted">ستُمسح جميع بيانات العملاء والسيارات والزيارات والقطع والفواتير وصورها والموردين والسجل. وستبقى حسابات الدخول وإعدادات الورشة كما هي.</p>
      <fieldset>
        <legend className="mb-2 font-medium">هل تريد حذف النسخ الاحتياطية السابقة من البرنامج أيضًا؟</legend>
        <div className="space-y-2">{choices.map((c) => (
          <label key={c.label} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line-strong px-4 py-3 hover:bg-hover has-checked:border-amber">
            <input type="radio" name="backups" className="mt-1.5 accent-amber" checked={wipe === c.value} onChange={() => setWipe(c.value)} />
            <span>{c.label}<span className={`block text-sm ${c.value ? "text-bad" : "text-faint"}`}>{c.hint}</span></span>
          </label>
        ))}</div>
      </fieldset>
      <Field label={`للتأكيد، اكتب: ${RESET_WORD}`} {...f.state("confirm")}>{(p) => <Input {...p} {...f.bind("confirm")} autoComplete="off" />}</Field>
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>رجوع</Button>
        <Button type="submit" variant="danger" loading={f.saving} disabled={wipe === null || f.values.confirm.trim() !== RESET_WORD}>مسح جميع البيانات</Button>
      </div>
    </form>
  );
}
