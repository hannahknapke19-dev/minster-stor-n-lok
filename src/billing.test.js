import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SETTINGS, SIZES, balanceDue, changeRent, endRental, invoiceStatus, invoiceTotal, makeRental, markMonthsAlreadyPaid,
  monthsBehind, monthsPaid, paidThrough, payInvoice, recordMonthPayment, seedData, syncInvoices,
} from "./billing";

// Freeze "today" so date-based billing is predictable.
const setToday = (y, m, d) => vi.setSystemTime(new Date(y, m - 1, d, 12));

// A simple test unit with round-number rent so the math is easy to follow.
const unit = { id: "A101", size: "5x10", rate: 45 };
const rental = (overrides = {}) => {
  const r = makeRental(unit, { name: "Test Tenant", email: "Test@Example.com", start: "2026-12-04", ...overrides });
  syncInvoices(r);
  return r;
};
const periods = (r) => r.invoices.map((i) => i.period);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  setToday(2026, 12, 4);
});
afterEach(() => vi.useRealTimers());

describe("makeRental", () => {
  it("uses the unit's rate unless a custom rate is given", () => {
    expect(rental().rate).toBe(45);
    expect(rental({ rate: 60 }).rate).toBe(60);
  });

  it("normalizes the email for sign-in", () => {
    expect(rental().email).toBe("test@example.com");
  });
});

describe("syncInvoices", () => {
  it("prorates the first month and adds the admin fee for online rentals", () => {
    const [first] = rental().invoices;
    // Dec 4–31 is 28 of 31 days: 45 × 28/31 = 40.65, plus the $25 admin fee
    expect(first.amount).toBe(65.65);
    expect(first.due).toBe("2026-12-04");
    expect(first.note).toContain("28/31 days");
  });

  it("charges a full first month with no fee for tenants entered by the owner", () => {
    const [first] = rental({ prorate: false }).invoices;
    expect(first.amount).toBe(45);
    expect(first.note).toBe("First month's rent");
  });

  it("bills on the 1st of each month after the first", () => {
    const [, second] = rental().invoices;
    expect(second).toMatchObject({ period: "2027-01", due: "2027-01-01", amount: 45 });
  });

  it("creates next month's bill across a year boundary (December → January)", () => {
    expect(periods(rental())).toEqual(["2026-12", "2027-01"]);
  });

  it("fills in every month for a tenant who started in the past", () => {
    expect(periods(rental({ start: "2026-09-15", prorate: false }))).toEqual([
      "2026-09", "2026-10", "2026-11", "2026-12", "2027-01",
    ]);
  });

  it("does not create duplicate bills when run again", () => {
    const r = rental();
    syncInvoices(r);
    syncInvoices(r);
    expect(r.invoices).toHaveLength(2);
  });

  it("autopay pays bills on their due date, but not future bills", () => {
    const r = rental({ start: "2026-11-01", prorate: false, autopay: true });
    syncInvoices(r);
    expect(r.invoices.map((i) => Boolean(i.paidOn))).toEqual([true, true, false]);
  });
});

describe("invoiceStatus and late fees", () => {
  const inv = () => ({ due: "2026-12-01", amount: 45, paidOn: null, lateFee: 0 });

  it("is upcoming before the due date", () => {
    setToday(2026, 11, 30);
    expect(invoiceStatus(inv())).toBe("upcoming");
  });

  it(`is due (no late fee) through the ${SETTINGS.graceDays}-day grace period`, () => {
    setToday(2026, 12, 1 + SETTINGS.graceDays);
    expect(invoiceStatus(inv())).toBe("due");
    expect(invoiceTotal(inv())).toBe(45);
  });

  it("is overdue with a late fee the day after the grace period ends", () => {
    setToday(2026, 12, 2 + SETTINGS.graceDays);
    expect(invoiceStatus(inv())).toBe("overdue");
    expect(invoiceTotal(inv())).toBe(45 + SETTINGS.lateFee);
  });

  it("keeps the late fee on record once an overdue bill is paid", () => {
    setToday(2026, 12, 20);
    const i = inv();
    payInvoice(i);
    expect(invoiceStatus(i)).toBe("paid");
    expect(i.lateFee).toBe(SETTINGS.lateFee);
    expect(i.paidOn).toBe("2026-12-20");
  });
});

describe("balances and months paid", () => {
  // Started Sept 1 at $50/month, paid 2 months; today is Dec 4.
  const behindTenant = () => {
    const r = rental({ start: "2026-09-01", prorate: false, rate: 50 });
    markMonthsAlreadyPaid(r, 2);
    return r;
  };

  it("counts months paid and the paid-through month", () => {
    const r = behindTenant();
    expect(monthsPaid(r)).toBe(2);
    expect(paidThrough(r)).toBe("2026-10");
  });

  it("counts months behind and totals the balance with late fees", () => {
    const r = behindTenant();
    // November is overdue (50 + 20 fee); December is due but within grace (50)
    expect(monthsBehind(r)).toBe(2);
    expect(balanceDue(r)).toBe(120);
  });

  it("reports nothing paid for a brand-new tenant", () => {
    expect(paidThrough(rental())).toBeNull();
    expect(monthsPaid(rental())).toBe(0);
  });

  it("can mark more months paid than have been billed (prepaid tenants)", () => {
    const r = rental({ prorate: false });
    markMonthsAlreadyPaid(r, 4);
    expect(paidThrough(r)).toBe("2027-03");
  });
});

describe("recordMonthPayment", () => {
  it("pays the oldest unpaid month first", () => {
    const r = rental({ start: "2026-10-01", prorate: false });
    expect(recordMonthPayment(r).period).toBe("2026-10");
    expect(recordMonthPayment(r).period).toBe("2026-11");
  });

  it("pays ahead once everything billed is paid", () => {
    const r = rental({ prorate: false });
    recordMonthPayment(r); // Dec
    recordMonthPayment(r); // Jan
    const ahead = recordMonthPayment(r);
    expect(ahead.period).toBe("2027-02");
    expect(paidThrough(r)).toBe("2027-02");
  });

  it("does not pay past a move-out date", () => {
    const r = rental({ prorate: false });
    endRental(r, "2026-12-31", false);
    recordMonthPayment(r);
    expect(recordMonthPayment(r)).toBeNull();
  });
});

describe("changeRent and endRental", () => {
  it("updates unpaid monthly bills but never changes paid ones", () => {
    const r = rental({ start: "2026-11-01", prorate: false });
    recordMonthPayment(r); // Nov paid at 45
    changeRent(r, 55);
    expect(r.rate).toBe(55);
    expect(r.invoices.map((i) => i.amount)).toEqual([45, 55, 55]);
  });

  it("removes unpaid bills after the move-out date but keeps what is owed", () => {
    const r = rental({ start: "2026-11-01", prorate: false });
    endRental(r, "2026-12-04", true);
    expect(periods(r)).toEqual(["2026-11", "2026-12"]);
    expect(r.vacated).toBe(true);
  });
});

describe("price list", () => {
  it("matches Minster Stor-N-Lok's posted monthly rates", () => {
    expect(Object.fromEntries(Object.entries(SIZES).map(([s, v]) => [s, v.rate]))).toEqual({
      "5x10": 53.6, "10x10": 91.16, "10x15": 107.5, "10x20": 134.06, "10x30": 214.5,
    });
  });

  it("prorates real rates to the cent", () => {
    const r = makeRental({ id: "B107", size: "10x10", rate: SIZES["10x10"].rate }, { name: "T", start: "2026-12-04" });
    syncInvoices(r);
    // 91.16 × 28/31 = 82.337… → 82.34, plus the $25 admin fee
    expect(r.invoices[0].amount).toBe(107.34);
  });
});

describe("seedData", () => {
  it("creates unique unit numbers and rentals that point at real units", () => {
    const { units, rentals } = seedData();
    const ids = units.map((u) => u.id);
    expect(new Set(ids).size).toBe(ids.length);
    rentals.forEach((r) => expect(ids).toContain(r.unitId));
  });
});
