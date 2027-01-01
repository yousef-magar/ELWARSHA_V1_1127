import type { Column } from "@/components/ui/display";
import { Km, Money, StatusBadge } from "@/components/ui/display";
import { formatDate } from "@/lib/dates";
import type { VisitStatus } from "@/lib/domain";

export interface VisitRow { id: number; visitDate: string; status: VisitStatus; complaint: string; mileage: number; total: number }
export const visitColumns = <T extends VisitRow>(extra: Column<T>[] = []): Column<T>[] => [
  ...extra,
  { header: "التاريخ", cell: (v) => <span className="whitespace-nowrap">{formatDate(v.visitDate)}</span> },
  { header: "الشكوى", cell: (v) => <span className="line-clamp-1 max-w-xs">{v.complaint}</span> },
  { header: "العداد", cell: (v) => <Km value={v.mileage} />, desktopOnly: true },
  { header: "الحالة", cell: (v) => <StatusBadge status={v.status} /> },
  { header: "الإجمالي", cell: (v) => <Money value={v.total} />, numeric: true },
];
/** Query-string helper for list pages. */
export type Params = Promise<Record<string, string | string[] | undefined>>;
export async function readParams(p: Params) {
  const q = await p;
  const one = (k: string) => (typeof q[k] === "string" ? q[k] : undefined);
  return { q: one("q"), page: Math.max(1, Math.floor(Number(one("page"))) || 1), one };
}
