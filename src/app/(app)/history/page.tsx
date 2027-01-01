import { ArrowLeft, DatabaseBackup, History, Pencil, Plus, RotateCcw, Trash2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { FilterDate, FilterSelect, SearchBox } from "@/components/shared/actions";
import { readParams, type Params } from "@/components/shared/tables";
import { Empty, PageHeader, Pagination } from "@/components/ui/display";
import { cn } from "@/lib/cn";
import { formatDate, formatTime, today } from "@/lib/dates";
import { recordHref } from "@/lib/records";
import { listUsers } from "@/server/auth/auth";
import { requireUser } from "@/server/auth/session";
import type { Change } from "@/server/services/changes";
import { history } from "@/server/services/common";

export const metadata = { title: "السجل" };
const KINDS = [["visit", "الزيارات"], ["vehicle", "السيارات"], ["customer", "العملاء"], ["part", "قطع الغيار"], ["invoice", "الفواتير"], ["supplier", "الموردون"], ["user", "المستخدمون"], ["settings", "الإعدادات"], ["catalog", "قائمة الماركات"], ["backup", "النسخ الاحتياطي"]].map(([value, label]) => ({ value, label }));
const LOOK: Record<string, [LucideIcon, string]> = { create: [Plus, "text-good"], update: [Pencil, "text-info"], status: [Pencil, "text-info"], delete: [Trash2, "text-bad"], restore: [RotateCcw, "text-warn"], backup: [DatabaseBackup, "text-faint"] };
const SHOWN = 5;

function Changes({ list }: { list: Change[] }) {
  return (
    <ul className="space-y-1">
      {list.map((c, i) => (
        <li key={i} className="break-words"><span className="text-faint">{c.label}: </span>
          {c.from !== null && <del className="text-faint"><bdi>{c.from}</bdi></del>}
          {c.from !== null && c.to !== null && <ArrowLeft className="mx-1.5 inline size-3.5 text-faint" aria-label="أصبحت" />}
          {c.to !== null ? <bdi>{c.to}</bdi> : <span className="text-bad"> أُزيلت</span>}
        </li>
      ))}
    </ul>
  );
}

export default async function HistoryPage({ searchParams }: { searchParams: Params }) {
  await requireUser("history.view");
  const { q, page, one } = await readParams(searchParams);
  const filter = { q, entity: one("entity"), user: one("user"), from: one("from"), to: one("to") };
  const r = history({ ...filter, page });
  const filtered = Object.values(filter).some(Boolean);
  const days = new Map<string, typeof r.rows>();
  for (const a of r.rows) { const d = today(new Date(a.createdAt)); days.set(d, [...(days.get(d) ?? []), a]); }
  return (
    <>
      <PageHeader title="السجل" description="كل إضافة وتعديل وحذف: من نفّذه، ومتى، وما الذي تغيّر." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchBox placeholder="ابحث في السجل" />
        <FilterSelect name="entity" label="القسم" options={KINDS} />
        <FilterSelect name="user" label="المستخدم" options={listUsers().map((u) => ({ value: String(u.id), label: u.name }))} />
        <FilterDate name="from" label="من" /><FilterDate name="to" label="حتى" />
      </div>
      <div className="panel">
        {r.rows.length ? <>
          {[...days].map(([d, rows]) => (
            <section key={d}>
              <h2 className="border-b border-line bg-raised px-5 py-2 text-sm text-muted">{d === today() ? "اليوم" : formatDate(d)}</h2>
              <ul className="divide-y divide-line border-b border-line">
                {rows.map((a) => {
                  const [Icon, tone] = LOOK[a.entity === "backup" ? "backup" : a.action];
                  const href = a.action === "delete" ? null : recordHref(a.entity, a.entityId);
                  const list = a.details ?? [];
                  return (
                    <li key={a.id} className="flex gap-3 px-5 py-4">
                      <Icon className={cn("mt-1 size-4 shrink-0", tone)} aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="break-words">{href ? <Link href={href} className="hover:text-amber-hi">{a.summary}</Link> : a.summary}</p>
                        <p className="text-sm text-faint">{a.user ?? "البرنامج"}، {formatTime(a.createdAt)}</p>
                        {list.length > 0 && <div className="mt-2 text-sm text-muted">
                          <Changes list={list.slice(0, SHOWN)} />
                          {list.length > SHOWN && <details className="mt-1"><summary className="cursor-pointer py-1 text-amber-hi">بقية التفاصيل ({list.length - SHOWN})</summary><Changes list={list.slice(SHOWN)} /></details>}
                        </div>}
                        {a.details && !list.length && a.action === "update" && <p className="mt-1 text-sm text-faint">حُفظ من دون تغيير في البيانات</p>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <Pagination {...r} params={filter} />
        </> : filtered ? <Empty icon={History} title="لا توجد نتائج مطابقة في السجل" /> : <Empty icon={History} title="السجل فارغ حتى الآن">ستظهر هنا أول إضافة أو تعديل.</Empty>}
      </div>
    </>
  );
}
