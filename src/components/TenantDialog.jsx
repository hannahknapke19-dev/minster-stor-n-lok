import { useState } from "react";
import { Info } from "lucide-react";
import Modal from "./Modal";
import {
  fmtDate, fmtMonth, iso, makeRental, markMonthsAlreadyPaid, money, paidThrough, rentalForUnit, today, unitLabel,
} from "../billing";

// Owner form for entering a tenant by hand (new or existing customer).
export default function TenantDialog({ db, onCancel, onSave }) {
  const [form, setForm] = useState({
    name: "", phone: "", email: "", unitId: "", size: "", rate: "", start: iso(today()), monthsPaid: 0,
  });
  const [rateTouched, setRateTouched] = useState(false);
  const [error, setError] = useState("");

  const vacant = db.units.filter((u) => !rentalForUnit(db, u.id));
  const unit = db.units.find((u) => u.id.toLowerCase() === form.unitId.trim().toLowerCase());
  const isNewUnit = form.unitId.trim() && !unit;

  function set(key, value) {
    const next = { ...form, [key]: value };
    if (key === "unitId" && !rateTouched) {
      const u = db.units.find((x) => x.id.toLowerCase() === value.trim().toLowerCase());
      next.rate = u ? String(u.rate) : "";
    }
    if (key === "rate") setRateTouched(true);
    setError("");
    setForm(next);
  }

  const rate = Number(form.rate);
  const months = Math.max(0, Math.floor(Number(form.monthsPaid) || 0));

  // Preview what "months already paid" means.
  let preview = null;
  if (rate > 0 && form.start) {
    const r = makeRental({ id: "x" }, { name: "", start: form.start, rate, prorate: false });
    markMonthsAlreadyPaid(r, months);
    const through = paidThrough(r);
    preview = (
      <div className="callout">
        <Info />
        <div>
          <b>{money(rate)}</b> is due on the 1st of each month, starting {fmtDate(form.start)}.{" "}
          {through ? <>With {months} month{months === 1 ? "" : "s"} paid, they&apos;re paid through <b>{fmtMonth(through)}</b>.</>
            : "No months are marked as paid yet."}
        </div>
      </div>
    );
  }

  function submit(e) {
    e.preventDefault();
    if (unit && rentalForUnit(db, unit.id)) return setError(`Unit ${unit.id} already has a tenant. Move them out first.`);
    if (!(rate > 0)) return setError("Enter the monthly rent as a dollar amount.");
    onSave({
      name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim(),
      unitId: unit ? unit.id : form.unitId.trim().toUpperCase(), size: form.size.trim(),
      rate, start: form.start, monthsPaid: months,
    });
  }

  return (
    <Modal title="Add a tenant" subtitle="Enter a new or existing tenant and their monthly rent." onClose={onCancel}>
      <form className="stack" onSubmit={submit}>
        <label className="field">Tenant name<input required value={form.name} onChange={(e) => set("name", e.target.value)} /></label>
        <div className="grid-2">
          <label className="field">Phone <input type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} /></label>
          <label className="field">Email <span className="field-hint">Lets them sign in to My Account</span>
            <input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
          </label>
        </div>
        <div className="grid-2">
          <label className="field">
            Unit number
            <input required list="vacant-units" placeholder="e.g. A102" value={form.unitId} onChange={(e) => set("unitId", e.target.value)} />
            <datalist id="vacant-units">
              {vacant.map((u) => <option key={u.id} value={u.id}>{unitLabel(u)}</option>)}
            </datalist>
          </label>
          <label className="field">
            Monthly rent ($)
            <input type="number" min="1" step="0.01" required value={form.rate} onChange={(e) => set("rate", e.target.value)} />
          </label>
        </div>
        {unit && <p className="small muted" style={{ marginTop: -6 }}>Unit {unit.id} is {unitLabel(unit)}, normally {money(unit.rate)}/month. You can charge a different amount.</p>}
        {isNewUnit && (
          <label className="field">
            New unit size <span className="field-hint">Optional, e.g. 10x10</span>
            <input value={form.size} onChange={(e) => set("size", e.target.value)} />
          </label>
        )}
        <div className="grid-2">
          <label className="field">Start date <input type="date" required value={form.start} onChange={(e) => set("start", e.target.value)} /></label>
          <label className="field">
            Months already paid
            <input type="number" min="0" step="1" value={form.monthsPaid} onChange={(e) => set("monthsPaid", e.target.value)} />
          </label>
        </div>
        {preview}
        {error && <p className="error">{error}</p>}
        <div className="modal-foot">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button>
          <button className="btn btn-accent">Add tenant</button>
        </div>
      </form>
    </Modal>
  );
}
