import { html, $, fill, api, today, addDays, weekday } from "./lib.js";
import { loginName, showLogin } from "./login.js";

// The password never leaves the browser. It is stretched here and only the result is sent (see worker/lib.js).
export async function stretch(login, password) {
  const name = loginName(login); if (!name) throw new Error("Enter an email address, or a phone number like 077 123 4567.");
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("estate-office:v1:" + name), iterations: 600000 }, base, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, "0")).join("");
}

const field = (name, label, attrs, hint) => html`<label class="field"><span>${label}</span><input name="${name}" ${attrs}>${hint && html`<small>${hint}</small>`}</label>`;
const LOGIN = html`autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="200" required`;
const NEW_PASS = html`type="password" autocomplete="new-password" minlength="10" maxlength="200" required`;

function door(title, intro, fields, button, run) {
  fill($("#app"), html`<main class="door"><form class="doorbox" novalidate>
    <img src="icon.svg" alt="" width="52" height="52"><p class="mark">Estate Office</p>
    <h1>${title}</h1>${intro && html`<p class="soft">${intro}</p>`}
    ${fields}<p class="error" role="alert"></p>${button && html`<button class="btn main">${button}</button>`}</form></main>`);
  const form = $(".doorbox"), err = $(".error", form), btn = $("button", form);
  $("input:not([readonly])", form)?.focus();
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const bad = [...form.elements].find(i => i.willValidate && !i.checkValidity());
    if (bad) {
      err.textContent = bad.validity.valueMissing ? `${bad.closest("label").firstElementChild.textContent} is needed.` : bad.validity.tooShort ? "Use at least 10 characters for the password." : bad.validationMessage;
      return bad.focus();
    }
    err.textContent = ""; btn.disabled = true; btn.textContent = "One moment…";
    try {
      await run(Object.fromEntries(new FormData(form)));
      if (/^#\/(invite|setup)/.test(location.hash)) location.hash = ""; // any other address is a task someone was sent, so open it
      location.reload();
    }
    catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = button; }
  });
}

export async function showDoor() {
  const [, kind, token] = location.hash.split("/");
  if (kind === "invite") {
    try {
      const who = await api("POST", "/invite", { token });
      return door(`Welcome, ${who.name}`, "Choose a password for your account.",
        [field("email", "You sign in with", html`value="${showLogin(who.email)}" readonly autocomplete="username"`), field("password", "New password", NEW_PASS, "At least 10 characters.")],
        "Save password and sign in", async v => api("POST", "/invite/accept", { token, key: await stretch(who.email, v.password) }));
    } catch (e) { return door("This link does not work", e.message); }
  }
  let setup, own;
  try { ({ setup, own } = await api("GET", "/status")); } catch (e) { return door("The office is closed", e.message); }
  if (setup && kind !== "setup") return door("Not set up yet", "Open the setup link you were given to create the first account.");
  if (setup) {
    const t = today(), monday = addDays(t, (8 - weekday(t)) % 7 || 7);
    return door("Set up the office", own ? "This creates the first owner account. You can then invite everyone else." : "This creates the owner account and loads the website launch plan from the client brief.", [
      field("name", "Your name", html`autocomplete="name" maxlength="80" required`),
      field("email", "Email or phone number", LOGIN, "You sign in with this."),
      field("password", "Password", NEW_PASS, "At least 10 characters."),
      own ? field("project", "First project", html`value="Estate work" maxlength="120" required`, "You can rename it and add more later.") : field("start_date", "Week one starts", html`type="date" value="${monday}" required`, "All launch dates count from this day. You can change them later."),
    ], "Create the office", async v => api("POST", "/setup", { code: token, name: v.name, email: v.email, start_date: v.start_date, project: v.project, key: await stretch(v.email, v.password) }));
  }
  door("Sign in", "", [
    field("email", "Email or phone number", LOGIN),
    field("password", "Password", html`type="password" autocomplete="current-password" required`, "Forgotten it? Ask an owner to send you a new link."),
  ], "Sign in", async v => api("POST", "/signin", { email: v.email, key: await stretch(v.email, v.password) }));
}
