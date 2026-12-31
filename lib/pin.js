// 車主 PIN 雜湊與驗證（scrypt 加鹽）。
// 儲存格式：scrypt$<N>$<r>$<p>$<salt base64>$<hash base64>
// 遷移期同時支援舊明文：驗證成功後由呼叫端把 owner_pin 改存 hashPin() 結果。
import crypto from "node:crypto";

const PREFIX = "scrypt$";
const PARAMS = { N: 16384, r: 8, p: 1 };
const KEYLEN = 64;

export function isHashedPin(stored) {
  return typeof stored === "string" && stored.startsWith(PREFIX);
}

export function needsPinMigration(stored) {
  return Boolean(stored) && !isHashedPin(stored);
}

export function hashPin(pin) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pin), salt, KEYLEN, PARAMS);
  return `${PREFIX}${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) {
    // 長度不同仍做一次等長比較，避免明顯的時序差異
    crypto.timingSafeEqual(ba, ba);
    return false;
  }
  return crypto.timingSafeEqual(ba, bb);
}

export function verifyPin(stored, input) {
  if (!stored || !input) return false;
  const pin = String(input);
  if (!isHashedPin(stored)) {
    // 舊明文（遷移期）
    return safeEqual(stored, pin);
  }
  try {
    const parts = stored.split("$");
    // ["scrypt", N, r, p, salt, hash]
    if (parts.length !== 6) return false;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const salt = Buffer.from(parts[4], "base64");
    const expected = Buffer.from(parts[5], "base64");
    if (!N || !r || !p || salt.length === 0 || expected.length === 0) return false;
    const actual = crypto.scryptSync(pin, salt, expected.length, { N, r, p });
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
