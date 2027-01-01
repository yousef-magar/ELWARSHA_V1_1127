/** one, two, 3 to 10, 11 to 99, and round hundreds. */
const NOUNS = {
  day: ["يوم واحد", "يومان", "أيام", "يومًا", "يوم"],
  month: ["شهر واحد", "شهران", "أشهر", "شهرًا", "شهر"],
  visit: ["زيارة واحدة", "زيارتان", "زيارات", "زيارة", "زيارة"],
  car: ["سيارة واحدة", "سيارتان", "سيارات", "سيارة", "سيارة"],
  purchase: ["عملية شراء واحدة", "عمليتا شراء", "عمليات شراء", "عملية شراء", "عملية شراء"],
  value: ["قيمة واحدة", "قيمتان", "قيم", "قيمة", "قيمة"],
  record: ["سجل واحد", "سجلان", "سجلات", "سجلًا", "سجل"],
  time: ["مرة واحدة", "مرتين", "مرات", "مرة", "مرة"],
} as const;

/** A number with its noun in the form Arabic grammar asks for: "يومان", "5 أيام", "12 يومًا". after: follows a preposition such as منذ. */
export function counted(n: number, noun: keyof typeof NOUNS, after = false) {
  const [one, two, few, many, hundred] = NOUNS[noun];
  if (n === 1) return one;
  if (n === 2) return after ? two.replace(/ان$/, "ين").replace(/تا /, "تي ") : two;
  const rest = n % 100;
  return `${n.toLocaleString("en-US")} ${rest >= 3 && rest <= 10 ? few : rest >= 11 ? many : hundred}`;
}
