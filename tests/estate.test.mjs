// The estate's own office. Run with: node --test tests/estate.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { start, CODE } from "./server.mjs";
import { nextDate } from "../worker/repeat.js";

let srv, cookie = ""; before(async () => { srv = await start(8797, "../estate"); }); after(() => srv?.stop());
const key = "a".repeat(64);
const get = p => fetch(srv.base + p, { redirect: "manual" });
async function call(method, path, body) {
  const r = await fetch(srv.base + "/manage/api" + path, { method, headers: { Origin: srv.base, Cookie: cookie, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
  return { status: r.status, body: await r.json(), rev: Number(r.headers.get("x-office-rev")) };
}

test("it opens with its own first project and nothing from the launch plan", async () => {
  assert.deepEqual((await call("GET", "/status")).body, { setup: true, own: true });
  assert.equal((await call("POST", "/setup", { code: CODE, name: "Owner", email: "o@example.com", key, project: "Daily work" })).status, 200);
  const me = (await call("GET", "/me")).body, d = (await call("GET", "/projects/" + me.projects[0].id)).body;
  assert.equal(me.own, true); assert.equal(me.projects.length, 1); assert.equal(me.projects[0].name, "Daily work"); assert.equal(d.tasks.length, 3);
  for (const k of ["documents", "payments", "costs", "risks", "decisions", "milestones"]) assert.equal(d[k].length, 0, k);
  assert.doesNotMatch(JSON.stringify([me, d]), /velora|citadel|launch/i);
  const p = await call("POST", "/projects", { name: "Second", template: "launch", start_date: "2026-12-28" });
  assert.equal((await call("GET", "/projects/" + p.body.id)).body.tasks.length, 0);
});

test("staff can be added, client accounts cannot", async () => {
  assert.equal((await call("POST", "/users", { name: "A", email: "a@example.com", role: "client" })).status, 400);
  const u = await call("POST", "/users", { name: "A", email: "a@example.com", role: "member" }); assert.equal(u.status, 200);
  assert.equal((await call("PATCH", "/users/" + u.body.id, { role: "client" })).status, 400);
});

test("only the office is served, never the public site", async () => {
  const r = await get("/"); assert.equal(r.status, 302); assert.equal(new URL(r.headers.get("location")).pathname, "/manage/");
  for (const p of ["/index.html", "/index", "/villa-3d/", "/img/share.jpg", "/favicon.svg", "/README.md", "/worker/seed.js", "/estate/wrangler.jsonc", "/manage/..%2findex.html", "/manage/%2e%2e/index.html", "//index.html", "/villa-3d/villa.bundle.js", "/manage/..%2fvilla-3d/villa.bundle.js", "/manage/%2e%2e%2fvilla-3d%2fvilla.bundle.js", "/manage/..%5cvilla-3d%5cvilla.bundle.js", "/estate/x.js", "/favicon-32.png", "/apple-touch-icon.png"]) assert.equal((await get(p)).status, 404, p);
  const page = await get("/manage/"); assert.equal(page.status, 200);
  assert.match(page.headers.get("content-security-policy"), /script-src 'self'/); assert.match(page.headers.get("x-robots-tag"), /noindex/);
  assert.equal((await get("/img/dawn.webp")).status, 200);
  for (const f of readdirSync(new URL("../manage", import.meta.url)).filter(f => !f.endsWith(".png"))) {
    const x = await fetch(srv.base + "/manage/" + f); assert.equal(x.status, 200, f); assert.doesNotMatch(await x.text(), /velora/i, f);
  }
});

test("repeating jobs: one next job, right date, same person and steps", async () => {
  const me = (await call("GET", "/me")).body, pid = me.projects[0].id, load = async () => (await call("GET", "/projects/" + pid)).body;
  assert.equal((await call("POST", `/projects/${pid}/tasks`, { title: "No date", repeat: "daily" })).status, 400);
  const { id } = (await call("POST", `/projects/${pid}/tasks`, { title: "Check the pool", repeat: "monthly", start_date: "2099-01-30", due_date: "2099-01-31", assignee_id: me.user.id })).body;
  await call("POST", `/tasks/${id}/checklist`, { title: "Chlorine" });
  const both = await Promise.all([call("PATCH", "/tasks/" + id, { status: "done" }), call("PATCH", "/tasks/" + id, { status: "done" })]);
  assert.equal(both.filter(r => r.body.next).length, 1);
  let d = await load(), open = d.tasks.filter(t => t.title === "Check the pool" && t.status !== "done");
  assert.equal(open.length, 1); assert.equal(open[0].due_date, "2099-02-28"); assert.equal(open[0].start_date, "2099-02-27"); assert.equal(open[0].assignee_id, me.user.id);
  assert.deepEqual(d.checklist.filter(c => c.task_id === open[0].id).map(c => [c.title, c.done]), [["Chlorine", 0]]);
  assert.equal((await call("PATCH", "/tasks/" + open[0].id, { due_date: null })).status, 400);
  assert.equal((await call("PATCH", "/tasks/" + open[0].id, { status: "done" })).body.next.due_date, "2099-03-31"); // back to the 31st
  await call("PATCH", "/tasks/" + id, { status: "todo" });
  assert.equal((await call("PATCH", "/tasks/" + id, { status: "done" })).body.next, null); // finishing it again adds nothing
  assert.equal(new Set((await load()).tasks.map(t => t.number)).size, (await load()).tasks.length);
});

test("dates of the next job", () => {
  assert.equal(nextDate("2026-12-25", "weekdays", 25, "2026-12-25"), "2026-12-28"); // Friday to Monday
  assert.equal(nextDate("2026-12-01", "daily", 1, "2026-12-23"), "2026-12-24"); // late: skips the missed days
  assert.equal(nextDate("2026-12-23", "weekly", 23, "2026-12-20"), "2026-12-30"); // early
  assert.equal(nextDate("2027-12-31", "monthly", 31, "2027-12-31"), "2028-01-31");
  assert.equal(nextDate("2028-01-31", "monthly", 31, "2028-01-31"), "2028-02-29");
});

test("my work, and correcting an email", async () => {
  const mine = (await call("GET", "/mine")).body;
  assert.ok(mine.length >= 3 && mine.every(t => t.project)); assert.ok(mine.some(t => t.title === "Check the pool"));
  const me = (await call("GET", "/me")).body, a = me.users.find(u => u.email === "a@example.com"), owner = cookie, k2 = "b".repeat(64);
  assert.equal((await call("PATCH", "/users/" + a.id, { email: "o@example.com" })).status, 409);
  assert.equal((await call("PATCH", "/users/" + me.user.id, { email: "x@example.com" })).status, 400);
  const r = await call("PATCH", "/users/" + a.id, { email: "Right@example.com" }); assert.match(r.body.token, /^[0-9a-f]{48}$/);
  cookie = ""; assert.equal((await call("POST", "/invite", { token: r.body.token })).body.email, "right@example.com");
  assert.equal((await call("POST", "/invite/accept", { token: r.body.token, key: k2 })).status, 200);
  assert.equal((await call("POST", "/password", { email: "o@example.com", current: k2, key: k2 })).status, 409);
  assert.equal((await call("POST", "/password", { email: "mine@example.com", current: k2, key })).status, 200);
  assert.equal((await call("GET", "/me")).body.user.email, "mine@example.com");
  cookie = owner;
  const again = await call("PATCH", "/users/" + a.id, { email: "third@example.com" }); assert.equal(again.status, 200);
  cookie = ""; assert.equal((await call("POST", "/signin", { email: "mine@example.com", key })).status, 401); cookie = owner;
});

test("open pages can ask cheaply whether anything changed", async () => {
  const me = (await call("GET", "/me")).body, pid = me.projects[0].id, rev = async () => (await call("GET", "/rev")).body.rev, first = await rev();
  assert.ok(first > 0); assert.equal(me.rev, first); assert.equal(await rev(), first);
  const made = await call("POST", `/projects/${pid}/tasks`, { title: "Sweep" });
  assert.equal(made.rev, first + 1); assert.equal(await rev(), first + 1);
  assert.equal((await call("POST", `/projects/${pid}/tasks`, { title: "" })).status, 400); assert.equal(await rev(), first + 1); // nothing was saved
  const { token } = (await call("POST", "/users", { name: "R", email: "r@example.com", role: "member" })).body, before = await rev(), owner = cookie;
  await call("POST", "/invite/accept", { token, key }); cookie = owner; assert.equal(await rev(), before + 1); // someone joined
  cookie = ""; assert.equal((await call("GET", "/rev")).status, 401); cookie = owner;
});

test("removing someone hands their open work over", async () => {
  const me = (await call("GET", "/me")).body, pid = me.projects[0].id, load = async () => (await call("GET", "/projects/" + pid)).body.tasks;
  const id = me.users.find(u => u.email === "r@example.com").id, other = me.users.find(u => u.email === "third@example.com").id, add = async b => (await call("POST", `/projects/${pid}/tasks`, { assignee_id: id, ...b })).body.id;
  const open = await add({ title: "Water the tea", repeat: "daily", due_date: "2099-01-01" }), done = await add({ title: "Old job", status: "done" });
  assert.equal((await call("PATCH", "/users/" + id, { active: false, hand_to: id })).status, 400);
  assert.equal((await call("PATCH", "/users/" + id, { active: false, hand_to: "nobody-here" })).status, 400);
  assert.equal((await load()).find(t => t.id === open).assignee_id, id); // a refused change moves nothing
  assert.equal((await call("PATCH", "/users/" + id, { active: false, hand_to: other })).status, 200);
  let t = await load(); assert.equal(t.find(x => x.id === open).assignee_id, other); assert.equal(t.find(x => x.id === done).assignee_id, id);
  await call("PATCH", "/users/" + id, { active: true }); await call("PATCH", "/tasks/" + open, { assignee_id: id });
  await call("PATCH", "/users/" + id, { active: false }); t = await load(); assert.equal(t.find(x => x.id === open).assignee_id, null);
});

test("a new password cancels links that were sent before it", async () => {
  const me = (await call("GET", "/me")).body, { token } = (await call("POST", `/users/${me.user.id}/link`, {})).body;
  assert.equal((await call("POST", "/invite", { token })).status, 200);
  assert.equal((await call("POST", "/password", { current: key, key })).status, 200);
  assert.equal((await call("POST", "/invite", { token })).status, 404);
});

test("a mistyped year is refused", async () => {
  const pid = (await call("GET", "/me")).body.projects[0].id;
  for (const d of ["0026-12-31", "1999-12-31", "2101-01-01", "9999-12-31", "2026-02-30"]) assert.equal((await call("POST", `/projects/${pid}/tasks`, { title: "x", due_date: d })).status, 400, d);
  for (const d of ["2000-01-01", "2100-12-31", "2028-02-29"]) assert.equal((await call("POST", `/projects/${pid}/tasks`, { title: "x", due_date: d })).status, 200, d);
});
