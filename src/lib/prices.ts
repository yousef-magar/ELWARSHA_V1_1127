export interface PricePoint { supplierId: number; supplier: string; unitPrice: number; purchasedAt: string }

/** Purchases must all belong to one part record. Input is newest first. */
export function comparePrices<T extends PricePoint>(purchases: T[]) {
  if (!purchases.length) return null;
  const avg = (xs: T[]) => Math.round(xs.reduce((s, p) => s + p.unitPrice, 0) / xs.length);
  const lowest = purchases.reduce((a, b) => (b.unitPrice < a.unitPrice ? b : a));
  const highest = purchases.reduce((a, b) => (b.unitPrice > a.unitPrice ? b : a));
  const groups = new Map<number, T[]>();
  for (const p of purchases) groups.set(p.supplierId, [...(groups.get(p.supplierId) ?? []), p]);
  const bySupplier = [...groups.values()]
    .map((ps) => ({
      supplierId: ps[0].supplierId, supplier: ps[0].supplier, latest: ps[0].unitPrice, latestAt: ps[0].purchasedAt,
      min: Math.min(...ps.map((p) => p.unitPrice)), max: Math.max(...ps.map((p) => p.unitPrice)), average: avg(ps), count: ps.length,
    }))
    .sort((a, b) => a.latest - b.latest);
  const oldest = purchases[purchases.length - 1];
  const change = purchases.length > 1 && oldest.unitPrice > 0 ? (purchases[0].unitPrice - oldest.unitPrice) / oldest.unitPrice : null;
  return { lowest, highest, average: avg(purchases), bySupplier, change, count: purchases.length };
}
