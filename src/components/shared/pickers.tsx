"use client";
import { counted } from "@/lib/count";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { normalize } from "@/lib/text";
import { Combo } from "@/components/ui/combo";
import { Plate } from "@/components/ui/display";
import type { PartOption } from "@/server/services/parts";
import type { FittedPart } from "@/server/services/visits";
import type { VehicleOption } from "@/server/services/vehicles";
import { formatDate } from "@/lib/dates";
import { History, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";

interface Common { autoOpen?: boolean; field?: object; empty?: ReactNode; placeholder?: string; "aria-label"?: string }
const q = (s: string) => encodeURIComponent(s);

export interface CustomerOption { id: number; name: string; phone: string }
export function CustomerPicker({ value, onChange, ...p }: Common & { value: CustomerOption | null; onChange: (c: CustomerOption | null) => void }) {
  const [text, setText] = useState("");
  return (
    <Combo<CustomerOption> {...p} picked={!!value} value={value ? `${value.name} - ${value.phone}` : text} placeholder={p.placeholder ?? "ابحث بالاسم أو رقم الهاتف"}
      onText={(t) => { setText(value ? "" : t); if (value) onChange(null); }} onPick={onChange} keyOf={(c) => c.id}
      search={async (s) => (await api<{ rows: CustomerOption[] }>("GET", `/api/customers?q=${q(s)}`)).rows}
      render={(c) => <div className="flex justify-between gap-3"><span>{c.name}</span><bdi dir="ltr" className="text-sm text-faint">{c.phone}</bdi></div>} />
  );
}

export const vehicleName = (v: { brand: string; model: string; year: number | null }) => [v.brand, v.model, v.year].filter(Boolean).join(" ");
export function VehiclePicker({ value, onChange, initialText = "", ...p }: Common & { value: VehicleOption | null; onChange: (v: VehicleOption | null) => void; initialText?: string }) {
  const [text, setText] = useState(initialText);
  return (
    <Combo<VehicleOption> {...p} picked={!!value} value={value ? [vehicleName(value), value.customer].filter(Boolean).join(" - ") : text} placeholder={p.placeholder ?? "اللوحة أو الموديل أو اسم العميل أو هاتفه"}
      onText={(t) => { setText(value ? "" : t); if (value) onChange(null); }} onPick={onChange} keyOf={(v) => v.id}
      search={(s) => api<VehicleOption[]>("GET", `/api/vehicles?q=${q(s)}`)}
      render={(v) => <div className="flex items-center justify-between gap-3"><div><div>{vehicleName(v)}</div><div className="text-sm text-faint">{v.customer}</div></div><Plate value={v.plate} /></div>} />
  );
}

function PartRow({ o }: { o: PartOption }) {
  return <div className="flex justify-between gap-3"><div>{o.name}<div className="text-sm text-faint">{[o.partBrand, o.compatibleVehicle, o.partNumber].filter(Boolean).join("، ") || o.category}</div></div>{o.currentPrice !== null && <span className="whitespace-nowrap text-sm text-muted">{formatMoney(o.currentPrice)}</span>}</div>;
}
export function PartPicker({ value, picked, onText, onPick, ...p }: Common & { value: string; picked: boolean; onText: (s: string) => void; onPick: (o: PartOption) => void }) {
  return (
    <Combo<PartOption> {...p} value={value} picked={picked} onText={onText} onPick={onPick} keyOf={(o) => o.id} search={(s) => api<PartOption[]>("GET", `/api/parts?q=${q(s)}`)}
      render={(o) => <PartRow o={o} />} />
  );
}

type VisitOption = { fitted: FittedPart } | { part: PartOption };
/** Part box for a visit: what went on cars of the same make and model comes first, then the parts list. */
export function VisitPartPicker({ value, picked, vehicleId, visitId, onText, onPick, onFitted, ...p }: Common & { value: string; picked: boolean; vehicleId: number | null; visitId?: number; onText: (s: string) => void; onPick: (o: PartOption) => void; onFitted: (o: FittedPart) => void }) {
  return (
    <Combo<VisitOption> {...p} key={vehicleId} value={value} picked={picked} onText={onText} onPick={(o) => ("fitted" in o ? onFitted(o.fitted) : onPick(o.part))} keyOf={(o) => ("fitted" in o ? `f${o.fitted.id}` : o.part.id)}
      search={async (s) => {
        const [fitted, parts] = await Promise.all([
          vehicleId ? api<FittedPart[]>("GET", `/api/vehicles/${vehicleId}/fitted?q=${q(s)}${visitId ? `&except=${visitId}` : ""}`).catch(() => []) : [],
          api<PartOption[]>("GET", `/api/parts?q=${q(s)}`),
        ]);
        return [...fitted.map((f) => ({ fitted: f })), ...parts.map((part) => ({ part }))];
      }}
      render={(o) => ("fitted" in o ? <FittedRow f={o.fitted} /> : <PartRow o={o.part} />)} />
  );
}
function FittedRow({ f }: { f: FittedPart }) {
  return (
    <div>
      <div className="flex justify-between gap-3"><span>{f.name}</span><span className="whitespace-nowrap text-sm text-muted">{formatMoney(f.unitCost)}</span></div>
      <p className="text-sm text-amber-hi">{f.supplier ? `من ${f.supplier}` : "من دون مصدر مسجّل"}</p>
      <p className="flex items-start gap-1.5 text-sm text-faint"><History className="mt-1 size-3.5 shrink-0" aria-hidden /><span>{f.sameCar ? "السيارة نفسها" : <>{vehicleName(f)}{f.plate && <> (<bdi>{f.plate}</bdi>)</>}</>}، {formatDate(f.visitDate)}{f.times > 1 && `، وسُجّلت ${counted(f.times, "time")}`}{!f.done && "، والزيارة ما زالت مفتوحة"}</span></p>
      {f.failed > 0 && <p className="text-sm text-bad">تعطّلت من قبل {f.failed > 1 ? counted(f.failed, "time") : "مرة"}</p>}
    </div>
  );
}

export function SupplierInput({ value, onChange, ...p }: Common & { value: string; onChange: (s: string) => void }) {
  return (
    <Combo<{ id: number; name: string }> {...p} value={value} onText={onChange} onPick={(s) => onChange(s.name)} keyOf={(s) => s.id} placeholder={p.placeholder ?? "مثال: محل أحمد"}
      search={async (s) => (await api<{ id: number; name: string }[]>("GET", "/api/suppliers")).filter((x) => normalize(x.name).includes(normalize(s))).slice(0, 8)} render={(s) => s.name} />
  );
}

export function SuggestInput({ value, onChange, options, onAdd, ...p }: Common & { value: string; onChange: (s: string) => void; options: string[]; onAdd?: (name: string) => void }) {
  const name = value.trim();
  const add = onAdd && (!name
    ? <p className="border-t border-line px-3 py-2.5 text-sm text-faint">ليست في القائمة؟ اكتب الاسم وأضفه.</p>
    : !options.some((o) => normalize(o) === normalize(name)) && <button type="button" onClick={() => onAdd(name)} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-start text-amber-hi hover:bg-hover"><Plus className="size-4 shrink-0" aria-hidden /> إضافة «{name}» إلى القائمة</button>);
  return (
    <Combo<string> {...p} footer={add || undefined} value={value} onText={onChange} onPick={onChange} keyOf={(s) => s} render={(s) => s}
      search={(s) => { const n = normalize(s); return options.filter((o) => normalize(o).includes(n) && o !== s).slice(0, 30); }} />
  );
}
