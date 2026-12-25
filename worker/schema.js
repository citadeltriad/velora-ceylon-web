// Database schema. Each entry is one migration, applied in order the first time the
// Worker sees a database that is behind. Never edit an entry that has been deployed: add a new one.
export const MIGRATIONS = [
  [
    `CREATE TABLE users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL CHECK (role IN ('owner','manager','member','client')),
      pass_salt TEXT, pass_hash TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`,
    `CREATE TABLE invites (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL, used_at TEXT)`,
    `CREATE INDEX invites_user ON invites(user_id)`,
    `CREATE TABLE sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL)`,
    `CREATE INDEX sessions_user ON sessions(user_id)`,
    `CREATE TABLE login_failures (key TEXT NOT NULL, at INTEGER NOT NULL)`,
    `CREATE INDEX login_failures_key ON login_failures(key, at)`,
    `CREATE TABLE projects (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, client_title TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('planning','active','on_hold','complete')),
      health TEXT NOT NULL DEFAULT 'on_track' CHECK (health IN ('on_track','at_risk','off_track')),
      health_note TEXT NOT NULL DEFAULT '', start_date TEXT, due_date TEXT,
      task_seq INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
    `CREATE TABLE project_clients (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (project_id, user_id))`,
    `CREATE TABLE milestones (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', start_date TEXT, due_date TEXT,
      done INTEGER NOT NULL DEFAULT 0, position REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
    `CREATE INDEX milestones_project ON milestones(project_id)`,
    `CREATE TABLE tasks (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      number INTEGER NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('backlog','todo','doing','review','done')),
      priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
      assignee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      milestone_id TEXT REFERENCES milestones(id) ON DELETE SET NULL,
      start_date TEXT, due_date TEXT, estimate_minutes INTEGER, client_visible INTEGER NOT NULL DEFAULT 0,
      position REAL NOT NULL DEFAULT 0, created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, completed_at TEXT, UNIQUE (project_id, number))`,
    `CREATE INDEX tasks_assignee ON tasks(assignee_id)`,
    `CREATE INDEX tasks_milestone ON tasks(milestone_id)`,
    `CREATE TABLE checklist (
      id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, position REAL NOT NULL DEFAULT 0)`,
    `CREATE INDEX checklist_task ON checklist(task_id)`,
    `CREATE TABLE task_deps (
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      blocked_by TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      PRIMARY KEY (task_id, blocked_by), CHECK (task_id <> blocked_by))`,
    `CREATE INDEX task_deps_blocker ON task_deps(blocked_by)`,
    `CREATE TABLE time_entries (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      minutes INTEGER NOT NULL CHECK (minutes > 0), date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,
    `CREATE INDEX time_project ON time_entries(project_id)`,
    `CREATE INDEX time_task ON time_entries(task_id)`,
    // Money is stored in cents. budget_lines = what we plan to spend, costs = what we spend, payments = what the client pays.
    `CREATE TABLE budget_lines (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL, planned INTEGER NOT NULL DEFAULT 0 CHECK (planned >= 0), position REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
    `CREATE INDEX budget_project ON budget_lines(project_id)`,
    `CREATE TABLE costs (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      line_id TEXT REFERENCES budget_lines(id) ON DELETE SET NULL, name TEXT NOT NULL, vendor TEXT NOT NULL DEFAULT '',
      amount INTEGER NOT NULL CHECK (amount >= 0), date TEXT, status TEXT NOT NULL DEFAULT 'committed' CHECK (status IN ('committed','paid')), created_at TEXT NOT NULL)`,
    `CREATE INDEX costs_project ON costs(project_id)`,
    `CREATE TABLE payments (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount >= 0), due_date TEXT,
      status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','invoiced','paid')), created_at TEXT NOT NULL)`,
    `CREATE INDEX payments_project ON payments(project_id)`,
    `CREATE TABLE decisions (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL, context TEXT NOT NULL DEFAULT '', owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      due_date TEXT, client_visible INTEGER NOT NULL DEFAULT 0, outcome TEXT NOT NULL DEFAULT '',
      decided_at TEXT, decided_by TEXT REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL)`,
    `CREATE INDEX decisions_project ON decisions(project_id)`,
    `CREATE TABLE risks (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL, response TEXT NOT NULL DEFAULT '', owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      likelihood INTEGER NOT NULL DEFAULT 2 CHECK (likelihood BETWEEN 1 AND 3), impact INTEGER NOT NULL DEFAULT 2 CHECK (impact BETWEEN 1 AND 3),
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','happened','closed')), created_at TEXT NOT NULL)`,
    `CREATE INDEX risks_project ON risks(project_id)`,
    `CREATE TABLE documents (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL, url TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'other', note TEXT NOT NULL DEFAULT '',
      client_visible INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
    `CREATE INDEX documents_project ON documents(project_id)`,
    `CREATE TABLE comments (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      parent_type TEXT NOT NULL CHECK (parent_type IN ('tasks','decisions')), parent_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL,
      client_visible INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
    `CREATE INDEX comments_parent ON comments(parent_type, parent_id)`,
    `CREATE INDEX comments_project ON comments(project_id)`,
    `CREATE TABLE activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL, summary TEXT NOT NULL, created_at TEXT NOT NULL)`,
    `CREATE INDEX activity_project ON activity(project_id, id)`,
  ],
  [
    // Repeating jobs: finishing one adds the next. repeat_day keeps "the 31st" from drifting in short months.
    // routine marks a finished repeat, so old ones can be left out of what the pages load.
    `ALTER TABLE tasks ADD COLUMN repeat TEXT NOT NULL DEFAULT '' CHECK (repeat IN ('','daily','weekdays','weekly','monthly'))`,
    `ALTER TABLE tasks ADD COLUMN repeat_day INTEGER`,
    `ALTER TABLE tasks ADD COLUMN routine INTEGER NOT NULL DEFAULT 0`,
  ],
  [
    // One number that goes up with every change, so open pages can ask "anything new?" without reading the project again.
    `CREATE TABLE office (id INTEGER PRIMARY KEY CHECK (id = 1), rev INTEGER NOT NULL)`,
    `INSERT INTO office (id, rev) VALUES (1, 1)`,
    // comments are only counted when a project loads, and this index holds all that the count needs
    `DROP INDEX comments_project`,
    `CREATE INDEX comments_project ON comments(project_id, parent_type, parent_id, client_visible)`,
  ],
  [
    // Pictures are shrunk in the browser and kept as base64 JPEG, a small one for the list and a large one to look at.
    // They come last in the row, so reading who and when never touches them.
    `CREATE TABLE photos (
      id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL, small TEXT NOT NULL, large TEXT NOT NULL)`,
    `CREATE INDEX photos_task ON photos(task_id, created_at)`,
    `ALTER TABLE tasks ADD COLUMN photos INTEGER NOT NULL DEFAULT 0`,
    // What someone has not looked at yet. A row is deleted once it is seen, and only the latest of its kind is kept for each item.
    `CREATE TABLE news (
      parent_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      what TEXT NOT NULL CHECK (what IN ('given','date','comment','photo','done','review','asked','decided')),
      parent_type TEXT NOT NULL CHECK (parent_type IN ('tasks','decisions')), by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL, PRIMARY KEY (parent_id, user_id, what))`,
    `CREATE INDEX news_user ON news(user_id, created_at)`,
  ],
];

let ready = false; // only ever flips to true once the database is known to be current

export async function ensureSchema(db) {
  if (ready) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)`).run();
  const row = await db.prepare(`SELECT COALESCE(MAX(version), 0) AS v FROM schema_version`).first();
  for (let v = row.v; v < MIGRATIONS.length; v++) {
    try {
      // A batch is one transaction: the version row goes in first, so two Workers racing cannot both apply it.
      await db.batch([
        db.prepare(`INSERT INTO schema_version (version, applied_at) VALUES (?, ?)`).bind(v + 1, new Date().toISOString()),
        ...MIGRATIONS[v].map(sql => db.prepare(sql)),
      ]);
    } catch (e) {
      const now = await db.prepare(`SELECT COALESCE(MAX(version), 0) AS v FROM schema_version`).first();
      if (now.v <= v) throw e; // a real failure, not a lost race
    }
  }
  ready = true;
}
