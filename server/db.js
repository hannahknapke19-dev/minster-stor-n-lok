// Reads and writes app data in the database.
// `db` is a Cloudflare D1 database (or anything with the same prepare/bind/all/run/batch API,
// such as the SQLite shim used in tests).

const bool = (v) => (v ? 1 : 0);

// ---------- Reading ----------
export async function loadData(db) {
  const [units, rentals, invoices] = await db.batch([
    db.prepare("SELECT id, size, rate, photo FROM units ORDER BY id"),
    db.prepare("SELECT * FROM rentals ORDER BY start, id"),
    db.prepare("SELECT * FROM invoices ORDER BY period"),
  ]);

  const byRental = new Map();
  for (const i of invoices.results) {
    if (!byRental.has(i.rental_id)) byRental.set(i.rental_id, []);
    byRental.get(i.rental_id).push({
      id: i.id,
      period: i.period,
      due: i.due,
      amount: i.amount,
      note: i.note,
      paidOn: i.paid_on,
      lateFee: i.late_fee,
    });
  }

  return {
    units: units.results.map((u) => (u.photo ? u : { id: u.id, size: u.size, rate: u.rate })),
    rentals: rentals.results.map((r) => ({
      id: r.id,
      unitId: r.unit_id,
      rate: r.rate,
      name: r.name,
      email: r.email,
      phone: r.phone,
      start: r.start,
      autopay: !!r.autopay,
      prorate: !!r.prorate,
      endDate: r.end_date,
      vacated: !!r.vacated,
      invoices: byRental.get(r.id) ?? [],
    })),
  };
}

export async function isEmpty(db) {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM units").first();
  return row.n === 0;
}

// ---------- Writing ----------
const upsertUnit = (db, u) =>
  db
    .prepare(
      `INSERT INTO units (id, size, rate, photo) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET size = excluded.size, rate = excluded.rate, photo = excluded.photo`,
    )
    .bind(u.id, u.size, u.rate, u.photo ?? null);

// A rental and its bills are saved together: the bills are replaced as a set.
function upsertRental(db, r) {
  return [
    db
      .prepare(
        `INSERT INTO rentals (id, unit_id, rate, name, email, phone, start, autopay, prorate, end_date, vacated)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           unit_id = excluded.unit_id, rate = excluded.rate, name = excluded.name, email = excluded.email,
           phone = excluded.phone, start = excluded.start, autopay = excluded.autopay, prorate = excluded.prorate,
           end_date = excluded.end_date, vacated = excluded.vacated`,
      )
      .bind(r.id, r.unitId, r.rate, r.name, r.email, r.phone, r.start, bool(r.autopay), bool(r.prorate), r.endDate, bool(r.vacated)),
    db.prepare("DELETE FROM invoices WHERE rental_id = ?").bind(r.id),
    ...r.invoices.map((i) =>
      db
        .prepare(
          `INSERT INTO invoices (id, rental_id, period, due, amount, note, paid_on, late_fee)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(i.id, r.id, i.period, i.due, i.amount, i.note, i.paidOn, i.lateFee),
    ),
  ];
}

const deleteRental = (db, id) => [
  db.prepare("DELETE FROM invoices WHERE rental_id = ?").bind(id),
  db.prepare("DELETE FROM rentals WHERE id = ?").bind(id),
];

// Applies a set of changes in one transaction (a D1 batch is all-or-nothing).
export async function saveChanges(db, { units = [], rentals = [], deletedRentals = [] }) {
  const stmts = [
    ...units.map((u) => upsertUnit(db, u)),
    ...rentals.flatMap((r) => upsertRental(db, r)),
    ...deletedRentals.flatMap((id) => deleteRental(db, id)),
  ];
  if (stmts.length) await db.batch(stmts);
}

// Replaces everything with the given data.
export async function replaceAll(db, data) {
  await db.batch([
    db.prepare("DELETE FROM invoices"),
    db.prepare("DELETE FROM rentals"),
    db.prepare("DELETE FROM units"),
    ...data.units.map((u) => upsertUnit(db, u)),
    ...data.rentals.flatMap((r) => upsertRental(db, r)),
  ]);
}
