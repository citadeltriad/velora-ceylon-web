// Run with: node --test tests/api.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { start, CODE } from "./server.mjs";

let srv; before(async () => { srv = await start(8799); }); after(() => srv?.stop());
const key = s => createHash("sha256").update(s).digest("hex"); // stands in for the browser's stretched password
function person() {
  let cookie = "";
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(srv.base + "/manage/api" + path, { method, headers: { Origin: srv.base, Cookie: cookie, ...(body ? { "Content-Type": "application/json" } : {}), ...headers }, body: body && JSON.stringify(body) });
    const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
    return { status: r.status, body: await r.json(), set };
  };
  return { call, ok: async (...a) => { const r = await call(...a); assert.equal(r.status, 200, `${a[0]} ${a[1]}: ${JSON.stringify(r.body)}`); return r.body; }, no: async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${JSON.stringify(r.body)}`); return r.body; } };
}
const owner = person(), manager = person(), member = person(), client = person(), stranger = person();
let pid, data, users = {};
const load = async (who = owner) => (data = await who.ok("GET", "/projects/" + pid));

test("setup needs the code, works once, and loads the plan", async () => {
  await owner.no(401, "GET", "/me");
  const me = { name: "Owner", email: "Owner@Example.com", key: key("o"), start_date: "2026-12-28" };
  await owner.no(403, "POST", "/setup", { ...me, code: "wrong" });
  const both = await Promise.all([owner.call("POST", "/setup", { ...me, code: CODE }), stranger.call("POST", "/setup", { ...me, email: "x@example.com", code: CODE })]);
  assert.deepEqual(both.map(r => r.status).sort(), [200, 409]);
  if (both[0].status !== 200) await stranger.call("POST", "/signout", {});
  await stranger.no(409, "POST", "/setup", { ...me, code: CODE });
  const boss = both[0].status === 200 ? "owner@example.com" : "x@example.com";
  const r = await owner.call("POST", "/signin", { email: boss, key: key("o") });
  assert.match(r.set, /HttpOnly; Secure; SameSite=Strict/);
  const m = await owner.ok("GET", "/me"); pid = m.projects[0].id; users.owner = m.user.id;
  await load();
  assert.equal(data.tasks.length, 25); assert.equal(data.milestones.length, 5); assert.equal(data.decisions.length, 5);
  assert.equal(data.project.due_date, "2027-01-29");
});

test("invitations make accounts, and work once", async () => {
  for (const [who, role] of [[manager, "manager"], [member, "member"], [client, "client"]]) {
    const { id, token } = await owner.ok("POST", "/users", { name: role, email: role + "@example.com", role, project_ids: [pid] });
    users[role] = id;
    assert.equal((await who.ok("POST", "/invite", { token })).email, role + "@example.com");
    await who.ok("POST", "/invite/accept", { token, key: key(role) });
    await who.no(404, "POST", "/invite/accept", { token, key: key("again") });
    assert.equal((await who.ok("GET", "/me")).user.role, role);
  }
  assert.equal((await owner.call("GET", "/me")).set, null); // a fresh sign-in is not rewritten on every visit
  await owner.no(409, "POST", "/users", { name: "Twin", email: "member@example.com", role: "member" });
});

test("a client sees only shared work, and never the private name", async () => {
  await load(client);
  for (const k of ["risks", "activity", "deps", "time_entries", "costs", "payments", "budget_lines"]) assert.equal(k in data, false, k);
  assert.ok(data.tasks.length > 0 && data.tasks.every(t => t.client_visible));
  const everything = JSON.stringify([data, await client.ok("GET", "/me")]);
  assert.doesNotMatch(everything, /velora/i); assert.doesNotMatch(everything, /@example\.com.*@example\.com/);
  const all = await owner.ok("GET", "/projects/" + pid), hidden = all.tasks.find(t => !t.client_visible), shared = data.tasks[0];
  await client.no(404, "GET", "/comments/tasks/" + hidden.id);
  await client.no(404, "POST", "/comments/tasks/" + hidden.id, { body: "hi" });
  await client.no(403, "PATCH", "/tasks/" + shared.id, { status: "done" });
  await client.no(403, "POST", `/projects/${pid}/tasks`, { title: "x" });
  await client.no(403, "DELETE", "/tasks/" + shared.id);
  assert.ok(!("photos" in shared)); await client.no(403, "GET", `/tasks/${shared.id}/photos`); await client.no(403, "POST", `/tasks/${shared.id}/photos`, { small: "x", large: "x" });
  await client.no(403, "GET", "/photos/any/large"); await client.no(403, "GET", "/news"); await client.no(403, "GET", "/team"); assert.equal((await client.ok("GET", "/me")).news, 0);
  await member.ok("POST", "/comments/tasks/" + shared.id, { body: "team only" });
  await member.ok("POST", "/comments/tasks/" + shared.id, { body: "for you", client_visible: true });
  await client.ok("POST", "/comments/tasks/" + shared.id, { body: "thanks" });
  assert.deepEqual((await client.ok("GET", "/comments/tasks/" + shared.id)).map(c => c.body), ["for you", "thanks"]);
  const { id: other } = await owner.ok("POST", "/projects", { name: "Secret" });
  await client.no(404, "GET", "/projects/" + other);
  assert.equal((await client.ok("GET", "/me")).projects.length, 1);
});

test("a client can answer a decision, once", async () => {
  await load(client); const d = data.decisions[0];
  await client.ok("POST", `/decisions/${d.id}/answer`, { outcome: "Keep it simple" });
  await owner.no(409, "POST", `/decisions/${d.id}/answer`, { outcome: "Other" });
  await client.no(403, "POST", `/decisions/${d.id}/answer`, { reopen: true });
  await member.ok("POST", `/decisions/${d.id}/answer`, { reopen: true });
});

test("roles limit money, accounts and deleting", async () => {
  await load(member); assert.equal("costs" in data, false);
  await member.no(403, "POST", `/projects/${pid}/costs`, { name: "x", amount: 1 });
  await member.no(403, "DELETE", "/tasks/" + data.tasks[0].id);
  await member.no(403, "PATCH", "/projects/" + pid, { name: "x" });
  await manager.no(403, "POST", "/users", { name: "x", email: "y@example.com", role: "owner" });
  await manager.no(403, "POST", `/users/${users.owner}/link`, {});
  const line = await manager.ok("POST", `/projects/${pid}/budget_lines`, { name: "Photos", planned: 5000000 });
  await manager.ok("POST", `/projects/${pid}/costs`, { name: "Deposit", amount: 1250050, line_id: line.id, date: "2026-12-29" });
  await manager.no(400, "POST", `/projects/${pid}/costs`, { name: "Deposit" });
  await manager.no(400, "POST", `/projects/${pid}/costs`, { name: "Deposit", amount: -5 });
  await load(manager); assert.equal(data.costs[0].amount, 1250050);
});

test("tasks: numbers, dates, checks, time and blockers", async () => {
  const made = await Promise.all([1, 2, 3].map(i => member.ok("POST", `/projects/${pid}/tasks`, { title: "T" + i })));
  assert.equal(new Set(made.map(m => m.number)).size, 3);
  const [a, b, c] = made.map(m => m.id);
  await member.no(400, "PATCH", "/tasks/" + a, { start_date: "2027-01-10", due_date: "2027-01-01" });
  await member.no(400, "PATCH", "/tasks/" + a, { due_date: "2027-02-30" });
  await member.no(400, "PATCH", "/tasks/" + a, { status: "finished" });
  await member.no(400, "PATCH", "/tasks/" + a, { title: " " });
  await member.no(400, "PATCH", "/tasks/" + a, { assignee_id: "nobody" });
  await member.ok("PATCH", "/tasks/" + a, { status: "done", assignee_id: users.member, project_id: "elsewhere", number: 999 });
  await load(); const t = data.tasks.find(x => x.id === a); assert.ok(t.completed_at); assert.notEqual(t.number, 999); assert.equal(t.project_id, pid);
  await member.ok("PATCH", "/tasks/" + a, { status: "doing" }); await load(); assert.equal(data.tasks.find(x => x.id === a).completed_at, null);
  await member.ok("PUT", `/tasks/${b}/blockers`, { blocked_by: [a] }); await member.ok("PUT", `/tasks/${c}/blockers`, { blocked_by: [b] });
  await member.no(400, "PUT", `/tasks/${a}/blockers`, { blocked_by: [c] }); await member.no(400, "PUT", `/tasks/${a}/blockers`, { blocked_by: [a] });
  await member.ok("POST", `/tasks/${a}/checklist`, { title: "Step" }); await member.ok("POST", `/tasks/${a}/time`, { minutes: 90, date: "2026-12-23" });
  await load(); const e = data.time_entries[0]; await manager.ok("DELETE", "/time/" + e.id);
  await manager.ok("DELETE", "/tasks/" + a); await load(); assert.equal(data.deps.some(d => d.blocked_by === a), false); assert.equal(data.checklist.some(s => s.task_id === a), false);
});

test("bad requests are refused", async () => {
  await owner.no(403, "POST", `/projects/${pid}/tasks`, { title: "x" }, { Origin: "https://evil.example" });
  await owner.no(415, "POST", `/projects/${pid}/tasks`, { title: "x" }, { "Content-Type": "text/plain" });
  await owner.no(413, "POST", `/projects/${pid}/tasks`, { title: "x", description: "y".repeat(70000) });
  await owner.no(400, "POST", `/projects/${pid}/documents`, { name: "x", url: "javascript:alert(1)" });
  await owner.no(404, "PATCH", "/constructor/1", { a: 1 }); await owner.no(404, "PATCH", "/users/none", { name: "x" }); await owner.no(404, "GET", "/nothing");
});

test("accounts: last owner stays, removed people are signed out, passwords change", async () => {
  await owner.no(409, "PATCH", "/users/" + users.owner, { role: "member" }); await owner.no(409, "PATCH", "/users/" + users.owner, { active: false });
  await member.no(400, "POST", "/password", { current: key("wrong"), key: key("new") });
  await member.ok("POST", "/password", { current: key("member"), key: key("new") }); await member.ok("GET", "/me");
  await owner.ok("PATCH", "/users/" + users.member, { active: false }); await member.no(401, "GET", "/me"); await member.no(401, "POST", "/signin", { email: "member@example.com", key: key("new") });
});

test("guessing a password is slowed down", async () => {
  for (let i = 0; i < 8; i++) await stranger.no(401, "POST", "/signin", { email: "manager@example.com", key: key("guess" + i) });
  await stranger.no(429, "POST", "/signin", { email: "manager@example.com", key: key("manager") });
});

test("the public site still works and private files are not served", async () => {
  const get = p => fetch(srv.base + p, { redirect: "manual" });
  assert.equal((await get("/")).status, 200); assert.equal((await get("/villa-3d/")).status, 200); assert.equal((await get("/nope")).status, 404);
  for (const p of ["/worker/index.js", "/worker/seed", "/wrangler.jsonc", "/tests/api.test.mjs", "/README.md"]) assert.equal((await get(p)).status, 404, p);
  assert.equal((await (await get("/manage/manifest.webmanifest")).json()).start_url, "/manage/");
  const r = await get("/manage/"); assert.equal(r.status, 200); assert.match(r.headers.get("content-security-policy"), /script-src 'self'/); assert.match(r.headers.get("x-robots-tag"), /noindex/);
});
