// Photos, news, everyone's work and signing in with a phone number. Run with: node --test tests/work.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { start, CODE } from "./server.mjs";
import { loginName, showLogin, isPhone } from "../manage/login.js";

let srv; before(async () => { srv = await start(8795, "../estate"); }); after(() => srv?.stop());
const key = "b".repeat(64), JPG = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=";
function person() {
  let cookie = "";
  const raw = async (method, path, body) => {
    const r = await fetch(srv.base + "/manage/api" + path, { method, headers: { Origin: srv.base, Cookie: cookie, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
    const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
    return r;
  };
  const call = async (...a) => { const r = await raw(...a); return { status: r.status, body: await r.json() }; };
  return { raw, call, ok: async (...a) => { const r = await call(...a); assert.equal(r.status, 200, `${a[0]} ${a[1]}: ${JSON.stringify(r.body)}`); return r.body; }, no: async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]}: ${JSON.stringify(r.body)}`); return r.body.error; } };
}
const owner = person(), manager = person(), nimal = person(), kamala = person(), id = {};
let pid;
const load = async () => owner.ok("GET", "/projects/" + pid), news = async who => (await who.ok("GET", "/news")).map(n => `${n.what} ${n.title}`).sort();
const task = async (who, body) => (await who.ok("POST", `/projects/${pid}/tasks`, body)).id;

test("a sign-in name: every way of writing a number gives the same one", () => {
  for (const v of ["077 123 4567", "0771234567", "+94 77 123 4567", "94771234567", "0094 77-123-4567", "771234567", "+94 (0)77 123 4567", " 077.123.4567 "]) assert.equal(loginName(v), "+94771234567", v);
  assert.equal(loginName("+44 20 7946 0958"), "+442079460958"); assert.equal(loginName(" Nimal@Example.COM "), "nimal@example.com");
  for (const v of ["", "nimal", "12345", "077 123 456", "nimal@", "@x.lk", "a b@x.lk", "077 123 4567 8", null]) assert.equal(loginName(v), null, String(v));
  assert.equal(showLogin("+94771234567"), "077 123 4567"); assert.equal(showLogin("+442079460958"), "+442079460958"); assert.equal(showLogin("a@b.lk"), "a@b.lk");
  assert.equal(isPhone("+94771234567"), true); assert.equal(isPhone("a@b.lk"), false);
});

test("staff can join and sign in with a phone number", async () => {
  await owner.ok("POST", "/setup", { code: CODE, name: "Owner", email: "077 000 0001", key, project: "Estate" });
  const me = await owner.ok("GET", "/me"); pid = me.projects[0].id; id.owner = me.user.id; assert.equal(me.user.email, "+94770000001"); assert.equal(me.news, 0);
  for (const [who, name, email, role] of [[manager, "manager", "m@example.com", "manager"], [nimal, "nimal", "0771234567", "member"], [kamala, "kamala", "071 765 4321", "member"]]) {
    const u = await owner.ok("POST", "/users", { name, email, role }); id[name] = u.id; await who.ok("POST", "/invite/accept", { token: u.token, key });
  }
  assert.match(await owner.no(409, "POST", "/users", { name: "Again", email: "+94 77 123 4567", role: "member" }), /already signs in/);
  assert.match(await owner.no(400, "POST", "/users", { name: "Bad", email: "077 12", role: "member" }), /phone number like/);
  await person().ok("POST", "/signin", { email: "+94 77 123 4567", key });
  await person().no(401, "POST", "/signin", { email: "077 123 4568", key });
});

test("news reaches the right people, once, and goes when it is seen", async () => {
  const t = await task(manager, { title: "Clean the pool", assignee_id: id.nimal });
  assert.deepEqual(await news(nimal), ["given Clean the pool"]); assert.deepEqual(await news(manager), []); assert.equal((await nimal.ok("GET", "/me")).news, 1);
  const { rev } = await nimal.ok("GET", "/rev");
  assert.deepEqual(await nimal.ok("POST", "/news/seen", { parent_id: t }), { news: 0 });
  assert.equal((await nimal.ok("GET", "/rev")).rev, rev); // looking is not a change that others must load
  await manager.ok("PATCH", "/tasks/" + t, { due_date: "2099-01-01" });
  await nimal.ok("POST", "/comments/tasks/" + t, { body: "No chlorine left" }); await nimal.ok("POST", "/comments/tasks/" + t, { body: "Bought some" });
  assert.deepEqual(await news(nimal), ["date Clean the pool"]); assert.deepEqual(await news(manager), ["comment Clean the pool"]); assert.deepEqual(await news(owner), []);
  await nimal.ok("PATCH", "/tasks/" + t, { status: "review" }); assert.deepEqual(await news(manager), ["comment Clean the pool", "review Clean the pool"]);
  await nimal.ok("PATCH", "/tasks/" + t, { status: "todo" }); assert.deepEqual(await news(manager), ["comment Clean the pool"]); // taken back
  await nimal.ok("PATCH", "/tasks/" + t, { status: "done" }); assert.deepEqual(await news(manager), ["comment Clean the pool", "done Clean the pool"]); assert.deepEqual(await news(nimal), []);
  await manager.ok("PATCH", "/tasks/" + t, { status: "todo", assignee_id: id.kamala }); assert.deepEqual(await news(kamala), ["given Clean the pool"]);
  assert.deepEqual(await manager.ok("POST", "/news/seen", {}), { news: 0 });
  const own = await task(nimal, { title: "Own job", assignee_id: id.nimal }); assert.deepEqual(await news(nimal), []); // nobody needs telling about their own work
  const daily = await task(manager, { title: "Sweep", assignee_id: id.nimal, repeat: "daily", due_date: "2099-01-01" });
  await nimal.ok("PATCH", "/tasks/" + daily, { status: "done" }); assert.deepEqual(await news(manager), []); // a daily job finished is not news
  await owner.ok("DELETE", "/tasks/" + t); assert.deepEqual(await news(kamala), []); assert.equal((await kamala.ok("GET", "/me")).news, 0);
  const d = (await manager.ok("POST", `/projects/${pid}/decisions`, { name: "Which paint?", owner_id: id.nimal })).id; assert.deepEqual(await news(nimal), ["asked Which paint?"]);
  await owner.ok("POST", `/decisions/${d}/answer`, { outcome: "White" }); assert.deepEqual(await news(nimal), ["decided Which paint?"]);
  await owner.ok("PATCH", "/projects/" + pid, { archived: true }); assert.deepEqual(await news(nimal), []); await owner.ok("PATCH", "/projects/" + pid, { archived: false });
  await nimal.ok("POST", "/news/seen", {}); await owner.ok("DELETE", "/tasks/" + own);
});

test("everyone's work is for managers", async () => {
  await task(owner, { title: "Nobody's" });
  const list = await manager.ok("GET", "/team"); assert.ok(list.length > 1 && list.every(t => t.status !== "done" && "assignee_id" in t && t.project === "Estate"));
  await nimal.no(403, "GET", "/team");
});

test("photos: kept, shown to the team, limited, and deleted with their task", async () => {
  const t = await task(manager, { title: "Broken gate", assignee_id: id.nimal, repeat: "daily", due_date: "2099-01-01" }), add = who => who.ok("POST", `/tasks/${t}/photos`, { small: JPG, large: JPG });
  const a = (await add(nimal)).id; await add(manager);
  assert.deepEqual((await nimal.ok("GET", `/tasks/${t}/photos`)).map(p => p.user_id), [id.nimal, id.manager]);
  assert.equal((await load()).tasks.find(x => x.id === t).photos, 2); assert.equal((await load()).activity.filter(x => /photos to “Broken gate”/.test(x.summary)).length, 2);
  const pic = await nimal.raw("GET", `/photos/${a}/large`); assert.equal(pic.status, 200); assert.equal(pic.headers.get("content-type"), "image/jpeg"); assert.match(pic.headers.get("cache-control"), /private.*immutable/);
  assert.deepEqual(Buffer.from(await pic.arrayBuffer()), Buffer.from(JPG, "base64"));
  await person().no(401, "GET", `/photos/${a}/small`); await nimal.no(404, "GET", `/photos/nothing/small`); await nimal.no(404, "GET", `/photos/${a}/user_id`);
  for (const bad of [{}, { small: JPG }, { small: "PHN2Zz4=", large: "PHN2Zz4=" }, { small: JPG + "<", large: JPG }, { small: 5, large: 5 }]) await nimal.no(400, "POST", `/tasks/${t}/photos`, bad);
  await nimal.no(413, "POST", `/tasks/${t}/photos`, { small: JPG, large: "/9j/" + "A".repeat(700000) });
  assert.ok([400, 413].includes((await nimal.call("POST", `/tasks/${t}/checklist`, { title: "A".repeat(70000) })).status)); // the larger limit is for photos only
  await nimal.no(404, "POST", `/tasks/nothing/photos`, { small: JPG, large: JPG });
  await nimal.no(403, "DELETE", "/photos/" + (await nimal.ok("GET", `/tasks/${t}/photos`))[1].id); await nimal.ok("DELETE", "/photos/" + a); await nimal.no(404, "DELETE", "/photos/" + a);
  await nimal.ok("PATCH", "/tasks/" + t, { status: "done" });
  const next = (await load()).tasks.find(x => x.title === "Broken gate" && x.status !== "done"); assert.equal(next.photos, 0); // the next one starts clean
  for (let i = 0; i < 20; i++) await owner.ok("POST", `/tasks/${next.id}/photos`, { small: JPG, large: JPG });
  assert.match(await owner.no(400, "POST", `/tasks/${next.id}/photos`, { small: JPG, large: JPG }), /20 photos/);
  const last = (await owner.ok("GET", `/tasks/${next.id}/photos`))[0].id; await owner.ok("DELETE", "/tasks/" + next.id); await owner.no(404, "GET", `/photos/${last}/small`);
});

test("someone who left: their work moves on, and what they followed can still be edited", async () => {
  const mk = async (kind, body) => (await owner.ok("POST", `/projects/${pid}/${kind}`, body)).id;
  const r = await mk("risks", { name: "Landslide", owner_id: id.kamala }), closed = await mk("risks", { name: "Old", owner_id: id.kamala, status: "closed" }), d = await mk("decisions", { name: "Which seeds?", owner_id: id.kamala });
  await owner.ok("PATCH", "/users/" + id.kamala, { active: false, hand_to: id.nimal });
  const x = await load(); assert.equal(x.risks.find(y => y.id === r).owner_id, id.nimal); assert.equal(x.decisions.find(y => y.id === d).owner_id, id.nimal); assert.equal(x.risks.find(y => y.id === closed).owner_id, id.kamala);
  await owner.ok("PATCH", "/risks/" + closed, { name: "Old landslide", owner_id: id.kamala, status: "closed" });
  await owner.no(400, "PATCH", "/risks/" + r, { owner_id: id.kamala }); // but nobody new can be given to them
});

test("time cannot be ahead, and a step that is gone says so", async () => {
  const t = await task(owner, { title: "Prune" });
  await owner.no(400, "POST", `/tasks/${t}/time`, { minutes: 30, date: "2099-01-01" });
  await owner.ok("POST", `/tasks/${t}/time`, { minutes: 30, date: new Date().toISOString().slice(0, 10) });
  await owner.no(404, "PATCH", "/checklist/nothing", { done: true });
});
