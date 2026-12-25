// People sign in with an email address or a phone number. The browser and the Worker both use this file,
// because the password is mixed with exactly this text: if they disagreed, nobody could sign in.

/** The one way we write a sign-in name, or null if it is neither an email nor a phone number. Numbers without a country are Sri Lankan. */
export function loginName(v) {
  const s = String(v ?? "").trim().toLowerCase();
  if (s.includes("@")) return s.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
  let n = s.replace(/[\s().\u2010-\u2015-]/g, "").replace(/^00/, "+");
  if (/^0\d{9}$/.test(n)) n = "+94" + n.slice(1);
  else if (/^7\d{8}$/.test(n)) n = "+94" + n;
  else if (/^94\d{9}$/.test(n)) n = "+" + n;
  n = n.replace(/^\+940(?=\d{9}$)/, "+94");
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : null;
}
export const isPhone = v => /^\+\d+$/.test(v ?? "");
/** Phone numbers the way people here write them. */
export const showLogin = v => (/^\+94\d{9}$/.test(v ?? "") ? `0${v.slice(3, 5)} ${v.slice(5, 8)} ${v.slice(8)}` : v ?? "");
