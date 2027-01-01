import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/ui/display";

export default function NotFound() {
  return <div className="grid min-h-[70dvh] place-items-center px-6 text-center"><div><Logo className="mx-auto mb-6 size-14" /><h1 className="text-2xl font-semibold">الصفحة غير موجودة</h1><p className="mb-6 mt-2 text-muted">ربما حُذف السجل أو أنه خارج صلاحياتك.</p><ButtonLink href="/visits" variant="primary">العودة إلى الصيانة</ButtonLink></div></div>;
}
