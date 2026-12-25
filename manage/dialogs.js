import { html, $, fill, api, toast, linked, today, due, dShort, stamp, hours, readHours, readMoney } from "./lib.js";
import { openForm } from "./forms.js";
import { drawPhotos, onPhotos } from "./photos.js";
import { loginName, showLogin, isPhone } from "./login.js";
import { S, can, isClient, STATUS, PRIORITY, REPEAT, HEALTH, PROJECT_STATUS, ROLES, LEVEL, RISK_STATUS, DOC_KIND, COST_STATUS, PAY_STATUS, word, nameOf, person, people, task, steps, blockers, loadMe } from "./store.js";

let refresh; // set by app.js: reload the project and redraw the page behind the dialog
export const onRefresh = f => { refresh = f; onPhotos(f); };

const shareHint = "Clients on this project can read it and comment.";
const who = (label, keep) => [["", label], ...people(keep).map(u => [u.id, u.name])];
const cents = v => (v == null ? "" : (v / 100).toLocaleString("en-US"));

/* ================= simple items: one form each ================= */
const FORMS = {
  milestones: { noun: "stage", fields: () => [["name", "Name", "text", { required: true, max: 140 }], ["start_date", "Starts", "date", { half: true }], ["due_date", "Ends", "date", { half: true }], ["description", "What it covers", "area"], ["done", "This stage is finished", "check"]], get intro() { return S.own ? "" : "Clients see the name and dates of every stage."; }, lose: "Its tasks stay, without a stage." },
  risks: { noun: "risk", fields: v => [["name", "What could go wrong", "text", { required: true, max: 200 }], ["response", "What we will do about it", "area"], ["likelihood", "Chance", "select", { options: LEVEL, half: true, value: 2 }], ["impact", "Harm", "select", { options: LEVEL, half: true, value: 2 }], ["owner_id", "Person watching it", "select", { options: who("Nobody yet", v.owner_id), half: true }], ["status", "State", "select", { options: RISK_STATUS, half: true }]], out: v => ({ ...v, likelihood: +v.likelihood, impact: +v.impact }) },
  documents: { noun: "link", fields: () => [["name", "Name", "text", { required: true, max: 200 }], ["url", "Link", "url", { required: true, max: 2000 }], ["category", "Type", "select", { options: DOC_KIND }], ["note", "Note", "text", { max: 500 }], ["client_visible", "Show to the client", "check"]] },
  budget_lines: { noun: "budget line", fields: () => [["name", "What it is for", "text", { required: true, max: 140 }], ["planned", "Planned amount in rupees", "text", { required: true, inputmode: "decimal" }]], in: v => ({ ...v, planned: cents(v.planned) }), out: v => ({ ...v, planned: readMoney(v.planned) }), lose: "Its costs stay, without a budget line." },
  costs: { noun: "cost", fields: () => [["name", "What was bought", "text", { required: true, max: 200 }], ["amount", "Amount in rupees", "text", { required: true, inputmode: "decimal", half: true }], ["date", "Date", "date", { half: true }], ["vendor", "Paid to", "text", { max: 140 }], ["line_id", "Budget line", "select", { options: [["", "None"], ...S.d.budget_lines.map(l => [l.id, l.name])], half: true }], ["status", "State", "select", { options: COST_STATUS, half: true }]], in: v => ({ ...v, amount: cents(v.amount) }), out: v => ({ ...v, amount: readMoney(v.amount) }) },
  payments: { noun: "payment", fields: () => [["name", "What it is for", "text", { required: true, max: 200 }], ["amount", "Amount in rupees", "text", { required: true, inputmode: "decimal", half: true }], ["due_date", "Due", "date", { half: true }], ["status", "State", "select", { options: PAY_STATUS }]], in: v => ({ ...v, amount: cents(v.amount) }), out: v => ({ ...v, amount: readMoney(v.amount) }) },
  decisions: { noun: "decision", fields: v => [["name", "Question", "text", { required: true, max: 200 }], ["context", "Background and options", "area", { rows: 4 }], ["owner_id", "Who follows it up", "select", { options: who("Nobody yet", v.owner_id), half: true }], ["due_date", "Needed by", "date", { half: true }], ["client_visible", "Ask the client", "check", { hint: "They can comment and give the answer." }]] },
};
const cap = s => s[0].toUpperCase() + s.slice(1);

export function itemForm(kind, id, preset = {}) {
  const f = FORMS[kind], item = id ? S.d[kind].find(x => x.id === id) : preset;
  if (!item) return toast("That item was deleted.", true);
  if (!can(["milestones", "budget_lines", "costs", "payments"].includes(kind) ? "manager" : "member")) return;
  openForm({
    title: id ? `Edit ${f.noun}` : `Add a ${f.noun}`, intro: f.intro, fields: f.fields(item), values: f.in && id ? f.in(item) : item, button: id ? "Save changes" : `Add ${f.noun}`,
    done: id ? "Changes saved" : `${cap(f.noun)} added`,
    save: async v => { const body = f.out ? f.out(v) : v; await api(id ? "PATCH" : "POST", id ? `/${kind}/${id}` : `/projects/${S.pid}/${kind}`, body); await refresh(); if (kind === "decisions" && id) drawDecision(id); },
    remove: id && can("manager") && { label: "Delete", confirm: `Delete this ${f.noun}`, warning: `${f.lose || ""} This cannot be undone.`.trim(), done: `${cap(f.noun)} deleted`, run: async () => { await api("DELETE", `/${kind}/${id}`); $("#panel").close(); await refresh(); } },
  });
}

export function projectForm(edit) {
  const p = edit ? S.d.project : {};
  const v = { ...p, archived: !!p.archived };
  openForm({
    title: edit ? "Update project" : "Add a project", values: v, button: edit ? "Save changes" : "Add project", done: edit ? "Changes saved" : "Project added",
    fields: [["name", "Name", "text", { required: true, max: 120 }], ["client_title", "Name the client sees", "text", { max: 120, hint: "Client accounts and client reports use this, so an unconfirmed name stays private." }],
      ...(edit ? [["health", "How is it going", "select", { options: HEALTH, half: true }], ["status", "State", "select", { options: PROJECT_STATUS, half: true }], ["health_note", "One line on why", "text", { max: 500 }]] : [["template", "Start with", "select", { options: [["", "An empty project"], ["launch", "The website launch plan (5 weeks, 25 tasks)"]] }]]),
      ["start_date", edit || S.own ? "Starts" : "Week one starts", "date", { half: true }], ["due_date", S.own ? "Ends" : edit ? "Launch date" : "Launch date (the plan sets this)", "date", { half: true }], ["summary", "About", "area"],
      ...(edit ? [["archived", "Archive this project", "check", { hint: S.own ? "You can bring it back at any time." : "Clients lose access. You can bring it back at any time." }]] : [])],
    save: async v => {
      if (!edit && v.template) delete v.due_date;
      const r = await api(edit ? "PATCH" : "POST", edit ? "/projects/" + S.pid : "/projects", v);
      await loadMe();
      if (edit) return refresh();
      location.hash = `#/${r.id}/overview`;
    },
  });
}

/* ================= accounts ================= */
function showLink(name, token, fresh, login) {
  const url = `${location.origin}${location.pathname}#/invite/${token}`;
  openForm({ title: fresh ? `Invite ${name}` : `New link for ${name}`, intro: "Send this link to them. It works once, for 7 days, and lets them choose a password. It is not shown again.", fields: [["url", "Link", "text", { value: url }]] });
  const input = $("#form input"); input.readOnly = true; input.select();
  const b = document.createElement("button"); b.type = "button"; b.className = "btn main"; b.textContent = "Copy link";
  b.addEventListener("click", async () => { try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch { input.select(); toast("Press Ctrl+C to copy the link.", true); } });
  const w = document.createElement("a"); w.className = "btn"; w.textContent = "Send on WhatsApp"; w.target = "_blank"; w.rel = "noopener noreferrer";
  const to = loginName(login);
  w.href = `https://wa.me/${isPhone(to) ? to.slice(1) : ""}?text=` + encodeURIComponent(`Hello ${name}, here is your ${fresh ? "invitation to the Estate Office" : "new password link for the Estate Office"}. Open it and choose a password. The link works once, for 7 days.\n${url}`);
  $("#form footer").append(w, b);
}

/* ================= putting it on a phone or computer ================= */
export function installHelp() {
  openForm({ title: "Add to your home screen", intro: "The office then opens from its own icon, like an app. The first time, it may ask you to sign in once more.",
    fields: [] });
  fill($("#form .fields"), html`<div><h3>iPhone or iPad</h3><p>Open this page in Safari. Tap the Share button, then <b>Add to Home Screen</b>.</p></div>
    <div><h3>Android</h3><p>Open this page in Chrome. Tap the three dots, then <b>Add to Home screen</b> or <b>Install app</b>.</p></div>
    <div><h3>Computer</h3><p>In Chrome or Edge, click the install icon at the right of the address bar.</p></div>`);
}
export function userForm(id) {
  const u = id && person(id), live = S.projects.filter(p => !p.archived);
  const values = u ? { ...u, email: showLogin(u.email), project_ids: S.project_clients.filter(c => c.user_id === id).map(c => c.project_id) } : { role: "member", project_ids: live.length === 1 ? [live[0].id] : [] };
  openForm({
    title: u ? u.name : "Add a person", values, button: u ? "Save changes" : "Create invitation", done: u && "Changes saved",
    fields: [["name", "Name", "text", { required: true, max: 80, auto: "off" }], ...(id === S.me.id ? [] : [["email", "Email or phone number", "text", { required: true, max: 200, auto: "off", hint: u ? "They sign in with this. If you change it, they need a new link to choose a password again." : "They sign in with this. Nothing is sent to it." }]]), ["title", "Job title", "text", { max: 80, auto: "off" }],
      ["role", "Role", "select", { options: ROLES }], ["project_ids", "Projects this client can see", "checks", { options: live.map(p => [p.id, p.name]) }], ...(u ? [["active", "Account is active", "check", { hint: "Turn this off to sign them out and block the account." }]] : []),
      ...(u?.active ? [["hand_to", "Give their open tasks to", "select", { options: [["", "Nobody yet"], ...S.users.filter(x => x.active && x.role !== "client" && x.id !== id).map(x => [x.id, x.name])], hint: "In every project, with the repeating ones, and any open decisions and risks." }]] : [])],
    save: async v => {
      if (u) { const r = await api("PATCH", "/users/" + id, v); await loadMe(); await refresh(); return r.token && (() => showLink(v.name, r.token, !u.joined, v.email)); }
      const r = await api("POST", "/users", v);
      await loadMe(); await refresh();
      return () => showLink(v.name, r.token, true, v.email);
    },
  });
  const role = $("#form [name=role]"), set = $("#form fieldset"), sync = () => { if (set) set.hidden = role.value !== "client"; };
  role.addEventListener("change", sync); sync();
  const on = $("#form [name=active]"), heir = $("#form [name=hand_to]")?.closest("label"), leave = () => { heir.hidden = on.checked; };
  if (heir) { on.addEventListener("change", leave); leave(); }
  if (u?.active) {
    const b = document.createElement("button"); b.type = "button"; b.className = "btn"; b.textContent = u.joined ? "New password link" : "New invitation link";
    b.addEventListener("click", async () => { try { const r = await api("POST", `/users/${id}/link`, {}); $("#form").close(); showLink(u.name, r.token, !u.joined, u.email); } catch (e) { toast(e.message, true); } });
    $("#form footer").prepend(b);
  }
}
export async function passwordForm() {
  const { stretch } = await import("./auth.js");
  openForm({ title: "Sign-in and password", button: "Save changes", done: "Saved. Other devices are signed out.", values: { email: showLogin(S.me.email) },
    fields: [["email", "Email or phone number you sign in with", "text", { required: true, max: 200, auto: "username" }], ["current", "Current password", "password", { required: true, auto: "current-password" }], ["next", "New password", "password", { auto: "new-password", hint: "At least 10 characters. Leave it empty to keep the one you have." }]],
    save: async v => {
      const email = loginName(v.email); if (!email) throw new Error("Enter an email address, or a phone number like 077 123 4567.");
      if (v.next && v.next.length < 10) throw new Error("Use at least 10 characters for the new password.");
      if (!v.next && email === S.me.email) throw new Error("Change how you sign in, or write a new password first.");
      await api("POST", "/password", { email, current: await stretch(S.me.email, v.current), key: await stretch(email, v.next || v.current) });
      await loadMe(); await refresh();
    } });
}

/* ================= comments, shared by tasks and decisions ================= */
async function drawComments(kind, item) {
  const box = $("#panel .comments"); if (!box) return;
  let list; try { list = await api("GET", `/comments/${kind}/${item.id}`); } catch (e) { return fill(box, html`<p class="error">${e.message}</p>`); }
  if ($("#panel").dataset.id !== item.id) return;
  const keep = $("textarea", box)?.value || "";
  fill(box, html`<h3>Comments</h3>${list.map(c => html`<div class="comment"><p><b>${nameOf(c.user_id)}</b> <time>${stamp(c.created_at)}</time>${!isClient() && c.client_visible ? html` <span class="tag shared">Client can see</span>` : ""}
    ${(c.user_id === S.me.id || can("manager")) && html`<button class="quiet" data-del-comment="${c.id}">Delete</button>`}</p><p class="text">${linked(c.body)}</p></div>`)}
    <form class="say"><label class="field"><span class="sr">Write a comment</span><textarea name="body" rows="2" maxlength="4000" placeholder="Write a comment"></textarea></label>
    <div>${!isClient() && item.client_visible ? html`<label class="check"><input type="checkbox" name="client_visible"><span>Show this to the client</span></label>` : html`<span></span>`}<button class="btn">Add comment</button></div></form>`);
  $("textarea", box).value = keep;
  $("form", box).addEventListener("submit", async e => {
    e.preventDefault(); const f = e.target, btn = $("button", f); if (!f.body.value.trim()) return f.body.focus();
    btn.disabled = true;
    try { await api("POST", `/comments/${kind}/${item.id}`, { body: f.body.value, client_visible: !!f.client_visible?.checked }); f.body.value = ""; await drawComments(kind, item); refresh(); }
    catch (x) { toast(x.message, true); btn.disabled = false; }
  });
  box.querySelectorAll("[data-del-comment]").forEach(b => b.addEventListener("click", async () => {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Delete for good?"; return; }
    try { await api("DELETE", "/comments/" + b.dataset.delComment); await drawComments(kind, item); refresh(); } catch (x) { toast(x.message, true); }
  }));
}

/* ================= decision panel ================= */
export function openDecision(id) { if (drawDecision(id)) { const p = $("#panel"); if (!p.open) p.showModal(); } }
function drawDecision(id) {
  const d = S.d.decisions.find(x => x.id === id), box = $("#panel");
  if (!d) { toast("That decision was deleted or is no longer shared.", true); return false; }
  box.dataset.id = id;
  fill(box, html`<div class="inner"><header><p class="soft">${d.decided_at ? "Decided" : "Open decision"}</p>${can("member") && html`<button class="btn small" data-edit="decisions:${id}">Edit</button>`}<button class="x" data-close-panel aria-label="Close">×</button></header>
    <h2>${d.name}</h2>${d.context && html`<p class="text">${linked(d.context)}</p>`}
    <p class="soft">${[d.owner_id && `Followed up by ${nameOf(d.owner_id)}`, d.due_date && !d.decided_at && `Needed by ${dShort(d.due_date)}`, !isClient() && !S.own && (d.client_visible ? "The client can see and answer this" : "The client cannot see this")].filter(Boolean).join(". ")}</p>
    ${d.decided_at ? html`<div class="answer"><p class="text"><b>${linked(d.outcome)}</b></p><p class="soft">${nameOf(d.decided_by)}, ${stamp(d.decided_at)}</p>${can("member") && html`<button class="btn small" data-reopen>Reopen</button>`}</div>`
      : html`<form class="decide"><label class="field"><span>The answer</span><textarea name="outcome" rows="3" maxlength="4000">${d.outcome}</textarea></label><button class="btn main">Record decision</button></form>`}
    <div class="comments"></div></div>`);
  const act = async (body, msg) => { try { await api("POST", `/decisions/${id}/answer`, body); await refresh(); drawDecision(id); toast(msg); } catch (e) { toast(e.message, true); } };
  $(".decide", box)?.addEventListener("submit", e => { e.preventDefault(); const t = e.target.outcome; if (!t.value.trim()) { t.focus(); return toast("Write the answer first.", true); } act({ outcome: t.value }, "Decision recorded"); });
  $("[data-reopen]", box)?.addEventListener("click", () => act({ reopen: true }, "Decision reopened"));
  drawComments("decisions", d);
  return true;
}

/* ================= tasks ================= */
export function newTask(status = "todo", person = "") {
  // My work covers every project, so there the form asks which one, and leaves out the stage that depends on it
  const live = S.projects.filter(p => !p.archived), all = S.view === "mine" && live.length > 0, team = S.users.filter(u => u.active && u.role !== "client");
  openForm({
    title: "Add a task", button: "Add task", values: { status, assignee_id: person, project: live.some(p => p.id === S.pid) ? S.pid : live[0]?.id },
    fields: [["title", "What needs doing", "text", { required: true, max: 200 }], ...(all && live.length > 1 ? [["project", "Project", "select", { options: live.map(p => [p.id, p.name]) }]] : []),
      ["status", "Status", "select", { options: STATUS, half: true }], ["priority", "Priority", "select", { options: PRIORITY, value: "normal", half: true }], ["assignee_id", "Person", "select", { options: all ? [["", "Nobody yet"], ...team.map(u => [u.id, u.name])] : who("Nobody yet"), half: !all }], ...(all ? [] : [["milestone_id", "Stage", "select", { options: [["", "No stage"], ...S.d.milestones.map(m => [m.id, m.name])], half: true }]]),
      ["start_date", "Starts", "date", { half: true }], ["due_date", "Due", "date", { half: true }], ["repeat", "Repeats", "select", { options: REPEAT, hint: "When it is marked done, the next one is added by itself." }], ["description", "Details", "area"], ["client_visible", "Show to the client", "check", { hint: shareHint }]],
    save: async ({ project, ...v }) => { const r = await api("POST", `/projects/${project || S.pid}/tasks`, v); await refresh(); toast(`Task ${r.number} added${all && v.assignee_id && v.assignee_id !== S.me.id ? " for " + nameOf(v.assignee_id) : ""}`); },
  });
}

export function openTask(number) {
  const t = S.d.tasks.find(x => x.number === number), box = $("#panel");
  if (!t) return false;
  const edit = can("member"), select = (name, label, options, val) => html`<label class="field half"><span>${label}</span><select name="${name}">${options.map(([k, l]) => html`<option value="${k}" ${k === (val || "") ? html`selected` : ""}>${l}</option>`)}</select></label>`;
  const input = (name, label, type, val, ph) => html`<label class="field half"><span>${label}</span><input type="${type}" name="${name}" value="${val || ""}" ${ph ? html`placeholder="${ph}"` : ""}></label>`;
  box.dataset.id = t.id;
  fill(box, html`<div class="inner"><header><p class="soft">Task ${t.number}</p><p class="saved soft" role="status"></p><button class="x" data-close-panel aria-label="Close">×</button></header>
  ${edit ? html`<form class="taskform"><label class="field"><span class="sr">Title</span><textarea class="bigtitle" name="title" rows="1" maxlength="200">${t.title}</textarea></label>
    <div class="fields">${select("status", "Status", STATUS, t.status)}${select("priority", "Priority", PRIORITY, t.priority)}${select("assignee_id", "Person", who("Nobody yet", t.assignee_id), t.assignee_id)}${select("milestone_id", "Stage", [["", "No stage"], ...S.d.milestones.map(m => [m.id, m.name])], t.milestone_id)}
    ${input("start_date", "Starts", "date", t.start_date)}${input("due_date", "Due", "date", t.due_date)}${input("estimate_minutes", "Estimate", "text", t.estimate_minutes ? hours(t.estimate_minutes) : "", "2h 30m")}${select("repeat", "Repeats", REPEAT, t.repeat)}
    ${!S.own && html`<label class="check half"><input type="checkbox" name="client_visible" ${t.client_visible ? html`checked` : ""}><span>Show to the client<small>${shareHint}</small></span></label>`}</div>
    <label class="field"><span>Details</span><textarea name="description" rows="4" maxlength="8000">${t.description}</textarea></label><p class="weblinks"></p></form>`
    : html`<h2>${t.title}</h2><p class="soft">${word(STATUS, t.status)}${t.due_date && `. Due ${dShort(t.due_date)}`}${t.assignee_id && `. ${nameOf(t.assignee_id)}`}</p>${t.description && html`<p class="text">${linked(t.description)}</p>`}`}
  <div class="steps"></div>${edit && html`<div class="photos"></div><div class="blocks"></div><div class="times"></div>`}<div class="comments"></div>
  ${can("manager") && html`<footer><button class="btn danger" data-del-task>Delete task</button></footer>`}</div>`);

  const form = $(".taskform", box), saved = $(".saved", box), current = () => task(t.id);
  if (form) {
    const grow = () => { form.title.style.height = "auto"; form.title.style.height = form.title.scrollHeight + "px"; };
    form.title.addEventListener("input", grow); form.title.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); form.title.blur(); } });
    form.addEventListener("submit", e => e.preventDefault());
    setTimeout(grow);
    // a text box cannot hold links that open, so the addresses written in the details are listed under it
    const drawLinks = () => { const l = linked(current()?.description).filter((_, i) => i % 2); fill($(".weblinks", box), l.length > 0 && html`<span class="soft">Open:</span> ${l.map(a => html`${a} `)}`); };
    drawLinks();
    // each field saves by itself, so two people editing different fields never undo each other
    const put = async el => {
      const name = el.name, old = current(); if (!old) return; let v = el.type === "checkbox" ? el.checked : el.value;
      const back = () => { if (el.type === "checkbox") el.checked = !!old[name]; else el.value = name === "estimate_minutes" ? (old[name] ? hours(old[name]) : "") : old[name] ?? ""; };
      try {
        if (name === "estimate_minutes") { v = readHours(v); el.value = v ? hours(v) : ""; }
        saved.textContent = "Saving…";
        const r = await api("PATCH", "/tasks/" + t.id, { [name]: v }); await refresh(); saved.textContent = "Saved"; if (name === "description" && $("#panel").dataset.id === t.id) drawLinks();
        if (r.next) { form.repeat.value = ""; toast(`Done. The next one is due ${due(r.next.due_date)}.`); }
        if (name === "client_visible" && $("#panel").dataset.id === t.id) drawComments("tasks", current());
      } catch (x) { saved.textContent = ""; back(); if (name === "title") grow(); toast(x.message, true); }
    };
    // one after another, so a due date is in place before the "Repeats" that needs it
    let line = Promise.resolve(); const save = el => { line = line.then(() => put(el)); };
    // typing 2026 passes through the years 0002, 0020 and 0202, so a date is saved when the typing stops
    let wait = 0; const now = el => { clearTimeout(wait); wait = 0; save(el); };
    form.addEventListener("change", ({ target }) => { if (target.type !== "date") return save(target); clearTimeout(wait); wait = setTimeout(now, 900, target); });
    form.addEventListener("focusout", ({ target }) => { if (wait && target.type === "date") now(target); });
  }
  const again = async (work, draw) => { try { await work(); await refresh(); if (box.dataset.id === t.id && current()) draw(); } catch (e) { toast(e.message, true); } };

  const drawSteps = focus => {
    const list = steps(t.id), el = $(".steps", box); if (!list.length && !edit) return;
    fill(el, html`<h3>Steps ${list.length > 0 && html`<span class="soft">${list.filter(s => s.done).length} of ${list.length}</span>`}</h3><ul>${list.map(s => html`<li><label class="check"><input type="checkbox" data-step="${s.id}" ${s.done ? html`checked` : ""} ${edit ? "" : html`disabled`}><span class="${s.done ? "struck" : ""}">${s.title}</span></label>${edit && html`<button class="quiet" data-drop="${s.id}" aria-label="Remove ${s.title}">Remove</button>`}</li>`)}</ul>
      ${edit && html`<form class="inline"><input name="title" maxlength="200" placeholder="Add a step" aria-label="Add a step"><button class="btn small">Add</button></form>`}`);
    el.querySelectorAll("[data-step]").forEach(b => b.addEventListener("change", () => again(() => api("PATCH", "/checklist/" + b.dataset.step, { done: b.checked }), drawSteps)));
    el.querySelectorAll("[data-drop]").forEach(b => b.addEventListener("click", () => again(() => api("DELETE", "/checklist/" + b.dataset.drop), drawSteps)));
    const f = $("form", el); f?.addEventListener("submit", e => { e.preventDefault(); if (f.title.value.trim()) again(() => api("POST", `/tasks/${t.id}/checklist`, { title: f.elements.title.value }), () => drawSteps(true)); });
    if (focus) $(".inline input", el)?.focus();
  };
  const drawBlocks = () => {
    const list = blockers(t.id), ids = list.map(b => b.id), el = $(".blocks", box), set = next => again(() => api("PUT", `/tasks/${t.id}/blockers`, { blocked_by: next }), drawBlocks);
    const after = S.d.deps.filter(d => d.blocked_by === t.id).map(d => task(d.task_id)).filter(Boolean), free = S.d.tasks.filter(x => x.id !== t.id && !ids.includes(x.id) && x.status !== "done");
    fill(el, html`<h3>Waits for</h3><ul>${list.map(b => html`<li><button class="link" data-task="${b.number}"><i class="sig ${b.status}"></i> ${b.title}</button><button class="quiet" data-free="${b.id}" aria-label="Stop waiting for ${b.title}">Remove</button></li>`)}</ul>
      <select aria-label="Add a task this one waits for"><option value="">${list.length ? "Add another task" : "Choose a task that must finish first"}</option>${free.map(x => html`<option value="${x.id}">${x.number}. ${x.title}</option>`)}</select>
      ${after.length > 0 && html`<p class="soft">Holding up: ${after.map((x, i) => html`${i ? ", " : ""}${x.title}`)}</p>`}`);
    $("select", el).addEventListener("change", e => e.target.value && set([...ids, e.target.value]));
    el.querySelectorAll("[data-free]").forEach(b => b.addEventListener("click", () => set(ids.filter(i => i !== b.dataset.free))));
  };
  const drawTimes = () => {
    const list = S.d.time_entries.filter(e => e.task_id === t.id), total = list.reduce((n, e) => n + e.minutes, 0), el = $(".times", box), est = current().estimate_minutes;
    fill(el, html`<h3>Time ${total > 0 && html`<span class="soft">${hours(total)}${est ? ` of ${hours(est)}` : ""}</span>`}</h3><ul>${list.map(e => html`<li><span><b>${hours(e.minutes)}</b> ${nameOf(e.user_id)}, ${dShort(e.date)}${e.note && html`. ${e.note}`}</span>${(e.user_id === S.me.id || can("manager")) && html`<button class="quiet" data-untime="${e.id}">Remove</button>`}</li>`)}</ul>
      <form class="inline"><input name="minutes" class="short" placeholder="1h 30m" aria-label="Time spent" maxlength="12"><input type="date" name="date" value="${today()}" max="${today()}" aria-label="Day"><input name="note" maxlength="300" placeholder="What you did" aria-label="Note"><button class="btn small">Log time</button></form>`);
    const f = $("form", el); f.addEventListener("submit", e => { e.preventDefault(); again(() => { const minutes = readHours(f.minutes.value); if (!minutes) throw new Error("Write how long it took, like 1h 30m."); return api("POST", `/tasks/${t.id}/time`, { minutes, date: f.date.value, note: f.note.value }); }, drawTimes); });
    el.querySelectorAll("[data-untime]").forEach(b => b.addEventListener("click", () => again(() => api("DELETE", "/time/" + b.dataset.untime), drawTimes)));
  };
  drawSteps(); if (edit) { drawPhotos(t); drawBlocks(); drawTimes(); }
  drawComments("tasks", t);
  $("[data-del-task]", box)?.addEventListener("click", async e => {
    const b = e.target; if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Delete this task and its comments and time"; return; }
    try { await api("DELETE", "/tasks/" + t.id); box.close(); await refresh(); toast("Task deleted"); } catch (x) { toast(x.message, true); }
  });
  if (!box.open) box.showModal();
  box.scrollTop = 0;
  return true;
}
