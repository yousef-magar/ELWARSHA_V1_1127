import { redirect } from "next/navigation";
import { LoginForm } from "@/features/auth-forms";
import { needsSetup } from "@/server/auth/auth";
import { currentUser } from "@/server/auth/session";

export const metadata = { title: "تسجيل الدخول" };
export const dynamic = "force-dynamic";
export default async function LoginPage() {
  if (needsSetup()) redirect("/setup");
  if (await currentUser()) redirect("/");
  return <><h1 className="mb-5 text-xl font-semibold">تسجيل الدخول</h1><LoginForm /></>;
}
