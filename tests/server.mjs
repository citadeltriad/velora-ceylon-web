// Starts the site locally with a throwaway database and a known setup code.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
export const CODE = "test-setup-code";
export async function start(port, dir = "..") {
  const child = spawn("npx", ["-y", "wrangler@4", "dev", "--port", port, "--inspector-port", port + 1000, "--persist-to", mkdtempSync(join(tmpdir(), "office-")), "--var", "SETUP_CODE_HASH:" + createHash("sha256").update(CODE).digest("hex")],
    { cwd: new URL(dir, import.meta.url), env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }, detached: true });
  let out = ""; child.stdout.on("data", d => { out += d; }); child.stderr.on("data", d => { out += d; });
  const base = "http://localhost:" + port;
  for (let i = 0; i < 120; i++) {
    if (await fetch(base + "/manage/api/status").then(r => r.ok, () => false)) return { base, log: () => out, stop: () => { try { process.kill(-child.pid); } catch {} } };
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error("The local server did not start:\n" + out);
}
