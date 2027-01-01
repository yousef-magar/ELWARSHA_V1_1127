import { PageHeader } from "@/components/ui/display";
import { Scanner } from "@/features/invoices/scanner";
import { today } from "@/lib/dates";
import { aiConfigured } from "@/server/ai/claude";
import { requireUser } from "@/server/auth/session";

export const metadata = { title: "فاتورة شراء جديدة" };
export default async function ScanPage() {
  await requireUser();
  return <><PageHeader back={{ href: "/invoices", label: "فواتير الشراء" }} title="فاتورة شراء جديدة" /><Scanner today={today()} aiReady={aiConfigured()} /></>;
}
