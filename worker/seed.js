// The website launch plan, taken from the client brief (December 2026).
// Loaded once at setup, and available as a template when a new project is created.
// Anything marked shared can be seen by client accounts, so it never uses the unconfirmed brand name.
import { uid, now } from "./lib.js";

const day = (start, n) => new Date(Date.parse(start + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

// name, first day, last day (counted from the start of week one), what it covers
const STAGES = [
  ["Confirm the brief", 0, 4, "Name, decisions and fixed quotation agreed. Week one starts here."],
  ["Collect the content", 7, 18, "Photographs, text and figures from the estate."],
  ["Final build", 14, 25, "Approved design with the real name, photographs, enquiries and domain."],
  ["Client review", 24, 29, "The estate looks through everything and asks for changes."],
  ["Launch", 30, 32, "Go live and hand over."],
];

// stage, key, title, description, first day, last day, options
const TASKS = [
  [0, "send", "Send the portfolio and brief to the client", "Check the prices and the five-week timeline before it goes out.", 0, 0, { priority: "high" }],
  [0, "decide", "Go through the five open decisions with the client", "They are listed under Decisions.", 1, 2, { priority: "high", shared: 1, after: ["send"] }],
  [0, "quote", "Issue the fixed quotation", "Follows once the scope and the five decisions are confirmed. The brief says from LKR 89,000.", 3, 3, { priority: "high", after: ["decide"] }],
  [0, "signoff", "Get the brief signed off", "Content arriving late moves the launch by the same amount.", 4, 4, { priority: "urgent", shared: 1, after: ["quote"] }],

  [1, "logo", "Supply the name and logo", "As they should appear on the site.", 7, 9, { priority: "urgent", shared: 1, after: ["signoff"] }],
  [1, "photos", "Supply photographs at full resolution", "The concept uses AI-generated images as stand-ins. They must be replaced before launch.", 7, 16, { priority: "high", shared: 1, list: ["Residences", "Grounds", "Food", "Views"] }],
  [1, "figures", "Confirm the key figures", "The figures in the concept are placeholders.", 7, 11, { shared: 1, list: ["Number of residences", "Land area", "Altitude", "Staff to guest ratio"] }],
  [1, "residences", "Describe each residence", "", 7, 11, { shared: 1, list: ["Names", "Bedrooms", "Features", "Guests each one sleeps"] }],
  [1, "experiences", "List the experiences on offer", "Include any you would rather not show.", 7, 11, { shared: 1 }],
  [1, "contacts", "Give the enquiry contacts", "The email that receives requests, and a phone number if wanted.", 7, 9, { priority: "high", shared: 1 }],
  [1, "sinhala", "Check the Sinhala wording", "Greetings checked by a member of the family.", 14, 18, { shared: 1 }],

  [2, "text", "Put in the real name, logo and text", "", 14, 18, { priority: "high", after: ["logo", "figures", "residences", "experiences"] }],
  [2, "images", "Replace the concept images with the real photographs", "Sized for each screen, so pages open quickly on mobile data.", 17, 23, { after: ["photos"] }],
  [2, "access", "Record private access requests", "Store each email left in the private access field.", 14, 18, {}],
  [2, "enquiry", "Deliver enquiries to the estate's inbox", "With spam protection. The forms open WhatsApp or email with Citadel's contacts for now.", 16, 22, { priority: "high", after: ["contacts"] }],
  [2, "domain", "Register the domain and connect it", "Domain, hosting and SSL on Cloudflare.", 14, 21, { priority: "high", after: ["logo"] }],
  [2, "privacy", "Add the privacy notice and basic visit counts", "Guest details are used only to reply. No tracking beyond visit counts.", 21, 25, {}],
  [2, "sharing", "Write the titles, descriptions and link preview", "", 21, 23, { after: ["text"] }],

  [3, "phones", "Test on real phones", "The 3D villa has only been checked in simulated browsers so far.", 24, 25, { priority: "high", list: ["iPhone", "Android phone", "Slow mobile data"] }],
  [3, "reading", "Check reading, keyboard use and reduced motion", "", 24, 25, {}],
  [3, "review", "Review the finished site", "Look through every page and list the changes you want.", 24, 28, { priority: "high", shared: 1, after: ["text", "images", "enquiry"] }],
  [3, "changes", "Make the client's changes", "", 29, 29, { priority: "high", after: ["review"] }],

  [4, "approve", "Approve the site for launch", "", 30, 30, { priority: "urgent", shared: 1, after: ["changes"] }],
  [4, "live", "Go live on the new domain", "", 31, 31, { priority: "urgent", after: ["approve", "domain", "privacy", "phones"], list: ["Remove the noindex tag", "Point link previews to the new address", "Send a test enquiry"] }],
  [4, "handover", "Hand over the source code and walk the team through it", "", 32, 32, { shared: 1, after: ["live"] }],
];

const DECISIONS = [
  ["What is the estate's name?", "The wordmark, logo and web address all wait for this.", 2],
  ["Private access: a simple email request, or invitation codes too?", "Codes would let returning guests skip the request.", 2],
  ["Do we show rates?", "Keep them off the site, as the concept does, or show a starting price.", 2],
  ["Which languages?", "English with Sinhala greetings, or full Sinhala and Tamil versions. Full versions are outside the current scope.", 2],
  ["Which web address, and who holds the account?", "", 9],
];

const RISKS = [
  ["Content arrives late", "Chase weekly from the day the brief is signed. Every day late moves the launch by a day.", 3, 3],
  ["The name is not confirmed in time", "Build with the placeholder and keep the name, logo and domain as the last swap.", 2, 3],
  ["AI-generated images are still up at launch", "Do not launch until every concept image has been replaced.", 2, 3],
];

/** The estate's own office starts with one project and three tasks that show how it works. Nothing from the launch plan. */
export async function seedEstate(db, userId, name) {
  const project = uid(), at = now();
  const first = [
    ["Add your staff", "Open People and choose Add a person. Pick Staff for people doing the work and Manager for whoever runs the day. Send each person their link on WhatsApp."],
    ["Add the first jobs", "Give each job a person and a due date. It then shows under Yours when that person signs in."],
    ["Put the office on your phone", "Open the menu and choose Add to home screen."],
  ];
  await db.batch([
    db.prepare(`INSERT INTO projects (id, name, status, task_seq, created_at) VALUES (?, ?, 'active', ?, ?)`).bind(project, name, first.length, at),
    ...first.map(([title, description], i) => db.prepare(`INSERT INTO tasks (id, project_id, number, title, description, status, assignee_id, position, created_by, created_at, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5, 'todo', ?6, ?3, ?6, ?7, ?7)`).bind(uid(), project, i + 1, title, description, userId, at)),
    db.prepare(`INSERT INTO activity (project_id, user_id, summary, created_at) VALUES (?, ?, 'opened the office', ?)`).bind(project, userId, at),
  ]);
}

export async function seedLaunchPlan(db, userId, start, name = "Velora Ceylon website", clientTitle = "The Badulla Estate website") {
  const project = uid(), at = now(), out = [];
  const add = (table, row) => {
    const keys = Object.keys(row);
    out.push(db.prepare(`INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).bind(...Object.values(row)));
  };
  add("projects", {
    id: project, name, client_title: clientTitle, summary: "Invitation-only website for a highland retreat in Badulla. Five weeks from sign-off to launch.",
    start_date: start, due_date: day(start, 32), task_seq: TASKS.length, created_at: at,
  });
  const stage = STAGES.map(([name, from, to, description], i) => {
    const id = uid();
    add("milestones", { id, project_id: project, name, description, start_date: day(start, from), due_date: day(start, to), position: i + 1, created_at: at });
    return id;
  });
  const ids = Object.fromEntries(TASKS.map(t => [t[1], uid()]));
  TASKS.forEach(([s, key, title, description, from, to, o], i) => {
    add("tasks", {
      id: ids[key], project_id: project, number: i + 1, title, description, status: s === 0 ? "todo" : "backlog", priority: o.priority || "normal",
      milestone_id: stage[s], start_date: day(start, from), due_date: day(start, to), client_visible: o.shared || 0,
      position: i + 1, created_by: userId, created_at: at, updated_at: at,
    });
    (o.list || []).forEach((title, n) => add("checklist", { id: uid(), task_id: ids[key], title, position: n + 1 }));
  });
  for (const [, key, , , , , o] of TASKS) for (const b of o.after || []) add("task_deps", { task_id: ids[key], blocked_by: ids[b] });
  for (const [name, context, due] of DECISIONS) add("decisions", { id: uid(), project_id: project, name, context, due_date: day(start, due), client_visible: 1, created_at: at });
  for (const [name, response, likelihood, impact] of RISKS) add("risks", { id: uid(), project_id: project, name, response, likelihood, impact, created_at: at });
  add("payments", { id: uid(), project_id: project, name: "Website design and build (starting price, not yet quoted)", amount: 8900000, due_date: null, status: "planned", created_at: at });
  add("documents", { id: uid(), project_id: project, name: "Concept website", url: "https://velora-ceylon-web.citadeltriad.workers.dev/", category: "design", note: "Live preview. Shows the placeholder name.", created_at: at });
  add("documents", { id: uid(), project_id: project, name: "Client portfolio and brief", url: "https://claude.ai/artifact/3HzVbJLp1FNnbUrCZiJtxp", category: "brief", note: "Nine pages. The source of this plan.", created_at: at });
  add("documents", { id: uid(), project_id: project, name: "Website source code", url: "https://github.com/citadeltriad/velora-ceylon-web", category: "build", created_at: at });
  add("activity", { project_id: project, user_id: userId, summary: "created the project from the launch plan", created_at: at });
  await db.batch(out);
  return project;
}
