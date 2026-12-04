/* =========================================================
   Minster Stor-N-Lok – billing rules and sample data.
   Edit SETTINGS and SIZES to match your real prices.
   ========================================================= */

export const SETTINGS = {
  graceDays: 5, // days after the due date before a late fee applies
  lateFee: 20, // flat late fee in dollars
  adminFee: 25, // one-time fee when a customer rents online
};

// Monthly rent by unit size. All units are standard storage units.
export const SIZES = {
  "5x10": { rate: 53.6 },
  "10x10": { rate: 91.16 },
  "10x15": { rate: 107.5 },
  "10x20": { rate: 134.06 },
  "10x30": { rate: 214.5 },
};

// ---------- Date & money helpers ----------
export const pad = (n) => String(n).padStart(2, "0");
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const fmtDate = (s) =>
  parse(s).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
export const fmtMonth = (period) => {
  const [y, m] = period.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
};
export const money = (n) => n.toLocaleString(undefined, { style: "currency", currency: "USD" });
export const round2 = (n) => Math.round(n * 100) / 100;
export const uid = () => Math.random().toString(36).slice(2, 10);
export const currentPeriod = () => {
  const t = today();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}`;
};
export const unitLabel = (u) => (SIZES[u.size] ? `${u.size} ft` : u.size);

// ---------- Rentals ----------
export function makeRental(unit, { name, email = "", phone = "", start, autopay = false, rate, prorate = true }) {
  return {
    id: uid(),
    unitId: unit.id,
    rate: rate ?? unit.rate,
    name,
    email: email.toLowerCase().trim(),
    phone,
    start,
    autopay,
    prorate, // true = online rentals: first month prorated + admin fee
    endDate: null,
    vacated: false,
    invoices: [],
  };
}

export const isActive = (r) => !r.vacated && (!r.endDate || parse(r.endDate) >= today());
export const activeRentals = (db) => db.rentals.filter(isActive);
export const rentalForUnit = (db, unitId) => activeRentals(db).find((r) => r.unitId === unitId);

// ---------- Invoices ----------
// Rent is due on the 1st of each month. The first month is due on the start date.
function buildInvoice(r, y, m) {
  const start = parse(r.start);
  const first = y === start.getFullYear() && m === start.getMonth();
  const due = first ? start : new Date(y, m, 1);
  let amount = r.rate;
  let note = "Monthly rent";
  if (first && r.prorate) {
    const dim = new Date(y, m + 1, 0).getDate();
    const days = dim - start.getDate() + 1;
    amount = round2((r.rate * days) / dim) + SETTINGS.adminFee;
    note = `Prorated rent (${days}/${dim} days) + ${money(SETTINGS.adminFee)} admin fee`;
  } else if (first) {
    note = "First month's rent";
  }
  return { id: uid(), period: `${y}-${pad(m + 1)}`, due: iso(due), amount, note, paidOn: null, lateFee: 0 };
}

const byPeriod = (a, b) => a.period.localeCompare(b.period);

// Creates any missing bills from the start date through next month.
export function syncInvoices(r) {
  const start = parse(r.start);
  const t = today();
  const end = r.endDate ? parse(r.endDate) : null;
  let last = new Date(t.getFullYear(), t.getMonth() + 1, 1);
  if (start > last) last = new Date(start.getFullYear(), start.getMonth(), 1);

  let y = start.getFullYear();
  let m = start.getMonth();
  while (new Date(y, m, 1) <= last) {
    const period = `${y}-${pad(m + 1)}`;
    if (end && new Date(y, m, 1) > end) break;
    if (!r.invoices.some((i) => i.period === period)) r.invoices.push(buildInvoice(r, y, m));
    m++;
    if (m > 11) { m = 0; y++; }
  }
  r.invoices.sort(byPeriod);
  if (r.autopay && isActive(r)) {
    r.invoices.forEach((inv) => {
      if (!inv.paidOn && parse(inv.due) <= t) inv.paidOn = inv.due;
    });
  }
}

function addNextInvoice(r) {
  const last = r.invoices[r.invoices.length - 1];
  const [y, m] = last.period.split("-").map(Number); // m is 1-based, so m = next month index
  const inv = buildInvoice(r, m === 12 ? y + 1 : y, m === 12 ? 0 : m);
  r.invoices.push(inv);
  return inv;
}

export function invoiceStatus(inv) {
  if (inv.paidOn) return "paid";
  const t = today();
  const due = parse(inv.due);
  if (t < due) return "upcoming";
  if (t > addDays(due, SETTINGS.graceDays)) return "overdue";
  return "due";
}
export const isOwed = (inv) => ["due", "overdue"].includes(invoiceStatus(inv));

export function invoiceTotal(inv) {
  if (inv.paidOn) return inv.amount + inv.lateFee;
  return inv.amount + (invoiceStatus(inv) === "overdue" ? SETTINGS.lateFee : 0);
}
export const balanceDue = (r) => round2(r.invoices.filter(isOwed).reduce((s, i) => s + invoiceTotal(i), 0));
export const nextUpcoming = (r) => r.invoices.filter((i) => invoiceStatus(i) === "upcoming")[0];

export function payInvoice(inv, paidOn = iso(today())) {
  inv.lateFee = invoiceStatus(inv) === "overdue" ? SETTINGS.lateFee : 0;
  inv.paidOn = paidOn;
}

// Pays the oldest unpaid month. If everything is paid, pays the next month in advance.
export function recordMonthPayment(r) {
  syncInvoices(r);
  let inv = r.invoices.find((i) => !i.paidOn);
  if (!inv) {
    if (r.endDate) return null;
    inv = addNextInvoice(r);
  }
  payInvoice(inv);
  return inv;
}

// For entering existing tenants: marks their first N months as already paid.
export function markMonthsAlreadyPaid(r, n) {
  syncInvoices(r);
  const t = iso(today());
  for (let k = 0; k < n; k++) {
    const inv = r.invoices[k] ?? addNextInvoice(r);
    inv.paidOn = inv.due < t ? inv.due : t;
    inv.lateFee = 0;
  }
}

export function changeRent(r, newRate) {
  r.rate = newRate;
  r.invoices.forEach((i) => {
    if (!i.paidOn && i.note === "Monthly rent") i.amount = newRate;
  });
}

export function endRental(r, endDate, vacatedNow) {
  r.endDate = endDate;
  r.vacated = vacatedNow;
  r.invoices = r.invoices.filter((i) => i.paidOn || i.due <= endDate);
}

export const monthsPaid = (r) => r.invoices.filter((i) => i.paidOn).length;
export const monthsBehind = (r) => r.invoices.filter(isOwed).length;
// Last month in an unbroken run of paid months, e.g. "2027-03".
export function paidThrough(r) {
  let last = null;
  for (const inv of r.invoices) {
    if (!inv.paidOn) break;
    last = inv.period;
  }
  return last;
}

// ---------- Sample data ----------
// Sample unit list (building letter + number). Replace with the real units.
export function seedUnits() {
  const units = [];
  const layout = [
    ["A", "5x10", 6],
    ["B", "10x10", 6],
    ["B", "10x15", 4],
    ["C", "10x20", 3],
    ["C", "10x30", 2],
  ];
  let n = 101;
  for (const [bldg, size, count] of layout) {
    for (let i = 0; i < count; i++) {
      units.push({ id: `${bldg}${n++}`, size, rate: SIZES[size].rate });
    }
  }
  return units;
}

export function seedData() {
  const units = seedUnits();
  const t = today();
  const monthsAgo = (m, day) => iso(new Date(t.getFullYear(), t.getMonth() - m, day));
  const unit = (id) => units.find((u) => u.id === id);
  const demo = { name: "Demo Customer", email: "demo@example.com", phone: "555-0100" };
  const rentals = [
    makeRental(unit("B109"), { ...demo, start: monthsAgo(3, 12) }),
    makeRental(unit("A101"), { ...demo, start: monthsAgo(1, 20), autopay: true }),
    makeRental(unit("C118"), { name: "Jordan Rivera", email: "jordan@example.com", phone: "555-0142", start: monthsAgo(5, 3) }),
    makeRental(unit("A106"), { name: "Sam Lee", email: "sam@example.com", phone: "555-0177", start: monthsAgo(2, 15), autopay: true }),
  ];
  // Older months are paid; only the last two months are open.
  for (const r of rentals) {
    syncInvoices(r);
    r.invoices.slice(0, -2).forEach((inv) => { inv.paidOn = inv.due; });
  }
  // Jordan is behind on payments.
  rentals[2].invoices.slice(-3).forEach((i) => { i.paidOn = null; });
  return { units, rentals };
}
