import { it } from "vitest";
import { getDb } from "@/server/db/client";
import { fillDemo } from "./fill";

// Started by `npm run demo`, not by `npm test`. Fills the real database, so it needs an owner account first.
it("fills the app with demo data", async () => {
  const owner = getDb().query.users.findFirst({ where: (u, { eq }) => eq(u.role, "owner") }).sync();
  if (!owner) throw new Error("اعمل حساب صاحب الورشة الأول");
  await fillDemo(owner.id);
}, 60_000);
