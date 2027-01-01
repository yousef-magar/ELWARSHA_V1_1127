export const VISIT_STATUSES = ["pending", "in_progress", "waiting_parts", "completed", "delivered"] as const;
export type VisitStatus = (typeof VISIT_STATUSES)[number];
export const STATUS_LABEL: Record<VisitStatus, string> = {
  pending: "قيد الانتظار",
  in_progress: "قيد العمل",
  waiting_parts: "بانتظار قطع غيار",
  completed: "تم الإصلاح",
  delivered: "تم التسليم",
};
/** Work is finished: counts as revenue and its parts count as installed. */
export const isDone = (s: VisitStatus) => s === "completed" || s === "delivered";

export const PART_CATEGORIES = [
  "فلاتر", "زيوت وسوائل", "فرامل", "موتور", "عفشة وتعليق", "كهرباء", "تبريد", "فتيس ودبرياج", "إطارات وجنوط", "هيكل وإضاءة", "أخرى",
] as const;

export const PART_ANSWERS = ["working", "replaced", "failed"] as const;
export type PartAnswer = (typeof PART_ANSWERS)[number];
export const PART_ANSWER_LABEL: Record<PartAnswer, string> = { working: "ما زالت تعمل", replaced: "استُبدلت خارج الورشة", failed: "تعطّلت" };

export type Role = "owner" | "staff";
export const ROLE_LABEL: Record<Role, string> = { owner: "صاحب الورشة", staff: "موظف" };

/** Single place to grow when more roles arrive. */
const PERMISSIONS = {
  "records.delete": ["owner"],
  "finance.view": ["owner"],
  "settings.manage": ["owner"],
  "history.view": ["owner"],
} satisfies Record<string, Role[]>;
export type Permission = keyof typeof PERMISSIONS;
export const can = (role: Role, p: Permission) => (PERMISSIONS[p] as Role[]).includes(role);

export const TAGLINE = "كل ما يخص ورشتك في مكان واحد";
