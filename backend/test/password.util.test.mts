import assert from "node:assert/strict";
import { test } from "node:test";
import {
  generateSessionId,
  hashPassword,
  verifyPassword,
} from "../src/utils/password.ts";

test("hashPassword returns scrypt$salt$hash format", () => {
  const stored = hashPassword("admin12345");
  assert.ok(stored.startsWith("scrypt$"));
  const parts = stored.split("$");
  assert.equal(parts.length, 3);
  assert.equal(parts[0], "scrypt");
  assert.ok(parts[1].length > 0, "salt non-empty");
  assert.ok(parts[2].length > 0, "hash non-empty");
});

test("verifyPassword returns true for correct password, false for wrong", () => {
  const stored = hashPassword("admin12345");
  assert.equal(verifyPassword("admin12345", stored), true);
  assert.equal(verifyPassword("wrong-password", stored), false);
});

test("hashPassword generates unique salts for same password", () => {
  const a = hashPassword("same-password");
  const b = hashPassword("same-password");
  assert.notEqual(a, b, "salt must be random");
  assert.equal(verifyPassword("same-password", a), true);
  assert.equal(verifyPassword("same-password", b), true);
});

test("generateSessionId returns 43-char base64url", () => {
  const sid = generateSessionId();
  assert.equal(sid.length, 43);
  assert.match(sid, /^[A-Za-z0-9_-]+$/);
});

test("generateSessionId is unique across calls", () => {
  const set = new Set<string>();
  for (let i = 0; i < 100; i++) set.add(generateSessionId());
  assert.equal(set.size, 100);
});

test("verifyPassword returns false for malformed stored value", () => {
  assert.equal(verifyPassword("x", "not-a-valid-format"), false);
  assert.equal(verifyPassword("x", "scrypt$only-one-part"), false);
});
