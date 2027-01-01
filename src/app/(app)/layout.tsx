import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { Shell } from "@/features/shell/shell";
import { today } from "@/lib/dates";
import { requireUser } from "@/server/auth/session";
import { getSettings } from "@/server/services/common";
import { reminders } from "@/server/services/installations";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  return <Shell user={{ name: user.name, role: user.role }} workshop={getSettings().workshopName} due={reminders().length} today={today()} collapsed={(await cookies()).get("sidebar")?.value === "1"}>{children}</Shell>;
}
