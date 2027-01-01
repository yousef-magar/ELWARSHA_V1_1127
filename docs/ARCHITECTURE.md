# Architecture

One Next.js 16 app (App Router, React 19, TypeScript, Tailwind 4) with a SQLite file. No other services are needed to run it.

```
src/
  app/          pages, and REST routes under app/api
  features/     screens with real behaviour: visit form, invoice editor, assistant, shell
  components/   ui/ (primitives) and shared/ (pickers, voice, review-confirm, forms)
  lib/          code safe for browser and server: money, dates, zod schemas, offline voice parser
  server/       db, services (all business rules), auth, http helpers, ai
drizzle/        SQL migrations, applied when the database opens
tests/          lib, smart (spelling, repeat faults), services (temporary database), ai (local stub server)
```

Pages read through `server/services` directly. Browser writes go to `app/api`, which checks the session, origin, permission and zod schema, then calls the same services.

## Data rules

- Money is stored as integer piasters. Dates are `YYYY-MM-DD` text in the workshop's time zone.
- Records are soft deleted (`deleted_at`) and can be restored from Settings.
- `part_purchases` is the price history: one row per purchase. A new price never overwrites an old one.
- A part is identified by name, maker, part number and compatible car, so different brands are not compared.
- A visit line keeps its own copy of price, cost and lifespan. Later changes to a part do not rewrite old visits.
- `part_installations` drives reminders. It is created when a visit is completed or delivered, and replaced when the same part is fitted again.
- Every new visit line needs a supplier. Lines saved before this rule may have none and still accept status changes and labor.
- `part_checks` keeps the customer's answers about fitted parts. "replaced" and "failed" close the installation; deleting the visit that recorded the answer reopens it.
- `partPerformance()` scores parts per supplier from those answers and from replacements made here. A part ended early if it failed or lasted under 80% of its expected life.
- `vehicle_catalog` holds brands and models added to the built-in list in `lib/vehicles-catalog.ts`.
- Supplier names are matched without "محل", "شركة" and similar prefixes.

Every write calls `log()` in its service, with a field-by-field diff from `services/changes.ts`; a new field on a record must be added to that service's `FIELDS` to show up in the log. `log()` also restarts the countdown in `services/backup.ts`, so an unlogged write would not trigger a backup. Automatic copies hard-link the photos (they are never rewritten) and hold `info.json` with the last log id they contain. `src/instrumentation.ts` catches up on startup.

Main tables: `customers` → `vehicles` → `maintenance_visits` → `visit_spare_parts`, `labor_items`, `visit_expenses`; `suppliers` → `purchase_invoices` → `invoice_items`; `spare_parts` → `part_purchases`, `part_installations`. Supporting: `users`, `sessions`, `uploads`, `vehicle_mileage_history`, `activity_log`, `settings`.

## AI boundary

`server/ai` returns draft objects and only reads the images it is given (car photos are never stored); it never calls a service that writes. The flow is always:

photo or speech → draft → form the person edits → confirm → normal API route

`POST /api/invoices` also refuses a body without `confirmed: true`. Uncertain values are marked in the form, and the invoice editor checks the arithmetic itself.

Car photos have two readers behind `readVehicle()`: Claude when a key is set, otherwise `server/ai/local-vehicle.ts`, which runs Tesseract (English data from npm, loaded from `node_modules`) and never uses the network. `lib/vin.ts` picks the VIN out of the text and maps maker codes to brands; add codes there. Every local value is marked uncertain. Arabic plates are not read: Tesseract got 0 of 18 clean test plates right.

`server/ai/claude.ts` is the only file that calls Claude. To use another provider, replace `extract()`. Server-side refusal fallback is on, so a declined request may be answered by another Claude model. If voice understanding fails, `lib/voice-parser.ts` is used and the person is told.

Two helpers work offline and only suggest: `lib/spelling.ts` ("did you mean") compares words with a workshop vocabulary plus saved names, and `lib/faults.ts` finds earlier visits about the same system of the car. Add words there when something is missed.

## Security

- Passwords use scrypt. Only a hash of the session token is stored. The cookie is httpOnly and SameSite=Lax.
- Writes from another origin are refused. Eight failed logins lock a username for ten minutes.
- Roles: `owner` and `staff`. Permissions are in `lib/domain.ts` and enforced on the server.
- Uploads are fully decoded with sharp to prove they are images, kept in their original form, stored under random names outside `public`, and served only to signed-in users.

## Checks

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

After changing `server/db/schema.ts`, run `npm run db:generate` and commit the new migration.

## Room for later

Roles, services and REST routes are ready for more staff permissions or another client. Arabic text is written inline, so an English interface would need the strings extracted first. SQLite suits one workshop on one machine; several branches would need a server database.
