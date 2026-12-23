// The estate's own office. Run with: node --test tests/estate.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { start, CODE } from "./server.mjs";

let srv, cookie = ""; before(async () => { srv = await start(8797, "../estate"); }); after(() => srv?.stop());
const key = "a".repeat(64);
const get = p => fetch(srv.base + p, { redirect: "manual" });
async function call(method, path, body) {
  const r = await fetch(srv.base + "/manage/api" + path, { method, headers: { Origin: srv.base, Cookie: cookie, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
  return { status: r.status, body: await r.json() };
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
  for (const p of ["/index.html", "/index", "/villa-3d/", "/img/share.jpg", "/favicon.svg", "/README.md", "/worker/seed.js", "/estate/wrangler.jsonc", "/manage/..%2findex.html", "/manage/%2e%2e/index.html", "//index.html"]) assert.equal((await get(p)).status, 404, p);
  const page = await get("/manage/"); assert.equal(page.status, 200);
  assert.match(page.headers.get("content-security-policy"), /script-src 'self'/); assert.match(page.headers.get("x-robots-tag"), /noindex/);
  assert.equal((await get("/img/dawn.webp")).status, 200);
  for (const f of readdirSync(new URL("../manage", import.meta.url)).filter(f => !f.endsWith(".png"))) {
    const x = await fetch(srv.base + "/manage/" + f); assert.equal(x.status, 200, f); assert.doesNotMatch(await x.text(), /velora/i, f);
  }
});
