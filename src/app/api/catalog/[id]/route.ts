import { route } from "@/server/http/route";
import { removeFromCatalog } from "@/server/services/catalog";

export const DELETE = route(({ id, user }) => removeFromCatalog(id, user.id), "records.delete");
