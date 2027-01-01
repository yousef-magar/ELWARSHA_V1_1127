import { counted } from "@/lib/count";
import { Scale, Trophy } from "lucide-react";
import Link from "next/link";
import { FilterSelect } from "@/components/shared/actions";
import { lifeText } from "@/components/shared/performance";
import { readParams, type Params } from "@/components/shared/tables";
import { Empty, Ltr, Money, PageHeader, Panel, Plate } from "@/components/ui/display";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { compareParts, type Ending } from "@/server/services/compare";

export const metadata = { title: "مقارنة القطع" };
const WHY: Record<Ending, [string, string]> = { failed: ["تعطّلت", "text-bad"], replaced: ["استُبدلت خارج الورشة", "text-warn"], changed_here: ["استُبدلت في ورشتك", "text-warn"], running: ["ما زالت تعمل", "text-good"], untracked: ["", ""] };
const FEW = 3;

export default async function ComparePage({ searchParams }: { searchParams: Params }) {
  await requireUser();
  const { one } = await readParams(searchParams);
  const r = compareParts({ car: one("car"), year: Number(one("year")) || undefined, part: one("part") });
  const longest = Math.max(1, ...r.groups.flatMap((g) => g.items.map((i) => i.km)));
  const [best, second] = r.groups;
  const open = r.groups.find((g) => g.key === r.open);
  const from = (g: typeof best) => `${r.kindName} ${g.type ?? ""} ${g.supplier ? `من ${g.supplier}` : "من دون مصدر مسجّل"}`.replace(/\s+/g, " ");
  return (
    <>
      <PageHeader title="مقارنة القطع" description="القطعة نفسها على نوع السيارة نفسه: أي مورد وأي نوع عاش مدة أطول." />
      {r.options.cars.length > 0 && <div className="mb-4 flex flex-wrap gap-3">
        <FilterSelect name="car" label="السيارة" options={r.options.cars} value={r.car} required resets={["year", "part"]} />
        <FilterSelect name="part" label="القطعة" options={r.options.parts} value={r.part} required />
        {r.options.years.length > 1 || r.year ? <FilterSelect name="year" label="سنة الصنع" options={r.options.years.map((y) => ({ value: String(y), label: String(y) }))} /> : null}
      </div>}
      {!best ? <div className="panel"><Empty icon={Scale} title="لا توجد قطع للمقارنة">سجّل مصدر القطعة في الزيارة. وعند اكتمال الزيارة، يُحسب عمر القطعة هنا.</Empty></div> : <>
        <div className="panel mb-5 px-5 py-4">
          <p className="text-sm text-muted">{r.kindName} على {r.carName}{r.year ? ` ${r.year}` : ""}، {counted(r.cars, "car")}</p>
          {open ? <p className="mt-1">من المبكر الحكم: <strong className="font-semibold">{from(open)}</strong> ما زالت تعمل ولم يتعطّل منها شيء، لكنها لم تبلغ بعد المسافة التي بلغتها {from(best)}{best.ended > 0 && " قبل انتهاء عمرها"}.</p>
            : second ? <p className="mt-1 flex items-start gap-2 text-lg"><Trophy className="mt-1.5 size-5 shrink-0 text-amber" aria-hidden /><span>الأطول عمرًا: <strong className="font-semibold">{from(best)}</strong>، في المتوسط {lifeText(best)}{best.items.some((i) => i.counted && i.why === "running") && " حتى الآن"}.</span></p>
            : <p className="mt-1">يوجد مصدر واحد فقط حتى الآن. ستظهر المقارنة عند تركيب القطعة من مورد آخر أو نوع آخر.</p>}
          {second && !open && best.fitted < FEW && <p className="mt-1 text-sm text-warn">رُكّبت {best.fitted === 1 ? "مرة واحدة" : "مرتين"} فقط، لذا ما زال الحكم مبكرًا.</p>}
        </div>
        <div className="space-y-5">
          {r.groups.map((g) => (
            <Panel key={g.key} flush title={<>{g.type ?? "النوع غير مسجّل"} {g.number && <Ltr className="text-sm font-normal text-faint">{g.number}</Ltr>} <span className="font-normal text-muted">{g.supplierId ? <>من <Link href={`/suppliers/${g.supplierId}`} className="hover:text-amber-hi">{g.supplier}</Link></> : "من دون مصدر مسجّل"}</span></>}>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-line px-5 py-4 text-sm sm:grid-cols-5">
                {([["متوسط العمر", <>{lifeText(g)}{g.running > 0 && <span className="block text-faint">{g.running} ما زالت تعمل{g.tooNew > 0 && `، منها ${g.tooNew} غير محسوبة`}</span>}</>], ["عدد مرات التركيب", `${g.fitted}${g.fitted < FEW ? " (بيانات قليلة)" : ""}`], ["تعطّلت", <span key="f" className={g.failed ? "text-bad" : "text-good"}>{g.failed} من {g.fitted}</span>], ["متوسط سعر الشراء", g.averageCost === null ? "-" : <Money key="c" value={g.averageCost} />], ["تكلفة كل 1,000 كم", g.costPer1000 === null ? "-" : <Money key="k" value={g.costPer1000} />]] as const).map(([k, v]) => <div key={k}><dt className="text-faint">{k}</dt><dd className="mt-0.5">{v}</dd></div>)}
              </dl>
              <ul className="divide-y divide-line">
                {g.items.map((i) => (
                  <li key={i.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                      <Link href={i.visitId ? `/visits/${i.visitId}` : `/vehicles/${i.vehicleId}`} className="flex items-center gap-2 hover:text-amber-hi"><Plate value={i.plate} /><span className="text-sm">{i.customer}{i.year && `، ${i.year}`}</span></Link>
                      <span className="text-sm"><span className="font-medium">{i.km || i.days ? lifeText({ averageKm: i.km, averageDays: i.days }) : "رُكّبت حديثًا"}</span> <span className={WHY[i.why][1]}>{WHY[i.why][0]}</span></span>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-hover" aria-hidden><div className={cn("h-full rounded-full", i.why === "running" ? "bg-s3" : "bg-s1")} style={{ width: `${Math.max(1, (i.km / longest) * 100)}%` }} /></div>
                    <p className="mt-1 text-sm text-faint">رُكّبت {formatDate(i.installedAt)}{i.why !== "running" && `، وانتهى عمرها في ${formatDate(i.endedOn)}`}{!i.counted && "، ولم تبلغ المتوسط بعد فلم تُحسب فيه"}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          ))}
        </div>
        <p className="mt-4 text-sm text-faint">تُحسب القطعة التي ما زالت تعمل بالمسافة التي قطعتها حتى آخر قراءة للعداد، وإن لم تبلغ المتوسط بعد فلا تدخل في حسابه حتى لا يُظلم المورد. وينتهي عمر القطعة إذا أفاد العميل بأنها تعطّلت أو استُبدلت، أو إذا ركّبتَ قطعة جديدة مكانها. ويتأثر العمر أيضًا بأسلوب القيادة وحالة المحرك، فكلما زاد العدد كان الحكم أدق.</p>
      </>}
    </>
  );
}
