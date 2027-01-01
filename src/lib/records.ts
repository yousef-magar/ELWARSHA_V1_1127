const BASE: Record<string, string> = { customer: "/customers/", vehicle: "/vehicles/", visit: "/visits/", part: "/parts/", supplier: "/suppliers/", invoice: "/invoices/" };
/** The page of a logged record, when it has one. */
export const recordHref = (entity: string, id: number) => (BASE[entity] ? BASE[entity] + id : null);
