import { useCallback, useEffect, useRef, useState } from "react";
import {
  AUTH, changeOwnerPassword, createLoginCode, createTenantPassword, emptyAuth, hashPassword, pruneTenants,
  redeemLoginCode, sessionValid, setupOwner, signInOwner, signInTenant,
} from "./auth";

// Logins are saved in this browser, next to the app data (see useStore.js).
// With a backend, these calls become requests to the server and the session becomes a secure cookie.
const AUTH_KEY = "minster-auth-v1";
const SESSION_KEY = "minster-sessions-v1";
export const DEMO_LOGIN = { email: "demo@example.com", password: "lockbox-2026" };

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};

export async function seedDemoLogin(auth) {
  auth.tenants[DEMO_LOGIN.email] = await hashPassword(DEMO_LOGIN.password, AUTH.iterations);
}

export function useAuth() {
  const [auth, setAuth] = useState(() => read(AUTH_KEY));
  const [sessions, setSessions] = useState(() => read(SESSION_KEY) || {});
  const [now, setNow] = useState(() => Date.now());
  const latest = useRef(auth);
  const queue = useRef(Promise.resolve());

  // Run one change at a time on a copy of the latest data, then save it.
  const run = useCallback((fn) => {
    const job = queue.current.then(async () => {
      const draft = structuredClone(latest.current || emptyAuth());
      const result = await fn(draft);
      latest.current = draft;
      localStorage.setItem(AUTH_KEY, JSON.stringify(draft));
      setAuth(draft);
      if (result?.session) {
        setSessions((s) => ({ ...s, [result.session.role]: result.session }));
        setNow(Date.now());
      }
      return result;
    });
    queue.current = job.catch(() => {});
    return job;
  }, []);

  // First visit: create the demo tenant's login.
  useEffect(() => {
    if (!latest.current) run(seedDemoLogin);
  }, [run]);

  useEffect(() => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(sessions));
  }, [sessions]);

  // Re-check session expiry every minute.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const signOut = useCallback((role) => setSessions(({ [role]: _gone, ...rest }) => rest), []);

  const ownerSignedIn = sessionValid(sessions.owner, "owner", now);
  const tenantEmail = sessionValid(sessions.tenant, "tenant", now) ? sessions.tenant.email : "";

  return {
    ready: !!auth,
    ownerSetUp: !!auth?.owner,
    ownerSignedIn,
    tenantEmail,
    tenantHasPassword: (email) => !!auth?.tenants[email],
    setupOwner: (pw) => run((a) => setupOwner(a, pw)),
    signInOwner: (pw) => run((a) => signInOwner(a, pw)),
    changeOwnerPassword: (cur, next) => run((a) => changeOwnerPassword(a, cur, next)),
    signInTenant: (email, pw) => run((a) => signInTenant(a, email, pw)),
    createTenantPassword: (email, pw) => run((a) => createTenantPassword(a, email, pw)),
    redeemLoginCode: (email, code, pw) => run((a) => redeemLoginCode(a, email, code, pw)),
    createLoginCode: (email) => run((a) => createLoginCode(a, email)),
    resetTenants: (emails, withDemo) =>
      run(async (a) => {
        pruneTenants(a, emails);
        if (withDemo) await seedDemoLogin(a);
      }),
    signOut,
  };
}
