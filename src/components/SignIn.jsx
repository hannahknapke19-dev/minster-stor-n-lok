import { useState } from "react";
import { KeyRound, Mail, ShieldCheck } from "lucide-react";
import PasswordField from "./PasswordField";
import { PageHero } from "./Layout";
import { BUSINESS } from "../business";
import { DEMO_LOGIN } from "../useAuth";

// Shared form plumbing: runs an async sign-in call and shows its error.
function useSubmit(action) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await action();
      if (res && !res.ok) setError(res.error);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, onSubmit, setError };
}

// ----- tenants -----

export function TenantSignIn({ auth }) {
  const [mode, setMode] = useState("password"); // "password" | "code"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [confirm, setConfirm] = useState("");

  const { error, busy, onSubmit, setError } = useSubmit(async () => {
    if (mode === "password") return auth.signInTenant(email, password);
    if (password !== confirm) return { ok: false, error: "The two passwords don't match." };
    return auth.redeemLoginCode(email, code, password);
  });

  const switchTo = (m) => {
    setMode(m);
    setError("");
    setPassword("");
    setConfirm("");
  };

  return (
    <>
      <PageHero eyebrow="Tenant portal" title="My Account" subtitle="View your units, payment history, and pay your bill online." />
      <div className="container page-body">
        <div className="card login-card">
          <div className="icon-circle">{mode === "password" ? <Mail /> : <KeyRound />}</div>
          {mode === "password" ? (
            <>
              <h2>Sign in to your account</h2>
              <p className="muted" style={{ marginBottom: 20 }}>
                Use the email and password you chose when you rented.
                Demo: <code>{DEMO_LOGIN.email}</code> / <code>{DEMO_LOGIN.password}</code>
              </p>
            </>
          ) : (
            <>
              <h2>Use a login code</h2>
              <p className="muted" style={{ marginBottom: 20 }}>
                Call the office at <a href={BUSINESS.phoneHref}>{BUSINESS.phone}</a> for a one-time code, then choose a new password.
              </p>
            </>
          )}
          {error && <p className="error" role="alert" style={{ marginBottom: 16 }}>{error}</p>}
          <form className="stack" onSubmit={onSubmit}>
            <label className="field">
              Email address
              <input type="email" required autoComplete="username" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            {mode === "code" && (
              <label className="field">
                Login code
                <input required autoComplete="one-time-code" placeholder="ABCD-EFGH" value={code} onChange={(e) => setCode(e.target.value)} style={{ textTransform: "uppercase" }} />
              </label>
            )}
            <PasswordField label={mode === "code" ? "New password" : "Password"} value={password} onChange={setPassword} isNew={mode === "code"} hint={mode === "code" ? "At least 8 characters. A short phrase works well." : null} />
            {mode === "code" && <PasswordField label="Confirm new password" value={confirm} onChange={setConfirm} isNew />}
            <button className="btn btn-block" disabled={busy}>{busy ? "Checking…" : mode === "code" ? "Set password and sign in" : "Sign in"}</button>
          </form>
          <p className="login-alt">
            {mode === "password" ? (
              <>First time signing in, or forgot your password? <button type="button" className="link-btn" onClick={() => switchTo("code")}>Use a login code</button></>
            ) : (
              <>Already have a password? <button type="button" className="link-btn" onClick={() => switchTo("password")}>Sign in</button></>
            )}
          </p>
        </div>
      </div>
    </>
  );
}

// ----- owner -----

export function OwnerSignIn({ auth }) {
  const setup = !auth.ownerSetUp;
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const { error, busy, onSubmit } = useSubmit(async () => {
    if (!setup) return auth.signInOwner(password);
    if (password !== confirm) return { ok: false, error: "The two passwords don't match." };
    return auth.setupOwner(password);
  });

  return (
    <>
      <PageHero eyebrow="Owner dashboard" title="Owner login" subtitle="Tenant records and payments are only shown to the owner." />
      <div className="container page-body">
        <div className="card login-card">
          <div className="icon-circle"><ShieldCheck /></div>
          <h2>{setup ? "Create the owner password" : "Sign in as the owner"}</h2>
          <p className="muted" style={{ marginBottom: 20 }}>
            {setup
              ? "No owner password has been set on this site yet. Choose one now; you'll need it every time you open the dashboard."
              : `For your security you'll be signed out after 12 hours.`}
          </p>
          {error && <p className="error" role="alert" style={{ marginBottom: 16 }}>{error}</p>}
          <form className="stack" onSubmit={onSubmit}>
            {/* Lets password managers file this under a clear name. */}
            <input type="text" name="username" autoComplete="username" value="owner" readOnly hidden />
            <PasswordField label={setup ? "New owner password" : "Owner password"} value={password} onChange={setPassword} isNew={setup} autoFocus
              hint={setup ? "At least 8 characters. A short phrase works well." : null} />
            {setup && <PasswordField label="Confirm password" value={confirm} onChange={setConfirm} isNew />}
            <button className="btn btn-block" disabled={busy}>{busy ? "Checking…" : setup ? "Save password and continue" : "Sign in"}</button>
          </form>
          {!setup && (
            <p className="login-alt">Forgot it? Clear this site&apos;s data in your browser to set a new one (this also clears the saved records).</p>
          )}
        </div>
      </div>
    </>
  );
}

// ----- owner: change password -----

export function ChangeOwnerPassword({ auth, onDone }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const { error, busy, onSubmit } = useSubmit(async () => {
    if (next !== confirm) return { ok: false, error: "The two new passwords don't match." };
    const res = await auth.changeOwnerPassword(current, next);
    if (res.ok) onDone(true);
    return res;
  });
  return (
    <form className="stack" onSubmit={onSubmit}>
      {error && <p className="error" role="alert">{error}</p>}
      <input type="text" name="username" autoComplete="username" value="owner" readOnly hidden />
      <PasswordField label="Current password" value={current} onChange={setCurrent} autoFocus />
      <PasswordField label="New password" value={next} onChange={setNext} isNew hint="At least 8 characters." />
      <PasswordField label="Confirm new password" value={confirm} onChange={setConfirm} isNew />
      <div className="modal-foot">
        <button type="button" className="btn btn-secondary" onClick={() => onDone(false)}>Cancel</button>
        <button className="btn" disabled={busy}>{busy ? "Saving…" : "Change password"}</button>
      </div>
    </form>
  );
}
