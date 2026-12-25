// Estate Office: the API behind /manage. Every other address is a static file and never reaches this code.
import { ensureSchema } from "./schema.js";
import { seedLaunchPlan } from "./seed.js";
import { HttpError, fail, uid, now, str, date, whole, real, flag, oneOf, link, jpeg, bytes } from "./lib.js";
import * as auth from "./auth.js";
import { addNext, localToday } from "./repeat.js";

const API = "/manage/api";
const RANK = { client: 0, member: 1, manager: 2, owner: 3 };
const need = (user, role) => { if (RANK[user.role] < RANK[role]) fail(403, "Your account does not allow that."); };

const long = str(8000), money = whole(0, 1e13);
const STATUS_WORDS = { backlog: "Later", todo: "To do", doing: "In progress", review: "In review", done: "Done" };

/* What can be written, by whom. `refs` are checked to belong to the same project. */
const KINDS = {
  milestones: {
    noun: "stage", write: "manager", label: "name",
    fields: { name: str(140, true), description: long, start_date: date, due_date: date, done: flag, position: real },
  },
  tasks: {
    noun: "task", write: "member", label: "title",
    fields: {
      title: str(200, true), description: long, status: oneOf("backlog", "todo", "doing", "review", "done"), priority: oneOf("low", "normal", "high", "urgent"),
      assignee_id: null, milestone_id: null, start_date: date, due_date: date, estimate_minutes: whole(0, 600000, true), client_visible: flag, position: real, repeat: oneOf("", "daily", "weekdays", "weekly", "monthly"),
    },
    refs: { assignee_id: "users", milestone_id: "milestones" },
  },
  decisions: {
    noun: "decision", write: "member", label: "name",
    fields: { name: str(200, true), context: long, owner_id: null, due_date: date, client_visible: flag }, refs: { owner_id: "users" },
  },
  risks: {
    noun: "risk", write: "member", label: "name",
    fields: { name: str(200, true), response: long, owner_id: null, likelihood: whole(1, 3), impact: whole(1, 3), status: oneOf("open", "happened", "closed") },
    refs: { owner_id: "users" },
  },
  documents: {
    noun: "document", write: "member", label: "name",
    fields: { name: str(200, true), url: link, category: oneOf("brief", "design", "content", "contract", "build", "other"), note: str(500), client_visible: flag },
  },
  budget_lines: { noun: "budget line", write: "manager", label: "name", fields: { name: str(140, true), planned: money, position: real } },
  costs: {
    noun: "cost", write: "manager", label: "name",
    fields: { name: str(200, true), vendor: str(140), amount: money, date, status: oneOf("committed", "paid"), line_id: null }, refs: { line_id: "budget_lines" },
  },
  payments: { noun: "client payment", write: "manager", label: "name", fields: { name: str(200, true), amount: money, due_date: date, status: oneOf("planned", "invoiced", "paid") } },
};
const LABELS = {
  title: "Title", name: "Name", url: "Link", description: "Description", context: "Background", response: "Response", start_date: "Start date", due_date: "Due date", date: "Date",
  amount: "Amount", planned: "Planned amount", status: "Status", priority: "Priority", estimate_minutes: "Estimate", repeat: "Repeat", likelihood: "Likelihood", impact: "Impact", category: "Type", note: "Note", vendor: "Paid to",
};
const PROJECT_FIELDS = {
  name: str(120, true), client_title: str(120), summary: str(1000), status: oneOf("planning", "active", "on_hold", "complete"),
  health: oneOf("on_track", "at_risk", "off_track"), health_note: str(500), start_date: date, due_date: date, archived: flag,
};

const log = (db, projectId, user, summary) =>
  db.prepare(`INSERT INTO activity (project_id, user_id, summary, created_at) VALUES (?, ?, ?, ?)`).bind(projectId, user.id, summary, now());

/* "New for you": one line for everyone it matters to, except whoever did it. ?1 is the task or decision. */
const ON_IT = {
  tasks: `u.id IN (SELECT assignee_id FROM tasks WHERE id = ?1 UNION SELECT created_by FROM tasks WHERE id = ?1 UNION SELECT user_id FROM comments WHERE parent_type = 'tasks' AND parent_id = ?1)`,
  decisions: `u.id IN (SELECT owner_id FROM decisions WHERE id = ?1 UNION SELECT user_id FROM comments WHERE parent_type = 'decisions' AND parent_id = ?1)`,
};
const DOES_IT = `u.id = (SELECT assignee_id FROM tasks WHERE id = ?1)`, GAVE_IT = `u.id = (SELECT created_by FROM tasks WHERE id = ?1)`, FOLLOWS_IT = `u.id = (SELECT owner_id FROM decisions WHERE id = ?1)`;
const tell = (db, user, what, type, id, who) => db.prepare(`INSERT OR REPLACE INTO news (parent_id, user_id, what, parent_type, by_id, created_at)
  SELECT ?1, u.id, ?2, ?3, ?4, ?5 FROM users u WHERE u.active = 1 AND u.role <> 'client' AND u.id <> ?4 AND (${who})`).bind(id, what, type, user.id, now());
const MY_NEWS = `FROM news n LEFT JOIN tasks t ON n.parent_type = 'tasks' AND t.id = n.parent_id LEFT JOIN decisions d ON n.parent_type = 'decisions' AND d.id = n.parent_id
  JOIN projects p ON p.id = COALESCE(t.project_id, d.project_id) WHERE n.user_id = ? AND p.archived = 0`;
const countNews = (db, user) => db.prepare(`SELECT COUNT(*) AS n ${MY_NEWS}`).bind(user.id);

function clean(fields, body) {
  const out = {};
  for (const [k, check] of Object.entries(fields)) if (k in body) out[k] = check ? check(body[k], LABELS[k] || k) : body[k] ? String(body[k]) : null;
  return out;
}
function checkDates(row) {
  if (row.repeat && !row.due_date) fail(400, "A repeating job needs a due date, so it knows when to come back.");
  if (row.start_date && row.due_date && row.start_date > row.due_date) fail(400, "The start date is after the due date.");
}
async function checkRefs(db, kind, values, projectId) {
  for (const [field, table] of Object.entries(kind.refs || {})) {
    if (!values[field]) continue;
    const ok = table === "users"
      ? await db.prepare(`SELECT 1 FROM users u WHERE id = ?1 AND active = 1 AND (role <> 'client' OR EXISTS (SELECT 1 FROM project_clients WHERE user_id = ?1 AND project_id = ?2))`).bind(String(values[field]), projectId).first()
      : await db.prepare(`SELECT 1 FROM ${table} WHERE id = ? AND project_id = ?`).bind(String(values[field]), projectId).first();
    if (!ok) fail(400, "That choice is no longer available. Reload and try again.");
  }
}

async function openProject(db, user, id) {
  const p = user.role === "client"
    ? await db.prepare(`SELECT p.* FROM projects p JOIN project_clients c ON c.project_id = p.id WHERE p.id = ? AND c.user_id = ? AND p.archived = 0`).bind(id, user.id).first()
    : await db.prepare(`SELECT * FROM projects WHERE id = ?`).bind(id).first();
  return p || fail(404, "That project was not found.");
}
/** Finds one item and proves this person may see it. */
async function openItem(db, user, table, id) {
  const row = await db.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first() || fail(404, "That item was not found. It may have been deleted.");
  await openProject(db, user, row.project_id);
  if (user.role === "client" && !row.client_visible) fail(404, "That item was not found. It may have been deleted.");
  return row;
}

const forClient = p => ({ id: p.id, name: p.client_title || "Your project", summary: "", status: p.status, health: p.health, health_note: "", start_date: p.start_date, due_date: p.due_date });

async function bootstrap(db, user, own) {
  const client = user.role === "client";
  const [projects, users, links, office, news] = await db.batch([
    client
      ? db.prepare(`SELECT p.* FROM projects p JOIN project_clients c ON c.project_id = p.id WHERE c.user_id = ? AND p.archived = 0 ORDER BY p.created_at`).bind(user.id)
      : db.prepare(`SELECT * FROM projects ORDER BY archived, created_at`),
    db.prepare(`SELECT id, name, title, role, active, email, pass_hash IS NOT NULL AS joined FROM users ORDER BY name`),
    db.prepare(`SELECT project_id, user_id FROM project_clients`),
    db.prepare(`SELECT rev FROM office`),
    countNews(db, user),
  ]);
  const mine = new Set(projects.results.map(p => p.id));
  const near = new Set(links.results.filter(l => mine.has(l.project_id)).map(l => l.user_id));
  return {
    user, own, rev: office.results[0].rev, news: news.results[0].n,
    projects: client ? projects.results.map(forClient) : projects.results,
    // clients see names only, and only of the team and of people on their own projects
    users: client
      ? users.results.filter(u => u.role !== "client" || near.has(u.id)).map(u => ({ id: u.id, name: u.name, title: u.title, role: u.role === "client" ? "client" : "member", active: u.active }))
      : users.results,
    project_clients: client ? [] : links.results,
  };
}

async function projectData(db, user, id) {
  const project = await openProject(db, user, id), client = user.role === "client";
  const all = (sql, ...args) => db.prepare(sql).bind(id, ...args);
  const shared = client ? "AND client_visible = 1" : "";
  const q = {
    milestones: all(`SELECT * FROM milestones WHERE project_id = ? ORDER BY position, created_at`),
    // finished repeats drop out after 30 days, or a daily job would fill every page within a year
    tasks: all(`SELECT * FROM tasks WHERE project_id = ? ${shared} AND NOT (routine = 1 AND status = 'done' AND completed_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')) ORDER BY position, number`),
    checklist: all(`SELECT c.* FROM checklist c JOIN tasks t ON t.id = c.task_id WHERE t.project_id = ? ${shared} ORDER BY c.position`),
    decisions: all(`SELECT * FROM decisions WHERE project_id = ? ${shared} ORDER BY decided_at IS NOT NULL, due_date IS NULL, due_date, created_at`),
    documents: all(`SELECT * FROM documents WHERE project_id = ? ${shared} ORDER BY created_at DESC`),
    comment_counts: all(`SELECT parent_type, parent_id, COUNT(*) AS n FROM comments WHERE project_id = ? ${shared} GROUP BY parent_type, parent_id`),
  };
  if (!client) {
    // CROSS JOIN makes SQLite start from the few links, not from every task
    q.deps = all(`SELECT d.* FROM task_deps d CROSS JOIN tasks t ON t.id = d.task_id WHERE t.project_id = ?`);
    q.risks = all(`SELECT * FROM risks WHERE project_id = ? ORDER BY status = 'closed', likelihood * impact DESC, created_at`);
    q.time_entries = all(`SELECT * FROM time_entries WHERE project_id = ? ORDER BY date DESC, created_at DESC`);
    q.activity = all(`SELECT id, user_id, summary, created_at FROM activity WHERE project_id = ? ORDER BY id DESC LIMIT 60`);
  }
  if (RANK[user.role] >= RANK.manager) {
    q.budget_lines = all(`SELECT * FROM budget_lines WHERE project_id = ? ORDER BY position, created_at`);
    q.costs = all(`SELECT * FROM costs WHERE project_id = ? ORDER BY date IS NULL, date DESC, created_at DESC`);
    q.payments = all(`SELECT * FROM payments WHERE project_id = ? ORDER BY due_date IS NULL, due_date, created_at`);
  }
  const keys = Object.keys(q), rows = await db.batch(Object.values(q));
  const out = { project: client ? forClient(project) : project };
  keys.forEach((k, i) => { out[k] = rows[i].results; });
  if (client) for (const t of out.tasks) { delete t.estimate_minutes; delete t.created_by; delete t.photos; }
  return out;
}

/** One person's open tasks in every live project, and what they finished in the last day. */
async function myWork(db, user) {
  need(user, "member");
  const { results } = await db.prepare(`SELECT t.id, t.project_id, p.name AS project, t.number, t.title, t.status, t.priority, t.due_date, t.repeat, t.completed_at,
      EXISTS (SELECT 1 FROM task_deps d JOIN tasks b ON b.id = d.blocked_by WHERE d.task_id = t.id AND b.status <> 'done') AS waiting
    FROM tasks t JOIN projects p ON p.id = t.project_id
    WHERE t.assignee_id = ? AND p.archived = 0 AND (t.status <> 'done' OR t.completed_at > ?) ORDER BY t.due_date IS NULL, t.due_date, p.created_at, t.number`)
    .bind(user.id, new Date(Date.now() - 864e5).toISOString()).all();
  return results;
}

/** Everyone's open tasks in every live project, for whoever runs the day. */
async function teamWork(db, user) {
  need(user, "manager");
  const { results } = await db.prepare(`SELECT t.id, t.project_id, p.name AS project, t.number, t.title, t.status, t.priority, t.due_date, t.repeat, t.assignee_id,
      EXISTS (SELECT 1 FROM task_deps d JOIN tasks b ON b.id = d.blocked_by WHERE d.task_id = t.id AND b.status <> 'done') AS waiting
    FROM tasks t JOIN projects p ON p.id = t.project_id WHERE p.archived = 0 AND t.status <> 'done' ORDER BY t.due_date IS NULL, t.due_date, p.created_at, t.number`).all();
  return results;
}

async function createItem(db, user, projectId, table, body) {
  const kind = KINDS[table];
  need(user, kind.write);
  await openProject(db, user, projectId);
  // run every required check, not only the ones for fields that were sent
  const values = clean(kind.fields, { [kind.label]: "", ...(table === "documents" ? { url: "" } : {}), ...(table === "costs" || table === "payments" ? { amount: null } : {}), ...body });
  checkDates(values);
  await checkRefs(db, kind, values, projectId);
  const row = { id: uid(), project_id: projectId, ...values, created_at: now() };
  let number = null;
  if (table === "tasks") {
    ({ task_seq: number } = await db.prepare(`UPDATE projects SET task_seq = task_seq + 1 WHERE id = ? RETURNING task_seq`).bind(projectId).first());
    Object.assign(row, { number, created_by: user.id, updated_at: row.created_at, completed_at: values.status === "done" ? row.created_at : null, repeat_day: values.due_date ? +values.due_date.slice(8) : null });
  }
  if (("position" in kind.fields) && !("position" in values)) {
    row.position = (await db.prepare(`SELECT COALESCE(MAX(position), 0) + 1 AS p FROM ${table} WHERE project_id = ?`).bind(projectId).first()).p;
  }
  const keys = Object.keys(row);
  await db.batch([
    db.prepare(`INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).bind(...Object.values(row)),
    ...(table === "budget_lines" || table === "costs" || table === "payments" ? [] : [log(db, projectId, user, `added the ${kind.noun} “${row[kind.label]}”`)]),
    ...(table === "tasks" && row.assignee_id && row.status !== "done" ? [tell(db, user, "given", table, row.id, DOES_IT)] : []),
    ...(table === "decisions" && row.owner_id ? [tell(db, user, "asked", table, row.id, FOLLOWS_IT)] : []),
  ]);
  if (row.repeat && row.status === "done") await addNext(db, row);
  return { id: row.id, number };
}

async function updateItem(db, user, table, id, body) {
  const kind = KINDS[table];
  need(user, kind.write);
  const old = await openItem(db, user, table, id);
  const values = clean(kind.fields, body);
  checkDates({ ...old, ...values });
  const changed = Object.keys(values).filter(k => values[k] !== old[k]);
  if (!changed.length) return { ok: true };
  const set = Object.fromEntries(changed.map(k => [k, values[k]]));
  await checkRefs(db, kind, set, old.project_id); // only new choices: the person already there may have left since
  if (table === "tasks") {
    set.updated_at = now();
    if (set.due_date) set.repeat_day = +set.due_date.slice(8);
    if ("status" in set) set.completed_at = set.status === "done" ? set.updated_at : null;
  }
  const what = `“${values[kind.label] ?? old[kind.label]}”`;
  let summary = null;
  if (table === "tasks" && "status" in set) summary = `moved ${what} to ${STATUS_WORDS[set.status]}`;
  else if (table === "milestones" && "done" in set) summary = `${set.done ? "finished" : "reopened"} the stage ${what}`;
  else if (changed.some(k => k !== "position") && !["budget_lines", "costs", "payments"].includes(table)) summary = `updated the ${kind.noun} ${what}`;
  const news = [];
  if (table === "tasks") {
    if ("assignee_id" in set) news.push(db.prepare(`DELETE FROM news WHERE parent_id = ? AND user_id = ?`).bind(id, old.assignee_id), tell(db, user, "given", table, id, DOES_IT));
    else if ("due_date" in set && old.status !== "done") news.push(tell(db, user, "date", table, id, DOES_IT));
    if (set.status === "done") news.push(db.prepare(`DELETE FROM news WHERE parent_id = ? AND (user_id = ? OR what IN ('given', 'date', 'review'))`).bind(id, user.id));
    if ("status" in set && set.status !== old.status) news.push(db.prepare(`DELETE FROM news WHERE parent_id = ? AND what IN ('done', 'review')`).bind(id));
    if ((set.status === "done" && !old.repeat && !old.routine) || set.status === "review") news.push(tell(db, user, set.status, table, id, GAVE_IT));
  }
  if (table === "decisions" && "owner_id" in set && !old.decided_at) news.push(tell(db, user, "asked", table, id, FOLLOWS_IT));
  const keys = Object.keys(set);
  await db.batch([
    db.prepare(`UPDATE ${table} SET ${keys.map(k => `${k} = ?`).join(", ")} WHERE id = ?`).bind(...Object.values(set), id),
    ...(summary ? [log(db, old.project_id, user, summary)] : []), ...news,
  ]);
  const next = table === "tasks" && set.status === "done" && { ...old, ...set };
  return { ok: true, next: next && next.repeat ? await addNext(db, next) : null };
}

async function deleteItem(db, user, table, id) {
  need(user, "manager");
  const kind = KINDS[table], old = await openItem(db, user, table, id);
  await db.batch([
    db.prepare(`DELETE FROM comments WHERE parent_type = ? AND parent_id = ?`).bind(table, id),
    db.prepare(`DELETE FROM news WHERE parent_id = ?`).bind(id),
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id),
    ...(["budget_lines", "costs", "payments"].includes(table) ? [] : [log(db, old.project_id, user, `deleted the ${kind.noun} “${old[kind.label]}”`)]),
  ]);
  return { ok: true };
}

async function setBlockers(db, user, taskId, body) {
  need(user, "member");
  const task = await openItem(db, user, "tasks", taskId);
  const wanted = [...new Set((Array.isArray(body.blocked_by) ? body.blocked_by : []).map(String))].slice(0, 50);
  const [tasks, deps] = await db.batch([
    db.prepare(`SELECT id FROM tasks WHERE project_id = ?`).bind(task.project_id),
    db.prepare(`SELECT d.task_id, d.blocked_by FROM task_deps d JOIN tasks t ON t.id = d.task_id WHERE t.project_id = ?`).bind(task.project_id),
  ]);
  const known = new Set(tasks.results.map(t => t.id));
  if (wanted.some(id => !known.has(id))) fail(400, "That task was not found in this project.");
  const waits = new Map();
  for (const d of deps.results) if (d.task_id !== taskId) waits.set(d.task_id, [...(waits.get(d.task_id) || []), d.blocked_by]);
  const seen = new Set(), stack = [...wanted];
  while (stack.length) {
    const id = stack.pop();
    if (id === taskId) fail(400, "Those two tasks would be waiting for each other.");
    if (!seen.has(id)) { seen.add(id); stack.push(...(waits.get(id) || [])); }
  }
  await db.batch([
    db.prepare(`DELETE FROM task_deps WHERE task_id = ?`).bind(taskId),
    ...wanted.map(id => db.prepare(`INSERT INTO task_deps (task_id, blocked_by) VALUES (?, ?)`).bind(taskId, id)),
  ]);
  return { ok: true };
}

async function answerDecision(db, user, id, body) {
  const d = await openItem(db, user, "decisions", id);
  if (body.reopen) {
    need(user, "member");
    await db.batch([
      db.prepare(`UPDATE decisions SET decided_at = NULL, decided_by = NULL WHERE id = ?`).bind(id),
      log(db, d.project_id, user, `reopened the decision “${d.name}”`),
    ]);
    return { ok: true };
  }
  const outcome = str(4000, true)(body.outcome, "The answer");
  // only an open decision can be answered, so an answer already given is never overwritten by accident
  const done = await db.prepare(`UPDATE decisions SET outcome = ?, decided_at = ?, decided_by = ? WHERE id = ? AND decided_at IS NULL`).bind(outcome, now(), user.id, id).run();
  if (!done.meta.changes) fail(409, "This was already decided. Reload to see the answer.");
  await db.batch([
    log(db, d.project_id, user, `decided “${d.name}”`),
    db.prepare(`DELETE FROM news WHERE parent_id = ? AND (user_id = ? OR what = 'asked')`).bind(id, user.id),
    // when nobody follows it up, whoever runs the office should still hear the answer
    tell(db, user, "decided", "decisions", id, d.owner_id ? FOLLOWS_IT : `u.role IN ('owner', 'manager')`),
  ]);
  return { ok: true };
}

/* ---- photos on tasks: for the team only, as a task shared with a client may hold pictures that are not ---- */
const PHOTOS_EACH = 20;
async function addPhoto(db, env, user, id, body) {
  need(user, "member");
  const t = await openItem(db, user, "tasks", id), small = jpeg(60000)(body.small), large = jpeg(700000)(body.large), key = uid();
  const { results: [{ n }], meta } = await db.prepare(`SELECT COUNT(*) AS n FROM photos WHERE task_id = ?`).bind(id).all();
  if (n >= PHOTOS_EACH) fail(400, `A task can hold ${PHOTOS_EACH} photos. Delete one first.`);
  // a full database would refuse every change, not only photos, so stop well before that
  if (meta.size_after > (Number(env.PHOTO_SPACE_MB) || 400) * 1e6) fail(507, "There is no room for more photos. Ask the person who looks after the office.");
  await db.batch([
    db.prepare(`INSERT INTO photos (id, task_id, user_id, created_at, small, large) VALUES (?, ?, ?, ?, ?, ?)`).bind(key, id, user.id, now(), small, large),
    db.prepare(`UPDATE tasks SET photos = (SELECT COUNT(*) FROM photos WHERE task_id = ?1) WHERE id = ?1`).bind(id),
    // ten pictures in a row are one line in the history, not ten
    db.prepare(`INSERT INTO activity (project_id, user_id, summary, created_at) SELECT ?1, ?2, ?3, ?4
      WHERE NOT EXISTS (SELECT 1 FROM activity WHERE id > (SELECT MAX(id) FROM activity) - 10 AND project_id = ?1 AND user_id = ?2 AND summary = ?3 AND created_at > ?5)`)
      .bind(t.project_id, user.id, `added photos to “${t.title}”`, now(), new Date(Date.now() - 36e5).toISOString()),
    tell(db, user, "photo", "tasks", id, ON_IT.tasks),
  ]);
  return { id: key };
}
async function showPhoto(db, user, id, size) {
  need(user, "member");
  const row = await db.prepare(`SELECT ${size} AS data FROM photos WHERE id = ?`).bind(id).first() || fail(404, "That photo was deleted.");
  // a photo never changes, so each phone fetches it once
  return new Response(bytes(row.data), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" } });
}
async function deletePhoto(db, user, id) {
  need(user, "member");
  const p = await db.prepare(`SELECT task_id, user_id FROM photos WHERE id = ?`).bind(id).first() || fail(404, "That photo was already deleted.");
  if (p.user_id !== user.id && RANK[user.role] < RANK.manager) fail(403, "You can only delete your own photos.");
  await db.batch([
    db.prepare(`DELETE FROM photos WHERE id = ?`).bind(id),
    db.prepare(`UPDATE tasks SET photos = (SELECT COUNT(*) FROM photos WHERE task_id = ?1) WHERE id = ?1`).bind(p.task_id),
  ]);
  return { ok: true };
}

/* ---- addresses ----
   "quiet" marks a change that only matters to the person making it, so other open pages are not told to load again. */
const ROUTES = [
  ["GET", "/me", async ({ request, db, user, own }) => ({ body: await bootstrap(db, user, own), headers: await auth.renewSession(request, db) })],
  ["GET", "/rev", ({ db }) => db.prepare(`SELECT rev FROM office`).first()],
  ["GET", "/mine", ({ db, user }) => myWork(db, user)],
  ["GET", "/team", ({ db, user }) => teamWork(db, user)],
  ["GET", "/news", async ({ db, user }) => (need(user, "member"), (await db.prepare(`SELECT n.what, n.parent_type, n.parent_id, n.by_id, n.created_at, COALESCE(t.title, d.name) AS title, t.number, p.id AS project_id, p.name AS project
    ${MY_NEWS} ORDER BY n.created_at DESC LIMIT 30`).bind(user.id).all()).results)],
  ["POST", "/news/seen", async ({ db, user, body }) => {
    const one = body.parent_id ? String(body.parent_id) : null;
    const [, left] = await db.batch([db.prepare(`DELETE FROM news WHERE user_id = ?1 AND (?2 IS NULL OR parent_id = ?2)`).bind(user.id, one), countNews(db, user)]);
    return { news: left.results[0].n };
  }, "quiet"],
  ["POST", "/password", ({ db, user, body }) => auth.changePassword(db, user, body)],

  ["POST", "/users", ({ db, user, body, own }) => (need(user, "owner"), auth.addUser(db, user, body, own))],
  ["PATCH", "/users/:id", ({ db, user, id, body, own }) => (need(user, "owner"), auth.updateUser(db, user, id, body, own))],
  ["POST", "/users/:id/link", ({ db, user, id }) => (need(user, "owner"), auth.newLink(db, id))],

  ["POST", "/projects", async ({ db, user, body, own }) => {
    need(user, "manager");
    const v = clean(PROJECT_FIELDS, { name: "", ...body });
    checkDates(v);
    if (body.template === "launch" && !own) {
      if (!v.start_date) fail(400, "Choose the day week one starts.");
      return { id: await seedLaunchPlan(db, user.id, v.start_date, v.name, v.client_title || "") };
    }
    const row = { id: uid(), ...v, created_at: now() }, keys = Object.keys(row);
    await db.batch([
      db.prepare(`INSERT INTO projects (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).bind(...Object.values(row)),
      log(db, row.id, user, "created the project"),
    ]);
    return { id: row.id };
  }],
  ["PATCH", "/projects/:id", async ({ db, user, id, body }) => {
    need(user, "manager");
    const old = await openProject(db, user, id), v = clean(PROJECT_FIELDS, body);
    checkDates({ ...old, ...v });
    const keys = Object.keys(v).filter(k => v[k] !== old[k]);
    if (keys.length) await db.batch([
      db.prepare(`UPDATE projects SET ${keys.map(k => `${k} = ?`).join(", ")} WHERE id = ?`).bind(...keys.map(k => v[k]), id),
      log(db, id, user, "archived" in v && v.archived !== old.archived ? (v.archived ? "archived the project" : "brought the project back") : "updated the project details"),
    ]);
    return { ok: true };
  }],
  ["GET", "/projects/:id", ({ db, user, id }) => projectData(db, user, id)],
  ["POST", "/projects/:id/:kind", ({ db, user, id, kind, body }) => createItem(db, user, id, Object.hasOwn(KINDS, kind) ? kind : fail(404, "Not found."), body)],

  ["PUT", "/tasks/:id/blockers", ({ db, user, id, body }) => setBlockers(db, user, id, body)],
  ["POST", "/tasks/:id/checklist", async ({ db, user, id, body }) => {
    need(user, "member");
    await openItem(db, user, "tasks", id);
    await db.prepare(`INSERT INTO checklist (id, task_id, title, position) SELECT ?1, ?2, ?3, COALESCE(MAX(position), 0) + 1 FROM checklist WHERE task_id = ?2`)
      .bind(uid(), id, str(200, true)(body.title, "The step")).run();
    return { ok: true };
  }],
  ["PATCH", "/checklist/:id", async ({ db, user, id, body }) => {
    need(user, "member");
    const v = clean({ title: str(200, true), done: flag }, body), keys = Object.keys(v);
    if (keys.length && !(await db.prepare(`UPDATE checklist SET ${keys.map(k => `${k} = ?`).join(", ")} WHERE id = ?`).bind(...Object.values(v), id).run()).meta.changes) fail(404, "That step was removed.");
    return { ok: true };
  }],
  ["DELETE", "/checklist/:id", async ({ db, user, id }) => {
    need(user, "member");
    await db.prepare(`DELETE FROM checklist WHERE id = ?`).bind(id).run();
    return { ok: true };
  }],
  ["POST", "/tasks/:id/time", async ({ db, user, id, body }) => {
    need(user, "member");
    const t = await openItem(db, user, "tasks", id), day = date(body.date, "Date") || fail(400, "Choose the day.");
    if (day > localToday()) fail(400, "That day has not come yet. Log time once the work is done.");
    await db.prepare(`INSERT INTO time_entries (id, project_id, task_id, user_id, minutes, date, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(uid(), t.project_id, id, user.id, whole(1, 1440)(body.minutes, "Time"), day, str(300)(body.note, "Note"), now()).run();
    return { ok: true };
  }],
  ["DELETE", "/time/:id", async ({ db, user, id }) => {
    need(user, "member");
    const done = await db.prepare(`DELETE FROM time_entries WHERE id = ? AND (user_id = ? OR ?)`).bind(id, user.id, RANK[user.role] >= RANK.manager ? 1 : 0).run();
    if (!done.meta.changes) fail(403, "You can only remove your own time.");
    return { ok: true };
  }],

  ["POST", "/decisions/:id/answer", ({ db, user, id, body }) => answerDecision(db, user, id, body)],

  ["GET", "/comments/:kind/:id", async ({ db, user, kind, id }) => {
    if (kind !== "tasks" && kind !== "decisions") fail(404, "Not found.");
    await openItem(db, user, kind, id);
    const { results } = await db.prepare(`SELECT id, user_id, body, client_visible, created_at FROM comments
      WHERE parent_type = ? AND parent_id = ? ${user.role === "client" ? "AND client_visible = 1" : ""} ORDER BY created_at`).bind(kind, id).all();
    return results;
  }],
  ["POST", "/comments/:kind/:id", async ({ db, user, kind, id, body }) => {
    if (kind !== "tasks" && kind !== "decisions") fail(404, "Not found.");
    const parent = await openItem(db, user, kind, id);
    await db.batch([
      db.prepare(`INSERT INTO comments (id, project_id, parent_type, parent_id, user_id, body, client_visible, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(uid(), parent.project_id, kind, id, user.id, str(4000, true)(body.body, "A comment"), user.role === "client" ? 1 : flag(body.client_visible), now()),
      log(db, parent.project_id, user, `commented on “${parent.title || parent.name}”`),
      tell(db, user, "comment", kind, id, ON_IT[kind] + (user.role === "client" ? ` OR u.role IN ('owner', 'manager')` : "")), // a client's words must reach someone
    ]);
    return { ok: true };
  }],
  ["DELETE", "/comments/:id", async ({ db, user, id }) => {
    const done = await db.prepare(`DELETE FROM comments WHERE id = ? AND (user_id = ? OR ?)`).bind(id, user.id, RANK[user.role] >= RANK.manager ? 1 : 0).run();
    if (!done.meta.changes) fail(403, "You can only remove your own comments.");
    return { ok: true };
  }],

  ["GET", "/tasks/:id/photos", async ({ db, user, id }) => (need(user, "member"), (await db.prepare(`SELECT id, user_id, created_at FROM photos WHERE task_id = ? ORDER BY created_at`).bind(id).all()).results)],
  ["POST", "/tasks/:id/photos", ({ db, env, user, id, body }) => addPhoto(db, env, user, id, body)],
  ["GET", "/photos/:id/small", ({ db, user, id }) => showPhoto(db, user, id, "small")],
  ["GET", "/photos/:id/large", ({ db, user, id }) => showPhoto(db, user, id, "large")],
  ["DELETE", "/photos/:id", ({ db, user, id }) => deletePhoto(db, user, id)],

  ["PATCH", "/:kind/:id", ({ db, user, kind, id, body }) => updateItem(db, user, Object.hasOwn(KINDS, kind) ? kind : fail(404, "Not found."), id, body)],
  ["DELETE", "/:kind/:id", ({ db, user, kind, id }) => deleteItem(db, user, Object.hasOwn(KINDS, kind) ? kind : fail(404, "Not found."), id)],
].map(([method, path, run, quiet]) => [method, new RegExp("^" + path.replace(/:(\w+)/g, "(?<$1>[\\w-]+)") + "$"), run, quiet]);

const OPEN = {
  "GET /status": async ({ db, env }) => ({ body: { setup: await auth.needsSetup(db), own: auth.isOwn(env) } }),
  "POST /setup": ({ db, env, body }) => auth.setUp(db, env, body),
  "POST /signin": ({ request, db, body }) => auth.signIn(request, db, body),
  "POST /signout": ({ request, db }) => auth.signOut(request, db),
  "POST /invite": ({ db, body }) => auth.inviteInfo(db, body),
  "POST /invite/accept": ({ db, body }) => auth.acceptInvite(db, body),
};

const send = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });

async function handle(request, env) {
  if (!env.DB) fail(503, "The database is not connected to this copy of the site.");
  const url = new URL(request.url), path = url.pathname.slice(API.length), method = request.method;
  let body = {};
  if (method !== "GET") {
    // changes are accepted only from our own pages
    if (request.headers.get("Origin") !== url.origin) fail(403, "This request came from another site.");
    if (method !== "DELETE") {
      if (!(request.headers.get("Content-Type") || "").startsWith("application/json")) fail(415, "Send JSON.");
      const most = /^\/tasks\/[\w-]+\/photos$/.test(path) ? 800000 : 65536;
      if (!(Number(request.headers.get("Content-Length")) <= most)) fail(413, "That is too much text to save at once.");
      const text = await request.text();
      if (text.length > most) fail(413, "That is too much text to save at once.");
      try { body = JSON.parse(text); } catch { fail(400, "The request could not be read."); }
      if (!body || typeof body !== "object" || Array.isArray(body)) fail(400, "The request could not be read.");
    }
  }
  const db = env.DB;
  await ensureSchema(db);
  const open = OPEN[`${method} ${path}`];
  if (open) { const r = await open({ request, env, db, body }); return send(r.body, 200, r.headers); }

  const user = await auth.currentUser(request, db);
  if (!user) fail(401, "You are signed out. Reload the page to sign in again.");
  for (const [m, pattern, run, quiet] of ROUTES) {
    const hit = m === method && pattern.exec(path);
    if (!hit) continue;
    const r = await run({ request, env, db, user, body, own: auth.isOwn(env), ...hit.groups });
    if (r instanceof Response) return r;
    // after the change is saved, so a page that sees the new number also finds the new data
    const news = method === "GET" || quiet ? {} : { "X-Office-Rev": String((await db.prepare(auth.BUMP + " RETURNING rev").first()).rev) };
    return r?.body ? send(r.body, 200, { ...news, ...r.headers }) : send(r, 200, news);
  }
  fail(404, "Not found.");
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith(API + "/")) {
      if (auth.isOwn(env)) {
        // this address shows the office only, never the public site stored beside it
        if (path === "/" || path === "/manage") return Response.redirect(new URL("/manage/", request.url), 302);
        if (path.includes("%") || !(path.startsWith("/manage/") || path === "/img/dawn.webp")) return new Response("Not found", { status: 404 });
      }
      return env.ASSETS.fetch(request);
    }
    try {
      return await handle(request, env);
    } catch (e) {
      if (e instanceof HttpError) return send({ error: e.message }, e.status);
      console.error(JSON.stringify({ message: "request failed", path: new URL(request.url).pathname, error: String(e?.stack || e) }));
      return send({ error: "Something went wrong on our side. Your change was not saved. Try again in a minute." }, 500);
    }
  },
};
