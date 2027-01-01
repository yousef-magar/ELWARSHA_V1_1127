/** EGP typed by a person -> piasters. */
export const toPiasters = (egp: number) => Math.round(egp * 100);
export const toEgp = (piasters: number) => piasters / 100;

/** One rounding rule for every line in the app, client and server alike. */
export const lineTotal = (quantity: number, unitPrice: number) => Math.round(quantity * unitPrice);

const fmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export const formatNumber = (n: number) => fmt.format(n);
/** A negative number is isolated so its minus sign stays on the left inside Arabic text. */
export const formatMoney = (piasters: number) => {
  const n = fmt.format(toEgp(piasters) || 0); // -0 reads as 0
  return `${piasters < 0 ? `\u2066${n}\u2069` : n} ج.م`;
};
export const formatCompact = (n: number) => compact.format(n);

export interface VisitLines {
  parts: { quantity: number; unitPrice: number; unitCost: number }[];
  labor: { amount: number }[];
  expenses: { amount: number }[];
}

/** Total = Spare Parts + Labor + Additional Expenses. All values in piasters. */
export function visitTotals(v: VisitLines) {
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const partsTotal = sum(v.parts.map((p) => lineTotal(p.quantity, p.unitPrice)));
  const partsCost = sum(v.parts.map((p) => lineTotal(p.quantity, p.unitCost)));
  const laborTotal = sum(v.labor.map((l) => l.amount));
  const expensesTotal = sum(v.expenses.map((e) => e.amount));
  return { partsTotal, partsCost, laborTotal, expensesTotal, total: partsTotal + laborTotal + expensesTotal };
}
