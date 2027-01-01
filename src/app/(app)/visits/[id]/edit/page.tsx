import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/display";
import { VisitForm } from "@/features/visits/visit-form";
import { today } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { orNotFound } from "@/server/http/page";
import { getVisit } from "@/server/services/visits";

export const metadata = { title: "تعديل زيارة" };
export default async function EditVisitPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const visit = orNotFound(() => getVisit(Number(id)), notFound);
  return <><PageHeader back={{ href: `/visits/${id}`, label: "الزيارة" }} title="تعديل الزيارة" /><VisitForm visit={visit} today={today()} /></>;
}
