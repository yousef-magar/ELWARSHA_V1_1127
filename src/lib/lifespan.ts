import { addMonths, daysBetween } from "./dates";

export interface LifespanInput {
  installedAt: string;
  installedMileage: number;
  lifespanKm: number | null;
  lifespanMonths: number | null;
  currentMileage: number;
  today: string;
  warnKm: number;
  warnDays: number;
}

export type LifespanState = "untracked" | "ok" | "soon" | "due";

/** An estimate from user-configured intervals. Whichever limit is reached first decides the state. */
export function lifespan(i: LifespanInput) {
  const usedKm = Math.max(0, i.currentMileage - i.installedMileage);
  const usedDays = Math.max(0, daysBetween(i.installedAt, i.today));
  const dueMileage = i.lifespanKm ? i.installedMileage + i.lifespanKm : null;
  const dueDate = i.lifespanMonths ? addMonths(i.installedAt, i.lifespanMonths) : null;
  const remainingKm = dueMileage === null ? null : dueMileage - i.currentMileage;
  const remainingDays = dueDate === null ? null : daysBetween(i.today, dueDate);

  let state: LifespanState = "ok";
  if (remainingKm === null && remainingDays === null) state = "untracked";
  else if ((remainingKm !== null && remainingKm <= 0) || (remainingDays !== null && remainingDays <= 0)) state = "due";
  else if ((remainingKm !== null && remainingKm <= i.warnKm) || (remainingDays !== null && remainingDays <= i.warnDays)) state = "soon";

  const ratios = [
    i.lifespanKm ? usedKm / i.lifespanKm : 0,
    dueDate ? usedDays / Math.max(1, daysBetween(i.installedAt, dueDate)) : 0,
  ];
  const usedRatio = Math.min(1, Math.max(...ratios));
  return { usedKm, usedDays, dueMileage, dueDate, remainingKm, remainingDays, state, usedRatio };
}
