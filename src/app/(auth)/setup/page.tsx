import { redirect } from "next/navigation";
import { SetupForm } from "@/features/auth-forms";
import { needsSetup } from "@/server/auth/auth";

export const metadata = { title: "إعداد الورشة" };
export const dynamic = "force-dynamic";
export default function SetupPage() {
  if (!needsSetup()) redirect("/login");
  return <><h1 className="text-xl font-semibold">إعداد ورشتك</h1><p className="mb-5 mt-1 text-muted">سيكون هذا حساب صاحب الورشة، ويمكنك إضافة موظفين لاحقًا.</p><SetupForm /></>;
}
