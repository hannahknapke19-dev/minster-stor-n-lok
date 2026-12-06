-- Minster Stor-N-Lok database schema (SQLite / Cloudflare D1).
-- Apply with: npx wrangler d1 migrations apply minster-stor-n-lok --local   (or --remote)

CREATE TABLE units (
  id    TEXT PRIMARY KEY,          -- e.g. "B109"
  size  TEXT NOT NULL,             -- e.g. "10x10", or "Custom"
  rate  REAL NOT NULL,             -- list price per month
  photo TEXT                       -- optional "/photos/..." path
);

CREATE TABLE rentals (
  id       TEXT PRIMARY KEY,
  unit_id  TEXT NOT NULL REFERENCES units(id),
  rate     REAL NOT NULL,          -- this tenant's monthly rent
  name     TEXT NOT NULL,
  email    TEXT NOT NULL DEFAULT '',
  phone    TEXT NOT NULL DEFAULT '',
  start    TEXT NOT NULL,          -- YYYY-MM-DD move-in date
  autopay  INTEGER NOT NULL DEFAULT 0,
  prorate  INTEGER NOT NULL DEFAULT 1,
  end_date TEXT,                   -- YYYY-MM-DD move-out date, if scheduled
  vacated  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX rentals_email ON rentals(email);
CREATE INDEX rentals_unit ON rentals(unit_id);

CREATE TABLE invoices (
  id        TEXT PRIMARY KEY,
  rental_id TEXT NOT NULL REFERENCES rentals(id) ON DELETE CASCADE,
  period    TEXT NOT NULL,         -- YYYY-MM
  due       TEXT NOT NULL,         -- YYYY-MM-DD
  amount    REAL NOT NULL,
  note      TEXT NOT NULL DEFAULT '',
  paid_on   TEXT,                  -- YYYY-MM-DD, null while unpaid
  late_fee  REAL NOT NULL DEFAULT 0,
  UNIQUE (rental_id, period)
);
