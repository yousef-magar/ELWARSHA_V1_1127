import { counted } from "@/lib/count";
import { BellRing } from "lucide-react";
import { ReminderList } from "@/components/shared/reminder-list";
import { Empty, PageHeader, Panel } from "@/components/ui/display";
import { requireUser } from "@/server/auth/session";
import { getSettings } from "@/server/services/common";
import { reminders } from "@/server/services/installations";

export const metadata = { title: "تذكيرات الصيانة" };
export default async function RemindersPage() {
  await requireUser();
  const all = reminders();
  const s = getSettings();
  const group = (title: string, state: "due" | "soon") => { const items = all.filter((r) => r.life.state === state); return items.length > 0 && <Panel title={`${title} (${items.length})`} flush><ReminderList items={items} /></Panel>; };
  return (
    <>
      <PageHeader title="تذكيرات الصيانة" description="للورشة فقط. لا تُرسَل أي رسائل إلى العملاء." />
      {all.length ? <div className="grid items-start gap-5 lg:grid-cols-2">{group("تجاوزت العمر المتوقع", "due")}{group("اقترب موعدها", "soon")}</div> : <div className="panel"><Empty icon={BellRing} title="لا توجد قطع اقترب موعدها">يظهر التذكير عندما يتبقى {s.warnKm.toLocaleString("en-US")} كم أو {counted(s.warnDays, "day")} من العمر المتوقع.</Empty></div>}
      <p className="mt-5 text-sm text-faint">يعتمد التقدير على العمر الذي حدّدته وآخر قراءة مسجّلة للعداد، وليس موعدًا مؤكدًا للتغيير.</p>
    </>
  );
}
