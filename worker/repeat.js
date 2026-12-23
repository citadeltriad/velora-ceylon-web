// Repeating jobs. Finishing one adds the next, so there is always exactly one open.
import { uid, now } from "./lib.js";

const DAY = 864e5, asUTC = s => Date.parse(s + "T00:00:00Z"), iso = ms => new Date(ms).toISOString().slice(0, 10);
/** Today in Sri Lanka, where both offices are. */
export const localToday = () => iso(Date.now() + 5.5 * 36e5);

/** The first date after `due` in the pattern that is still ahead of `today`, so a late job does not come back already late. */
export function nextDate(due, repeat, day, today) {
  let d = due;
  const step = () => {
    if (repeat === "monthly") {
      const [y, m] = d.split("-").map(Number), last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      return iso(Date.UTC(y, m, Math.min(day || +d.slice(8), last)));
    }
    let t = asUTC(d) + (repeat === "weekly" ? 7 : 1) * DAY;
    if (repeat === "weekdays") while ([0, 6].includes(new Date(t).getUTCDay())) t += DAY;
    return iso(t);
  };
  do d = step(); while (d <= today);
  return d;
}

/** Adds the next job. Safe if two people finish the same one together: only the first finds `repeat` still set. */
export async function addNext(db, t) {
  const due = nextDate(t.due_date, t.repeat, t.repeat_day, localToday()), id = uid(), at = now();
  const start = t.start_date && iso(asUTC(due) - (asUTC(t.due_date) - asUTC(t.start_date)));
  const still = `EXISTS (SELECT 1 FROM tasks WHERE id = ?1 AND repeat <> '')`;
  const done = await db.batch([
    db.prepare(`UPDATE projects SET task_seq = task_seq + 1 WHERE id = (SELECT project_id FROM tasks WHERE id = ?1) AND ${still}`).bind(t.id),
    db.prepare(`INSERT INTO tasks (id, project_id, number, title, description, status, priority, assignee_id, milestone_id, start_date, due_date, estimate_minutes, client_visible, position, created_by, created_at, updated_at, repeat, repeat_day)
      SELECT ?2, t.project_id, p.task_seq, t.title, t.description, 'todo', t.priority, t.assignee_id, t.milestone_id, ?3, ?4, t.estimate_minutes, t.client_visible, t.position, t.created_by, ?5, ?5, t.repeat, t.repeat_day
      FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = ?1 AND t.repeat <> ''`).bind(t.id, id, start, due, at),
    db.prepare(`INSERT INTO checklist (id, task_id, title, position) SELECT lower(hex(randomblob(16))), ?2, title, position FROM checklist WHERE task_id = ?1 AND ${still}`).bind(t.id, id),
    db.prepare(`UPDATE tasks SET repeat = '', routine = 1 WHERE id = ?1 AND repeat <> ''`).bind(t.id),
  ]);
  return done[1].meta.changes ? { id, due_date: due } : null;
}
