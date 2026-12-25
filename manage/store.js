import { api, today, $ } from "./lib.js";

export const S = { me: null, projects: [], users: [], project_clients: [], pid: null, d: null, view: "overview", item: null, mine: [], team: [], feed: [], news: 0 };
const RANK = { client: 0, member: 1, manager: 2, owner: 3 };
export const can = role => RANK[S.me.role] >= RANK[role];
export const isClient = () => S.me.role === "client";

export const STATUS = [["backlog", "Later"], ["todo", "To do"], ["doing", "In progress"], ["review", "In review"], ["done", "Done"]];
export const PRIORITY = [["low", "Low"], ["normal", "Normal"], ["high", "High"], ["urgent", "Urgent"]];
export const REPEAT = [["", "Does not repeat"], ["daily", "Every day"], ["weekdays", "Monday to Friday"], ["weekly", "Every week"], ["monthly", "Every month"]];
export const HEALTH = [["on_track", "On track"], ["at_risk", "At risk"], ["off_track", "Off track"]];
export const PROJECT_STATUS = [["planning", "Planning"], ["active", "Active"], ["on_hold", "On hold"], ["complete", "Complete"]];
export const ROLES = [["owner", "Owner"], ["manager", "Manager"], ["member", "Member"], ["client", "Client"]];
export const LEVEL = [[1, "Low"], [2, "Medium"], [3, "High"]];
export const RISK_STATUS = [["open", "Watching"], ["happened", "Happened"], ["closed", "Closed"]];
export const DOC_KIND = [["brief", "Brief and plans"], ["contract", "Contracts and quotes"], ["content", "Content from the client"], ["design", "Design"], ["build", "Build"], ["other", "Other"]];
export const COST_STATUS = [["committed", "Agreed, not paid"], ["paid", "Paid"]];
export const PAY_STATUS = [["planned", "Planned"], ["invoiced", "Invoiced"], ["paid", "Received"]];
export const word = (list, key) => list.find(x => x[0] === key)?.[1] ?? key;

export const person = id => S.users.find(u => u.id === id);
export const nameOf = id => person(id)?.name || "Someone";
export const people = keep => S.users.filter(u => (u.active && (u.role !== "client" || S.project_clients.some(c => c.user_id === u.id && c.project_id === S.pid))) || u.id === keep);
export const task = id => S.d.tasks.find(t => t.id === id);
export const stage = id => S.d.milestones.find(m => m.id === id);
export const steps = id => S.d.checklist.filter(c => c.task_id === id);
export const blockers = id => (S.d.deps || []).filter(x => x.task_id === id).map(x => task(x.blocked_by)).filter(Boolean);
export const isBlocked = t => t.status !== "done" && blockers(t.id).some(b => b.status !== "done");
export const isLate = t => t.status !== "done" && t.due_date && t.due_date < today();
export const comments = (type, id) => S.d.comment_counts.find(c => c.parent_type === type && c.parent_id === id)?.n || 0;
export const riskScore = r => r.likelihood * r.impact;

let meText = "";
export async function loadMe() { const d = await api("GET", "/me"); Object.assign(S, d); S.me = d.user; meText = JSON.stringify([d.users, d.projects, d.project_clients, d.news]);
  if (S.own) { // the estate's own office has no clients
    ROLES.splice(0, ROLES.length, ["owner", "Owner"], ["manager", "Manager"], ["member", "Staff"]);
    DOC_KIND.splice(0, DOC_KIND.length, ["brief", "Plans"], ["contract", "Contracts and quotes"], ["content", "Photos and text"], ["design", "Drawings"], ["build", "Building and repairs"], ["other", "Other"]);
  }
}
/** Picks up new colleagues, projects and news. Returns true when something changed. */
export async function checkMe() { const was = meText; await loadMe(); return meText !== was; }
/** My work: my own jobs and what is new for me, or everyone's jobs. */
export async function loadMine(all) {
  const was = JSON.stringify([S.mine, S.feed, S.team]);
  if (all) S.team = await api("GET", "/team"); else [S.mine, S.feed] = await Promise.all([api("GET", "/mine"), api("GET", "/news").catch(() => [])]);
  return JSON.stringify([S.mine, S.feed, S.team]) !== was;
}
/** Takes one item, or everything, off "New for you". */
export async function seen(id) {
  if (!S.news) return false;
  const was = S.news;
  S.news = (await api("POST", "/news/seen", id ? { parent_id: id } : {})).news;
  S.feed = id ? S.feed.filter(n => n.parent_id !== id) : [];
  return S.news !== was;
}
let last = "", asked = 0;
/** Loads the open project. Returns true when something changed. */
export async function loadProject() {
  const pid = S.pid, turn = ++asked;
  const d = await api("GET", "/projects/" + pid), text = JSON.stringify(d);
  if (turn !== asked || pid !== S.pid) return false; // a newer request has taken over
  const changed = text !== last;
  last = text; S.d = d;
  const i = S.projects.findIndex(p => p.id === pid);
  if (i >= 0) S.projects[i] = d.project;
  return changed;
}
/** Someone is typing or choosing, so the page must not be redrawn. A list that was just used stays focused, but is idle. */
export const busy = () => { const el = document.activeElement; return !!$("dialog[open]") || (/^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName) && !el.dataset.idle); };
