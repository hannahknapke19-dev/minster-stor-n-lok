import { useRef, useState } from "react";
import {
  ArrowRight, CalendarCheck, ChevronRight, Clock, CreditCard, KeyRound, Mail, MapPin, Phone, ShieldCheck, Warehouse,
} from "lucide-react";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import UnitFootprint from "../components/UnitFootprint";
import PasswordField from "../components/PasswordField";
import { BUSINESS, PHOTOS } from "../business";
import {
  SETTINGS, SIZES, addDays, fmtDate, iso, makeRental, money, rentalForUnit, syncInvoices, today, unitLabel,
} from "../billing";

export default function RentUnits({ store, auth, notify, onRented }) {
  const { db, update } = store;
  const [size, setSize] = useState("");
  const [availOnly, setAvailOnly] = useState(true);
  const [renting, setRenting] = useState(null);
  const unitsRef = useRef(null);

  const isFree = (u) => !rentalForUnit(db, u.id);
  const units = db.units.filter((u) => (!size || u.size === size) && (!availOnly || isFree(u)));
  const sizeNames = Object.keys(SIZES);

  const sizeSummary = Object.entries(SIZES).map(([s, info]) => {
    const ofSize = db.units.filter((u) => u.size === s);
    return {
      size: s,
      from: ofSize.length ? Math.min(...ofSize.map((u) => u.rate)) : info.rate,
      available: ofSize.filter(isFree).length,
    };
  });

  const showUnits = (s = "") => {
    setSize(s);
    unitsRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Returns an error message to show in the form, or nothing on success.
  async function handleRent({ password, ...details }) {
    if (rentalForUnit(db, renting.id)) {
      notify("Sorry, that unit was just rented.");
      setRenting(null);
      return;
    }
    if (auth.tenantEmail) {
      details.email = auth.tenantEmail;
    } else {
      const email = details.email.toLowerCase().trim();
      if (db.rentals.some((r) => r.email === email)) {
        return "That email already has an account. Sign in on My Account first, then come back to rent another unit.";
      }
      const res = await auth.createTenantPassword(email, password);
      if (!res.ok) return res.error;
    }
    update((d) => d.rentals.push(makeRental(renting, details)));
    notify(`Unit ${renting.id} is yours! Here's your payment schedule.`);
    setRenting(null);
    onRented();
  }

  return (
    <>
      {/* ---------- Hero ---------- */}
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <div className="eyebrow">Self storage in Minster, Ohio</div>
            <h1>Secure storage, <em>simple</em> monthly billing.</h1>
            <p className="hero-lead">
              Storage units from {sizeNames[0]} to {sizeNames[sizeNames.length - 1]}. Reserve online in minutes
              and pay month to month with no long-term contract.
            </p>
            <div className="hero-actions">
              <button className="btn btn-accent btn-lg" onClick={() => showUnits()}>
                See available units <ArrowRight />
              </button>
              <a className="btn btn-outline-light btn-lg" href="#account">
                <CreditCard /> Pay my bill
              </a>
            </div>
            <div className="hero-facts">
              <span className="hero-fact"><ShieldCheck /> Gated, secure access</span>
              <span className="hero-fact"><CalendarCheck /> Month-to-month</span>
              <span className="hero-fact"><Clock /> {SETTINGS.graceDays}-day grace period</span>
            </div>
          </div>

          <div className="size-finder">
            <div className="size-finder-head">
              <h2>Unit sizes &amp; prices</h2>
              <p>Pick a size to see open units.</p>
            </div>
            {sizeSummary.map((s) => (
              <button key={s.size} className="size-option" onClick={() => showUnits(s.size)}>
                <span className="size-chip">{s.size}</span>
                <span>
                  <b>{s.size} ft storage unit</b>
                  <span>{s.available ? `${s.available} available` : "Call for availability"}</span>
                </span>
                <span className="size-price">
                  <span>
                    <strong className="num">{money(s.from)}</strong>
                    <small>per month</small>
                  </span>
                  <ChevronRight className="size-chevron" />
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Units ---------- */}
      <section className="section" ref={unitsRef}>
        <div className="container">
          <div className="section-head">
            <div>
              <div className="eyebrow">Our units</div>
              <h2>Available storage units</h2>
              <p>All prices are per month. Your first month is prorated to your move-in date.</p>
            </div>
          </div>

          <div className="toolbar">
            <div className="pills" role="tablist" aria-label="Filter by size">
              <button className={`pill ${size === "" ? "active" : ""}`} onClick={() => setSize("")}>All sizes</button>
              {Object.keys(SIZES).map((s) => (
                <button key={s} className={`pill ${size === s ? "active" : ""}`} onClick={() => setSize(s)}>{s}</button>
              ))}
            </div>
            <div className="toolbar-right">
              <label className="check">
                <input type="checkbox" checked={availOnly} onChange={(e) => setAvailOnly(e.target.checked)} />
                Available only
              </label>
            </div>
          </div>

          {units.length === 0 ? (
            <div className="card empty">
              <Warehouse />
              <b>No units match those filters</b>
              Try another size, or call us at <a href={BUSINESS.phoneHref}>{BUSINESS.phone}</a> to join the waitlist.
            </div>
          ) : (
            <div className="unit-grid">
              {units.map((u) => {
                const taken = !isFree(u);
                return (
                  <article key={u.id} className={`unit-card ${taken ? "taken" : ""}`}>
                    <div className="unit-visual">
                      <span className="unit-id">UNIT {u.id}</span>
                      <span className="unit-avail">
                        {taken ? <StatusBadge status="upcoming">Rented</StatusBadge> : <StatusBadge status="paid">Available</StatusBadge>}
                      </span>
                      {SIZES[u.size]?.photo
                        ? <img className="unit-photo" src={SIZES[u.size].photo} alt={`${u.size} storage unit`} loading="lazy" />
                        : <UnitFootprint size={u.size} />}
                    </div>
                    <div className="unit-body">
                      <div className="unit-title">
                        <h3>{u.size}<small>{SIZES[u.size] ? "ft" : ""}</small></h3>
                      </div>
                      <p className="unit-fits">Storage unit · month-to-month</p>
                      <div className="unit-foot">
                        <div className="price num">{money(u.rate)}<small> /mo</small></div>
                        <button className="btn btn-sm" disabled={taken} onClick={() => setRenting(u)}>
                          {taken ? "Rented" : <>Rent now <ArrowRight /></>}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ---------- Photo gallery (shown once photos are added in business.js) ---------- */}
      {PHOTOS.length > 0 && (
        <section className="section section-alt">
          <div className="container">
            <div className="section-head">
              <div>
                <div className="eyebrow">Our facility</div>
                <h2>Take a look around</h2>
              </div>
            </div>
            <div className="gallery">
              {PHOTOS.map((p) => (
                <figure key={p.src}>
                  <img src={p.src} alt={p.caption || "Minster Stor-N-Lok facility"} loading="lazy" />
                  {p.caption && <figcaption>{p.caption}</figcaption>}
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ---------- How it works ---------- */}
      <section className="section section-alt">
        <div className="container">
          <div className="section-head">
            <div>
              <div className="eyebrow">How it works</div>
              <h2>Rent a unit in three easy steps</h2>
            </div>
          </div>
          <div className="steps">
            <div className="step">
              <div className="step-icon"><Warehouse /></div>
              <h3>Choose your unit</h3>
              <p>Compare sizes and prices, then pick the unit that fits your belongings and budget.</p>
            </div>
            <div className="step">
              <div className="step-icon"><KeyRound /></div>
              <h3>Reserve online</h3>
              <p>Enter your details and move-in date. You&apos;ll see exactly what&apos;s due before you confirm.</p>
            </div>
            <div className="step">
              <div className="step-icon"><CreditCard /></div>
              <h3>Move in &amp; pay monthly</h3>
              <p>Rent is due on the 1st. Pay online anytime or turn on autopay and never think about it.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Visit ---------- */}
      <section className="section">
        <div className="container visit">
          <div className="visit-card dark">
            <div className="eyebrow">Locally owned</div>
            <h2 style={{ fontSize: "1.8rem", margin: "12px 0 12px" }}>Storage you can count on, right here in Minster.</h2>
            <p>
              Questions about sizes, availability, or your account? Stop by the office or give us a call.
              We&apos;re happy to help you find the right space.
            </p>
            <div className="hero-actions">
              <a className="btn btn-accent" href={BUSINESS.phoneHref}><Phone /> Call {BUSINESS.phone}</a>
            </div>
          </div>
          <div className="visit-card">
            <h2 style={{ fontSize: "1.25rem" }}>Contact &amp; office hours</h2>
            <ul className="contact-list">
              <li>
                <span className="contact-icon"><MapPin /></span>
                <div><b>Location</b><span>{BUSINESS.street}, {BUSINESS.cityStateZip}</span></div>
              </li>
              <li>
                <span className="contact-icon"><Phone /></span>
                <div><b>Phone</b><a href={BUSINESS.phoneHref}>{BUSINESS.phone}</a></div>
              </li>
              <li>
                <span className="contact-icon"><Clock /></span>
                <div><b>Office hours</b><span>{BUSINESS.hours}</span></div>
              </li>
              <li>
                <span className="contact-icon"><Mail /></span>
                <div><b>Mailing address</b><span>{BUSINESS.mailing}</span></div>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {renting && <RentDialog unit={renting} signedInEmail={auth.tenantEmail} onCancel={() => setRenting(null)} onConfirm={handleRent} />}
    </>
  );
}

function RentDialog({ unit, signedInEmail, onCancel, onConfirm }) {
  const t = today();
  const [form, setForm] = useState({ name: "", email: signedInEmail, phone: "", start: iso(t), autopay: false });
  const [password, setPassword] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const quote = makeRental(unit, { name: "", start: form.start || iso(t) });
  syncInvoices(quote);
  const [first, second] = quote.invoices;
  const prorated = first.amount - SETTINGS.adminFee;

  return (
    <Modal
      title={`Rent unit ${unit.id}`}
      subtitle={`${unitLabel(unit)} storage unit · ${money(unit.rate)}/month`}
      onClose={onCancel}
    >
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!signedInEmail && password !== confirmPw) return setError("The two passwords don't match.");
          setBusy(true);
          const problem = await onConfirm({ ...form, name: form.name.trim(), phone: form.phone.trim(), password });
          setBusy(false);
          setError(problem || "");
        }}
      >
        {error && <p className="error" role="alert">{error}</p>}
        <label className="field">Full name<input required autoComplete="name" value={form.name} onChange={set("name")} /></label>
        <div className="grid-2">
          <label className="field">
            Email
            <input type="email" required autoComplete="username" value={form.email} onChange={set("email")} readOnly={!!signedInEmail} />
          </label>
          <label className="field">Phone<input type="tel" required autoComplete="tel" value={form.phone} onChange={set("phone")} /></label>
        </div>
        {signedInEmail ? (
          <p className="field-hint">Signed in as {signedInEmail}. This unit will be added to your account.</p>
        ) : (
          <div className="grid-2">
            <PasswordField label="Create a password" value={password} onChange={setPassword} isNew hint="At least 8 characters. You'll use it to pay your bill." />
            <PasswordField label="Confirm password" value={confirmPw} onChange={setConfirmPw} isNew />
          </div>
        )}
        <label className="field">
          Move-in date
          <input type="date" required min={iso(t)} max={iso(addDays(t, 60))} value={form.start} onChange={set("start")} />
        </label>
        <label className="check">
          <input type="checkbox" checked={form.autopay} onChange={set("autopay")} />
          Enroll in autopay (charged automatically on each due date)
        </label>

        <div className="summary">
          <div className="summary-row"><span>Prorated rent ({first.note.match(/\d+\/\d+ days/)?.[0]})</span><span className="num">{money(prorated)}</span></div>
          <div className="summary-row"><span>One-time admin fee</span><span className="num">{money(SETTINGS.adminFee)}</span></div>
          <div className="summary-row total"><span>Due at move-in · {fmtDate(first.due)}</span><span className="num">{money(first.amount)}</span></div>
          {second && <div className="summary-row muted"><span>Then on the 1st of each month</span><span className="num">{money(second.amount)}</span></div>}
        </div>

        <div className="modal-foot">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button>
          <button className="btn btn-accent" disabled={busy}>{busy ? "Saving…" : <>Reserve &amp; sign lease</>}</button>
        </div>
      </form>
    </Modal>
  );
}
