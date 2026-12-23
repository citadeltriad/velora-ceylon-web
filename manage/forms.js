import { html, $, fill, toast } from "./lib.js";
import { S } from "./store.js";

const control = (f, v) => {
  const [name, label, type = "text", o = {}] = f, val = v[name] ?? o.value ?? "";
  if (type === "check") return html`<label class="check"><input type="checkbox" name="${name}" ${val ? html`checked` : ""}><span>${label}${o.hint && html`<small>${o.hint}</small>`}</span></label>`;
  if (type === "checks") return html`<fieldset class="field"><legend>${label}</legend>${o.options.map(([k, t]) => html`<label class="check"><input type="checkbox" name="${name}" value="${k}" ${(v[name] || []).includes(k) ? html`checked` : ""}><span>${t}</span></label>`)}</fieldset>`;
  const attrs = html`name="${name}" ${o.required ? html`required` : ""} ${o.max ? html`maxlength="${o.max}"` : ""} ${o.auto ? html`autocomplete="${o.auto}"` : ""}`;
  return html`<label class="field ${o.half ? "half" : ""}"><span>${label}</span>${
    type === "select" ? html`<select ${attrs}>${o.options.map(([k, t]) => html`<option value="${k}" ${String(k) === String(val) ? html`selected` : ""}>${t}</option>`)}</select>`
    : type === "area" ? html`<textarea ${attrs} rows="${o.rows || 3}">${val}</textarea>`
    : html`<input type="${type}" ${attrs} value="${val}" ${o.inputmode ? html`inputmode="${o.inputmode}"` : ""}>`
  }${o.hint && html`<small>${o.hint}</small>`}</label>`;
};

/** One dialog for every form. `save` gets the values; if it throws, the message shows and nothing is lost. */
export function openForm({ title, intro, fields = [], values = {}, button, save, remove, done }) {
  const box = $("#form");
  if (S.own) fields = fields.filter(f => !["client_visible", "client_title", "project_ids", "template"].includes(f[0]));
  fill(box, html`<form novalidate><header><h2>${title}</h2><button type="button" class="x" data-close aria-label="Close">×</button></header>
    ${intro && html`<p class="soft">${intro}</p>`}<div class="fields">${fields.map(f => control(f, values))}</div>
    <p class="error" role="alert"></p>
    <footer>${remove && html`<button type="button" class="btn danger" data-remove>${remove.label}</button>`}<span class="grow"></span>
    <button type="button" class="btn" data-close>${button ? "Cancel" : "Close"}</button>${button && html`<button class="btn main">${button}</button>`}</footer></form>`);
  const form = $("form", box), err = $(".error", form);
  box.setAttribute("aria-label", title);
  const run = async (work, message) => {
    const all = form.querySelectorAll("footer button"); all.forEach(b => { b.disabled = true; });
    try { const next = await work(); box.close(); if (message) toast(message); if (typeof next === "function") next(); }
    catch (e) { err.textContent = e.message; }
    finally { all.forEach(b => { b.disabled = false; }); }
  };
  form.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => box.close()));
  let armed = false;
  $("[data-remove]", form)?.addEventListener("click", e => {
    if (!armed) { armed = true; e.target.textContent = remove.confirm; err.textContent = remove.warning || "This cannot be undone."; return; }
    run(remove.run, remove.done);
  });
  form.addEventListener("submit", e => {
    e.preventDefault();
    const bad = [...form.elements].find(i => i.willValidate && !i.checkValidity());
    if (bad) { err.textContent = bad.validity.valueMissing ? `${bad.closest("label").firstElementChild.textContent} is needed.` : bad.validationMessage; return bad.focus(); }
    const data = new FormData(form), v = {};
    for (const [name, , type] of fields) v[name] = type === "check" ? data.has(name) : type === "checks" ? data.getAll(name) : data.get(name);
    err.textContent = "";
    run(() => save(v), done);
  });
  box.showModal();
  $("input,select,textarea", form)?.focus();
}
for (const id of ["form", "panel"]) {
  // a press that starts and ends on the backdrop closes the dialog; dragging a text selection outside does not
  const box = document.getElementById(id); let started = false;
  box.addEventListener("pointerdown", e => { started = e.target === box; });
  box.addEventListener("click", e => { if (started && e.target === box && id === "panel") box.close(); });
}
