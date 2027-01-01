import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/**
 * Conventions
 * - Money is stored as INTEGER piasters (1 EGP = 100). Never floats.
 * - Calendar dates are TEXT "YYYY-MM-DD" in workshop time; timestamps are ISO UTC.
 * - Business records are soft-deleted (deletedAt) so mistakes can be undone.
 */
const id = () => integer("id").primaryKey({ autoIncrement: true });
const createdAt = () => text("created_at").notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);
const deletedAt = () => text("deleted_at");

export const users = sqliteTable("users", {
  id: id(),
  name: text("name").notNull(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["owner", "staff"] }).notNull().default("staff"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: createdAt(),
});

export const sessions = sqliteTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: text("expires_at").notNull(),
  createdAt: createdAt(),
});

export const customers = sqliteTable(
  "customers",
  {
    id: id(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    address: text("address"),
    occupation: text("occupation"),
    notes: text("notes"),
    registeredAt: text("registered_at").notNull(),
    searchText: text("search_text").notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("customers_phone_idx").on(t.phone)],
);

export const vehicles = sqliteTable(
  "vehicles",
  {
    id: id(),
    customerId: integer("customer_id").notNull().references(() => customers.id),
    brand: text("brand").notNull(),
    model: text("model").notNull(),
    year: integer("year"),
    color: text("color"),
    plate: text("plate"),
    vin: text("vin"),
    currentMileage: integer("current_mileage").notNull().default(0),
    notes: text("notes"),
    searchText: text("search_text").notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("vehicles_customer_idx").on(t.customerId)],
);

export const maintenanceVisits = sqliteTable(
  "maintenance_visits",
  {
    id: id(),
    customerId: integer("customer_id").notNull().references(() => customers.id),
    vehicleId: integer("vehicle_id").notNull().references(() => vehicles.id),
    visitDate: text("visit_date").notNull(),
    mileage: integer("mileage").notNull(),
    complaint: text("complaint").notNull(),
    diagnosis: text("diagnosis"),
    repair: text("repair"),
    technicianNotes: text("technician_notes"),
    status: text("status", {
      enum: ["pending", "in_progress", "waiting_parts", "completed", "delivered"],
    }).notNull().default("pending"),
    // Derived from the line tables in the same transaction; never accepted from a client.
    partsTotal: integer("parts_total").notNull().default(0),
    partsCost: integer("parts_cost").notNull().default(0),
    laborTotal: integer("labor_total").notNull().default(0),
    expensesTotal: integer("expenses_total").notNull().default(0),
    total: integer("total").notNull().default(0),
    createdBy: integer("created_by").references(() => users.id),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    index("visits_vehicle_idx").on(t.vehicleId, t.visitDate),
    index("visits_date_idx").on(t.visitDate),
    index("visits_status_idx").on(t.status),
  ],
);

export const vehicleMileageHistory = sqliteTable(
  "vehicle_mileage_history",
  {
    id: id(),
    vehicleId: integer("vehicle_id").notNull().references(() => vehicles.id),
    visitId: integer("visit_id").unique().references(() => maintenanceVisits.id, { onDelete: "cascade" }),
    mileage: integer("mileage").notNull(),
    recordedAt: text("recorded_at").notNull(),
    source: text("source", { enum: ["initial", "visit", "manual"] }).notNull(),
  },
  (t) => [index("mileage_vehicle_idx").on(t.vehicleId, t.recordedAt)],
);

export const suppliers = sqliteTable("suppliers", {
  id: id(),
  name: text("name").notNull(),
  nameKey: text("name_key").notNull(),
  phone: text("phone"),
  address: text("address"),
  notes: text("notes"),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
}, (t) => [uniqueIndex("suppliers_key_idx").on(t.nameKey).where(sql`deleted_at is null`)]);

export const spareParts = sqliteTable(
  "spare_parts",
  {
    id: id(),
    name: text("name").notNull(),
    /** Manufacturer of the part. Part of its identity: different brands are never price-compared. */
    partBrand: text("part_brand"),
    partNumber: text("part_number"),
    category: text("category").notNull(),
    compatibleVehicle: text("compatible_vehicle"),
    /** Normalised name|brand|number|compatibility. */
    identityKey: text("identity_key").notNull(),
    /** Latest known price. History lives in part_purchases and is never overwritten. */
    currentPrice: integer("current_price"),
    lifespanKm: integer("lifespan_km"),
    lifespanMonths: integer("lifespan_months"),
    notes: text("notes"),
    searchText: text("search_text").notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [uniqueIndex("parts_identity_idx").on(t.identityKey).where(sql`deleted_at is null`)],
);

export const uploads = sqliteTable("uploads", {
  id: text("id").primaryKey(),
  fileName: text("file_name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: createdAt(),
});

export const purchaseInvoices = sqliteTable(
  "purchase_invoices",
  {
    id: id(),
    supplierId: integer("supplier_id").notNull().references(() => suppliers.id),
    vehicleId: integer("vehicle_id").references(() => vehicles.id),
    invoiceNumber: text("invoice_number"),
    invoiceDate: text("invoice_date").notNull(),
    itemsTotal: integer("items_total").notNull(),
    /** Total printed on the paper, kept separately so a mismatch stays visible. */
    statedTotal: integer("stated_total"),
    source: text("source", { enum: ["manual", "scan"] }).notNull(),
    uploadId: text("upload_id").unique().references(() => uploads.id),
    notes: text("notes"),
    confirmedBy: integer("confirmed_by").notNull().references(() => users.id),
    confirmedAt: text("confirmed_at").notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("invoices_supplier_idx").on(t.supplierId), index("invoices_date_idx").on(t.invoiceDate)],
);

export const invoiceItems = sqliteTable(
  "invoice_items",
  {
    id: id(),
    invoiceId: integer("invoice_id").notNull().references(() => purchaseInvoices.id, { onDelete: "cascade" }),
    partId: integer("part_id").notNull().references(() => spareParts.id),
    name: text("name").notNull(),
    quantity: real("quantity").notNull(),
    unitPrice: integer("unit_price").notNull(),
    lineTotal: integer("line_total").notNull(),
  },
  (t) => [index("invoice_items_invoice_idx").on(t.invoiceId)],
);

/** Append-only price history: one row per purchase, whatever way it was entered. */
export const partPurchases = sqliteTable(
  "part_purchases",
  {
    id: id(),
    partId: integer("part_id").notNull().references(() => spareParts.id),
    supplierId: integer("supplier_id").notNull().references(() => suppliers.id),
    invoiceItemId: integer("invoice_item_id").references(() => invoiceItems.id),
    unitPrice: integer("unit_price").notNull(),
    quantity: real("quantity").notNull(),
    purchasedAt: text("purchased_at").notNull(),
    notes: text("notes"),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    index("purchases_part_idx").on(t.partId, t.purchasedAt),
    index("purchases_supplier_idx").on(t.supplierId, t.purchasedAt),
  ],
);

export const visitSpareParts = sqliteTable(
  "visit_spare_parts",
  {
    id: id(),
    visitId: integer("visit_id").notNull().references(() => maintenanceVisits.id, { onDelete: "cascade" }),
    partId: integer("part_id").references(() => spareParts.id),
    supplierId: integer("supplier_id").references(() => suppliers.id),
    name: text("name").notNull(),
    quantity: real("quantity").notNull(),
    /** What the customer is charged. */
    unitPrice: integer("unit_price").notNull(),
    /** What the workshop paid. Used for profit only, never for the customer total. */
    unitCost: integer("unit_cost").notNull(),
    lineTotal: integer("line_total").notNull(),
    lifespanKm: integer("lifespan_km"),
    lifespanMonths: integer("lifespan_months"),
  },
  (t) => [index("visit_parts_visit_idx").on(t.visitId), index("visit_parts_part_idx").on(t.partId)],
);

export const laborItems = sqliteTable(
  "labor_items",
  {
    id: id(),
    visitId: integer("visit_id").notNull().references(() => maintenanceVisits.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    amount: integer("amount").notNull(),
  },
  (t) => [index("labor_visit_idx").on(t.visitId)],
);

export const visitExpenses = sqliteTable(
  "visit_expenses",
  {
    id: id(),
    visitId: integer("visit_id").notNull().references(() => maintenanceVisits.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    amount: integer("amount").notNull(),
  },
  (t) => [index("visit_expenses_visit_idx").on(t.visitId)],
);

export const partInstallations = sqliteTable(
  "part_installations",
  {
    id: id(),
    vehicleId: integer("vehicle_id").notNull().references(() => vehicles.id),
    visitId: integer("visit_id").references(() => maintenanceVisits.id, { onDelete: "cascade" }),
    visitPartId: integer("visit_part_id").unique().references(() => visitSpareParts.id, { onDelete: "cascade" }),
    partId: integer("part_id").references(() => spareParts.id),
    partName: text("part_name").notNull(),
    nameKey: text("name_key").notNull(),
    installedAt: text("installed_at").notNull(),
    installedMileage: integer("installed_mileage").notNull(),
    lifespanKm: integer("lifespan_km"),
    lifespanMonths: integer("lifespan_months"),
    /** No longer used: fittings() works it out when reading. Kept so older databases open unchanged. */
    superseded: integer("superseded", { mode: "boolean" }).notNull().default(false),
    /** Set when the user stops tracking this part by hand, or the customer says it is gone. */
    closedAt: text("closed_at"),
    /** What the customer said when asked; null while fitted or when a newer fitting replaced it here. */
    outcome: text("outcome", { enum: ["replaced", "failed"] }),
    endedAt: text("ended_at"),
    endedMileage: integer("ended_mileage"),
  },
  (t) => [index("installations_vehicle_idx").on(t.vehicleId)],
);

/** Every time the customer was asked about a fitted part, and the answer. */
export const partChecks = sqliteTable(
  "part_checks",
  {
    id: id(),
    installationId: integer("installation_id").notNull().references(() => partInstallations.id, { onDelete: "cascade" }),
    visitId: integer("visit_id").references(() => maintenanceVisits.id, { onDelete: "set null" }),
    answer: text("answer", { enum: ["working", "replaced", "failed"] }).notNull(),
    checkedAt: text("checked_at").notNull(),
    mileage: integer("mileage").notNull(),
  },
  (t) => [index("part_checks_installation_idx").on(t.installationId)],
);

/** Brands and models the workshop added to the built-in list. A blank model is the brand itself. */
export const vehicleCatalog = sqliteTable(
  "vehicle_catalog",
  {
    id: id(),
    brand: text("brand").notNull(),
    model: text("model").notNull().default(""),
    brandKey: text("brand_key").notNull(),
    modelKey: text("model_key").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("catalog_key_idx").on(t.brandKey, t.modelKey)],
);

export const activityLog = sqliteTable(
  "activity_log",
  {
    id: id(),
    userId: integer("user_id").references(() => users.id),
    action: text("action", { enum: ["create", "update", "delete", "restore", "status"] }).notNull(),
    entity: text("entity").notNull(),
    entityId: integer("entity_id").notNull(),
    summary: text("summary").notNull(),
    /** What changed, field by field. Null on entries older than this feature. */
    details: text("details", { mode: "json" }).$type<{ label: string; from: string | null; to: string | null }[]>(),
    createdAt: createdAt(),
  },
  (t) => [index("activity_created_idx").on(t.createdAt)],
);

export const settings = sqliteTable("settings", { key: text("key").primaryKey(), value: text("value").notNull() });
