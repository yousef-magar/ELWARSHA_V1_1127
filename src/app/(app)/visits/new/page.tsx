import { readParams, type Params } from "@/components/shared/tables";
import { PageHeader } from "@/components/ui/display";
import { VisitForm } from "@/features/visits/visit-form";
import { today } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { vehicleOption } from "@/server/services/vehicles";

export const metadata = { title: "زيارة جديدة" };
export default async function NewVisitPage({ searchParams }: { searchParams: Params }) {
  await requireUser();
  const { one } = await readParams(searchParams);
  const vehicle = vehicleOption(Number(one("vehicle")) || 0);
  return <><PageHeader back={{ href: "/visits", label: "الزيارات" }} title="زيارة جديدة" /><VisitForm today={today()} vehicle={vehicle} scan={one("scan") === "1"} /></>;
}
