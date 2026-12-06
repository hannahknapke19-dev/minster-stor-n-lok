import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  AUTH, changeOwnerPassword, createLoginCode, createTenantPassword, emptyAuth, hashPassword, lockedMinutes,
  makeSession, passwordProblem, pruneTenants, randomCode, redeemLoginCode, sessionValid, setupOwner, signInOwner,
  signInTenant, verifyPassword,
} from "./auth";

// Real hashing is deliberately slow; use fewer rounds so the suite stays fast.
const real = { ...AUTH };
beforeAll(() => {
  AUTH.iterations = 1_000;
  AUTH.codeIterations = 1_000;
});
afterAll(() => Object.assign(AUTH, real));

const NOW = Date.UTC(2026, 11, 6, 12);
const MIN = 60_000;
const HOUR = 60 * MIN;
const GOOD = "correct horse battery";

let auth;
beforeEach(() => {
  auth = emptyAuth();
});

describe("password hashing", () => {
  it("never stores the password itself", async () => {
    const rec = await hashPassword(GOOD);
    expect(JSON.stringify(rec)).not.toContain(GOOD);
    expect(rec).toMatchObject({ alg: "PBKDF2-SHA256", iterations: 1_000 });
  });

  it("uses a new random salt each time", async () => {
    const [a, b] = await Promise.all([hashPassword(GOOD), hashPassword(GOOD)]);
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });

  it("accepts the right password and rejects others", async () => {
    const rec = await hashPassword(GOOD);
    expect(await verifyPassword(GOOD, rec)).toBe(true);
    expect(await verifyPassword("correct horse battery ", rec)).toBe(false);
    expect(await verifyPassword("Correct horse battery", rec)).toBe(false);
    expect(await verifyPassword("", rec)).toBe(false);
  });

  it("keeps working with the rounds it was created with", async () => {
    const rec = await hashPassword(GOOD, 2_000);
    AUTH.iterations = 3_000;
    expect(await verifyPassword(GOOD, rec)).toBe(true);
    AUTH.iterations = 1_000;
  });

  it("handles non-English characters", async () => {
    const rec = await hashPassword("Übergrößen-Lager 🔒");
    expect(await verifyPassword("Übergrößen-Lager 🔒", rec)).toBe(true);
    expect(await verifyPassword("Ubergroßen-Lager 🔒", rec)).toBe(false);
  });

  it("rejects missing records safely", async () => {
    expect(await verifyPassword(GOOD, null)).toBe(false);
    expect(await verifyPassword(undefined, await hashPassword(GOOD))).toBe(false);
  });
});

describe("password rules", () => {
  it("requires 8 to 128 characters", () => {
    expect(passwordProblem("short12")).toMatch(/at least 8/);
    expect(passwordProblem("a".repeat(7) + "b")).toBeNull();
    expect(passwordProblem("ab".repeat(65))).toMatch(/128/);
  });

  it("rejects common and repeated passwords", () => {
    expect(passwordProblem("password123")).toMatch(/easy to guess/);
    expect(passwordProblem("PASSWORD1")).toMatch(/easy to guess/);
    expect(passwordProblem("zzzzzzzzzz")).toMatch(/easy to guess/);
  });

  it("rejects passwords that contain the email name", () => {
    expect(passwordProblem("jordan-rivera-99", "Jordan@example.com")).toMatch(/email/);
    expect(passwordProblem("jordan-rivera-99", "sam@example.com")).toBeNull();
  });

  it("doesn't demand symbols or numbers", () => {
    expect(passwordProblem("blue barn on route 66")).toBeNull();
    expect(passwordProblem("quiet morning coffee")).toBeNull();
  });
});

describe("owner login", () => {
  it("is set up once, then signs in with that password", async () => {
    const setup = await setupOwner(auth, GOOD, NOW);
    expect(setup.ok).toBe(true);
    expect(sessionValid(setup.session, "owner", NOW)).toBe(true);
    expect((await setupOwner(auth, "another strong one", NOW)).ok).toBe(false);

    expect((await signInOwner(auth, GOOD, NOW)).ok).toBe(true);
    expect(await signInOwner(auth, "wrong password", NOW)).toEqual({ ok: false, error: "That password isn't right." });
  });

  it("refuses a weak password at setup", async () => {
    const res = await setupOwner(auth, "12345678", NOW);
    expect(res.ok).toBe(false);
    expect(auth.owner).toBeNull();
  });

  it("can't sign in before setup", async () => {
    expect((await signInOwner(auth, GOOD, NOW)).error).toMatch(/Set up/);
  });

  it("locks for 15 minutes after 5 wrong tries, even with the right password", async () => {
    await setupOwner(auth, GOOD, NOW);
    for (let i = 0; i < 4; i++) await signInOwner(auth, "nope nope", NOW);
    expect(lockedMinutes(auth, "owner", NOW)).toBe(0);
    await signInOwner(auth, "nope nope", NOW);
    expect(lockedMinutes(auth, "owner", NOW)).toBe(15);

    const locked = await signInOwner(auth, GOOD, NOW + 14 * MIN);
    expect(locked.ok).toBe(false);
    expect(locked.error).toMatch(/wait 1 minute\b/);
    expect((await signInOwner(auth, GOOD, NOW + 15 * MIN)).ok).toBe(true);
  });

  it("resets the failure count after a good sign-in", async () => {
    await setupOwner(auth, GOOD, NOW);
    for (let i = 0; i < 4; i++) await signInOwner(auth, "nope nope", NOW);
    await signInOwner(auth, GOOD, NOW);
    await signInOwner(auth, "nope nope", NOW);
    expect(lockedMinutes(auth, "owner", NOW)).toBe(0);
  });

  it("changes the password only with the current one", async () => {
    await setupOwner(auth, GOOD, NOW);
    expect((await changeOwnerPassword(auth, "wrong one!", "brand new phrase", NOW)).error).toMatch(/current password/);
    expect((await changeOwnerPassword(auth, GOOD, "short", NOW)).ok).toBe(false);
    expect((await changeOwnerPassword(auth, GOOD, "brand new phrase", NOW)).ok).toBe(true);
    expect((await signInOwner(auth, GOOD, NOW)).ok).toBe(false);
    expect((await signInOwner(auth, "brand new phrase", NOW)).ok).toBe(true);
  });
});

describe("tenant login", () => {
  it("creates a password at checkout and signs in with any email casing", async () => {
    const res = await createTenantPassword(auth, " Sam@Example.com ", GOOD, NOW);
    expect(res.ok).toBe(true);
    expect(res.session).toMatchObject({ role: "tenant", email: "sam@example.com" });
    expect(Object.keys(auth.tenants)).toEqual(["sam@example.com"]);

    const signIn = await signInTenant(auth, "SAM@example.com", GOOD, NOW);
    expect(signIn.ok).toBe(true);
    expect(signIn.session.email).toBe("sam@example.com");
  });

  it("won't replace an existing tenant's password at checkout", async () => {
    await createTenantPassword(auth, "sam@example.com", GOOD, NOW);
    const res = await createTenantPassword(auth, "sam@example.com", "takeover attempt", NOW);
    expect(res.ok).toBe(false);
    expect((await signInTenant(auth, "sam@example.com", GOOD, NOW)).ok).toBe(true);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    await createTenantPassword(auth, "sam@example.com", GOOD, NOW);
    const wrong = await signInTenant(auth, "sam@example.com", "not my password", NOW);
    const unknown = await signInTenant(auth, "nobody@example.com", GOOD, NOW);
    expect(wrong.ok).toBe(false);
    expect(unknown).toEqual(wrong);
  });

  it("locks one tenant without affecting others", async () => {
    await createTenantPassword(auth, "sam@example.com", GOOD, NOW);
    await createTenantPassword(auth, "jordan@example.com", "another good phrase", NOW);
    for (let i = 0; i < AUTH.maxAttempts; i++) await signInTenant(auth, "sam@example.com", "guess guess", NOW);
    expect((await signInTenant(auth, "sam@example.com", GOOD, NOW)).error).toMatch(/Too many tries/);
    expect((await signInTenant(auth, "jordan@example.com", "another good phrase", NOW)).ok).toBe(true);
  });
});

describe("login codes from the office", () => {
  it("lets an owner-added tenant set their first password", async () => {
    const code = await createLoginCode(auth, "Jordan@example.com", NOW);
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(JSON.stringify(auth)).not.toContain(code.replace("-", ""));

    const res = await redeemLoginCode(auth, "jordan@example.com", code.toLowerCase().replace("-", " "), GOOD, NOW + HOUR);
    expect(res.ok).toBe(true);
    expect(res.session.email).toBe("jordan@example.com");
    expect((await signInTenant(auth, "jordan@example.com", GOOD, NOW + HOUR)).ok).toBe(true);
  });

  it("works only once", async () => {
    const code = await createLoginCode(auth, "jordan@example.com", NOW);
    await redeemLoginCode(auth, "jordan@example.com", code, GOOD, NOW);
    expect((await redeemLoginCode(auth, "jordan@example.com", code, "a different phrase", NOW)).ok).toBe(false);
  });

  it("expires after 72 hours", async () => {
    const code = await createLoginCode(auth, "jordan@example.com", NOW);
    expect((await redeemLoginCode(auth, "jordan@example.com", code, GOOD, NOW + 72 * HOUR)).ok).toBe(false);
  });

  it("only works for the email it was made for", async () => {
    const code = await createLoginCode(auth, "jordan@example.com", NOW);
    expect((await redeemLoginCode(auth, "sam@example.com", code, GOOD, NOW)).ok).toBe(false);
    expect(auth.tenants["sam@example.com"]).toBeUndefined();
  });

  it("resets a forgotten password", async () => {
    await createTenantPassword(auth, "sam@example.com", GOOD, NOW);
    const code = await createLoginCode(auth, "sam@example.com", NOW);
    expect((await signInTenant(auth, "sam@example.com", GOOD, NOW)).ok).toBe(true); // old one works until reset
    await redeemLoginCode(auth, "sam@example.com", code, "my new phrase here", NOW);
    expect((await signInTenant(auth, "sam@example.com", GOOD, NOW)).ok).toBe(false);
    expect((await signInTenant(auth, "sam@example.com", "my new phrase here", NOW)).ok).toBe(true);
  });

  it("keeps the code usable if the new password is too weak", async () => {
    const code = await createLoginCode(auth, "jordan@example.com", NOW);
    expect((await redeemLoginCode(auth, "jordan@example.com", code, "password", NOW)).error).toMatch(/at least 8|easy/);
    expect((await redeemLoginCode(auth, "jordan@example.com", code, GOOD, NOW)).ok).toBe(true);
  });

  it("locks after repeated wrong codes, so codes can't be guessed", async () => {
    const code = await createLoginCode(auth, "jordan@example.com", NOW);
    for (let i = 0; i < AUTH.maxAttempts; i++) await redeemLoginCode(auth, "jordan@example.com", "AAAA-AAAA", GOOD, NOW);
    expect((await redeemLoginCode(auth, "jordan@example.com", code, GOOD, NOW)).error).toMatch(/Too many tries/);
  });

  it("a new code from the office clears a lockout", async () => {
    for (let i = 0; i < AUTH.maxAttempts; i++) await signInTenant(auth, "jordan@example.com", "guess guess", NOW);
    const code = await createLoginCode(auth, "jordan@example.com", NOW);
    expect((await redeemLoginCode(auth, "jordan@example.com", code, GOOD, NOW)).ok).toBe(true);
  });

  it("needs an email", async () => {
    await expect(createLoginCode(auth, "  ", NOW)).rejects.toThrow(/email/);
  });

  it("are random", () => {
    const codes = new Set(Array.from({ length: 200 }, randomCode));
    expect(codes.size).toBe(200);
  });
});

describe("sessions", () => {
  it("owner sessions last 12 hours", () => {
    const s = makeSession("owner", null, NOW);
    expect(sessionValid(s, "owner", NOW + 12 * HOUR - 1)).toBe(true);
    expect(sessionValid(s, "owner", NOW + 12 * HOUR)).toBe(false);
  });

  it("tenant sessions last 7 days", () => {
    const s = makeSession("tenant", "Sam@Example.com", NOW);
    expect(s.email).toBe("sam@example.com");
    expect(sessionValid(s, "tenant", NOW + 7 * 24 * HOUR - 1)).toBe(true);
    expect(sessionValid(s, "tenant", NOW + 7 * 24 * HOUR)).toBe(false);
  });

  it("a tenant session never opens the owner dashboard", () => {
    expect(sessionValid(makeSession("tenant", "sam@example.com", NOW), "owner", NOW)).toBe(false);
    expect(sessionValid(null, "owner", NOW)).toBe(false);
  });
});

describe("pruneTenants", () => {
  it("removes logins and codes for emails without rentals", async () => {
    await createTenantPassword(auth, "sam@example.com", GOOD, NOW);
    await createTenantPassword(auth, "gone@example.com", GOOD, NOW);
    await createLoginCode(auth, "gone@example.com", NOW);
    await setupOwner(auth, GOOD, NOW);
    pruneTenants(auth, ["SAM@example.com"]);
    expect(Object.keys(auth.tenants)).toEqual(["sam@example.com"]);
    expect(auth.codes).toEqual({});
    expect(auth.owner).not.toBeNull();
  });
});
