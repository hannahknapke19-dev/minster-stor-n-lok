import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

// A password input with a show/hide button. `isNew` sets the browser hint for password managers.
export default function PasswordField({ label, value, onChange, isNew = false, hint, autoFocus = false }) {
  const [shown, setShown] = useState(false);
  return (
    <label className="field">
      {label}
      <span className="password-input">
        <input
          type={shown ? "text" : "password"}
          required
          autoFocus={autoFocus}
          autoComplete={isNew ? "new-password" : "current-password"}
          minLength={isNew ? 8 : undefined}
          maxLength={128}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button type="button" className="password-toggle" aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown} onClick={() => setShown(!shown)}>
          {shown ? <EyeOff /> : <Eye />}
        </button>
      </span>
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}
