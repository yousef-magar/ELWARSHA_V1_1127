import { Camera, Wrench } from "lucide-react";
import Link from "next/link";
import { FilterDate, SearchBox } from "@/components/shared/actions";
import { readParams, visitColumns, type Params } from "@/components/shared/tables";
import { ButtonLink } from "@/components/ui/button";
import { CarName } from "@/components/ui/car";
import { DataTable, Empty, PageHeader, Pagination } from "@/components/ui/display";
import { cn } from "@/lib/cn";
import { isDate } from "@/lib/dates";
import { STATUS_LABEL, VISIT_STATUSES } from "@/lib/domain";
import { requireUser } from "@/server/auth/session";
import { listVisits, visitCounts } from "@/server/services/visits";

export const metadata = { title: "زيارات الصيانة" };
export default async function VisitsPage({ searchParams }: { searchParams: Params }) {
  await requireUser();
  const { q, page, one } = await readParams(searchParams);
  const day = (k: string) => { const d = one(k); return d && isDate(d) ? d : undefined; };
  const f = { q, status: one("status"), from: day("from"), to: day("to") };
  const r = listVisits({ ...f, page });
  const n = visitCounts();
  const open = n.pending + n.in_progress + n.waiting_parts;
  const stages: [string | undefined, string, number][] = [[undefined, "الكل", open + n.completed + n.delivered], ["active", "المفتوحة", open], ...VISIT_STATUSES.map((s) => [s, STATUS_LABEL[s], n[s]] as [string, string, number])];
  // The counts are for the whole workshop, so they would mislead beside a search or a date range.
  const whole = !q && !f.from && !f.to;
  const to = (status?: string) => `/visits?${new URLSearchParams(Object.entries({ ...f, status }).filter((e): e is [string, string] => !!e[1]))}`;
  return (
    <>
      <PageHeader title="زيارات الصيانة" actions={<><ButtonLink href="/visits/new?scan=1"><Camera className="size-4 text-amber" aria-hidden /> زيارة بتصوير السيارة</ButtonLink><ButtonLink href="/visits/new" variant="primary"><Wrench className="size-4" aria-hidden /> زيارة جديدة</ButtonLink></>} />
      <nav aria-label="حالة الزيارة" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:px-0">
        {stages.map(([s, label, count]) => (
          <Link key={label} href={to(s)} aria-current={f.status === s ? "page" : undefined} className={cn("flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-4 transition", f.status === s ? "border-amber bg-amber/15 font-semibold text-amber-hi" : "border-line bg-panel text-muted hover:border-line-strong hover:text-ink")}>
            {label}{whole && <span className="text-sm opacity-80">{count}</span>}
          </Link>
        ))}
      </nav>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchBox placeholder="اللوحة أو الموديل أو العميل أو الهاتف" />
        <FilterDate name="from" label="من" /><FilterDate name="to" label="إلى" />
      </div>
      <div className="panel">
        {r.rows.length ? <><DataTable caption="زيارات الصيانة" rows={r.rows} href={(v) => `/visits/${v.id}`} columns={visitColumns<(typeof r.rows)[number]>([{ header: "السيارة", cell: (v) => <CarName car={v} /> }, { header: "العميل", cell: (v) => v.customer }])} /><Pagination {...r} params={f} /></>
          : Object.values(f).some(Boolean) ? <Empty icon={Wrench} title="لا توجد زيارات مطابقة">غيّر البحث أو التاريخ أو الحالة.</Empty> : <Empty icon={Wrench} title="لا توجد زيارات بعد" action={<ButtonLink href="/visits/new" variant="primary">تسجيل أول زيارة</ButtonLink>} />}
      </div>
    </>
  );
}
