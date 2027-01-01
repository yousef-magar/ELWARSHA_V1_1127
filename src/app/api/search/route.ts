import { route } from "@/server/http/route";
import { listCustomers } from "@/server/services/customers";
import { searchParts } from "@/server/services/parts";
import { searchVehicles } from "@/server/services/vehicles";

export const GET = route(({ req }) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (!q) return { vehicles: [], customers: [], parts: [] };
  return { vehicles: searchVehicles(q, 6), customers: listCustomers({ q }).rows.slice(0, 5), parts: searchParts(q, 5) };
});
