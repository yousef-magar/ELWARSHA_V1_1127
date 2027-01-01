"use client";
import { counted } from "@/lib/count";
import { History, MessageCircleQuestion, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Km, Money, Panel } from "@/components/ui/display";
import { cn } from "@/lib/cn";
import { daysBetween, formatDate } from "@/lib/dates";
import { PART_ANSWER_LABEL, PART_ANSWERS, type PartAnswer } from "@/lib/domain";
import { relatedHistory, since } from "@/lib/faults";
import { didYouMean } from "@/lib/spelling";
import { normalize } from "@/lib/text";
import type { VehicleReview } from "@/server/services/visits";

export type Answers = Record<number, PartAnswer>;
interface Now { at: string; km: number | null }

/** Shown as soon as a car is picked: what it came in for before, and whether earlier parts are still on it. */
export function HistoryReview({ review, now, answers, onAnswer }: { review: VehicleReview; now: Now; answers: Answers; onAnswer: (a: Answers) => void }) {
  const [all, setAll] = useState(false);
  if (!review.visits.length && !review.installed.length) return <p className="rounded-xl border border-line px-5 py-3.5 text-sm text-muted">هذه أول زيارة للسيارة، ولا توجد أعطال سابقة للمراجعة.</p>;
  const shown = all ? review.visits : review.visits.slice(0, 3);
  const open = review.installed.filter((p) => !answers[p.id]);
  return (
    <Panel title={<span className="flex items-center gap-2"><History className="size-5 text-amber" aria-hidden /> راجع السيارة قبل تسجيل العطل الجديد</span>} flush>
      {review.installed.length > 0 && (
        <section className="border-b border-line px-5 py-4" aria-label="أسئلة للعميل">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-semibold"><MessageCircleQuestion className="size-5 text-amber" aria-hidden /> اسأل العميل: هل ما زالت هذه القطع تعمل؟</h3>
            {open.length > 1 && <Button size="sm" onClick={() => onAnswer({ ...answers, ...Object.fromEntries(open.map((p) => [p.id, "working" as const])) })}>جميعها ما زالت تعمل</Button>}
          </div>
          <ul className="mt-2 divide-y divide-line">
            {review.installed.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{p.partName} <span className="font-normal text-muted">{p.supplier ? `من ${p.supplier}` : p.visitId ? <a href={`/visits/${p.visitId}/edit`} target="_blank" rel="noreferrer" className="link text-sm">المصدر غير مسجّل، سجّله</a> : "المورد غير مسجّل"}</span></p>
                  <p className="text-sm text-faint">رُكّبت {since({ at: p.installedAt, km: p.installedMileage }, now)}{p.unitCost ? <>، بسعر <Money value={p.unitCost} /></> : null}{p.lastCheck && `، آخر سؤال ${formatDate(p.lastCheck.checkedAt)}`}</p>
                </div>
                <div role="group" aria-label={`حالة ${p.partName}`} className="flex gap-1 rounded-lg border border-line-strong p-1">
                  {PART_ANSWERS.map((a) => {
                    const on = answers[p.id] === a;
                    return <button key={a} type="button" aria-pressed={on} onClick={() => { const next = { ...answers }; if (on) delete next[p.id]; else next[p.id] = a; onAnswer(next); }}
                      className={cn("min-h-9 rounded-md px-3 text-sm transition-colors", !on ? "text-muted hover:bg-hover hover:text-ink" : a === "working" ? "bg-good/15 text-good" : a === "failed" ? "bg-bad/15 text-bad" : "bg-warn/15 text-warn")}>{PART_ANSWER_LABEL[a]}</button>;
                  })}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm text-faint">تُحفظ الإجابات مع الزيارة، وتُحسب منها كفاءة القطع لدى كل مورد.</p>
        </section>
      )}
      {review.visits.length > 0 && (
        <section className="px-5 py-4" aria-label="الأعطال السابقة">
          <h3 className="font-semibold">الأعطال المسجّلة سابقًا ({review.visits.length})</h3>
          <ul className="mt-2 divide-y divide-line">
            {shown.map((v) => (
              <li key={v.id} className="py-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4"><a href={`/visits/${v.id}`} target="_blank" rel="noreferrer" className="font-medium hover:text-amber-hi">{v.complaint}</a><span className="text-sm text-faint">{formatDate(v.visitDate)}، <Km value={v.mileage} /></span></div>
                {(v.repair || v.parts.length > 0) && <p className="text-sm text-muted">{[v.repair, v.parts.length > 0 && `القطع: ${v.parts.map((p) => (p.supplier ? `${p.name} من ${p.supplier}` : p.name)).join("، ")}`].filter(Boolean).join(". ")}</p>}
              </li>
            ))}
          </ul>
          {review.visits.length > 3 && <button type="button" className="link mt-1 min-h-9 text-sm" onClick={() => setAll(!all)}>{all ? "عرض أقل" : `عرض الكل (${review.visits.length})`}</button>}
        </section>
      )}
    </Panel>
  );
}

/** Appears under the complaint while it is typed, when the car came in for something like it before. */
export function RepeatWarning({ complaint, review, now }: { complaint: string; review: VehicleReview; now: Now }) {
  const r = relatedHistory(didYouMean(complaint) ?? complaint, review.visits, review.installed);
  if (!r.visits.length && !r.parts.length) return null;
  const last = r.visits[0];
  return (
    <div role="status" className="page-enter mt-3 flex gap-3 rounded-lg border border-warn/40 bg-warn/8 px-4 py-3">
      <TriangleAlert className="mt-1 size-5 shrink-0 text-warn" aria-hidden />
      <div className="min-w-0 space-y-1">
        <p className="font-semibold text-warn">{last ? `سبق أن جاءت السيارة بالعطل نفسه${r.visits.length > 1 ? ` ${counted(r.visits.length, "time")}` : ""}` : "توجد قطعة مركّبة لها علاقة بهذا العطل"}</p>
        {last && <p className="text-sm">آخر مرة {formatDate(last.visitDate)}: {last.complaint}</p>}
        {r.parts.map((p) => <p key={p.id} className="text-sm">{p.partName} {p.supplier && <b className="font-semibold">من {p.supplier}</b>} {daysBetween(p.installedAt, now.at) < 60 ? "رُكّبت حديثًا" : "رُكّبت"} {since({ at: p.installedAt, km: p.installedMileage }, now)}. افحصها أولًا.</p>)}
      </div>
    </div>
  );
}

/** Under a part line: the same part is already on this car. */
export function AlreadyFitted({ name, review, now }: { name: string; review: VehicleReview; now: Now }) {
  const key = normalize(name);
  const p = key && review.installed.find((x) => normalize(x.partName) === key);
  if (!p) return null;
  return <p role="status" className="mt-1.5 text-sm text-warn">مركّبة على السيارة {since({ at: p.installedAt, km: p.installedMileage }, now)}{p.supplier && `، من ${p.supplier}`}.</p>;
}
