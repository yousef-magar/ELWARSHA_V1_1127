import Link from "next/link";
import { Gauge, Plate } from "@/components/ui/display";
import { formatDate } from "@/lib/dates";
import type { InstallationView } from "@/server/services/installations";

const n = (x: number) => Math.abs(x).toLocaleString("en-US");
export const lifeTone = (s: InstallationView["life"]["state"]) => ({ ok: "good", soon: "warn", due: "bad", untracked: "none" } as const)[s];
export function lifeText({ life }: Pick<InstallationView, "life">) {
  const km = life.remainingKm, days = life.remainingDays;
  const bits: string[] = [];
  // Once one limit has passed, the other limit's remaining margin is only noise.
  if (km !== null && (km <= 0 || life.state !== "due")) bits.push(km > 0 ? `يتبقى نحو ${n(km)} كم` : `تجاوزت العمر المتوقع بمقدار ${n(km)} كم`);
  if (days !== null && life.dueDate && (days <= 0 || life.state !== "due")) bits.push(days > 0 ? `الموعد المتوقع ${formatDate(life.dueDate)}` : `كان الموعد المتوقع ${formatDate(life.dueDate)}`);
  return bits.join("، ") || "لا يوجد عمر متوقع مسجّل";
}

export function ReminderList({ items }: { items: InstallationView[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((r) => (
        <li key={r.id} className="relative flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-raised">
          <Gauge ratio={r.life.usedRatio} tone={lifeTone(r.life.state)} />
          <div className="min-w-0 flex-1">
            <Link href={`/vehicles/${r.vehicle.id}`} className="font-medium after:absolute after:inset-0 after:content-['']">{r.partName}</Link>
            <p className={`text-sm ${r.life.state === "due" ? "text-bad" : "text-warn"}`}>{lifeText(r)}</p>
            <p className="truncate text-sm text-faint">{r.vehicle.brand} {r.vehicle.model}، {r.customer}</p>
          </div>
          <Plate value={r.vehicle.plate} className="max-sm:hidden" />
        </li>
      ))}
    </ul>
  );
}
