import { html, $, fill, api, live, toast, today, due, dayOf } from "./lib.js";
import { showDoor } from "./auth.js";
import { S, can, isClient, loadMe, checkMe, loadProject, loadMine, seen, busy, STATUS, PRIORITY, word, nameOf, stage, isLate } from "./store.js";
import { VIEWS, F, taskResults, pick, reportText, face } from "./views.js";
import { onRefresh, itemForm, projectForm, userForm, passwordForm, installHelp, openDecision, openTask, newTask } from "./dialogs.js";

/* ---- colours: follow the device unless someone chooses ---- */
const root = document.documentElement;
const theme = localStorage.getItem("office-theme"); if (theme) root.dataset.theme = theme;
const isDark = () => (root.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";

/* ---- opening from an icon, like an app ---- */
const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
let installPrompt = null; // Chrome and Edge offer a one-tap install; other browsers get written steps
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installPrompt = e; });
async function install() { if (!installPrompt) return installHelp(); const p = installPrompt; installPrompt = null; await p.prompt(); }

/* ---- addresses look like #/project/view/task ---- */
let pushed = false; // an open task added a step to the browser's history
function openItem(number, pid = S.pid) {
  const to = `#/${pid}/${S.view}/${number}`;
  if ($("#panel").open) { history.replaceState(null, "", to); return route(); }
  pushed = true; location.hash = to;
}
/** Steps back out of a task, so the Back button never opens a closed task again. */
function leaveItem() {
  if (!location.hash.split("/")[3]) return;
  if (pushed) { pushed = false; return history.back(); }
  history.replaceState(null, "", `#/${S.pid}/${S.view}`);
}

function shell() {
  const fresh = S.news > 0 && html` <span class="count new">${S.news}<span class="sr"> new for you</span></span>`;
  const link = k => html`<a href="#/${S.pid}/${k}" ${S.view === k ? html`aria-current="page"` : ""}>${VIEWS[k][0]}${k === "mine" && fresh}${k === "tasks" && S.d && !isClient() && S.d.tasks.some(isLate) ? html` <span class="count" title="Late tasks">${S.d.tasks.filter(isLate).length}</span>` : ""}</a>`;
  const show = list => list.filter(k => can(VIEWS[k][2])).map(link), live = S.projects.filter(p => !p.archived), old = S.projects.filter(p => p.archived);
  return html`<a class="skip" href="#main">Skip to the page</a>
  <header class="bar"><button class="menu" aria-expanded="false" aria-controls="side">Menu${fresh}</button><span class="mark">Estate Office</span></header>
  <nav id="side" aria-label="Main"><p class="mark">Estate Office</p>
    ${S.projects.length > 1 || can("manager") ? html`<label class="switch"><span class="sr">Project</span><select id="switch">${live.map(p => html`<option value="${p.id}" ${p.id === S.pid ? html`selected` : ""}>${p.name}</option>`)}${old.length > 0 && html`<optgroup label="Archived">${old.map(p => html`<option value="${p.id}" ${p.id === S.pid ? html`selected` : ""}>${p.name}</option>`)}</optgroup>`}${can("manager") && html`<option value="new">Add a project…</option>`}</select></label>` : ""}
    <div class="links">${show(["mine", "overview", "tasks", "timeline", "calendar"])}</div><div class="links">${show(["decisions", "documents", "risks", "money"])}</div><div class="links">${show(["report", "people"])}</div>
    <div class="me"><p>${face(S.me.id)}<span>${S.me.name}</span></p><button data-act="theme">${isDark() ? "Light colours" : "Dark colours"}</button>${installed ? "" : html`<button data-act="install">Add to home screen</button>`}<button data-act="password">Sign-in and password</button><button data-act="signout">Sign out</button></div></nav>
  <main id="main" tabindex="-1"></main>`;
}

/* ---- the page is drawn again after every change, so whoever uses a keyboard or a screen reader is put back where they were ---- */
const mark = el => (el?.closest?.("#app") ? [el.tagName, el.id, el.className, el.getAttribute("href"), JSON.stringify({ ...el.dataset, idle: undefined })].join(" ") : null);
const ticks = () => [...document.querySelectorAll("#app button.tick")];
let spot = null; // the last thing used on the page itself, to return to when a dialog closes
function stand(where, nth = -1) {
  if (!where) return;
  const el = [...document.querySelectorAll(`#app ${where.split(" ")[0]}`)].find(x => mark(x) === where) || (nth >= 0 && ticks()[Math.min(nth, ticks().length - 1)]) || $("#main");
  if (el?.tagName === "SELECT") el.dataset.idle = "1";
  el?.focus({ preventScroll: true });
}
document.addEventListener("focusin", e => { spot = mark(e.target) || spot; });
document.addEventListener("close", () => { if (!$("dialog[open]") && !mark(document.activeElement)) stand(spot); }, true);
for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, e => { if (e.target.tagName === "SELECT") delete e.target.dataset.idle; }, true);
document.addEventListener("change", e => { if (e.target.tagName === "SELECT") e.target.dataset.idle = "1"; }, true);

function draw() {
  const at = mark(document.activeElement), nth = ticks().indexOf(document.activeElement);
  const keepBoard = $(".board")?.scrollLeft, g = $(".gantt"), keepG = g && [g.scrollLeft, g.scrollTop], open = $("#side")?.classList.contains("open");
  fill($("#app"), shell()); $("#app").className = "app";
  if (open) { $("#side").classList.add("open"); $(".menu").setAttribute("aria-expanded", "true"); }
  const [name, view] = VIEWS[S.view];
  document.title = `${S.news > 0 ? `(${S.news}) ` : ""}${name}, ${S.d.project.name}`;
  fill($("#main"), html`${S.d.project.archived ? html`<p class="banner">This project is archived.${S.own ? "" : " Clients cannot see it."}</p>` : ""}${view()}`);
  if (keepBoard) $(".board")?.scrollTo(keepBoard, 0);
  const ng = $(".gantt");
  if (ng) keepG ? ng.scrollTo(...keepG) : ng.scrollTo(Math.max(0, parseInt($(".gnow")?.style.left.match(/\+ (\d+)/)?.[1] || 0) - Math.min(120, ng.clientWidth / 12)), 0);
  stand(at, nth);
}
const work = () => S.view === "mine" && loadMine(F.everyone && can("manager"));
async function refresh() { await Promise.all([loadProject(), work()]); if (S.d) draw(); }
onRefresh(refresh);

// staff of the estate start with their own jobs
const home = () => (S.own && S.me.role === "member" ? "mine" : "overview");

async function route() {
  let [, pid, view, item] = location.hash.split("/");
  if (pid === "invite" || pid === "setup") return showDoor();
  if (!S.me) return; // signing in or out: the page is about to reload
  if (!S.projects.some(p => p.id === pid)) {
    const back = localStorage.getItem("office-project");
    pid = (S.projects.find(p => p.id === back) || S.projects[0])?.id; view = home(); item = null;
    if (!pid) return fill($("#app"), html`<main class="door"><div class="doorbox"><p class="mark">Estate Office</p><h1>No projects yet</h1><p class="soft">${can("manager") ? "Add the first one to begin." : "Nobody has added you to a project yet. Ask your contact at Citadel."}</p>${can("manager") && html`<button class="btn main" data-project="new">Add a project</button>`}<button class="btn" data-act="signout">Sign out</button></div></main>`);
  }
  if (!Object.hasOwn(VIEWS, view) || !can(VIEWS[view][2])) view = home();
  const moved = pid !== S.pid, turned = moved || view !== S.view || !S.d;
  if (moved) { S.d = null; Object.assign(F, { q: "", who: "", stage: "", priority: "", only: "", month: null }); }
  S.pid = pid; S.view = view; localStorage.setItem("office-project", pid);
  try { await Promise.all([!S.d && loadProject(), turned && work()]); }
  catch (e) {
    if (e.status === 401 || !$("#side")) throw e;
    // the address has already changed, so the old page must not stay under it
    if (S.pid === pid && S.view === view) { S.d = null; $("#panel").close(); fill($("#app"), shell()); fill($("#main"), html`<div class="empty"><p>${e.message}</p><button class="btn" data-act="again">Try again</button></div>`); }
    return;
  }
  if (S.pid !== pid || S.view !== view || !S.d) return; // someone moved on while this was loading
  if (turned || !$("#main")) { $("#side")?.classList.remove("open"); draw(); scrollTo(0, 0); }
  const panel = $("#panel");
  if (item && /^\d+$/.test(item)) { if (!openTask(+item)) { toast("That task was deleted or is not shared with you.", true); leaveItem(); } else read(panel.dataset.id); }
  else { pushed = false; if (panel.open && panel.dataset.kind !== "decision") panel.close(); }
}
/** Opening something takes it off "New for you". */
const read = id => seen(id).then(changed => { if (changed && S.d) draw(); }, () => {});
const safely = f => async (...a) => { try { await f(...a); } catch (e) { if (e.status === 401) return showDoor(); console.error(e); $("#main") ? toast(e.message, true) : fill($("#app"), html`<main class="door"><div class="doorbox"><p class="mark">Estate Office</p><h1>The office did not open</h1><p class="soft">${e.message}</p><button class="btn main" data-act="reload">Try again</button></div></main>`); } };

/* ---- downloads ---- */
function csv() {
  // a leading quote stops spreadsheets running text that looks like a formula
  const cell = v => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const lines = [["Number", "Task", "Status", "Priority", "Person", "Stage", "Starts", "Due", "Finished", ...(S.own ? [] : ["Client can see"]), "Details"], ...pick().map(t => [t.number, t.title, word(STATUS, t.status), word(PRIORITY, t.priority), t.assignee_id ? nameOf(t.assignee_id) : "", stage(t.milestone_id)?.name, t.start_date, t.due_date, t.completed_at ? dayOf(t.completed_at) : "", ...(S.own ? [] : [t.client_visible ? "Yes" : "No"]), t.description])];
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.map(l => l.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  a.download = `tasks-${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function setStatus(id, status) {
  const was = [...S.d.tasks, ...S.mine, ...S.team].find(t => t.id === id)?.status || "todo"; let next;
  if (was === status) return;
  try { ({ next } = await api("PATCH", "/tasks/" + id, { status })); } catch (e) { draw(); throw e; } // the list shows the old status again
  await refresh();
  if (next) return toast(`Done. The next one is due ${due(next.due_date)}.`);
  toast(status === "done" ? "Marked done." : `Moved to “${word(STATUS, status)}”.`, false, safely(async () => { await api("PATCH", "/tasks/" + id, { status: was }); await refresh(); }));
}
const ACTS = {
  csv, install, print: () => print(), reload: () => location.reload(), password: () => passwordForm(),
  "clear-filters": () => { Object.assign(F, { q: "", who: "", stage: "", priority: "", only: "" }); draw(); },
  "copy-report": async () => { try { await navigator.clipboard.writeText(reportText(F.clientReport)); toast("Report copied. Paste it into WhatsApp or email."); } catch { toast("The browser blocked copying. Use Print instead.", true); } },
  again: () => route(),
  seen: async () => { await seen(); draw(); },
  theme: () => { root.dataset.theme = isDark() ? "light" : "dark"; localStorage.setItem("office-theme", root.dataset.theme); draw(); },
  signout: async () => { await api("POST", "/signout", {}); location.hash = ""; location.reload(); },
};
const NEW = { milestone: "milestones", decision: "decisions", risk: "risks", document: "documents", budget: "budget_lines", cost: "costs", payment: "payments" };

document.addEventListener("click", safely(async e => {
  const el = e.target.closest("[data-done],[data-act],[data-new],[data-edit],[data-task],[data-decision],[data-user],[data-project],[data-mode],[data-zoom],[data-month],[data-report],[data-whose],[data-close-panel],.menu,.skip,nav a[href$='/mine']");
  if (!el) { if ($("#side.open") && !e.target.closest("#side")) toggleMenu(false); return; }
  const d = el.dataset, panel = $("#panel"); spot = mark(el) || spot; // Safari does not focus a button when it is pressed
  if (d.task && el.href) { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); } // a card can also open in a new tab
  if (el.matches(".menu")) toggleMenu();
  else if (el.matches("nav a")) { if (F.everyone) { F.everyone = false; if (S.view === "mine") { await work(); draw(); } } } // "My work" always leads back to your own
  else if (el.matches(".skip")) { e.preventDefault(); $("#main").focus(); }
  else if ("closePanel" in d) panel.close();
  else if (d.done) await setStatus(d.done, "done");
  else if (d.act) await ACTS[d.act]();
  else if (d.new === "task") newTask(d.status, S.view === "mine" && !F.everyone ? S.me.id : "");
  else if (d.new === "person") userForm();
  else if (d.new) itemForm(NEW[d.new]);
  else if (d.edit) itemForm(...d.edit.split(":"));
  else if (d.task) { panel.dataset.kind = "task"; openItem(d.task, d.pid); }
  else if (d.decision) {
    if (d.pid && d.pid !== S.pid) { history.pushState(null, "", `#/${d.pid}/${S.view}`); await route(); } // news can be about another project
    if (!S.d) return;
    panel.dataset.kind = "decision"; openDecision(d.decision); await read(d.decision);
  }
  else if (d.user) userForm(d.user);
  else if (d.project) projectForm(d.project === "edit");
  else if (d.mode) { F.mode = d.mode; localStorage.setItem("office-tasks", d.mode); draw(); }
  else if (d.zoom) { F.zoom = d.zoom; localStorage.setItem("office-zoom", d.zoom); $(".gantt")?.remove(); draw(); }
  else if (d.month) { F.month = d.month; draw(); }
  else if ("whose" in d) { F.everyone = !!d.whose; await work(); draw(); }
  else if (d.report) { F.clientReport = d.report === "client"; draw(); }
}));
function toggleMenu(on = !$("#side").classList.contains("open")) { $("#side").classList.toggle("open", on); $(".menu").setAttribute("aria-expanded", String(on)); }

$("#panel").addEventListener("close", () => { const p = $("#panel"); p.dataset.kind = ""; p.dataset.id = ""; fill(p, ""); leaveItem(); });

for (const type of ["input", "change"]) document.addEventListener(type, e => {
  const k = e.target.dataset?.f;
  // a search box fires "change" as it is redrawn, which would undo "Clear filters"; "input" already covers it
  if (k && (type === "input" || e.target.tagName === "SELECT")) { F[k] = e.target.value; fill($("#results"), taskResults()); }
  if (type === "change" && e.target.id === "switch") { if (e.target.value === "new") { e.target.value = S.pid; projectForm(false); } else location.hash = `#/${e.target.value}/${S.view}`; }
});

/* ---- changing a status from a list or a card ---- */
let keyed = false, moving; // the arrow keys pass over every status on the way to the right one, so wait for them to stop
document.addEventListener("keydown", () => { keyed = true; }, true); document.addEventListener("pointerdown", () => { keyed = false; }, true);
document.addEventListener("change", e => {
  const id = e.target.dataset?.move, status = e.target.value; if (!id) return;
  clearTimeout(moving); if (status) moving = setTimeout(safely(() => setStatus(id, status)), keyed ? 900 : 0);
});

/* ---- moving cards on the board ---- */
let held = null;
const clearDrop = () => document.querySelectorAll(".drop,.before").forEach(x => x.classList.remove("drop", "before"));
document.addEventListener("dragstart", e => { const c = e.target.closest?.(".card"); if (c) { held = c.dataset.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.querySelector(".ct").textContent); c.classList.add("held"); } });
document.addEventListener("dragend", () => { held = null; clearDrop(); document.querySelector(".held")?.classList.remove("held"); });
const under = (col, y) => [...col.querySelectorAll(".card:not(.held)")].find(c => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; });
document.addEventListener("dragover", e => { const col = held && e.target.closest?.(".col"); if (!col) return; e.preventDefault(); clearDrop(); col.classList.add("drop"); under(col, e.clientY)?.classList.add("before"); });
document.addEventListener("drop", safely(async e => {
  const col = held && e.target.closest?.(".col"); if (!col) return;
  e.preventDefault();
  const id = held, t = S.d.tasks.find(x => x.id === id), status = col.dataset.status, before = under(col, e.clientY)?.dataset.id;
  held = null; clearDrop();
  // place it between its new neighbours among all tasks of that status, including any hidden by a filter
  const all = S.d.tasks.filter(x => x.status === status && x.id !== id), i = before ? all.findIndex(x => x.id === before) : all.length;
  const lo = all[i - 1]?.position, hi = all[i]?.position;
  const position = lo == null && hi == null ? t.position : lo == null ? hi - 1 : hi == null ? lo + 1 : (lo + hi) / 2;
  Object.assign(t, { status, position, completed_at: status === "done" ? t.completed_at || new Date().toISOString() : null }); S.d.tasks.sort((a, b) => a.position - b.position || a.number - b.number); draw();
  try { const { next } = await api("PATCH", "/tasks/" + id, { status, position }); if (next) toast(`Done. The next one is due ${due(next.due_date)}.`); } finally { await refresh(); }
}));

document.addEventListener("keydown", e => {
  if (e.key === "Escape" && $("#side.open")) toggleMenu(false);
  if (!S.d || e.ctrlKey || e.metaKey || e.altKey || busy()) return;
  if (e.key === "n" && can("member")) { e.preventDefault(); newTask("todo", S.view === "mine" && !F.everyone ? S.me.id : ""); }
  if (e.key === "/" && S.view === "tasks") { e.preventDefault(); $("[data-f=q]").focus(); }
});

/* ---- pick up other people's changes, but never while someone is typing ---- */
let day = today(); // a page left open overnight has to move to the new day
const poll = async () => {
  if (document.hidden || !S.d || busy() || held) return;
  try {
    const { rev } = await api("GET", "/rev"), dawn = day !== today();
    if (rev === live.rev && !dawn) return;
    const news = await Promise.all([checkMe(), loadProject(), work()]);
    live.rev = rev; // read before the data, so a change in between is picked up next time
    if ((dawn || news.some(Boolean)) && !busy() && !held) { day = today(); draw(); }
  } catch (e) { if (e.status === 401) location.reload(); if (e.status === 404) { await loadMe(); S.pid = null; route(); } }
};
setInterval(poll, 30000); document.addEventListener("visibilitychange", poll);

addEventListener("hashchange", safely(route));
addEventListener("online", () => (S.me && !S.d ? safely(route)() : poll()));
safely(async () => {
  if (/^#\/(invite|setup)\//.test(location.hash)) return showDoor();
  await loadMe(); live.rev = S.rev; await route();
})();
