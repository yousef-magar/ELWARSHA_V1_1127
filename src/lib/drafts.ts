/**
 * Shapes produced by AI, OCR and voice. A draft is only ever shown on a review
 * screen; nothing in this file can be written to the database.
 */
export interface DraftField { value: string; uncertain: boolean }

export const INTENTS = ["create_customer", "create_vehicle", "add_part", "add_labor", "update_mileage", "visit_notes", "show_last_visit", "compare_price"] as const;
export type Intent = (typeof INTENTS)[number];
export const INTENT_LABEL: Record<Intent, string> = {
  create_customer: "عميل جديد",
  create_vehicle: "سيارة جديدة",
  add_part: "شراء قطعة غيار",
  add_labor: "مصنعية",
  update_mileage: "قراءة عداد",
  visit_notes: "بيانات الزيارة",
  show_last_visit: "عرض آخر صيانة",
  compare_price: "مقارنة أسعار",
};
/** Questions read data and need no confirmation; everything else does. */
export const isQuery = (i: Intent) => i === "show_last_visit" || i === "compare_price";

export const FIELD_KEYS = [
  "name", "phone", "address", "occupation", "notes", "brand", "model", "year", "color", "plate", "vin", "mileage", "partBrand", "partNumber",
  "category", "compatibleVehicle", "price", "quantity", "supplier", "amount", "description", "complaint", "diagnosis", "repair", "query",
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];
export type DraftFields = Partial<Record<FieldKey, DraftField>>;

export interface VoiceAction { intent: Intent; fields: DraftFields }
export interface VoiceDraft { transcript: string; engine: "claude" | "local"; actions: VoiceAction[]; notice?: string }

export interface InvoiceItemDraft { name: DraftField; partBrand: DraftField; partNumber: DraftField; compatibleVehicle: DraftField; quantity: DraftField; unitPrice: DraftField }
export interface InvoiceDraft { supplierName: DraftField; invoiceNumber: DraftField; invoiceDate: DraftField; statedTotal: DraftField; items: InvoiceItemDraft[]; warnings: string[] }

/** Read from photos of a car: brand, model, year, color, plate and vin. */
export interface VehicleDraft { fields: DraftFields; warnings: string[] }
