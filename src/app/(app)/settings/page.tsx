import { Trash2 } from "lucide-react";
import { DeleteButton } from "@/components/shared/actions";
import { UserDialog } from "@/components/shared/forms";
import { Empty, Ltr, PageHeader, Panel } from "@/components/ui/display";
import { BackupButton, ResetButton, RestoreButton, WorkshopForm } from "@/features/settings";
import { formatStamp } from "@/lib/dates";
import { ROLE_LABEL } from "@/lib/domain";
import { aiConfigured, aiModel } from "@/server/ai/claude";
import { listUsers } from "@/server/auth/auth";
import { requireUser } from "@/server/auth/session";
import { trash } from "@/server/services/admin";
import { backupsDir, listBackups } from "@/server/services/backup";
import { customCatalog } from "@/server/services/catalog";
import { getSettings } from "@/server/services/common";

export const metadata = { title: "الإعدادات" };
const KIND = { customer: "عميل", vehicle: "سيارة", visit: "زيارة", part: "قطعة", supplier: "مورد", invoice: "فاتورة" };
export default async function SettingsPage() {
  await requireUser("settings.manage");
  const deleted = trash();
  const backups = await listBackups();
  const ai = aiConfigured();
  const added = customCatalog();
  return (
    <>
      <PageHeader title="الإعدادات" />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel title="الورشة والتذكيرات"><WorkshopForm settings={getSettings()} /></Panel>
        <Panel title="المستخدمون" flush action={<UserDialog />}><ul className="divide-y divide-line">{listUsers().map((u) => <li key={u.id} className="flex items-center justify-between gap-3 px-5 py-3"><div><p className={u.active ? "" : "text-faint line-through"}>{u.name}</p><p className="text-sm text-faint"><Ltr>{u.username}</Ltr>، {ROLE_LABEL[u.role]}{!u.active && "، موقوف"}</p></div><UserDialog user={u} /></li>)}</ul></Panel>
        <Panel title="الذكاء الاصطناعي">
          <p className="text-good">{ai ? "يعمل بخدمة Claude" : "يعمل مجانًا على جهازك"}</p>
          <p className="mt-1 text-sm text-muted">{ai ? <>تُقرأ الفواتير وصور السيارات ويُفهم الكلام بنموذج <Ltr>{aiModel()}</Ltr>. تُرسَل الصور والنصوص إلى خدمة Claude.</> : <>يُقرأ رقم الشاسيه والماركة واللون من الصور، وتُفهم الأوامر الصوتية، من دون حساب أو رصيد. أما الفواتير فتكتب بياناتها والصورة أمامك. القراءة التلقائية للفواتير اختيارية ومدفوعة: أضف <Ltr>ANTHROPIC_API_KEY</Ltr> إلى ملف <Ltr>.env.local</Ltr> ثم أعد تشغيل البرنامج.</>}</p>
        </Panel>
        <Panel title="النسخ الاحتياطي" action={<BackupButton />}>
          <p className="text-sm text-muted">تُنشأ تلقائيًا بعد أي تعديل، عند مرور 5 دقائق من دون تعديلات جديدة. وتشمل جميع البيانات وصور الفواتير، في مجلد <Ltr className="break-all">{backupsDir()}</Ltr>. هذا المجلد على القرص الصلب نفسه، لذا انقل نسخة إلى وحدة تخزين خارجية بانتظام.</p>
          {backups.length > 0 && <ul className="mt-4 divide-y divide-line text-sm">{backups.slice(0, 5).map((b) => <li key={b.name} className="flex justify-between py-2"><span>{formatStamp(b.at)} <span className="text-faint">{b.auto ? "تلقائية" : "يدوية"}</span></span><Ltr className="text-faint">{(b.size / 1024).toFixed(0)} KB</Ltr></li>)}</ul>}
        </Panel>
        {added.length > 0 && <Panel title="الماركات والموديلات التي أضفتها" flush className="lg:col-span-2"><ul className="divide-y divide-line">{added.map((c) => <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-2"><span>{c.brand} {c.model || <span className="text-sm text-faint">ماركة</span>}</span><DeleteButton compact url={`/api/catalog/${c.id}`} label={`إزالة ${c.brand} ${c.model}`} title="هل تريد إزالتها من القائمة؟" body="لن تتأثر السيارات المسجّلة بها." done="أُزيلت من القائمة" /></li>)}</ul></Panel>}
        <Panel title="المحذوفات" flush className="lg:col-span-2">{deleted.length ? <ul className="divide-y divide-line">{deleted.map((d) => <li key={`${d.entity}${d.id}`} className="flex items-center justify-between gap-4 px-5 py-3"><div className="min-w-0"><p className="truncate">{d.label}</p><p className="text-sm text-faint">{KIND[d.entity]}، تاريخ الحذف: {formatStamp(d.deletedAt)}</p></div><RestoreButton entity={d.entity} id={d.id} /></li>)}</ul> : <Empty icon={Trash2} title="لا توجد محذوفات">يمكنك من هنا استعادة أي سجل محذوف.</Empty>}</Panel>
        <Panel title="إعادة التعيين" className="lg:col-span-2"><div className="flex flex-wrap items-center justify-between gap-4"><p className="text-sm text-muted">تمسح جميع البيانات المسجّلة وتعيد البرنامج فارغًا. سنسألك أولًا عن النسخ الاحتياطية.</p><ResetButton backups={backups.length} /></div></Panel>
      </div>
    </>
  );
}
