import { route } from "@/server/http/route";
import { fittedOnSameModel } from "@/server/services/visits";

export const GET = route(({ req, id }) => {
  const p = new URL(req.url).searchParams;
  return fittedOnSameModel(id, p.get("q") ?? "", Number(p.get("except")) || undefined);
});
