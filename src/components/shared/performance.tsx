import { counted } from "@/lib/count";
import { DataTable, Money } from "@/components/ui/display";
import { monthsText } from "@/lib/faults";
import type { PartPerformance } from "@/server/services/installations";

export const lifeText = (p: { averageKm: number | null; averageDays: number | null }) => [p.averageKm ? `${p.averageKm.toLocaleString("en-US")} كم` : "", p.averageDays ? (p.averageDays < 60 ? counted(p.averageDays, "day") : monthsText(p.averageDays)) : ""].filter(Boolean).join("، ");

/** Price and real life of parts per supplier. Says so when there is too little history to judge. */
export function PerformanceTable({ rows, show = "both" }: { rows: PartPerformance[]; show?: "both" | "part" | "supplier" }) {
  return (
    <>
      <DataTable caption="كفاءة القطع حسب المورد" rows={rows.map((r) => ({ ...r, id: `${r.supplierId}-${r.part}` }))} columns={[
        ...(show !== "supplier" ? [{ header: "القطعة", cell: (r: PartPerformance) => r.part }] : []),
        ...(show !== "part" ? [{ header: "المورد", cell: (r: PartPerformance) => r.supplier }] : []),
        { header: "متوسط سعر الشراء", cell: (r) => <Money value={r.averageCost} /> },
        { header: "عدد مرات التركيب", cell: (r) => r.fitted },
        { header: "ما زالت تعمل", cell: (r) => r.working },
        { header: "متوسط العمر", cell: (r) => lifeText(r) || (r.ended ? "أقل من يوم" : "لم ينتهِ عمرها بعد") },
        { header: "التقييم", cell: (r) => r.ended < 3 ? <span className="text-faint">{r.early ? `${r.early} انتهت مبكرًا، ` : ""}بيانات قليلة</span> : <span className={r.early === 0 ? "text-good" : r.early / r.ended > 0.3 ? "text-bad" : "text-warn"}>{r.early === 0 ? "لم ينتهِ عمر أي منها مبكرًا" : `${r.early} من ${r.ended} انتهت مبكرًا`}</span> },
      ]} />
      <p className="px-5 py-3 text-sm text-faint">محسوبة من إجابات العملاء ومن القطع التي استُبدلت في ورشتك. و«انتهت مبكرًا» تعني أنها تعطّلت أو عاشت أقل من 80% من عمرها المتوقع.</p>
    </>
  );
}
