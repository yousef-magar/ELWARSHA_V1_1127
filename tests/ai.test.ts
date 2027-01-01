import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it } from "vitest";
import { readInvoice, toInvoiceDraft } from "@/server/ai/invoice";
import { readVehicle, toVehicleDraft } from "@/server/ai/vehicle";
import { understandSpeech } from "@/server/ai/voice";
import { listInvoices, suggestParts } from "@/server/services/invoices";
import { discardUpload, readUpload, saveUpload } from "@/server/services/uploads";
import { setupOwner } from "@/server/auth/auth";

const item = { name: "فلتر زيت", part_brand: "", part_number: "", compatible_vehicle: "", quantity: "2", unit_price: "350", line_total: "700", uncertain: [] as never[] };
const reading = { supplier_name: "محل أحمد", invoice_number: "", invoice_date: "2026-12-20", total: "1,150", uncertain: [], items: [item, { ...item, name: "بوجيه", unit_price: "225", line_total: "400" }] };

// A local stand-in for the API: checks our request shape and error handling, not the model's reading ability.
let server: Server;
let reply: { status: number; text: string } = { status: 200, text: "" };
let seen: Record<string, unknown> = {};
beforeAll(async () => {
  await setupOwner({ workshopName: "x", name: "x", username: "owner", password: "password1" });
  server = createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c)).on("end", () => {
      seen = JSON.parse(b);
      res.writeHead(reply.status, { "content-type": "application/json" });
      res.end(reply.status === 200
        ? JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: reply.text }] })
        : JSON.stringify({ type: "error", error: { type: "authentication_error", message: "bad key" } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

const photo = () => sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#fff" } }).png().toBuffer();

it("without a key: invoices say so, voice falls back to the offline parser", async () => {
  const u = await saveUpload(await photo(), 1);
  await expect(readInvoice(u.id)).rejects.toMatchObject({ code: "AI_NOT_CONFIGURED" });
  expect(await understandSpeech("سجل مصنعية 500 جنيه")).toMatchObject({ engine: "local", actions: [{ intent: "add_labor" }] });
});

it("without a key: a chassis photo is read on this computer and everything is marked for checking", async () => {
  const text = (v: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="600"><rect width="1600" height="600" fill="#ddd"/><text x="100" y="330" font-family="Arial" font-size="120" fill="#222">${v}</text></svg>`)).jpeg().toBuffer();
  const red = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#b01d22" } }).png().toBuffer();
  const d = await readVehicle([red, await text("KMHDG41LBJU482915")]);
  expect(d.fields).toEqual({ brand: { value: "هيونداي", uncertain: true }, year: { value: "2018", uncertain: true }, color: { value: "أحمر", uncertain: true }, vin: { value: "KMHDG41LBJU482915", uncertain: true } });
  const none = await readVehicle([red]);
  expect(none.fields.vin).toBeUndefined();
  expect(none.fields.brand).toBeUndefined();
  await expect(readVehicle([Buffer.from("nope")])).rejects.toMatchObject({ code: "BAD_IMAGE" });
}, 60_000);

it("with a key: returns a draft, flags bad arithmetic, and saves nothing", async () => {
  process.env.ANTHROPIC_API_KEY = "test-key";
  reply = { status: 200, text: JSON.stringify(reading) };
  const u = await saveUpload(await photo(), 1);
  const d = await readInvoice(u.id);
  expect(seen).toMatchObject({ model: "claude-opus-5-6", fallbacks: "default" });
  expect(d.statedTotal.value).toBe("1150");
  expect(d.items[0].unitPrice).toEqual({ value: "350", uncertain: false });
  expect(d.items[1].unitPrice.uncertain).toBe(true);
  expect(d.warnings).toHaveLength(1);
  expect(listInvoices({}).total).toBe(0);
});

it("a rejected key is reported, and voice still works", async () => {
  reply = { status: 401, text: "" };
  const u = await saveUpload(await photo(), 1);
  await expect(readInvoice(u.id)).rejects.toMatchObject({ code: "AI_AUTH" });
  const v = await understandSpeech("سجل مصنعية 500 جنيه");
  expect(v.engine).toBe("local");
  expect(v.notice).toBeTruthy();
});

it("unreadable values become blank and flagged, never invented", () => {
  const d = toInvoiceDraft({ ...reading, supplier_name: "", invoice_date: "20/12", items: [{ ...item, unit_price: "3؟0", line_total: "" }] } as never);
  expect(d.supplierName).toEqual({ value: "", uncertain: true });
  expect(d.invoiceDate).toEqual({ value: "", uncertain: true });
  expect(d.items[0].unitPrice).toEqual({ value: "", uncertain: true });
  expect(suggestParts({ name: "فلتر", partBrand: "", partNumber: "", compatibleVehicle: "" }).exactId).toBeNull();
});

it("uploads are checked by content and can be discarded", async () => {
  await expect(saveUpload(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' width='9' height='9'/>"), 1)).rejects.toMatchObject({ code: "BAD_IMAGE" });
  await expect(saveUpload(Buffer.from("not an image"), 1)).rejects.toMatchObject({ code: "BAD_IMAGE" });
  const u = await saveUpload(await photo(), 1);
  expect((await readUpload(u.id)).mime).toBe("image/png");
  await discardUpload(u.id);
  await expect(readUpload(u.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
});

it("car photos become a draft; a short VIN is flagged, blanks stay blank", async () => {
  const raw = { brand: "ميتسوبيشي", model: "لانسر", year: "", color: "فضي", plate: "أ ب ج 1234", vin: "jmy srcy-2A8U001234", uncertain: ["model" as const] };
  reply = { status: 200, text: JSON.stringify(raw) };
  process.env.ANTHROPIC_API_KEY = "test-key";
  const d = await readVehicle([await photo(), await photo()]);
  expect(d.fields).toMatchObject({ brand: { value: "ميتسوبيشي", uncertain: false }, model: { uncertain: true }, vin: { value: "JMYSRCY2A8U001234", uncertain: false } });
  expect(d.fields.year).toBeUndefined();
  expect(toVehicleDraft({ ...raw, vin: "JMYSRCY2A8U00" }).fields.vin?.uncertain).toBe(true);
  expect(toVehicleDraft({ ...raw, vin: "JMYSRCY2A8U00" }).warnings).toHaveLength(1);
  expect(toVehicleDraft({ brand: "", model: "", year: "", color: "", plate: "", vin: "", uncertain: [] }).warnings).toHaveLength(1);
  await expect(readVehicle([Buffer.from("not an image")])).rejects.toMatchObject({ code: "BAD_IMAGE" });
});
