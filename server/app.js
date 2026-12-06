// The API. Runs as a Cloudflare Worker (see wrangler.jsonc); routes live under /api.
import { Hono } from "hono";
import { seedData, seedUnits } from "../src/billing.js";
import { isEmpty, loadData, replaceAll, saveChanges } from "./db.js";

// ---------- Input checks ----------
// The browser sends whole units and rentals; reject anything that doesn't look like one.
const isStr = (v, max = 200) => typeof v === "string" && v.length <= max;
const isNum = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e6;
const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isPeriod = (v) => typeof v === "string" && /^\d{4}-\d{2}$/.test(v);
const isId = (v) => isStr(v, 40) && v.length > 0;

const validUnit = (u) =>
  u && isId(u.id) && isStr(u.size, 40) && isNum(u.rate) && (u.photo == null || isStr(u.photo, 300));

const validInvoice = (i) =>
  i && isId(i.id) && isPeriod(i.period) && isDate(i.due) && isNum(i.amount) && isStr(i.note, 300) &&
  (i.paidOn === null || isDate(i.paidOn)) && isNum(i.lateFee);

const validRental = (r) =>
  r && isId(r.id) && isId(r.unitId) && isNum(r.rate) && isStr(r.name) && r.name.length > 0 &&
  isStr(r.email) && isStr(r.phone, 40) && isDate(r.start) && typeof r.autopay === "boolean" &&
  typeof r.prorate === "boolean" && (r.endDate === null || isDate(r.endDate)) && typeof r.vacated === "boolean" &&
  Array.isArray(r.invoices) && r.invoices.length <= 1200 && r.invoices.every(validInvoice);

const list = (v, check, max = 500) => v === undefined || (Array.isArray(v) && v.length <= max && v.every(check));

export function createApp() {
  const app = new Hono().basePath("/api");

  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: "Something went wrong saving to the database." }, 500);
  });

  app.get("/health", (c) => c.json({ ok: true }));

  // Everything the app shows. An empty database is filled with the sample data on first visit.
  app.get("/data", async (c) => {
    const db = c.env.DB;
    const fresh = await isEmpty(db);
    if (fresh) await replaceAll(db, seedData());
    // `fresh` tells the browser the sample data was just created, so it can offer its own saved data instead.
    return c.json({ ...(await loadData(db)), fresh });
  });

  // Saves added or changed units and rentals, and removed rentals, in one transaction.
  app.post("/changes", async (c) => {
    const body = await c.req.json().catch(() => null);
    if (
      !body ||
      !list(body.units, validUnit) ||
      !list(body.rentals, validRental) ||
      !list(body.deletedRentals, isId)
    ) {
      return c.json({ error: "Invalid data." }, 400);
    }
    await saveChanges(c.env.DB, body);
    return c.json({ ok: true });
  });

  // Owner dashboard: "Load sample data" ({ sample: true }) or "Start fresh" ({ sample: false }).
  app.post("/reset", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const data = body.sample ? seedData() : { units: seedUnits(), rentals: [] };
    await replaceAll(c.env.DB, data);
    return c.json(await loadData(c.env.DB));
  });

  // Replaces everything with the data sent. Used once, to move data saved in a browser
  // (before the app had a server) into the database.
  app.post("/import", async (c) => {
    const body = await c.req.json().catch(() => null);
    if (!body || !list(body.units, validUnit, 2000) || !list(body.rentals, validRental, 2000) || !body.units?.length) {
      return c.json({ error: "Invalid data." }, 400);
    }
    await replaceAll(c.env.DB, { units: body.units, rentals: body.rentals ?? [] });
    return c.json(await loadData(c.env.DB));
  });

  app.notFound((c) => c.json({ error: "Not found." }, 404));

  return app;
}

export default createApp();
