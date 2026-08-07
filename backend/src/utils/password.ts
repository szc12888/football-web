import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_N = Number(process.env.SCRYPT_N ?? 16384);
const SCRYPT_R = Number(process.env.SCRYPT_R ?? 8);
const SCRYPT_P = Number(process.env.SCRYPT_P ?? 1);
const KEYLEN = 64;

export function hashPassword(plain: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(plain, salt, KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = Buffer.from(parts[1], "base64");
  const expected = Buffer.from(parts[2], "base64");
  if (salt.length === 0 || expected.length === 0) return false;
  const actual = scryptSync(plain, salt, expected.length, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

// 固定假密码 + 惰性生成的假哈希：仅用于登录时"用户不存在"分支做等价耗时的
// 伪验证，使该路径耗时与"用户存在但密码错误"一致，防止通过响应时间枚举用户名。
// 该值不含任何真实凭据，仅作时序占位。
const DUMMY_PLAIN = "dummy-password-for-timing";
let dummyHash: string | null = null;

export function verifyDummyPassword(plain: string): boolean {
  if (dummyHash === null) dummyHash = hashPassword(DUMMY_PLAIN);
  return verifyPassword(plain, dummyHash);
}

export function generateSessionId(): string {
  return randomBytes(32).toString("base64url");
}
