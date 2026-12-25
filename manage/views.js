import { html, $, fill, today, addDays, daysBetween, weekday, dShort, dLong, dMonth, stamp, dayOf, due, lkr, hours, plural } from "./lib.js";
import { showLogin } from "./login.js";
import { S, can, isClient, STATUS, PRIORITY, REPEAT, HEALTH, ROLES, LEVEL, RISK_STATUS, DOC_KIND, COST_STATUS, PAY_STATUS, word, nameOf, people, stage, steps, blockers, isBlocked, isLate, comments, riskScore } from "./store.js";

export const F = { q: "", who: "", stage: "", priority: "", only: "", mode: localStorage.getItem("office-tasks") || (innerWidth < 860 ? "list" : "board"), zoom: localStorage.getItem("office-zoom") || "week", month: null, clientReport: false, everyone: false };

const signal = s => html`<i class="sig ${s}" aria-hidden="true"></i>`;
const initials = n => n.split(/\s+/).map(w => [...w][0]).slice(0, 2).join("").toUpperCase();
export const face = id => id ? html`<span class="face" title="${nameOf(id)}">${initials(nameOf(id))}</span>` : "";
const dueTag = t => t.due_date && html`<span class="due ${isLate(t) ? "late" : ""}">${t.status === "done" ? dShort(t.due_date) : due(t.due_date)}</span>`;
const head = (title, note, ...actions) => html`<div class="head"><div><h1>${title}</h1>${note && html`<p class="soft">${note}</p>`}</div><div class="actions">${actions}</div></div>`;
const add = (what, label) => html`<button class="btn main" data-new="${what}">${label}</button>`;
const empty = (text, action) => html`<div class="empty"><p>${text}</p>${action}</div>`;
const tick = t => can("member") && t.status !== "done" ? html`<button class="tick" data-done="${t.id}" aria-label="Mark done: ${t.title}" title="Mark done">${signal(t.status)}</button>` : html`<span class="tick">${signal(t.status)}</span>`;
/** Changes a status without opening the task: a plain list, so it works the same by touch, mouse and keyboard. */
const mover = (t, first) => can("member") && html`<select class="mover" data-move="${t.id}" aria-label="${first ? "Move" : "Status of"}: ${t.title}">${first && html`<option value="">${first}</option>`}${STATUS.filter(([k]) => !first || k !== t.status).map(([k, l]) => html`<option value="${k}" ${!first && k === t.status ? html`selected` : ""}>${l}</option>`)}</select>`;
const taskRow = t => html`<li class="ticked">${tick(t)}<button class="row" data-task="${t.number}"><span class="grow">${t.title}</span>${isBlocked(t) && html`<span class="tag wait">Waiting</span>`}${dueTag(t)}${face(t.assignee_id)}</button></li>`;
const rows = (list, none) => list.length ? html`<ul class="rows">${list}</ul>` : html`<p class="soft none">${none}</p>`;
const byDue = (a, b) => (a.due_date || "9") < (b.due_date || "9") ? -1 : (a.due_date || "9") > (b.due_date || "9") ? 1 : a.number - b.number;
const stageTasks = m => S.d.tasks.filter(t => t.milestone_id === m.id);

/* ================= my work: one person, or everyone, in every project ================= */
const WHAT = { given: ["gave you", ""], date: ["changed the due date of", ""], comment: ["commented on", ""], photo: ["added a photo to", ""], done: ["finished", ""], review: ["finished", " and asks you to check it"], asked: ["asked you to follow up", ""], decided: ["answered", ""] };
const news = () => S.feed.length > 0 && html`<section class="news"><div class="newshead"><h2>New for you <span class="soft">${Math.max(S.news, S.feed.length)}</span></h2><button class="btn small" data-act="seen">Mark all as read</button></div>
  ${rows(S.feed.map(n => html`<li><button class="row" ${n.parent_type === "tasks" ? html`data-task="${n.number}"` : html`data-decision="${n.parent_id}"`} data-pid="${n.project_id}"><span class="grow"><b>${nameOf(n.by_id)}</b> ${WHAT[n.what][0]} <b>${n.title}</b>${WHAT[n.what][1]}</span><span class="due">${stamp(n.created_at)}</span></button></li>`))}</section>`;
const whose = () => can("manager") && html`<div class="seg" role="group" aria-label="Whose work">${[["", "Mine"], ["all", "Everyone"]].map(([k, l]) => html`<button data-whose="${k}" aria-pressed="${F.everyone === !!k ? "true" : "false"}">${l}</button>`)}</div>`;
const workRow = many => x => html`<li class="ticked">${tick(x)}<button class="row" data-task="${x.number}" data-pid="${x.project_id}"><span class="grow">${x.title}${(many || x.repeat) && html`<small>${[many && x.project, x.repeat && word(REPEAT, x.repeat)].filter(Boolean).join(", ")}</small>`}</span>${(x.priority === "urgent" || x.priority === "high") && html`<span class="tag ${x.priority}">${word(PRIORITY, x.priority)}</span>`}${x.waiting ? html`<span class="tag wait">Waiting</span>` : ""}${dueTag(x)}</button></li>`;

function everyone() {
  const t = today(), week = addDays(t, 7), row = workRow(new Set(S.team.map(x => x.project_id)).size > 1);
  const staff = S.users.filter(u => u.active && u.role !== "client"), known = new Set(staff.map(u => u.id));
  const groups = [...staff.map(u => [u, S.team.filter(x => x.assignee_id === u.id)]), [null, S.team.filter(x => !known.has(x.assignee_id))]].filter(g => g[1].length)
    .map(([u, l]) => { const soon = l.filter(x => x.due_date && x.due_date <= week); return { u, soon, late: l.filter(isLate).length, now: l.filter(x => x.due_date === t).length, rest: l.filter(x => !soon.includes(x)) }; });
  const free = staff.filter(u => !groups.some(g => g.u?.id === u.id));
  return html`${head("Everyone's work", "What is late or due in the next 7 days, person by person, in every project.", whose(), add("task", "Add a task"))}
  <div class="mine">${groups.map(g => html`<section><h2>${g.u ? face(g.u.id) : ""} ${g.u ? g.u.name : "Nobody yet"} <span class="soft">${[g.late && html`<span class="late">${g.late} late</span>`, g.now && `${g.now} today`].filter(Boolean).map((x, i) => html`${i ? ", " : ""}${x}`)}</span></h2>
    ${g.soon.length > 0 && rows(g.soon.map(row))}${g.rest.length > 0 && html`<details class="more"><summary>${plural(g.rest.length, g.soon.length ? "more task" : "task")} later or without a date</summary>${rows(g.rest.map(row))}</details>`}</section>`)}
  ${free.length > 0 && html`<section><h2>Nothing to do</h2><p class="soft none">${free.map(u => u.name).join(", ")}</p></section>`}</div>`;
}

function mine() {
  if (F.everyone && can("manager")) return everyone();
  const t = today(), week = addDays(t, 7), open = S.mine.filter(x => x.status !== "done"), row = workRow(new Set(S.mine.map(x => x.project_id)).size > 1);
  const groups = [["Late", x => x.due_date && x.due_date < t], ["Today", x => x.due_date === t], ["Next 7 days", x => x.due_date > t && x.due_date <= week], ["Later", x => x.due_date > week], ["No date", x => !x.due_date]].map(([h, f]) => [h, open.filter(f)]).filter(g => g[1].length);
  const done = S.mine.filter(x => x.status === "done" && dayOf(x.completed_at) === t);
  return html`${head("My work", "Everything given to you, in every project. Tap the circle when a job is finished.", whose(), add("task", "Add a task"))}
  <div class="mine">${news()}${groups.length ? groups.map(([h, l]) => html`<section><h2 class="${h === "Late" ? "late" : ""}">${h} <span class="soft">${l.length}</span></h2>${rows(l.map(row))}</section>`) : empty(done.length ? "All finished. Nothing else is waiting for you." : "Nothing is assigned to you right now.")}
  ${done.length > 0 && html`<section><h2>Finished today <span class="soft">${done.length}</span></h2>${rows(done.map(row))}</section>`}</div>`;
}

/* ================= overview ================= */
// The stages drawn as stops on a railway line. The last stop is launch, as Badulla is the last stop on the hill railway.
function line() {
  const ms = S.d.milestones, t = today();
  if (!ms.length && S.own && !can("manager")) return "";
  if (!ms.length) return empty(S.own ? "No stages yet. They help with work that happens in steps, such as a renovation." : "No stages yet. Stages are the stops between today and launch.", can("manager") && add("milestone", "Add a stage"));
  const now = ms.findIndex(m => !m.done);
  return html`<ol class="line" aria-label="Stages">${ms.map((m, i) => {
    const list = stageTasks(m), done = list.filter(x => x.status === "done").length, late = !m.done && m.due_date && m.due_date < t;
    const part = m.done ? 1 : i === now && list.length ? done / list.length : 0;
    return html`<li class="${m.done ? "past" : i === now ? "here" : ""} ${i === ms.length - 1 ? "end" : ""}" style="--part:${part}">
      <span class="stop" aria-hidden="true"></span>
      <button class="stopname" ${can("manager") ? html`data-edit="milestones:${m.id}"` : html`disabled`}><b>${m.name}</b>
      <span class="${late ? "late" : "soft"}">${m.done ? "Finished" : m.due_date ? (late ? `Was due ${dShort(m.due_date)}` : `By ${dShort(m.due_date)}`) : "No date"}</span>
      ${list.length > 0 && html`<span class="soft">${done} of ${list.length} done</span>`}</button></li>`;
  })}</ol>`;
}

function overview() {
  const p = S.d.project, t = today(), tasks = S.d.tasks, open = tasks.filter(x => x.status !== "done");
  const left = p.due_date && p.status !== "complete" ? daysBetween(t, p.due_date) : null, days = Math.abs(left) === 1 ? "day" : "days";
  const waiting = S.d.decisions.filter(d => !d.decided_at && (isClient() || S.own || d.client_visible));
  const lates = open.filter(isLate).sort(byDue);
  const soon = open.filter(x => !isLate(x) && x.due_date && x.due_date <= addDays(t, 7)).sort(byDue);
  const lateDecisions = isClient() ? [] : S.d.decisions.filter(d => !d.decided_at && d.due_date && d.due_date < t);
  const mine = open.filter(x => x.assignee_id === S.me.id).sort(byDue);
  const happened = (S.d.risks || []).filter(r => r.status === "happened");
  const trouble = [...lateDecisions.map(d => html`<li><button class="row" data-decision="${d.id}"><i class="sig ask"></i><span class="grow">${d.name}</span><span class="due late">${due(d.due_date)}</span></button></li>`),
    ...happened.map(r => html`<li><button class="row" data-edit="risks:${r.id}"><i class="sig alert"></i><span class="grow">${r.name}</span><span class="tag bad">Happened</span></button></li>`), ...lates.map(taskRow)];
  const stuck = html`<section><h2>Late or stuck</h2>${rows(trouble, "Nothing is late.")}</section>`;
  const yours = html`<section><h2>Yours</h2>${rows(mine.slice(0, 8).map(taskRow), "No open tasks are assigned to you.")}</section>`;
  return html`
  <section class="top"><div><h1 class="title">${p.name}</h1>
    <p class="health ${p.health}"><b>${word(HEALTH, p.health)}</b>${p.health_note && html` <span>${p.health_note}</span>`}</p></div>
    <div class="actions">${left != null && html`<p class="days">${left === 0 ? html`<b>${S.own ? "Ends today" : "Launch day"}</b>` : html`<b>${Math.abs(left)}</b> ${days} ${left < 0 ? (S.own ? "past the end date" : "past launch date") : S.own ? "left" : "to launch"}`}<br><span class="soft">${dLong(p.due_date)}</span></p>`}
    ${can("manager") && html`<button class="btn" data-project="edit">Update project</button>`}</div></section>
  ${line()}
  <div class="cols"><div>
    ${!isClient() && (S.own ? [yours, stuck] : [stuck, yours])}
    <section><h2>Due in the next 7 days</h2>${rows(soon.slice(0, 10).map(taskRow), "Nothing is due this week.")}</section></div>
  <div><section><h2>${isClient() ? "Waiting for your answer" : S.own ? "Open decisions" : "Waiting for the client's answer"}</h2>
      ${rows(waiting.map(d => html`<li><button class="row" data-decision="${d.id}"><i class="sig ask"></i><span class="grow">${d.name}</span>${d.due_date && html`<span class="due ${d.due_date < t ? "late" : ""}">${due(d.due_date)}</span>`}</button></li>`), "No open questions.")}</section>
    ${isClient() && html`<section><h2>Tasks shared with you</h2>${rows(open.sort(byDue).map(taskRow), "Nothing right now.")}</section>`}
    ${S.d.activity && html`<section><h2>Latest</h2>${S.d.activity.length ? html`<ul class="log">${S.d.activity.slice(0, 10).map(a => html`<li><b>${a.user_id === S.me.id ? "You" : nameOf(a.user_id)}</b> ${a.summary}<time>${stamp(a.created_at)}</time></li>`)}</ul>` : html`<p class="soft none">Nothing yet.</p>`}</section>`}
  </div></div>`;
}

/* ================= tasks ================= */
export function pick() {
  const q = F.q.trim().toLowerCase();
  return S.d.tasks.filter(t => (!q || t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q) || "#" + t.number === q || String(t.number) === q)
    && (!F.who || (F.who === "none" ? !t.assignee_id : t.assignee_id === F.who)) && (!F.stage || (F.stage === "none" ? !t.milestone_id : t.milestone_id === F.stage)) && (!F.priority || t.priority === F.priority)
    && (!F.only || (F.only === "late" ? isLate(t) : F.only === "waiting" ? isBlocked(t) : t.client_visible && t.status !== "done")));
}
const card = t => {
  const cl = steps(t.id), n = comments("tasks", t.id);
  return html`<div class="card" data-id="${t.id}" ${can("member") ? html`draggable="true"` : ""}>
    <a class="ct" href="#/${S.pid}/${S.view}/${t.number}" data-task="${t.number}" draggable="false">${t.title}</a>
    <span class="cm">${(t.priority === "urgent" || t.priority === "high") && html`<span class="tag ${t.priority}">${word(PRIORITY, t.priority)}</span>`}${isBlocked(t) && html`<span class="tag wait">Waiting</span>`}
    ${dueTag(t)}${t.repeat && html`<span>${word(REPEAT, t.repeat)}</span>`}${cl.length > 0 && html`<span>${cl.filter(c => c.done).length}/${cl.length}</span>`}${n > 0 && html`<span>${plural(n, "comment")}</span>`}${t.photos > 0 && html`<span>${plural(t.photos, "photo")}</span>`}<span class="hand">${face(t.assignee_id)}${mover(t, "Move")}</span></span></div>`;
};
export function taskResults() {
  const list = pick();
  if (!S.d.tasks.length) return empty(isClient() ? "No tasks have been shared with you yet." : "No tasks yet.", can("member") && add("task", "Add a task"));
  if (!list.length) return empty("No tasks match these filters.", html`<button class="btn" data-act="clear-filters">Clear filters</button>`);
  if (F.mode === "board") return html`<div class="board">${STATUS.map(([k, label]) => {
    let col = list.filter(t => t.status === k);
    const all = col.length;
    if (k === "done") col = col.sort((a, b) => (a.completed_at < b.completed_at ? 1 : -1)).slice(0, 20); // newest first; the list shows them all
    return html`<section class="col" data-status="${k}"><h2>${signal(k)}${label} <span class="soft">${all}</span></h2><div class="stack">${col.map(card)}</div>${all > col.length && html`<p class="soft more">${all - col.length} older ones are in the list.</p>`}
      ${can("member") && k !== "done" && html`<button class="addcard" data-new="task" data-status="${k}">Add a task</button>`}</section>`;
  })}</div>`;
  const groups = [...S.d.milestones.map(m => [m.name, list.filter(t => t.milestone_id === m.id)]), ["No stage", list.filter(t => !t.milestone_id)]].filter(g => g[1].length);
  // a table this wide would hide the due date on a phone
  if (innerWidth <= 860) return html`${groups.map(([name, ts]) => html`<section class="grouped"><h2>${name} <span class="soft">${ts.length}</span></h2>${rows([...ts].sort((a, b) => (a.status === "done") - (b.status === "done") || byDue(a, b)).map(taskRow))}</section>`)}`;
  return html`<div class="scroll"><table class="table tasks"><thead><tr><th>Task</th><th>Status</th><th>Priority</th><th>Person</th><th>Due</th></tr></thead>
    ${groups.map(([name, ts]) => html`<tbody><tr class="group"><th colspan="5" scope="rowgroup">${name} <span class="soft">${ts.length}</span></th></tr>${ts.map(t => html`<tr>
    <td><button class="link" data-task="${t.number}"><span class="num">${t.number}</span>${t.title}</button>${isBlocked(t) && html` <span class="tag wait">Waiting</span>`}</td>
    <td class="nowrap">${signal(t.status)} ${mover(t) || word(STATUS, t.status)}</td><td>${word(PRIORITY, t.priority)}</td><td>${t.assignee_id ? nameOf(t.assignee_id) : html`<span class="soft">Nobody</span>`}</td><td class="nowrap">${dueTag(t)}</td></tr>`)}</tbody>`)}</table></div>`;
}
const opt = (list, cur) => list.map(([k, l]) => html`<option value="${k}" ${k === cur ? html`selected` : ""}>${l}</option>`);
function tasks() {
  return html`${head("Tasks", "", html`<div class="seg" role="group" aria-label="View">${[["board", "Board"], ["list", "List"]].map(([k, l]) => html`<button data-mode="${k}" aria-pressed="${F.mode === k ? "true" : "false"}">${l}</button>`)}</div>`,
    can("member") && html`<button class="btn" data-act="csv">Download CSV</button>`, can("member") && add("task", "Add a task"))}
  <div class="filters"><input type="search" data-f="q" value="${F.q}" placeholder="Title or number" aria-label="Search tasks">
    ${!isClient() && html`<select data-f="who" aria-label="Person">${opt([["", "Everyone"], [S.me.id, "Me"], ...people().filter(u => u.id !== S.me.id).map(u => [u.id, u.name]), ["none", "Nobody yet"]], F.who)}</select>`}
    <select data-f="stage" aria-label="Stage">${opt([["", "All stages"], ...S.d.milestones.map(m => [m.id, m.name]), ["none", "No stage"]], F.stage)}</select>
    <select data-f="priority" aria-label="Priority">${opt([["", "Any priority"], ...PRIORITY], F.priority)}</select>
    ${!isClient() && html`<select data-f="only" aria-label="Show only">${opt([["", "All tasks"], ["late", "Late"], ["waiting", "Waiting on another task"], ...(S.own ? [] : [["client", "Needed from the client"]])], F.only)}</select>`}</div>
  <div id="results">${taskResults()}</div>`;
}

/* ================= timeline ================= */
function timeline() {
  const t = today(), all = S.d.tasks.filter(x => x.start_date || x.due_date), px = F.zoom === "day" ? 34 : F.zoom === "week" ? 16 : 6, H = 38;
  const seg = html`<div class="seg" role="group" aria-label="Zoom">${[["day", "Days"], ["week", "Weeks"], ["month", "Months"]].map(([k, l]) => html`<button data-zoom="${k}" aria-pressed="${F.zoom === k ? "true" : "false"}">${l}</button>`)}</div>`;
  const dates = [...all.flatMap(x => [x.start_date || x.due_date, x.due_date || x.start_date]), ...S.d.milestones.flatMap(m => [m.start_date, m.due_date])].filter(Boolean).sort();
  if (!dates.length) return html`${head("Timeline")}${empty("Nothing has a date yet. Give a task a start or due date and it will show here.", can("member") && add("task", "Add a task"))}`;
  let from = addDays(dates[0] < t ? dates[0] : t < addDays(dates[0], -21) ? dates[0] : t, -3);
  from = addDays(from, -((weekday(from) + 6) % 7));
  const end = dates[dates.length - 1] > t ? dates[dates.length - 1] : t < addDays(dates[dates.length - 1], 21) ? t : dates[dates.length - 1];
  const total = daysBetween(from, addDays(end, 10)), x = d => daysBetween(from, d) * px;
  const list = [];
  for (const m of [...S.d.milestones, null]) {
    const ts = all.filter(q => (m ? q.milestone_id === m.id : !stage(q.milestone_id))).sort((a, b) => (a.start_date || a.due_date) < (b.start_date || b.due_date) ? -1 : 1);
    if (m || ts.length) list.push({ m, name: m ? m.name : "No stage" }, ...ts.map(q => ({ t: q })));
  }
  const at = new Map(list.map((r, i) => [r.t?.id, i])), ticks = [];
  for (let i = 0; i < total; i++) {
    const d = addDays(from, i);
    if (px === 34 || (px === 16 && weekday(d) === 1) || (px === 6 && d.endsWith("-01"))) ticks.push(html`<span style="left:${i * px}px">${px === 34 ? html`${+d.slice(8)}${(i === 0 || d.endsWith("-01")) && html` ${dShort(d).split(" ")[1]}`}` : px === 6 ? dMonth(d) : dShort(d)}</span>`);
  }
  const arrows = (S.d.deps || []).map(d => {
    const a = S.d.tasks.find(q => q.id === d.blocked_by), b = S.d.tasks.find(q => q.id === d.task_id);
    if (!a || !b || !at.has(a.id) || !at.has(b.id)) return "";
    const x1 = x(a.due_date || a.start_date) + px, y1 = at.get(a.id) * H + H / 2, x2 = x(b.start_date || b.due_date), y2 = at.get(b.id) * H + H / 2, mid = x1 + 5;
    return html`<path class="${x1 > x2 + 1 ? "clash" : ""}" d="${x2 >= x1 + 8 ? `M${x1} ${y1}H${mid}V${y2}H${x2}` : `M${x1} ${y1}H${mid}V${y2 + (y2 > y1 ? -H / 2 : H / 2)}H${x2 - 6}V${y2}H${x2}`}"/>`;
  });
  const undated = S.d.tasks.filter(q => !q.start_date && !q.due_date && q.status !== "done");
  return html`${head("Timeline", isClient() ? "" : "Lines join a task to the ones waiting for it. A red line means the dates clash.", seg, can("manager") && html`<button class="btn" data-new="milestone">Add a stage</button>`)}
  <div class="gantt" style="--w:${total * px}px;--day:${px}px;--h:${H}px" tabindex="0" role="region" aria-label="Timeline, scrolls sideways">
    <div class="gh"><div class="gl"></div><div class="gt">${ticks}</div></div>
    <div class="gb"><div class="gw"></div>
    <svg width="${total * px}" height="${list.length * H}" aria-hidden="true">${arrows}</svg>
    ${t >= from && html`<div class="gnow" style="left:calc(var(--gl) + ${x(t) + px / 2}px)"><span>Today</span></div>`}
    ${list.map(r => {
      const o = r.t || r.m, a = o && (o.start_date || o.due_date), b = o && (o.due_date || o.start_date);
      const bar = a && html`style="left:${x(a)}px;width:${Math.max((daysBetween(a, b) + 1) * px - 2, 6)}px"`;
      const cl = r.t ? steps(r.t.id) : [], part = !r.t ? 0 : r.t.status === "done" ? 100 : cl.length ? Math.round(cl.filter(c => c.done).length / cl.length * 100) : 0;
      return r.t
        ? html`<div class="gr"><button class="gl" data-task="${r.t.number}">${signal(r.t.status)}<span>${r.t.title}</span></button><div class="gt"><button class="bar ${r.t.status} ${isLate(r.t) ? "late" : ""}" ${bar} data-task="${r.t.number}" tabindex="-1" title="${r.t.title}: ${dShort(a)} to ${dShort(b)}"><i style="width:${part}%"></i></button></div></div>`
        : html`<div class="gr stage"><button class="gl" ${r.m && can("manager") ? html`data-edit="milestones:${r.m.id}"` : html`disabled`}><b>${r.name}</b></button><div class="gt">${a && html`<span class="span ${r.m.done ? "done" : ""}" ${bar}></span>`}</div></div>`;
    })}</div></div>
  ${undated.length > 0 && html`<section class="after"><h2>Without dates</h2>${rows(undated.map(taskRow))}</section>`}`;
}

/* ================= calendar ================= */
function calendar() {
  const t = today(), month = F.month || (F.month = t.slice(0, 7)), first = month + "-01", start = addDays(first, -((weekday(first) + 6) % 7));
  const next = addDays(first, 32).slice(0, 7), last = addDays(next + "-01", -1), cells = Math.ceil((daysBetween(start, last) + 1) / 7) * 7;
  const on = d => [
    ...S.d.milestones.filter(m => m.due_date === d).map(m => html`<li><button class="ev stage" ${can("manager") ? html`data-edit="milestones:${m.id}"` : html`disabled`}>${m.name} ends</button></li>`),
    ...S.d.decisions.filter(q => q.due_date === d && !q.decided_at).map(q => html`<li><button class="ev" data-decision="${q.id}"><i class="sig ask"></i>${q.name}</button></li>`),
    ...(S.d.payments || []).filter(q => q.due_date === d && q.status !== "paid").map(q => html`<li><button class="ev" data-edit="payments:${q.id}"><i class="sig money"></i>${lkr(q.amount)} due</button></li>`),
    ...S.d.tasks.filter(q => q.due_date === d).map(q => html`<li><button class="ev ${q.status === "done" ? "done" : ""} ${isLate(q) ? "late" : ""}" data-task="${q.number}">${signal(q.status)}${q.title}</button></li>`)];
  const days = Array.from({ length: cells }, (_, i) => addDays(start, i)).map(d => [d, d.startsWith(month) ? on(d) : []]);
  return html`${head(dMonth(first), "What is due on each day.", html`<div class="seg"><button data-month="${addDays(first, -1).slice(0, 7)}" aria-label="Month before">‹</button><button data-month="${t.slice(0, 7)}">Today</button><button data-month="${next}" aria-label="Month after">›</button></div>`)}
  <div class="cal"><div class="cw" aria-hidden="true">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => html`<span>${d}</span>`)}</div>
  <ol class="cg">${days.map(([d, ev]) => html`<li class="${d.startsWith(month) ? "" : "out"} ${d === t ? "now" : ""} ${ev.length ? "" : "free"}"><time datetime="${d}"><span class="wk">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekday(d)]} </span>${+d.slice(8)}</time><ul>${ev}</ul></li>`)}</ol></div>
  ${days.every(d => !d[1].length) && html`<p class="soft none">Nothing is due this month.</p>`}`;
}

/* ================= decisions, risks, documents ================= */
function decisions() {
  const open = S.d.decisions.filter(d => !d.decided_at), made = S.d.decisions.filter(d => d.decided_at).sort((a, b) => b.decided_at < a.decided_at ? -1 : 1), t = today();
  return html`${head("Decisions", isClient() ? "Questions only you can answer." : "Every open question, who answers it, and what was agreed.", can("member") && add("decision", "Add a decision"))}
  ${!S.d.decisions.length && empty(isClient() ? "There are no questions for you." : "No decisions yet. Record a question here so the answer is not lost in a chat.")}
  ${open.length > 0 && html`<section><h2>Open</h2><ul class="cards">${open.map(d => html`<li><button data-decision="${d.id}"><b>${d.name}</b>${d.context && html`<span class="soft">${d.context}</span>`}<span class="cm">${!isClient() && html`<span>${d.owner_id ? nameOf(d.owner_id) : d.client_visible ? "The client" : "Nobody assigned"}</span>`}${d.due_date && html`<span class="due ${d.due_date < t ? "late" : ""}">Needed ${due(d.due_date)}</span>`}${comments("decisions", d.id) > 0 && html`<span>${plural(comments("decisions", d.id), "comment")}</span>`}</span></button></li>`)}</ul></section>`}
  ${made.length > 0 && html`<section><h2>Decided</h2><ul class="cards">${made.map(d => html`<li><button data-decision="${d.id}"><span class="soft">${d.name}</span><b>${d.outcome}</b><span class="cm"><span>${nameOf(d.decided_by)}, ${dShort(dayOf(d.decided_at))}</span></span></button></li>`)}</ul></section>`}`;
}
function risks() {
  const live = S.d.risks.filter(r => r.status !== "closed");
  const tone = s => (s >= 6 ? "high" : s >= 3 ? "mid" : "low");
  return html`${head("Risks", "What could go wrong, and what we will do about it.", add("risk", "Add a risk"))}
  ${S.d.risks.length ? html`<div class="riskwrap"><table class="matrix"><caption class="soft">Live risks. Rows show chance, columns show harm.</caption><tbody>${[3, 2, 1].map(l => html`<tr><th scope="row">${word(LEVEL, l)}</th>${[1, 2, 3].map(i => {
    const n = live.filter(r => r.likelihood === l && r.impact === i).length;
    return html`<td class="${tone(l * i)}">${n || ""}</td>`;
  })}</tr>`)}<tr><td></td>${[1, 2, 3].map(i => html`<th scope="col">${word(LEVEL, i)}</th>`)}</tr></tbody></table>
  <div class="scroll"><table class="table"><thead><tr><th>Risk</th><th>What we do</th><th>Chance</th><th>Harm</th><th>Person</th><th>State</th></tr></thead><tbody>${S.d.risks.map(r => html`<tr class="${r.status === "closed" ? "faded" : ""}">
    <td><button class="link" data-edit="risks:${r.id}">${r.name}</button></td><td>${r.response || html`<span class="soft">Not written yet</span>`}</td><td>${word(LEVEL, r.likelihood)}</td><td>${word(LEVEL, r.impact)}</td><td>${r.owner_id ? nameOf(r.owner_id) : html`<span class="soft">Nobody</span>`}</td><td>${r.status === "happened" ? html`<span class="tag bad">Happened</span>` : word(RISK_STATUS, r.status)}</td></tr>`)}</tbody></table></div></div>` : empty("No risks recorded.")}`;
}
function documents() {
  const list = S.d.documents;
  return html`${head("Documents", isClient() ? "" : S.own ? "Links to files kept in Google Drive and elsewhere." : "Links to files kept in Drive, GitHub and elsewhere.", can("member") && add("document", "Add a link"))}
  ${!list.length && empty(isClient() ? "No documents have been shared with you yet." : "No links yet.")}
  ${DOC_KIND.map(([k, label]) => { const g = list.filter(d => d.category === k); return g.length > 0 && html`<section><h2>${label}</h2><ul class="docs">${g.map(d => html`<li><div class="grow"><a href="${/^https?:/i.test(d.url) ? d.url : "#"}" target="_blank" rel="noopener noreferrer">${d.name}</a>${d.note && html`<p class="soft">${d.note}</p>`}</div>${!isClient() && d.client_visible ? html`<span class="tag shared">Client can see</span>` : ""}${can("member") && html`<button class="btn small" data-edit="documents:${d.id}">Edit</button>`}</li>`)}</ul></section>`; })}`;
}

/* ================= money ================= */
const sum = (list, key = "amount") => list.reduce((n, r) => n + r[key], 0);
function money() {
  const { budget_lines: lines, costs, payments } = S.d, paid = costs.filter(c => c.status === "paid"), planned = sum(lines, "planned"), spent = sum(costs);
  const price = sum(payments), received = sum(payments.filter(p => p.status === "paid"));
  const loose = costs.filter(c => !c.line_id);
  const bar = (id, name, plan, list) => {
    const s = sum(list), over = plan > 0 && s > plan, w = plan ? Math.min(100, s / plan * 100) : 0;
    return html`<tr><td>${id ? html`<button class="link" data-edit="budget_lines:${id}">${name}</button>` : name}</td><td class="n">${plan ? lkr(plan) : "–"}</td><td class="n">${lkr(s)}</td>
      <td class="n ${over ? "late" : ""}">${plan ? (over ? `${lkr(s - plan)} over` : lkr(plan - s)) : "–"}</td><td class="meter-cell">${plan > 0 && html`<span class="meter ${over ? "over" : ""}"><i style="width:${w}%"></i></span>`}</td></tr>`;
  };
  return html`${head("Money", "Only owners and managers see this page.", html`<button class="btn" data-new="budget">Add a budget line</button>`, html`<button class="btn" data-new="payment">${S.own ? "Add money coming in" : "Add a client payment"}</button>`, add("cost", "Add a cost"))}
  <dl class="sums"><div><dt>${S.own ? "Money coming in" : "Client pays"}</dt><dd>${lkr(price)}</dd><dd class="soft">${lkr(received)} received</dd></div><div><dt>Costs so far</dt><dd>${lkr(spent)}</dd><dd class="soft">${lkr(sum(paid))} paid out</dd></div>
    <div><dt>Budget left</dt><dd class="${planned && spent > planned ? "late" : ""}">${planned ? lkr(planned - spent) : "No budget set"}</dd>${planned > 0 && html`<dd class="soft">of ${lkr(planned)}</dd>`}</div><div><dt>Profit if costs stop here</dt><dd class="${price - spent < 0 ? "late" : ""}">${lkr(price - spent)}</dd></div></dl>
  <section><h2>${S.own ? "Money coming in" : "Client payments"}</h2>${payments.length ? html`<div class="scroll"><table class="table"><thead><tr><th>Payment</th><th class="n">Amount</th><th>Due</th><th>State</th></tr></thead><tbody>${payments.map(p => html`<tr><td><button class="link" data-edit="payments:${p.id}">${p.name}</button></td><td class="n">${lkr(p.amount)}</td><td class="nowrap">${p.due_date ? html`<span class="${p.status !== "paid" && p.due_date < today() ? "late" : ""}">${dShort(p.due_date)}</span>` : html`<span class="soft">Not set</span>`}</td><td>${word(PAY_STATUS, p.status)}</td></tr>`)}</tbody></table></div>` : html`<p class="soft none">No payments planned.</p>`}</section>
  <section><h2>Budget</h2>${lines.length || loose.length ? html`<div class="scroll"><table class="table"><thead><tr><th>Line</th><th class="n">Planned</th><th class="n">Costs</th><th class="n">Left</th><th>Used</th></tr></thead><tbody>${lines.map(l => bar(l.id, l.name, l.planned, costs.filter(c => c.line_id === l.id)))}${loose.length > 0 && lines.length > 0 && bar(null, "Not in a line", 0, loose)}</tbody></table></div>` : html`<p class="soft none">No budget yet. Add a line for each thing you plan to spend on, such as ${S.own ? "repairs or supplies" : "photography or the domain"}.</p>`}</section>
  <section><h2>Costs</h2>${costs.length ? html`<div class="scroll"><table class="table"><thead><tr><th>Cost</th><th>Paid to</th><th>Budget line</th><th>Date</th><th>State</th><th class="n">Amount</th></tr></thead><tbody>${costs.map(c => html`<tr><td><button class="link" data-edit="costs:${c.id}">${c.name}</button></td><td>${c.vendor}</td><td>${lines.find(l => l.id === c.line_id)?.name}</td><td class="nowrap">${dShort(c.date)}</td><td>${word(COST_STATUS, c.status)}</td><td class="n">${lkr(c.amount)}</td></tr>`)}</tbody></table></div>` : html`<p class="soft none">No costs recorded.</p>`}</section>`;
}

/* ================= report ================= */
export function reportData(forClient) {
  const t = today(), p = S.d.project, vis = x => !forClient || x.client_visible, tasks = S.d.tasks.filter(vis);
  return {
    title: forClient ? p.client_title || "Your project" : p.name, t, p,
    done: tasks.filter(x => x.status === "done" && x.completed_at && dayOf(x.completed_at) > addDays(t, -7)),
    next: tasks.filter(x => x.status !== "done" && x.due_date && x.due_date >= t && x.due_date <= addDays(t, 7)).sort(byDue),
    late: tasks.filter(isLate).sort(byDue),
    ask: S.d.decisions.filter(d => vis(d) && !d.decided_at), decided: S.d.decisions.filter(d => vis(d) && d.decided_at && dayOf(d.decided_at) > addDays(t, -7)),
    risks: forClient ? [] : S.d.risks.filter(r => r.status !== "closed" && riskScore(r) >= 6),
    stages: S.d.milestones.map(m => { const l = stageTasks(m); return { ...m, n: l.length, k: l.filter(x => x.status === "done").length }; }),
  };
}
export function reportText(forClient) {
  const r = reportData(forClient), part = (h, l) => (l.length ? `\n*${h}*\n${l.map(x => "- " + x).join("\n")}\n` : ""), who = x => (x.assignee_id && !forClient ? ` (${nameOf(x.assignee_id)})` : "");
  return `*${r.title}*\n${dLong(r.t)}\n${word(HEALTH, r.p.health)}${!forClient && r.p.health_note ? ". " + r.p.health_note : ""}${r.p.due_date ? `\n${S.own ? "Ends" : "Launch"}: ${dLong(r.p.due_date)}` : ""}\n`
    + part("Finished this week", r.done.map(x => x.title)) + part("Late", r.late.map(x => `${x.title}, due ${dShort(x.due_date)}${who(x)}`)) + part("Next 7 days", r.next.map(x => `${x.title}, ${dShort(x.due_date)}${who(x)}`))
    + part(forClient ? "We need your answer" : "Open decisions", r.ask.map(d => d.name)) + part("Decided this week", r.decided.map(d => `${d.name} ${d.outcome}`)) + part("Main risks", r.risks.map(x => x.name));
}
function report() {
  const c = F.clientReport, r = reportData(c), who = x => !c && x.assignee_id && html` <span class="soft">${nameOf(x.assignee_id)}</span>`;
  const block = (h, l, none) => (l.length || none) && html`<section><h2>${h}</h2>${l.length ? html`<ul class="plain">${l}</ul>` : html`<p class="soft none">${none}</p>`}</section>`;
  const perPerson = new Map(); for (const e of S.d.time_entries) perPerson.set(e.user_id, (perPerson.get(e.user_id) || 0) + e.minutes);
  const perTask = new Map(); for (const e of S.d.time_entries) perTask.set(e.task_id, (perTask.get(e.task_id) || 0) + e.minutes);
  return html`${head("Report", c ? "Shows only what is shared with the client, under the client's project name." : "This week at a glance, for the team.", !S.own && html`<div class="seg" role="group" aria-label="Version"><button data-report="team" aria-pressed="${c ? "false" : "true"}">Team</button><button data-report="client" aria-pressed="${c ? "true" : "false"}">Client</button></div>`,
    html`<button class="btn" data-act="copy-report">Copy as text</button>`, html`<button class="btn main" data-act="print">Print or save PDF</button>`)}
  <article class="sheet"><header><h1 class="title">${r.title}</h1><p>${dLong(r.t)}</p></header>
    <p class="health ${r.p.health}"><b>${word(HEALTH, r.p.health)}</b>${!c && r.p.health_note && html` <span>${r.p.health_note}</span>`}</p>
    <section><h2>Stages</h2><table class="table"><tbody>${r.stages.map(m => html`<tr><td>${m.name}</td><td class="nowrap">${m.done ? "Finished" : m.due_date ? `By ${dShort(m.due_date)}` : ""}</td>${!c && html`<td class="n">${m.k} of ${m.n} done</td>`}</tr>`)}</tbody></table></section>
    ${block("Finished this week", r.done.map(x => html`<li>${x.title}</li>`), "Nothing was finished in the last 7 days.")}
    ${block("Late", r.late.map(x => html`<li>${x.title}, <span class="late">due ${dShort(x.due_date)}</span>${who(x)}</li>`))}
    ${block("Next 7 days", r.next.map(x => html`<li>${x.title}, ${dShort(x.due_date)}${who(x)}</li>`), "Nothing is due.")}
    ${block(c ? "We need your answer" : "Open decisions", r.ask.map(d => html`<li>${d.name}${d.due_date && html` <span class="soft">Needed by ${dShort(d.due_date)}</span>`}</li>`))}
    ${block("Decided this week", r.decided.map(d => html`<li>${d.name} <b>${d.outcome}</b></li>`))}
    ${block("Main risks", r.risks.map(x => html`<li>${x.name}${x.response && html` <span class="soft">${x.response}</span>`}</li>`))}
    ${!c && perPerson.size > 0 && html`<section><h2>Hours so far</h2><table class="table"><tbody>${[...perPerson].map(([id, m]) => html`<tr><td>${nameOf(id)}</td><td class="n">${hours(m)}</td></tr>`)}</tbody></table>
      <h3>By task</h3><table class="table"><tbody>${[...perTask].sort((a, b) => b[1] - a[1]).map(([id, m]) => { const q = S.d.tasks.find(z => z.id === id); return html`<tr><td>${q?.title || "Older repeated jobs"}</td><td class="n">${hours(m)}${q?.estimate_minutes ? html` <span class="soft">of ${hours(q.estimate_minutes)}</span>` : ""}</td></tr>`; })}</tbody></table></section>`}
  </article>`;
}

/* ================= people ================= */
const ROLE_NOTE = { owner: "Everything, including accounts.", manager: "Everything except accounts.", member: "Tasks, decisions, risks, documents and time. No money.", client: "Only shared items on their own projects. Can comment and answer decisions." };
function team() {
  const list = S.users.filter(u => u.active), gone = S.users.filter(u => !u.active), boss = can("owner");
  const row = u => html`<tr class="${u.active ? "" : "faded"}"><td>${boss ? html`<button class="link" data-user="${u.id}">${u.name}</button>` : u.name}${u.id === S.me.id && html` <span class="soft">you</span>`}${u.title && html`<br><span class="soft">${u.title}</span>`}</td><td>${showLogin(u.email)}</td><td>${word(ROLES, u.role)}</td>
    <td class="n">${S.d ? S.d.tasks.filter(t => t.assignee_id === u.id && t.status !== "done").length : ""}</td><td>${!u.active ? "Removed" : u.joined ? "Active" : html`<span class="tag wait">Has not joined</span>`}</td></tr>`;
  return html`${head("People", "", boss && add("person", "Add a person"))}
  <div class="scroll"><table class="table"><thead><tr><th>Name</th><th>Signs in with</th><th>Role</th><th class="n">Open tasks</th><th>Account</th></tr></thead><tbody>${list.map(row)}${boss && gone.map(row)}</tbody></table></div>
  <section class="after"><h2>What each role can do</h2><dl class="roles">${ROLES.map(([k, l]) => html`<div><dt>${l}</dt><dd>${ROLE_NOTE[k]}</dd></div>`)}</dl></section>`;
}

export const VIEWS = {
  mine: ["My work", mine, "member"],
  overview: ["Overview", overview, "client"], tasks: ["Tasks", tasks, "client"], timeline: ["Timeline", timeline, "client"], calendar: ["Calendar", calendar, "client"],
  decisions: ["Decisions", decisions, "client"], documents: ["Documents", documents, "client"], risks: ["Risks", risks, "member"], money: ["Money", money, "manager"], report: ["Report", report, "member"], people: ["People", team, "member"],
};
