"use client";
import { Camera, CarFront, ImageUp, ScanLine, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, useFeedback } from "@/components/ui/overlay";
import { Plate } from "@/components/ui/display";
import { api, ApiError } from "@/lib/api";
import type { FieldKey, VehicleDraft } from "@/lib/drafts";
import type { VehicleOption } from "@/server/services/vehicles";
import { vehicleName } from "./pickers";
import { useVocabulary } from "./spell";
import { ReviewConfirm, type ReviewField } from "./review-confirm";

const FIELDS: ReviewField[] = [
  { key: "brand", label: "الماركة" }, { key: "model", label: "الموديل" }, { key: "color", label: "اللون" }, { key: "plate", label: "رقم اللوحة" },
  { key: "year", label: "سنة الصنع", type: "number" }, { key: "vin", label: "رقم الشاسيه", wide: true },
];
const MAX = 4;
type Values = Record<string, string>;
interface Result { values: Values; uncertain: Set<string>; warnings: string[]; match: VehicleOption | null }

/**
 * Photos of the car, its plate or its chassis number fill the vehicle's boxes.
 * The person answers "is this right?" first, and the form's own save comes after that.
 */
export function CarScan({ onAccept, onMatch, startOpen = false }: { onAccept: (v: Values) => void; onMatch?: (v: VehicleOption) => void; startOpen?: boolean }) {
  const { toast } = useFeedback();
  const { ai } = useVocabulary();
  const [open, setOpen] = useState(startOpen);
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const run = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => { run.current?.abort(); urls.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

  const reset = () => { run.current?.abort(); photos.forEach((p) => URL.revokeObjectURL(p.url)); urls.current = []; setPhotos([]); setResult(null); setBusy(false); };
  const close = () => { reset(); setOpen(false); };
  const add = (list: FileList | null) => {
    const room = MAX - photos.length;
    const files = [...(list ?? [])];
    if (files.length > room) toast(`الحد الأقصى ${MAX} صور`, true);
    const next = files.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }));
    urls.current.push(...next.map((n) => n.url));
    setPhotos([...photos, ...next]);
  };
  const read = async () => {
    const form = new FormData();
    photos.forEach((p) => form.append("photos", p.file));
    const c = (run.current = new AbortController());
    setBusy(true);
    try {
      const { draft, match } = await api<{ draft: VehicleDraft; match: VehicleOption | null }>("POST", "/api/ai/vehicle", form, c.signal);
      const got = Object.entries(draft.fields) as [FieldKey, { value: string; uncertain: boolean }][];
      setResult({ values: Object.fromEntries(got.map(([k, f]) => [k, f.value])), uncertain: new Set(got.filter(([, f]) => f.uncertain).map(([k]) => k)), warnings: draft.warnings, match });
    } catch (e) {
      if (c.signal.aborted) return;
      // Nothing was read, but the photos can still be copied from by eye.
      setResult({ values: {}, uncertain: new Set(), warnings: [`${e instanceof ApiError ? e.message : "تعذّرت القراءة."} اكتب البيانات من الصورة.`], match: null });
    } finally { if (!c.signal.aborted) setBusy(false); }
  };
  const change = (k: string, v: string) => setResult((r) => r && { ...r, values: { ...r.values, [k]: v }, uncertain: new Set([...r.uncertain].filter((x) => x !== k)) });

  const strip = (big: boolean) => (
    <ul className={`flex gap-3 overflow-x-auto pb-1 ${big ? "mb-5" : "mt-5 justify-center"}`}>
      {photos.map((p, i) => (
        <li key={p.url} className="relative shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
          <a href={p.url} target="_blank" rel="noreferrer" title="تكبير الصورة"><img src={p.url} alt={`صورة ${i + 1}`} className={`rounded-lg border border-line-strong object-cover ${big ? "h-40 sm:h-52" : "size-24"}`} /></a>
          {!big && !busy && <button type="button" aria-label={`إزالة الصورة ${i + 1}`} onClick={() => { URL.revokeObjectURL(p.url); setPhotos(photos.filter((x) => x !== p)); }} className="absolute -end-2 -top-2 grid size-8 place-items-center rounded-full border border-line-strong bg-raised"><X className="size-4" /></button>}
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-amber/35 bg-amber/5 px-4 py-3">
        <CarFront className="size-6 shrink-0 text-amber" strokeWidth={1.6} aria-hidden />
        <p className="min-w-0 flex-1 basis-52 text-sm text-muted"><b className="font-semibold text-ink">صوّر بدلًا من الكتابة.</b> صوّر رقم الشاسيه والسيارة، ثم راجع البيانات قبل تعبئتها.</p>
        <Button onClick={() => setOpen(true)}><Camera className="size-4 text-amber" aria-hidden /> تصوير السيارة</Button>
      </div>
      <Sheet open={open} onClose={close} title="بيانات السيارة من الصورة" wide guard={!!result}>
        {result ? <>
          {strip(true)}
          {result.match && onMatch && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-good/40 bg-good/8 px-4 py-3">
              <div><p className="font-semibold">هذه السيارة مسجّلة لديك</p><p className="flex flex-wrap items-center gap-2 text-sm text-muted">{vehicleName(result.match)}، {result.match.customer} <Plate value={result.match.plate} /></p></div>
              <Button variant="primary" onClick={() => { onMatch(result.match!); close(); }}>نعم، هذه هي</Button>
            </div>
          )}
          <ReviewConfirm title="هل هذه المعلومات صحيحة؟" source={Object.keys(result.values).length ? "بيانات مقروءة من الصورة" : undefined} fields={FIELDS} values={result.values} uncertain={result.uncertain} errors={{}} warnings={result.warnings}
            onChange={change} onCancel={close} confirmLabel="صحيحة، املأ الخانات" blocked={!Object.values(result.values).some((v) => v.trim())}
            onConfirm={() => { onAccept(Object.fromEntries(Object.entries(result.values).filter(([, v]) => v.trim()))); close(); }}>
            <button type="button" className="link mt-4 min-h-9 text-sm" onClick={reset}>تصوير من جديد</button>
          </ReviewConfirm>
        </> : (
          <div className="text-center">
            <ScanLine className="mx-auto mb-3 size-11 text-amber" strokeWidth={1.5} aria-hidden />
            <p className="mx-auto max-w-md text-muted">{ai ? "صوّر السيارة من الأمام أو الخلف لقراءة الماركة واللون واللوحة، وصوّر رقم الشاسيه من مسافة قريبة." : "صوّر رقم الشاسيه أفقيًا من مسافة قريبة، فمنه نعرف الماركة. وصوّر السيارة من الجانب لمعرفة اللون. أما اللوحة والموديل فتكتبهما من الصورة."} بحد أقصى {MAX} صور معًا.</p>
            {photos.length > 0 && strip(false)}
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button onClick={() => camera.current?.click()} disabled={busy || photos.length >= MAX}><Camera className="size-5" aria-hidden /> فتح الكاميرا</Button>
              <Button onClick={() => gallery.current?.click()} disabled={busy || photos.length >= MAX}><ImageUp className="size-5" aria-hidden /> اختيار صور</Button>
              {photos.length > 0 && <Button variant="primary" loading={busy} onClick={read}>{busy ? "جارٍ قراءة الصور..." : "قراءة البيانات"}</Button>}
            </div>
            <input ref={camera} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
            <input ref={gallery} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
            <p className="mt-5 text-sm text-faint">{ai ? "تُرسَل الصور إلى خدمة Claude لقراءتها، ولا تُحفظ في البرنامج." : "القراءة مجانية وتتم على جهاز الورشة نفسه. لا تخرج الصور منه ولا تُحفظ."}</p>
          </div>
        )}
      </Sheet>
    </>
  );
}
