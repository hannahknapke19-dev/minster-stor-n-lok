import { useState } from "react";
import {
  AlertTriangle, CircleCheck, DollarSign, Gauge, KeyRound, LockKeyhole, LogOut, Pencil, Plus, Search, TrendingUp, Users, Wallet, Warehouse,
} from "lucide-react";
import StatusBadge from "../components/StatusBadge";
import TenantDialog from "../components/TenantDialog";
import Modal from "../components/Modal";
import { ChangeOwnerPassword } from "../components/SignIn";
import { PageHero } from "../components/Layout";
import {
  activeRentals, balanceDue, changeRent, currentPeriod, endRental, fmtDate, fmtMonth, invoiceStatus, invoiceTotal,
  iso, makeRental, markMonthsAlreadyPaid, money, monthsBehind, monthsPaid, nextUpcoming, paidThrough, parse,
  recordMonthPayment, rentalForUnit, round2, seedData, today, unitLabel,
} from "../billing";

const initials = (name) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

function tenantStatus(r) {
  const behind = monthsBehind(r);
  const overdue = r.invoices.some((i) => invoiceStatus(i) === "overdue");
  if (overdue) return <StatusBadge status="overdue">{behind} month{behind > 1 ? "s" : ""} behind</StatusBadge>;
  if (behind) return <StatusBadge status="due">Due now</StatusBadge>;
  const through = paidThrough(r);
  if (through && through > currentPeriod()) return <StatusBadge status="info">Paid ahead</StatusBadge>;
  return <StatusBadge status="paid">Paid up</StatusBadge>;
}

function Stat({ label, value, sub, icon: Icon, tone, children }) {
  return (
    <div className="stat">
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        <span className={`stat-icon ${tone || ""}`}><Icon /></span>
      </div>
      <div className={`stat-value ${tone === "red" ? "red" : ""}`}>{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
      {children}
    </div>
  );
}

export default function OwnerDashboard({ store, auth, notify }) {
  const { db, update, updateRental, restoreSample, clearAll } = store;
  const [adding, setAdding] = useState(false);
  const [loginCode, setLoginCode] = useState(null); // { name, email, code }
  const [changingPassword, setChangingPassword] = useState(false);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("tenants");

  const active = activeRentals(db);
  const t = today();
  const thisMonth = currentPeriod();
  const occupancy = db.units.length ? Math.round((active.length / db.units.length) * 100) : 0;
  const monthly = active.reduce((s, r) => s + r.rate, 0);
  const outstanding = round2(db.rentals.reduce((s, r) => s + balanceDue(r), 0));
  const collected = db.rentals.reduce(
    (s, r) => s + r.invoices.filter((i) => i.paidOn?.startsWith(thisMonth)).reduce((a, i) => a + i.amount + i.lateFee, 0),
    0,
  );
  const overdue = db.rentals.flatMap((r) => r.invoices.filter((i) => invoiceStatus(i) === "overdue").map((i) => ({ r, i })));
  const behindCount = new Set(overdue.map(({ r }) => r.id)).size;
  const tenants = active
    .filter((r) => `${r.name} ${r.unitId} ${r.phone}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  // ----- actions -----
  function addTenant(f) {
    update((d) => {
      let unit = d.units.find((u) => u.id.toLowerCase() === f.unitId.toLowerCase());
      if (!unit) {
        unit = { id: f.unitId, size: f.size || "Custom", rate: f.rate };
        d.units.push(unit);
      }
      const r = makeRental(unit, { name: f.name, email: f.email, phone: f.phone, start: f.start, rate: f.rate, prorate: false });
      markMonthsAlreadyPaid(r, f.monthsPaid);
      d.rentals.push(r);
    });
    setAdding(false);
    setTab("tenants");
    notify(`${f.name} added to unit ${f.unitId}.${f.email ? " Use the key button to give them a login code." : ""}`);
  }

  function recordPayment(r) {
    const preview = structuredClone(r);
    const inv = recordMonthPayment(preview);
    if (!inv) return notify("Nothing left to pay on this rental.");
    if (!confirm(`Record a ${money(inv.amount + inv.lateFee)} payment from ${r.name} for ${fmtMonth(inv.period)}?`)) return;
    updateRental(r.id, (x) => recordMonthPayment(x));
    notify(`Payment recorded. ${r.name} is paid through ${fmtMonth(inv.period)}.`);
  }

  async function giveLoginCode(r) {
    if (!r.email) return notify(`Add an email for ${r.name} first. Their email is their sign-in name.`);
    const reset = auth.tenantHasPassword(r.email);
    if (reset && !confirm(`${r.name} already has a password. Create a code so they can choose a new one? Their current password keeps working until they use it.`)) return;
    const code = await auth.createLoginCode(r.email);
    setLoginCode({ name: r.name, email: r.email, code });
  }

  function startFresh() {
    if (!confirm("Remove ALL tenants and start with an empty list?")) return;
    clearAll();
    auth.resetTenants([], false);
  }

  function loadSample() {
    if (!confirm("Erase everything and load the sample tenants?")) return;
    restoreSample();
    auth.resetTenants(seedData().rentals.map((r) => r.email), true);
  }

  function editRent(r) {
    const v = prompt(`New monthly rent for ${r.name} (unit ${r.unitId}):`, r.rate);
    if (v === null) return;
    const rate = Number(String(v).replace(/[$,]/g, ""));
    if (!(rate > 0)) return notify("Please enter a dollar amount, like 85.");
    updateRental(r.id, (x) => changeRent(x, rate));
    notify(`Rent for ${r.name} is now ${money(rate)} per month.`);
  }

  function moveOut(r) {
    if (!confirm(`Move ${r.name} out of unit ${r.unitId} today? Unpaid future months will be removed; anything they already owe stays on record.`)) return;
    updateRental(r.id, (x) => endRental(x, iso(t), true));
    notify(`Unit ${r.unitId} is now vacant.`);
  }

  return (
    <>
      <PageHero
        eyebrow="Owner dashboard"
        title="Facility overview"
        subtitle={`Today is ${t.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}`}
      >
        <div className="row">
          <button className="btn btn-outline-light btn-sm" onClick={startFresh}>Start fresh</button>
          <button className="btn btn-outline-light btn-sm" onClick={loadSample}>Load sample data</button>
          <button className="btn btn-accent btn-sm" onClick={() => setAdding(true)}><Plus /> Add tenant</button>
          <button className="btn btn-outline-light btn-sm btn-icon" title="Change owner password" aria-label="Change owner password" onClick={() => setChangingPassword(true)}><LockKeyhole /></button>
          <button className="btn btn-outline-light btn-sm" onClick={() => auth.signOut("owner")}><LogOut /> Sign out</button>
        </div>
      </PageHero>

      <div className="container page-body">
        <div className="stats">
          <Stat label="Occupancy" value={`${occupancy}%`} sub={`${active.length} of ${db.units.length} units rented`} icon={Gauge} tone="orange">
            <div className="meter"><span style={{ width: `${occupancy}%` }} /></div>
          </Stat>
          <Stat label="Monthly rent roll" value={money(monthly)} sub="Scheduled rent per month" icon={TrendingUp} />
          <Stat label="Collected this month" value={money(collected)} sub={fmtMonth(thisMonth)} icon={Wallet} />
          <Stat
            label="Outstanding balance"
            value={money(outstanding)}
            sub={behindCount ? `${behindCount} tenant${behindCount > 1 ? "s" : ""} past due` : "Everyone is current"}
            icon={outstanding ? AlertTriangle : DollarSign}
            tone={outstanding ? "red" : ""}
          />
        </div>

        <section className="card">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === "tenants"} className={`tab ${tab === "tenants" ? "active" : ""}`} onClick={() => setTab("tenants")}>
              <Users size={16} /> Tenants <span className="count">{active.length}</span>
            </button>
            <button role="tab" aria-selected={tab === "pastdue"} className={`tab ${tab === "pastdue" ? "active" : ""}`} onClick={() => setTab("pastdue")}>
              <AlertTriangle size={16} /> Past due <span className={`count ${overdue.length ? "red" : ""}`}>{overdue.length}</span>
            </button>
            <button role="tab" aria-selected={tab === "units"} className={`tab ${tab === "units" ? "active" : ""}`} onClick={() => setTab("units")}>
              <Warehouse size={16} /> Units <span className="count">{db.units.length}</span>
            </button>
          </div>

          {tab === "tenants" && (
            <>
              <div className="card-head">
                <div>
                  <h3>Current tenants</h3>
                  <p>Record payments, adjust rent, and track how many months each tenant has paid.</p>
                </div>
                <div className="input-icon" style={{ width: 260 }}>
                  <Search />
                  <input placeholder="Search name, unit, or phone" aria-label="Search tenants" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
              </div>
              {tenants.length === 0 ? (
                <div className="empty">
                  <Users />
                  <b>{search ? "No tenants match that search" : "No tenants yet"}</b>
                  {!search && <>Click <b style={{ display: "inline" }}>Add tenant</b> to enter your first one.</>}
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Tenant</th><th>Unit</th><th className="right">Rent</th><th>Months paid</th><th>Paid through</th><th>Status</th><th className="right">Owes</th><th className="right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tenants.map((r) => {
                        const through = paidThrough(r);
                        const owes = balanceDue(r);
                        return (
                          <tr key={r.id}>
                            <td>
                              <div className="person">
                                <span className="avatar">{initials(r.name)}</span>
                                <div><b>{r.name}</b><span>{r.phone || r.email || "No contact info"}</span></div>
                              </div>
                            </td>
                            <td><span className="unit-tag">{r.unitId}</span></td>
                            <td className="right num">{money(r.rate)}</td>
                            <td><span className="paid-count num"><b>{monthsPaid(r)}</b><span className="muted small">mo</span></span></td>
                            <td className="num nowrap">{through ? fmtMonth(through) : <span className="muted">Nothing yet</span>}</td>
                            <td>
                              <div className="row" style={{ gap: 6 }}>
                                {tenantStatus(r)}
                                {r.autopay && <StatusBadge status="upcoming">Autopay</StatusBadge>}
                              </div>
                            </td>
                            <td className={`right num ${owes ? "text-red" : ""}`}>{money(owes)}</td>
                            <td>
                              <div className="actions">
                                <button className="btn btn-sm" onClick={() => recordPayment(r)}><Plus /> Payment</button>
                                <button className="btn btn-ghost btn-sm btn-icon" title="Give login code" aria-label={`Give a login code to ${r.name}`} onClick={() => giveLoginCode(r)}><KeyRound /></button>
                                <button className="btn btn-ghost btn-sm btn-icon" title="Edit rent" aria-label={`Edit rent for ${r.name}`} onClick={() => editRent(r)}><Pencil /></button>
                                <button className="btn btn-danger-ghost btn-sm btn-icon" title="Move out" aria-label={`Move out ${r.name}`} onClick={() => moveOut(r)}><LogOut /></button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {tab === "pastdue" && (
            overdue.length === 0 ? (
              <div className="empty"><CircleCheck /><b>No past-due payments</b>Every tenant is current.</div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th>Tenant</th><th>Unit</th><th>Billing month</th><th>Due date</th><th>Days late</th><th className="right">Amount</th></tr>
                  </thead>
                  <tbody>
                    {overdue.map(({ r, i }) => (
                      <tr key={i.id}>
                        <td>
                          <div className="person">
                            <span className="avatar">{initials(r.name)}</span>
                            <div><b>{r.name}</b><span>{[r.phone, r.email].filter(Boolean).join(" · ")}</span></div>
                          </div>
                        </td>
                        <td><span className="unit-tag">{r.unitId}</span></td>
                        <td>{fmtMonth(i.period)}</td>
                        <td className="num">{fmtDate(i.due)}</td>
                        <td><StatusBadge status="overdue">{Math.round((t - parse(i.due)) / 86400000)} days</StatusBadge></td>
                        <td className="right num cell-strong">{money(invoiceTotal(i))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {tab === "units" && (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Unit</th><th>Size</th><th>Status</th><th>Tenant</th><th className="right">Rate</th><th className="right">Balance</th><th>Next due</th></tr>
                </thead>
                <tbody>
                  {db.units.map((u) => {
                    const r = rentalForUnit(db, u.id);
                    const bal = r ? balanceDue(r) : 0;
                    const next = r && nextUpcoming(r);
                    return (
                      <tr key={u.id}>
                        <td><span className="unit-tag">{u.id}</span></td>
                        <td>{unitLabel(u)}</td>
                        <td>
                          {!r ? <StatusBadge status="upcoming">Vacant</StatusBadge>
                            : bal ? <StatusBadge status="overdue">Balance due</StatusBadge>
                              : <StatusBadge status="paid">Occupied</StatusBadge>}
                        </td>
                        <td>{r ? r.name : <span className="muted">—</span>}</td>
                        <td className="right num">{money(r ? r.rate : u.rate)}</td>
                        <td className={`right num ${bal ? "text-red" : ""}`}>{r ? money(bal) : "—"}</td>
                        <td className="num">{next ? fmtDate(next.due) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {adding && <TenantDialog db={db} onCancel={() => setAdding(false)} onSave={addTenant} />}

      {loginCode && (
        <Modal title={`Login code for ${loginCode.name}`} subtitle={loginCode.email} onClose={() => setLoginCode(null)}>
          <div className="stack">
            <div className="login-code" aria-label="Login code">{loginCode.code}</div>
            <p className="muted">
              Give this code to {loginCode.name.split(" ")[0]} by phone or in person. On <b>My Account</b> they choose
              <b> Use a login code</b>, enter it with their email, and pick a password. It works once and expires in 3 days.
              This is the only time it&apos;s shown.
            </p>
            <div className="modal-foot"><button className="btn" onClick={() => setLoginCode(null)}>Done</button></div>
          </div>
        </Modal>
      )}

      {changingPassword && (
        <Modal title="Change owner password" onClose={() => setChangingPassword(false)}>
          <ChangeOwnerPassword auth={auth} onDone={(ok) => { setChangingPassword(false); if (ok === true) notify("Owner password changed."); }} />
        </Modal>
      )}
    </>
  );
}
