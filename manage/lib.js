/* ---- safe HTML: every value is escaped unless it was itself made by html`` ---- */
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const show = v => v == null || v === false || v === true ? "" : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(show).join("") : String(v).replace(/[&<>"']/g, c => MAP[c]);
export const html = (parts, ...values) => new Safe(parts.reduce((out, s, i) => out + s + (i < values.length ? show(values[i]) : ""), ""));
/** Text with the web addresses in it turned into links. */
export const linked = s => String(s ?? "").split(/(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]])/i).map((x, i) => (i % 2 ? html`<a href="${x}" target="_blank" rel="noopener noreferrer">${x}</a>` : x));
export const $ = (sel, root = document) => root.querySelector(sel);
export const fill = (el, content) => { if (el) el.innerHTML = show(content); };

/* ---- talking to the server ---- */
export class ApiError extends Error { constructor(m, status) { super(m); this.status = status; } }
/** The number of the last change this page has loaded. The server counts every change (see poll in app.js). */
export const live = { rev: 0 };
export async function api(method, path, body) {
  let res;
  try {
    res = await fetch("api" + path, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  } catch { live.rev = 0; throw new ApiError("No connection. Check your internet and try again.", 0); }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) live.rev = 0; // the page may be out of date, so the next check loads everything
  const rev = Number(res.headers.get("X-Office-Rev"));
  if (rev && rev === live.rev + 1) live.rev = rev; // only our own change happened, and the caller loads that itself
  if (!res.ok || !data) throw new ApiError(data?.error || "The server did not answer properly. Try again in a minute.", res.status);
  return data;
}

/* ---- dates are plain YYYY-MM-DD text, compared as text ---- */
const pad = n => String(n).padStart(2, "0");
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
const asUTC = s => Date.parse(s + "T00:00:00Z");
export const addDays = (s, n) => new Date(asUTC(s) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((asUTC(b) - asUTC(a)) / 864e5);
export const weekday = s => new Date(asUTC(s)).getUTCDay();
const fmt = opts => { const f = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...opts }); return s => (s ? f.format(asUTC(s)) : ""); };
export const dShort = fmt({ day: "numeric", month: "short" });
export const dLong = fmt({ day: "numeric", month: "long", year: "numeric" });
export const dMonth = fmt({ month: "long", year: "numeric" });
export const stamp = t => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(t));
export const dayOf = t => iso(new Date(t));
export function due(s) {
  const n = daysBetween(today(), s);
  return n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "yesterday" : n < 0 ? `${-n} days late` : n < 7 ? `in ${n} days` : dShort(s);
}

/* ---- money in cents, time in minutes ---- */
export const lkr = c => { const v = c / 100; return (v < 0 ? "−" : "") + "LKR " + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }); };
export function readMoney(s) {
  const t = String(s).replace(/lkr|rs\.?|[,\s]/gi, "").replace(/\/[=-]$/, ""); // 45,000/= and 45,000/- are common here
  if (!/^\d+(\.\d{1,2})?$/.test(t)) throw new ApiError("Write the amount in rupees, like 45,000.", 400);
  return Math.round(Number(t) * 100);
}
export const hours = m => { const h = Math.floor(m / 60), r = m % 60; return [h && `${h}h`, r && `${r}m`].filter(Boolean).join(" ") || "0h"; };
export function readHours(s) {
  const t = String(s).trim().toLowerCase();
  let m;
  if (!t) return null;
  if ((m = /^(\d+):([0-5]?\d)$/.exec(t))) return +m[1] * 60 + +m[2];
  if ((m = /^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?$/.exec(t)) && (m[1] || m[2])) return Math.round((+m[1] || 0) * 60 + (+m[2] || 0));
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(+t * 60);
  throw new ApiError("Write the time like 2, 1.5 or 1h 30m.", 400);
}
export const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

let timer;
const el = $("#toast"); // kept here because redrawing a dialog can take the element off the page
export function toast(message, bad, undo) {
  // a dialog sits above the page, so the message has to move into it to be seen
  ($("dialog#photo[open]") || $("dialog#form[open]") || $("dialog#panel[open]") || document.body).append(el);
  el.textContent = message; el.className = "show" + (bad ? " bad" : "") + (undo ? " can" : "");
  if (undo) { const b = document.createElement("button"); b.textContent = "Undo"; b.addEventListener("click", () => { el.className = ""; undo(); }); el.append(b); }
  clearTimeout(timer); timer = setTimeout(() => { el.className = ""; }, bad || undo ? 7000 : 3000);
}
