import { useState } from "react";
import { AlertTriangle, CircleCheck, Clock, CreditCard, LogOut, Mail, Warehouse } from "lucide-react";
import StatusBadge from "../components/StatusBadge";
import { PageHero } from "../components/Layout";
import {
  SETTINGS, balanceDue, endRental, fmtDate, fmtMonth, invoiceStatus, invoiceTotal, isOwed, iso, money,
  nextUpcoming, parse, payInvoice, round2, today, unitLabel,
} from "../billing";

export default function Account({ store, notify, email, setEmail }) {
  const { db, update, updateRental } = store;
  const [input, setInput] = useState("");
  const mine = email ? db.rentals.filter((r) => r.email === email) : [];

  if (!mine.length) {
    return (
      <>
        <PageHero eyebrow="Tenant portal" title="My Account" subtitle="View your units, payment history, and pay your bill online." />
        <div className="container page-body">
          <div className="card login-card">
            <div className="icon-circle"><Mail /></div>
            <h2>Sign in to your account</h2>
            <p className="muted" style={{ marginBottom: 20 }}>
              Enter the email address you used when you rented. Demo: <code>demo@example.com</code>
            </p>
            {email && <p className="error" style={{ marginBottom: 16 }}>We couldn&apos;t find any rentals for {email}.</p>}
            <form className="stack" onSubmit={(e) => { e.preventDefault(); setEmail(input); }}>
              <label className="field">
                Email address
                <input type="email" required autoComplete="email" placeholder="you@example.com" value={input} onChange={(e) => setInput(e.target.value)} />
              </label>
              <button className="btn btn-block">Continue</button>
            </form>
          </div>
        </div>
      </>
    );
  }

  const total = round2(mine.reduce((s, r) => s + balanceDue(r), 0));
  const anyOverdue = mine.some((r) => r.invoices.some((i) => invoiceStatus(i) === "overdue"));
  const tone = total === 0 ? "ok" : anyOverdue ? "overdue" : "due";
  const message =
    total === 0 ? "You're all paid up. Thank you!"
      : anyOverdue ? `Past due. A ${money(SETTINGS.lateFee)} late fee has been added.`
        : "Your monthly rent is due now.";
  const MsgIcon = total === 0 ? CircleCheck : anyOverdue ? AlertTriangle : Clock;

  function payAll() {
    update((d) => d.rentals.filter((r) => r.email === email).forEach((r) => r.invoices.filter(isOwed).forEach((i) => payInvoice(i))));
    notify("Payment received. Thank you!");
  }

  return (
    <>
      <PageHero eyebrow="Tenant portal" title={`Welcome back, ${mine[0].name.split(" ")[0]}`} subtitle={email}>
        <button className="btn btn-outline-light btn-sm" onClick={() => setEmail("")}><LogOut /> Sign out</button>
      </PageHero>
      <div className="container page-body">
        <div className={`balance ${tone}`}>
          <div>
            <div className="balance-label">Total balance due</div>
            <div className="balance-amt">{money(total)}</div>
            <div className="balance-msg"><MsgIcon /> {message}</div>
          </div>
          {total > 0 && <button className="btn btn-accent btn-lg" onClick={payAll}><CreditCard /> Pay {money(total)}</button>}
        </div>

        {mine.map((r) => (
          <RentalCard key={r.id} rental={r} unit={db.units.find((u) => u.id === r.unitId)} updateRental={updateRental} notify={notify} />
        ))}
      </div>
    </>
  );
}

function RentalCard({ rental: r, unit, updateRental, notify }) {
  const next = nextUpcoming(r);
  const ended = r.vacated || (r.endDate && parse(r.endDate) < today());
  const invoices = [...r.invoices].reverse();

  function moveOut() {
    const t = today();
    const last = iso(new Date(t.getFullYear(), t.getMonth() + 1, 0));
    if (!confirm(`Move out of unit ${r.unitId}? Your last day will be ${fmtDate(last)}.`)) return;
    updateRental(r.id, (x) => endRental(x, last, false));
    notify("Move-out scheduled.");
  }

  const details = `Renting since ${fmtDate(r.start)}`;

  return (
    <section className="card rental">
      <div className="rental-head">
        <div className="rental-title">
          <div className="rental-icon"><Warehouse /></div>
          <div>
            <h3>Unit {r.unitId} <span className="muted" style={{ fontWeight: 500 }}>· {unit ? unitLabel(unit) : ""}</span></h3>
            <p>{details}{r.endDate && ` · Move-out ${fmtDate(r.endDate)}`}</p>
          </div>
        </div>
        {!ended && (
          <div className="row">
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => {
                updateRental(r.id, (x) => { x.autopay = !x.autopay; });
                notify(r.autopay ? "Autopay turned off." : "Autopay is on. We'll charge you on each due date.");
              }}
            >
              {r.autopay ? "Turn off autopay" : "Turn on autopay"}
            </button>
            {!r.endDate && <button className="btn btn-danger-ghost btn-sm" onClick={moveOut}>Schedule move-out</button>}
          </div>
        )}
      </div>

      <div className="kv">
        <div><span>Monthly rent</span><b>{money(r.rate)}</b></div>
        <div><span>Balance due</span><b className={balanceDue(r) ? "text-red" : ""}>{money(balanceDue(r))}</b></div>
        <div><span>Next payment</span><b>{next ? `${money(next.amount)} · ${fmtDate(next.due)}` : "—"}</b></div>
        <div><span>Autopay</span><b>{r.autopay ? <StatusBadge status="paid">On</StatusBadge> : <StatusBadge status="upcoming">Off</StatusBadge>}</b></div>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Billing month</th><th>Due date</th><th>Status</th><th className="right">Amount</th><th></th></tr>
          </thead>
          <tbody>
            {invoices.map((inv) => {
              const st = invoiceStatus(inv);
              return (
                <tr key={inv.id}>
                  <td><span className="cell-strong">{fmtMonth(inv.period)}</span><div className="small muted">{inv.note}</div></td>
                  <td className="num">{fmtDate(inv.due)}</td>
                  <td>
                    <StatusBadge status={st} />
                    {inv.paidOn && <div className="small muted" style={{ marginTop: 4 }}>Paid {fmtDate(inv.paidOn)}</div>}
                  </td>
                  <td className="right num">
                    <span className="cell-strong">{money(invoiceTotal(inv))}</span>
                    {(st === "overdue" || inv.lateFee > 0) && <div className="small muted">incl. {money(SETTINGS.lateFee)} late fee</div>}
                  </td>
                  <td className="right">
                    {isOwed(inv) && (
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          updateRental(r.id, (x) => payInvoice(x.invoices.find((i) => i.id === inv.id)));
                          notify("Payment received. Thank you!");
                        }}
                      >
                        Pay
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
