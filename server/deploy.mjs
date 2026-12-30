// Puts the three sites on Cloudflare Workers. Usage: npm run deploy -- <your-subdomain>.workers.dev [--dry-run]
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const [domain, ...flags] = process.argv.slice(2);
if (!/^[a-z0-9-]+\.workers\.dev$/.test(domain ?? "")) { console.error("Give your workers.dev domain, for example: npm run deploy -- example.workers.dev"); process.exit(1); }
const names = { qualify: "qualify", bayview: "qualify-bayview", fernhill: "qualify-fernhill" };
const ORIGINS = JSON.stringify(Object.fromEntries(Object.entries(names).map(([role, n]) => [role, `https://${n}.${domain}`])));
mkdirSync(".wrangler/configs", { recursive: true });
for (const [role, name] of Object.entries(names)) {
  const app = role === "qualify", file = `.wrangler/configs/${role}.json`;
  writeFileSync(file, JSON.stringify({
    name, main: "../../server/worker.js", compatibility_date: "2026-12-01", workers_dev: true, vars: { ROLE: role, ORIGINS },
    assets: { directory: app ? "../../site" : "../../trial-site", binding: "ASSETS", run_worker_first: ["/api/*", "/data/sites.json", "/site.json"] },
    durable_objects: { bindings: [{ name: "PERMISSIONS", class_name: "PermissionLedger", ...(!app && { script_name: "qualify" }) }, { name: "INBOX", class_name: "Inbox" }] },
    migrations: [{ tag: "v1", new_sqlite_classes: app ? ["PermissionLedger", "Inbox"] : ["Inbox"] }],
  }, null, 2));
  const r = spawnSync("npx", ["wrangler", "deploy", "-c", file, ...flags], { stdio: "inherit" });
  if (r.status) process.exit(r.status);
}
