import { readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeRental, payInvoice, syncInvoices } from "../src/billing.js";
import { createApp } from "./app.js";
import { createTestDb } from "./sqliteD1.js";

const migrationsDir = join(import.meta.dirname, "..", "migrations");
const migrations = readdirSync(migrationsDir).sort().map((f) => join(migrationsDir, f));

let env;
const app = createApp();
const api = (path, init) => app.request(`/api${path}`, init, env);
const post = (path, body) =>
  api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const getData = async () => (await api("/data")).json();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 2, 10, 12)); // March 10, 2027
  env = { DB: createTestDb(migrations) };
});
afterEach(() => vi.useRealTimers());

describe("GET /api/data", () => {
  it("fills an empty database with the sample data", async () => {
    const data = await getData();
    expect(data.units).toHaveLength(21);
    expect(data.rentals).toHaveLength(4);
    expect(data.rentals.every((r) => r.invoices.length > 0)).toBe(true);
  });

  it("returns rentals in the same shape the app uses", async () => {
    const { rentals } = await getData();
    const r = rentals.find((x) => x.name === "Sam Lee");
    expect(r).toMatchObject({ unitId: "A106", autopay: true, prorate: true, endDate: null, vacated: false });
    expect(r.invoices[0]).toEqual(
      expect.objectContaining({ period: expect.any(String), paidOn: expect.any(String), lateFee: 0 }),
    );
  });

  it("does not re-seed after the owner clears everything", async () => {
    await post("/reset", { sample: false });
    const data = await getData();
    expect(data.rentals).toHaveLength(0);
    expect(data.units).toHaveLength(21);
  });
});

describe("POST /api/changes", () => {
  it("saves a new rental and its bills, so another device sees it", async () => {
    const { units } = await getData();
    const r = makeRental(units[0], { name: "New Tenant", email: "new@example.com", start: "2027-03-10" });
    syncInvoices(r);
    expect((await post("/changes", { rentals: [r] })).status).toBe(200);

    const saved = (await getData()).rentals.find((x) => x.id === r.id);
    expect(saved).toEqual(r);
  });

  it("updates a payment on an existing rental", async () => {
    const { rentals } = await getData();
    const r = rentals.find((x) => x.name === "Jordan Rivera");
    const open = r.invoices.find((i) => !i.paidOn);
    payInvoice(open);
    await post("/changes", { rentals: [r] });

    const saved = (await getData()).rentals.find((x) => x.id === r.id);
    expect(saved.invoices.find((i) => i.id === open.id).paidOn).toBe("2027-03-10");
  });

  it("adds a custom unit and a rental for it together", async () => {
    const unit = { id: "D200", size: "Custom", rate: 75 };
    const r = makeRental(unit, { name: "Pat", start: "2027-01-01", prorate: false });
    syncInvoices(r);
    await post("/changes", { units: [unit], rentals: [r] });

    const data = await getData();
    expect(data.units).toContainEqual(unit);
    expect(data.rentals.find((x) => x.id === r.id).invoices).toHaveLength(4);
  });

  it("deletes rentals", async () => {
    const { rentals } = await getData();
    await post("/changes", { deletedRentals: [rentals[0].id] });
    expect((await getData()).rentals).toHaveLength(3);
  });

  it("rejects invalid data and saves nothing", async () => {
    const { rentals } = await getData();
    const bad = { ...rentals[0], name: "Changed", invoices: [{ id: "x", period: "not a month" }] };
    const res = await post("/changes", { rentals: [bad] });
    expect(res.status).toBe(400);
    expect((await getData()).rentals.find((x) => x.id === bad.id).name).not.toBe("Changed");
  });

  it("rolls back the whole save if one part fails", async () => {
    const { units, rentals } = await getData();
    const ok = { ...rentals[0], name: "Should Not Save" };
    const orphan = makeRental({ id: "NOPE", rate: 10 }, { name: "Orphan", start: "2027-03-01" });
    const res = await post("/changes", { units: [], rentals: [ok, orphan] }); // unit NOPE doesn't exist
    expect(res.status).toBe(500);
    const data = await getData();
    expect(data.rentals.find((x) => x.id === ok.id).name).not.toBe("Should Not Save");
    expect(data.units).toHaveLength(units.length);
  });
});

describe("POST /api/reset", () => {
  it("loads the sample data again", async () => {
    await post("/reset", { sample: false });
    const res = await post("/reset", { sample: true });
    expect((await res.json()).rentals).toHaveLength(4);
  });
});
