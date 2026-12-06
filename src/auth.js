// Password sign-in for tenants and the owner. Plain JavaScript (no React), so it is easy to test
// and can move to a server unchanged when the app gets a backend.
//
// Passwords are never stored. Each one is hashed with PBKDF2-SHA256 and a random salt
// (Web Crypto, built into browsers and Node). Repeated wrong passwords lock the account for a while.
//
// Functions that change data take an `auth` object and change it in place; the caller saves it.

export const AUTH = {
  iterations: 600_000, // OWASP's 2023 recommendation for PBKDF2-SHA256
  codeIterations: 100_000, // login codes expire quickly, so a lighter hash is fine
  minLength: 8,
  maxLength: 128,
  maxAttempts: 5, // wrong passwords in a row before the account is locked
  lockMinutes: 15,
  ownerSessionHours: 12,
  tenantSessionDays: 7,
  codeHours: 72, // how long a login code from the office stays valid
};

const HOUR = 3_600_000;
const BAD_LOGIN = "That email and password don't match. Please try again.";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I mix-ups

export const emptyAuth = () => ({ owner: null, tenants: {}, codes: {}, attempts: {} });
export const normEmail = (email = "") => email.toLowerCase().trim();

// ----- hashing -----

const toB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pbkdf2(secret, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
}

export async function hashPassword(password, iterations = AUTH.iterations) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, iterations);
  return { alg: "PBKDF2-SHA256", iterations, salt: toB64(salt), hash: toB64(hash) };
}

export async function verifyPassword(password, record) {
  if (!record || typeof password !== "string") return false;
  const actual = new Uint8Array(await pbkdf2(password, fromB64(record.salt), record.iterations));
  const expected = fromB64(record.hash);
  // Compare every byte so the time taken doesn't hint at how much matched.
  let diff = actual.length ^ expected.length;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ (expected[i] ?? 0);
  return diff === 0;
}

// ----- password rules (NIST 800-63B: length matters, no forced symbols) -----

const COMMON = new Set([
  "password", "password1", "password123", "12345678", "123456789", "1234567890", "qwerty123", "qwertyuiop",
  "iloveyou", "letmein1", "welcome1", "admin123", "abc12345", "11111111", "00000000", "storage1", "minster1",
]);

export function passwordProblem(password, email = "") {
  if (password.length < AUTH.minLength) return `Use at least ${AUTH.minLength} characters.`;
  if (password.length > AUTH.maxLength) return `Use ${AUTH.maxLength} characters or fewer.`;
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(password)) return "That password is too easy to guess. Try a short phrase.";
  const name = normEmail(email).split("@")[0];
  if (name.length >= 3 && lower.includes(name)) return "Don't use your email address in your password.";
  return null;
}

// ----- lockout after repeated failures -----

export function lockedMinutes(auth, key, now = Date.now()) {
  const until = auth.attempts[key]?.lockedUntil || 0;
  return until > now ? Math.ceil((until - now) / 60_000) : 0;
}

function recordFailure(auth, key, now) {
  const a = auth.attempts[key] || { count: 0, lockedUntil: 0 };
  a.count += 1;
  if (a.count >= AUTH.maxAttempts) {
    a.lockedUntil = now + AUTH.lockMinutes * 60_000;
    a.count = 0;
  }
  auth.attempts[key] = a;
}

const lockMessage = (mins) => `Too many tries. Please wait ${mins} minute${mins > 1 ? "s" : ""} and try again.`;

// ----- sessions -----

export function makeSession(role, email, now = Date.now()) {
  const ttl = role === "owner" ? AUTH.ownerSessionHours * HOUR : AUTH.tenantSessionDays * 24 * HOUR;
  return { role, email: role === "owner" ? null : normEmail(email), expires: now + ttl };
}

export const sessionValid = (s, role, now = Date.now()) => !!s && s.role === role && s.expires > now;

// ----- owner -----

export async function setupOwner(auth, password, now = Date.now()) {
  if (auth.owner) return { ok: false, error: "The owner password is already set." };
  const problem = passwordProblem(password);
  if (problem) return { ok: false, error: problem };
  auth.owner = await hashPassword(password);
  return { ok: true, session: makeSession("owner", null, now) };
}

export async function signInOwner(auth, password, now = Date.now()) {
  if (!auth.owner) return { ok: false, error: "Set up the owner password first." };
  const mins = lockedMinutes(auth, "owner", now);
  if (mins) return { ok: false, error: lockMessage(mins) };
  if (!(await verifyPassword(password, auth.owner))) {
    recordFailure(auth, "owner", now);
    return { ok: false, error: "That password isn't right." };
  }
  delete auth.attempts.owner;
  return { ok: true, session: makeSession("owner", null, now) };
}

export async function changeOwnerPassword(auth, current, next, now = Date.now()) {
  const check = await signInOwner(auth, current, now);
  if (!check.ok) return { ok: false, error: check.error === "That password isn't right." ? "Your current password isn't right." : check.error };
  const problem = passwordProblem(next);
  if (problem) return { ok: false, error: problem };
  auth.owner = await hashPassword(next);
  return { ok: true, session: check.session };
}

// ----- tenants -----

export const hasTenantPassword = (auth, email) => !!auth.tenants[normEmail(email)];

// Used at online checkout for a brand-new customer.
export async function createTenantPassword(auth, email, password, now = Date.now()) {
  const e = normEmail(email);
  if (auth.tenants[e]) return { ok: false, error: "That email already has an account. Sign in on My Account first." };
  const problem = passwordProblem(password, e);
  if (problem) return { ok: false, error: problem };
  auth.tenants[e] = await hashPassword(password);
  return { ok: true, session: makeSession("tenant", e, now) };
}

export async function signInTenant(auth, email, password, now = Date.now()) {
  const e = normEmail(email);
  const key = `tenant:${e}`;
  const mins = lockedMinutes(auth, key, now);
  if (mins) return { ok: false, error: lockMessage(mins) };
  // Unknown emails get the same message (and take the same time) so nobody can probe for accounts.
  const record = auth.tenants[e];
  const ok = (await verifyPassword(password, record || dummyRecord())) && !!record;
  if (!ok) {
    recordFailure(auth, key, now);
    return { ok: false, error: BAD_LOGIN };
  }
  delete auth.attempts[key];
  return { ok: true, session: makeSession("tenant", e, now) };
}

// A record with no real password behind it, checked when the email is unknown.
const dummyRecord = () => ({
  alg: "PBKDF2-SHA256",
  iterations: AUTH.iterations,
  salt: "AAAAAAAAAAAAAAAAAAAAAA==",
  hash: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
});

// ----- login codes: the owner gives one to a tenant to set up or reset their password -----

export function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const chars = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

const cleanCode = (code = "") => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

export async function createLoginCode(auth, email, now = Date.now()) {
  const e = normEmail(email);
  if (!e) throw new Error("A tenant needs an email address to get a login code.");
  const code = randomCode();
  auth.codes[e] = { ...(await hashPassword(cleanCode(code), AUTH.codeIterations)), expires: now + AUTH.codeHours * HOUR };
  delete auth.attempts[`tenant:${e}`];
  return code; // shown to the owner once; only the hash is kept
}

export async function redeemLoginCode(auth, email, code, password, now = Date.now()) {
  const e = normEmail(email);
  const key = `tenant:${e}`;
  const mins = lockedMinutes(auth, key, now);
  if (mins) return { ok: false, error: lockMessage(mins) };
  const stored = auth.codes[e];
  const valid = stored && stored.expires > now && (await verifyPassword(cleanCode(code), stored));
  if (!valid) {
    recordFailure(auth, key, now);
    return { ok: false, error: "That code isn't valid for this email, or it has expired. Ask the office for a new one." };
  }
  const problem = passwordProblem(password, e);
  if (problem) return { ok: false, error: problem }; // code stays valid so they can try another password
  auth.tenants[e] = await hashPassword(password);
  delete auth.codes[e];
  delete auth.attempts[key];
  return { ok: true, session: makeSession("tenant", e, now) };
}

// Drop logins for emails that no longer have any rentals (e.g. after "Start fresh").
export function pruneTenants(auth, emails) {
  const keep = new Set([...emails].map(normEmail));
  for (const e of Object.keys(auth.tenants)) if (!keep.has(e)) delete auth.tenants[e];
  for (const e of Object.keys(auth.codes)) if (!keep.has(e)) delete auth.codes[e];
}
