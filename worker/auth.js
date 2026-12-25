import { fail, uid, now, randomToken, sha256, sameText, hashKey, checkKey, cleanLogin, str, oneOf, flag, date } from "./lib.js";
import { seedLaunchPlan, seedEstate } from "./seed.js";

/** The estate's own office (estate/wrangler.jsonc): separate database, no client accounts, and nothing from the launch plan. */
export const isOwn = env => env.SPACE === "estate";

/** Tells open pages that something changed (see GET /rev). */
export const BUMP = `UPDATE office SET rev = rev + 1`;

const COOKIE = "__Secure-estate_office";
const SESSION_DAYS = 60, INVITE_DAYS = 7;
const inDays = n => new Date(Date.now() + n * 864e5).toISOString();
const cookie = (value, maxAge) => `${COOKIE}=${value}; Path=/manage; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

async function startSession(db, userId) {
  const token = randomToken();
  await db.batch([
    db.prepare(`DELETE FROM sessions WHERE expires_at < ?`).bind(now()),
    db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)`).bind(await sha256(token), userId, inDays(SESSION_DAYS)),
  ]);
  return { "Set-Cookie": cookie(token, SESSION_DAYS * 86400) };
}

const readToken = request => (request.headers.get("Cookie") || "").split(/;\s*/).find(c => c.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);

export async function currentUser(request, db) {
  const token = readToken(request);
  if (!token) return null;
  return db.prepare(`SELECT u.id, u.email, u.name, u.title, u.role FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`).bind(await sha256(token), now()).first();
}

/** Called when the app opens: people who keep using it stay signed in, and a forgotten device drops out after 60 days. */
export async function renewSession(request, db) {
  const token = readToken(request);
  // at most one write a day per device
  const done = await db.prepare(`UPDATE sessions SET expires_at = ? WHERE token_hash = ? AND expires_at < ?`)
    .bind(inDays(SESSION_DAYS), await sha256(token), inDays(SESSION_DAYS - 1)).run();
  if (done.meta.changes) await db.prepare(`DELETE FROM news WHERE created_at < ?`).bind(inDays(-30)).run();
  return done.meta.changes ? { "Set-Cookie": cookie(token, SESSION_DAYS * 86400) } : {};
}

export async function signOut(request, db) {
  const token = readToken(request);
  if (token) await db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(await sha256(token)).run();
  return { body: { ok: true }, headers: { "Set-Cookie": cookie("", 0) } };
}

/* ---- slowing down password guessing ---- */
const WINDOW = 15 * 60e3;
async function tooMany(db, limits) {
  const since = Date.now() - WINDOW;
  const rows = await db.batch(limits.map(([key]) => db.prepare(`SELECT COUNT(*) AS n FROM login_failures WHERE key = ? AND at > ?`).bind(key, since)));
  return rows.some((r, i) => r.results[0].n >= limits[i][1]);
}
const recordFailure = (db, limits) => db.batch([
  db.prepare(`DELETE FROM login_failures WHERE at < ?`).bind(Date.now() - WINDOW),
  ...limits.map(([key]) => db.prepare(`INSERT INTO login_failures (key, at) VALUES (?, ?)`).bind(key, Date.now())),
]);

export async function signIn(request, db, body) {
  const email = cleanLogin(body.email), key = checkKey(body.key);
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const limits = [[`pair:${ip}:${email}`, 8], [`ip:${ip}`, 40], [`email:${email}`, 60]];
  if (await tooMany(db, limits)) fail(429, "Too many attempts. Wait 15 minutes, then try again.");
  const u = await db.prepare(`SELECT id, pass_salt, pass_hash, active FROM users WHERE email = ?`).bind(email).first();
  // hash even when there is no such account, so the reply time gives nothing away
  const got = await hashKey(key, u?.pass_salt || "no-account");
  if (!u?.pass_hash || !u.active || !sameText(got, u.pass_hash)) {
    await recordFailure(db, limits);
    fail(401, "That sign-in name and password do not match an account.");
  }
  await db.prepare(`DELETE FROM login_failures WHERE key = ?`).bind(limits[0][0]).run();
  return { body: { ok: true }, headers: await startSession(db, u.id) };
}

/* ---- first run: the setup link creates the owner account and loads the first project ---- */
export const needsSetup = async db => !(await db.prepare(`SELECT 1 FROM users LIMIT 1`).first());

export async function setUp(db, env, body) {
  if (!(await needsSetup(db))) fail(409, "This office is already set up. Sign in instead.");
  if (!env.SETUP_CODE_HASH || !sameText(await sha256(String(body.code ?? "")), env.SETUP_CODE_HASH)) fail(403, "This setup link is not valid.");
  const email = cleanLogin(body.email), name = str(80, true)(body.name, "Name"), key = checkKey(body.key);
  const own = isOwn(env), start = own || date(body.start_date, "Start date") || fail(400, "Choose the day week one starts.");
  const id = uid(), salt = randomToken();
  const made = await db.prepare(`INSERT INTO users (id, email, name, title, role, pass_salt, pass_hash, created_at)
    SELECT ?, ?, ?, ?, 'owner', ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM users)`)
    .bind(id, email, name, str(80)(body.title, "Job title"), salt, await hashKey(key, salt), now()).run();
  if (!made.meta.changes) fail(409, "This office is already set up. Sign in instead.");
  await (own ? seedEstate(db, id, str(120)(body.project, "First project") || "Estate work") : seedLaunchPlan(db, id, start));
  return { body: { ok: true }, headers: await startSession(db, id) };
}

/* ---- invitations and password resets are the same thing: a one-time link ---- */
async function makeInvite(db, userId) {
  const token = randomToken();
  await db.batch([
    db.prepare(`DELETE FROM invites WHERE user_id = ?`).bind(userId),
    db.prepare(`INSERT INTO invites (token_hash, user_id, expires_at) VALUES (?, ?, ?)`).bind(await sha256(token), userId, inDays(INVITE_DAYS)),
  ]);
  return token;
}
const BAD_INVITE = "This link has expired or was already used. Ask the person who sent it for a new one.";

export async function inviteInfo(db, body) {
  const row = await db.prepare(`SELECT u.name, u.email FROM invites i JOIN users u ON u.id = i.user_id
    WHERE i.token_hash = ? AND i.used_at IS NULL AND i.expires_at > ? AND u.active = 1`).bind(await sha256(String(body.token ?? "")), now()).first();
  return { body: row || fail(404, BAD_INVITE) };
}

export async function acceptInvite(db, body) {
  const key = checkKey(body.key), salt = randomToken(), hash = await hashKey(key, salt);
  const used = await db.prepare(`UPDATE invites SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
    AND user_id IN (SELECT id FROM users WHERE active = 1) RETURNING user_id`).bind(now(), await sha256(String(body.token ?? "")), now()).first();
  if (!used) fail(404, BAD_INVITE);
  await db.batch([
    db.prepare(`UPDATE users SET pass_salt = ?, pass_hash = ? WHERE id = ?`).bind(salt, hash, used.user_id),
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(used.user_id),
    db.prepare(BUMP),
  ]);
  return { body: { ok: true }, headers: await startSession(db, used.user_id) };
}

const freeEmail = async (db, email) => { if (await db.prepare(`SELECT 1 FROM users WHERE email = ?`).bind(email).first()) fail(409, "Someone already signs in with that email or phone number."); };

export async function changePassword(db, user, body) {
  const u = await db.prepare(`SELECT pass_salt, pass_hash FROM users WHERE id = ?`).bind(user.id).first();
  const limits = [[`change:${user.id}`, 8]];
  if (await tooMany(db, limits)) fail(429, "Too many attempts. Wait 15 minutes, then try again.");
  if (!sameText(await hashKey(checkKey(body.current), u.pass_salt), u.pass_hash)) {
    await recordFailure(db, limits);
    fail(400, "Your current password is not right.");
  }
  // the browser mixes the email into the password, so a new email always comes with a new key
  const salt = randomToken(), email = "email" in body ? cleanLogin(body.email) : user.email;
  if (email !== user.email) await freeEmail(db, email);
  await db.batch([
    db.prepare(`UPDATE users SET email = ?, pass_salt = ?, pass_hash = ? WHERE id = ?`).bind(email, salt, await hashKey(checkKey(body.key), salt), user.id),
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(user.id),
    db.prepare(`DELETE FROM invites WHERE user_id = ?`).bind(user.id), // a password link sent earlier stops working too
  ]);
  return { body: { ok: true }, headers: await startSession(db, user.id) };
}

/* ---- team accounts (owners only) ---- */
const ROLE = oneOf("owner", "manager", "member", "client"), OWN_ROLE = oneOf("owner", "manager", "member");

async function setClientProjects(db, userId, role, ids) {
  const list = role === "client" && Array.isArray(ids) ? [...new Set(ids.map(String))].slice(0, 100) : [];
  await db.batch([
    db.prepare(`DELETE FROM project_clients WHERE user_id = ?`).bind(userId),
    ...list.map(p => db.prepare(`INSERT INTO project_clients (project_id, user_id) SELECT id, ? FROM projects WHERE id = ?`).bind(userId, p)),
  ]);
}

export async function addUser(db, me, body, own) {
  const email = cleanLogin(body.email), role = (own ? OWN_ROLE : ROLE)(body.role, "Role"), id = uid();
  const made = await db.prepare(`INSERT INTO users (id, email, name, title, role, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING`)
    .bind(id, email, str(80, true)(body.name, "Name"), str(80)(body.title, "Job title"), role, now()).run();
  if (!made.meta.changes) fail(409, "Someone already signs in with that email or phone number.");
  await setClientProjects(db, id, role, body.project_ids);
  return { body: { id, token: await makeInvite(db, id) } };
}

export async function updateUser(db, me, id, body, own) {
  const u = await db.prepare(`SELECT * FROM users WHERE id = ?`).bind(id).first() || fail(404, "That person no longer has an account.");
  const next = {
    name: "name" in body ? str(80, true)(body.name, "Name") : u.name,
    title: "title" in body ? str(80)(body.title, "Job title") : u.title,
    role: "role" in body ? (own ? OWN_ROLE : ROLE)(body.role, "Role") : u.role,
    active: "active" in body ? flag(body.active) : u.active,
  };
  const email = "email" in body ? cleanLogin(body.email) : u.email, moved = email !== u.email;
  if (moved) {
    if (id === me.id) fail(400, "Change your own under Sign-in and password.");
    await freeEmail(db, email);
  }
  const leaving = u.active && !next.active, heir = leaving && body.hand_to ? String(body.hand_to) : null;
  if (heir && !(await db.prepare(`SELECT 1 FROM users WHERE id = ? AND id <> ? AND active = 1 AND role <> 'client'`).bind(heir, id).first())) fail(400, "Choose someone with an active account to take over the tasks.");
  // one statement, so two owners removing each other at the same moment cannot leave the office without one
  const done = await db.prepare(`UPDATE users SET name = ?1, title = ?2, role = ?3, active = ?4 WHERE id = ?5
    AND ((?3 = 'owner' AND ?4 = 1) OR EXISTS (SELECT 1 FROM users WHERE role = 'owner' AND active = 1 AND pass_hash IS NOT NULL AND id <> ?5))`)
    .bind(next.name, next.title, next.role, next.active, id).run();
  if (!done.meta.changes) fail(409, "The office needs at least one active owner. Make someone else an owner first.");
  if ("project_ids" in body || next.role !== u.role) await setClientProjects(db, id, next.role, body.project_ids);
  if (!next.active) await db.batch([
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(id),
    db.prepare(`DELETE FROM invites WHERE user_id = ?`).bind(id),
    // otherwise their jobs, and every repeat of them, would wait for someone who no longer signs in
    ...(leaving ? [
      ...(heir ? [db.prepare(`INSERT OR REPLACE INTO news (parent_id, user_id, what, parent_type, by_id, created_at) SELECT id, ?1, 'given', 'tasks', ?2, ?3 FROM tasks WHERE assignee_id = ?4 AND status <> 'done' AND ?1 <> ?2`).bind(heir, me.id, now(), id)] : []),
      db.prepare(`UPDATE tasks SET assignee_id = ?, updated_at = ? WHERE assignee_id = ? AND status <> 'done'`).bind(heir, now(), id),
      db.prepare(`UPDATE decisions SET owner_id = ? WHERE owner_id = ? AND decided_at IS NULL`).bind(heir, id),
      db.prepare(`UPDATE risks SET owner_id = ? WHERE owner_id = ? AND status <> 'closed'`).bind(heir, id),
      db.prepare(`DELETE FROM news WHERE user_id = ?`).bind(id),
    ] : []),
  ]);
  if (!moved) return { body: { ok: true } };
  // the old password only works with the old email, so they choose a new one from a fresh link
  await db.batch([
    db.prepare(`UPDATE users SET email = ?, pass_salt = NULL, pass_hash = NULL WHERE id = ?`).bind(email, id),
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(id),
  ]);
  return { body: { ok: true, token: next.active ? await makeInvite(db, id) : null } };
}

export async function newLink(db, id) {
  const u = await db.prepare(`SELECT id FROM users WHERE id = ? AND active = 1`).bind(id).first() || fail(404, "That account is not active.");
  return { body: { token: await makeInvite(db, u.id) } };
}
