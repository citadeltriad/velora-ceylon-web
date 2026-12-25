import { loginName } from "../manage/login.js";

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };
export const uid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(24)));
export const sha256 = async s => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

export function sameText(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  return x.byteLength === y.byteLength && crypto.subtle.timingSafeEqual(x, y);
}

// The browser already stretches the password (600,000 rounds of PBKDF2, see manage/auth.js) and sends
// only the result, so the slow work is done off the Worker and its small CPU allowance.
// Here that 256-bit key is salted and hashed again, so a copy of the database cannot be used to sign in.
export async function hashKey(key, salt) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 5000 }, base, 256));
}
export const checkKey = key => (typeof key === "string" && /^[0-9a-f]{64}$/.test(key) ? key : fail(400, "The password could not be read. Reload the page and try again."));

/** An email address or a phone number. Both are kept in the column called email. */
export const cleanLogin = v => loginName(v) || fail(400, "Enter an email address, or a phone number like 077 123 4567.");

/** A JPEG as base64 text, up to `max` characters. */
export const jpeg = max => v => {
  if (typeof v !== "string" || !v.startsWith("/9j/") || v.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(v)) fail(400, "That picture could not be read. Try another one.");
  return v.length <= max ? v : fail(413, "That picture is too large.");
};
export const bytes = b64 => (Uint8Array.fromBase64 ? Uint8Array.fromBase64(b64) : Uint8Array.from(atob(b64), c => c.charCodeAt(0)));

/* ---- field checks: each takes (value, label) and returns the clean value or fails with a plain message ---- */
export const str = (max, required) => (v, label) => {
  const s = v == null ? "" : String(v).trim();
  if (required && !s) fail(400, `${label} is needed.`);
  if (s.length > max) fail(400, `${label} is too long (${max} characters at most).`);
  return s;
};
export const date = (v, label) => {
  if (v == null || v === "") return null;
  const d = new Date(v + "T00:00:00Z");
  if (!/^\d{4}-\d\d-\d\d$/.test(v) || isNaN(d) || d.toISOString().slice(0, 10) !== v) fail(400, `${label} is not a valid date.`);
  if (v < "2000" || v >= "2101") fail(400, `${label} needs a year between 2000 and 2100.`); // 0026 would stretch the timeline over 2,000 years
  return v;
};
export const whole = (min, max, optional) => (v, label) => {
  if (optional && (v == null || v === "")) return null;
  const n = typeof v === "number" ? v : Number(v === "" || v == null ? NaN : v);
  if (!Number.isInteger(n) || n < min || n > max) fail(400, `${label} is not a valid number.`);
  return n;
};
export const real = (v, label) => (typeof v === "number" && Number.isFinite(v) ? v : fail(400, `${label} is not a valid number.`));
export const flag = v => (v === true || v === 1 ? 1 : 0);
export const oneOf = (...list) => (v, label) => (list.includes(v) ? v : fail(400, `${label} is not one of the choices.`));
export const link = (v, label) => {
  const s = str(2000, true)(v, label);
  let u; try { u = new URL(s); } catch { fail(400, `${label} must be a full address, starting with https://`); }
  if (!["https:", "http:"].includes(u.protocol)) fail(400, `${label} must start with https://`);
  return s;
};
