import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SECTIONS, STAFF_ROLES, canAccess, hashPassword, homePath, nameKey, sectionsFor, verifyPassword,
} from "../src/lib/staff";
import { createAdminSessionToken, readAdminSessionToken, verifyAdminSessionToken } from "../src/lib/admin-session";

test("the owner opens everything; only the owner manages staff and settings", () => {
  for (const s of SECTIONS) assert.ok(canAccess("OWNER", s));
  for (const role of STAFF_ROLES) {
    assert.equal(canAccess(role, "staff"), false);
    assert.equal(canAccess(role, "settings"), false);
  }
});

test("each role opens its own sections and nothing else", () => {
  assert.deepEqual([...sectionsFor("OPERATOR")], ["calls", "leads", "orders", "customers"]);
  assert.equal(canAccess("OPERATOR", "finances"), false);
  assert.equal(canAccess("OPERATOR", "stocks"), false);
  assert.equal(canAccess("WAREHOUSE", "stocks"), true);
  assert.equal(canAccess("WAREHOUSE", "leads"), false);
  assert.equal(canAccess("ACCOUNTANT", "finances"), true);
  assert.equal(canAccess("ACCOUNTANT", "leads"), false);
  assert.equal(canAccess("MANAGER", "finances"), true);
});

test("a role lands on a screen it may open", () => {
  assert.equal(homePath("OWNER"), "/admin/today");
  assert.equal(homePath("OPERATOR"), "/admin/calls");
  assert.equal(homePath("WAREHOUSE"), "/admin/orders");
  assert.equal(homePath("ACCOUNTANT"), "/admin/finances");
});

test("passwords are salted and checked", () => {
  const a = hashPassword("correct horse");
  const b = hashPassword("correct horse");
  assert.notEqual(a, b);
  assert.ok(verifyPassword("correct horse", a));
  assert.equal(verifyPassword("wrong horse", a), false);
  assert.equal(verifyPassword("correct horse", "plain"), false);
  assert.equal(verifyPassword("correct horse", "scrypt$$"), false);
  assert.equal(nameKey("  Nino "), "nino");
});

test("a session says whose it is and cannot be changed by hand", () => {
  const before = process.env.ADMIN_PASSWORD;
  process.env.ADMIN_PASSWORD = "test-secret";
  try {
    const now = 1_000_000;
    const owner = createAdminSessionToken(now);
    const staff = createAdminSessionToken(now, "3f2b8c1e-aaaa-bbbb-cccc-1234567890ab");
    assert.deepEqual(readAdminSessionToken(owner, now), { staffId: null });
    assert.deepEqual(readAdminSessionToken(staff, now), { staffId: "3f2b8c1e-aaaa-bbbb-cccc-1234567890ab" });

    // Dropping the staff id (to pass as the owner) or swapping it breaks the signature.
    const [expires, , signature] = staff.split(".");
    assert.equal(readAdminSessionToken(`${expires}.${signature}`, now), null);
    assert.equal(readAdminSessionToken(`${expires}.someone-else.${signature}`, now), null);
    // An owner signature does not vouch for a staff id either.
    assert.equal(readAdminSessionToken(`${expires}.x.${owner.split(".")[1]}`, now), null);

    assert.equal(verifyAdminSessionToken(staff, now + 8 * 86_400_000), false);
    process.env.ADMIN_PASSWORD = "another";
    assert.equal(verifyAdminSessionToken(staff, now), false);
    assert.throws(() => createAdminSessionToken(now, "a.b"));
  } finally {
    if (before === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = before;
  }
});
