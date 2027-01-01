"use client";
import { Camera, ImageUp, PenLine, ScanLine } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useFeedback } from "@/components/ui/overlay";
import { api, ApiError } from "@/lib/api";
import { InvoiceEditor, type Scan } from "./invoice-editor";

type Step = { at: "pick" } | { at: "reading"; label: string } | { at: "review"; uploadId: string | null; scan?: Scan; notice?: string };

export function Scanner({ today, aiReady }: { today: string; aiReady: boolean }) {
  const router = useRouter();
  const { toast, confirm } = useFeedback();
  const [step, setStep] = useState<Step>({ at: "pick" });
  const [preview, setPreview] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const take = async (f: File | undefined) => {
    if (!f) return;
    setPreview(URL.createObjectURL(f));
    setStep({ at: "reading", label: "جارٍ رفع الصورة..." });
    try {
      const form = new FormData();
      form.append("file", f);
      const { id } = await api<{ id: string }>("POST", "/api/uploads", form);
      if (!aiReady) return setStep({ at: "review", uploadId: id });
      setStep({ at: "reading", label: "جارٍ قراءة الفاتورة، وقد يستغرق ذلك نصف دقيقة..." });
      try { setStep({ at: "review", uploadId: id, scan: await api<Scan>("POST", "/api/ai/invoice", { uploadId: id }) }); }
      // The photo is safe, so a failed reading just becomes manual entry beside it.
      catch (e) { setStep({ at: "review", uploadId: id, notice: `${e instanceof ApiError ? e.message : "تعذّرت القراءة."} الصورة محفوظة، فاكتب البيانات بجانبها.` }); }
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "تعذّر رفع الصورة", true);
      setStep({ at: "pick" });
    }
  };

  if (step.at === "review") {
    const { uploadId, scan, notice } = step;
    return <InvoiceEditor key={uploadId ?? "manual"} today={today} uploadId={uploadId} scan={scan} notice={notice} onCancel={async () => {
      if (!(await confirm({ title: "هل تريد إلغاء الفاتورة؟", body: "لن تُحفظ البيانات ولا الصورة.", confirm: "إلغاء الفاتورة", danger: true }))) return;
      if (uploadId) await api("DELETE", `/api/uploads/${uploadId}`).catch(() => {});
      router.push("/invoices");
    }} />;
  }
  if (step.at === "reading") {
    return (
      <div className="panel mx-auto max-w-lg overflow-hidden" role="status">
        <div className="relative h-96 overflow-hidden bg-bg">
          {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
          {preview && <img src={preview} alt="" className="h-full w-full object-contain opacity-60" />}
          <motion.div className="absolute inset-x-0 h-0.5 bg-amber shadow-[0_0_24px_6px_rgb(255_143_43/0.45)]" initial={{ top: "0%" }} animate={{ top: ["0%", "100%", "0%"] }} transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }} />
        </div>
        <p className="p-5 text-center">{step.label}</p>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-2xl">
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}
        className={`rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors ${over ? "border-amber bg-amber/5" : "border-line-strong bg-panel"}`}>
        <ScanLine className="mx-auto mb-4 size-12 text-amber" strokeWidth={1.5} aria-hidden />
        <h2 className="text-xl font-semibold">صوّر الفاتورة أو ارفع صورتها</h2>
        <p className="mx-auto mt-2 max-w-md text-muted">مطبوعة أو بخط اليد. ضع الورقة على سطح مستوٍ في إضاءة جيدة، واحرص على وضوح الأرقام.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button variant="primary" onClick={() => camera.current?.click()}><Camera className="size-5" aria-hidden /> فتح الكاميرا</Button>
          <Button onClick={() => file.current?.click()}><ImageUp className="size-5" aria-hidden /> اختيار صورة</Button>
        </div>
        <input ref={camera} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
        <p className="mt-5 text-sm text-faint">JPG أو PNG أو WebP، بحد أقصى 15 ميجابايت</p>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className={`max-w-md text-sm ${aiReady ? "text-muted" : "text-warn"}`}>{aiReady ? "تُرسَل الصورة إلى خدمة Claude لقراءتها، ثم تراجع جميع البيانات بنفسك قبل الحفظ." : "القراءة التلقائية غير مفعّلة (تحتاج إلى مفتاح API). ارفع الصورة واكتب البيانات بجانبها، وستُحفظ الصورة مع الفاتورة."}</p>
        <Button variant="ghost" onClick={() => setStep({ at: "review", uploadId: null })}><PenLine className="size-4" aria-hidden /> فاتورة من دون صورة</Button>
      </div>
    </div>
  );
}
