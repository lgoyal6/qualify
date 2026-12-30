// Runs all three sites on this computer: Qualify on 8080 and two demo study sites on 8091 and 8092.
// Open http://localhost:8080/ (passkeys need "localhost", not 127.0.0.1).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { memoryLedger } from "../permission/ledger.mjs";
import { memoryInbox, qualifyApi, trialSiteApi } from "./handlers.mjs";

const APP = "http://localhost:8080";
const { sites } = JSON.parse(await readFile(new URL("../site/data/sites.json", import.meta.url)));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8" };
const PUBLIC = /^\/(agent-manifest|links|agent-mcp|[a-z_]+\.network|data\/[a-z_]+)\.json$|^\/\.well-known\//;
const WORKER_CSP = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";

async function file(folder, pathname) {
  const root = fileURLToPath(new URL(`../${folder}`, import.meta.url));
  const path = resolve(root, "." + decodeURIComponent(pathname.endsWith("/") ? pathname + "index.html" : pathname));
  if (!path.startsWith(root + sep)) return new Response("Not found", { status: 404 });
  try {
    const headers = { "content-type": TYPES[extname(path)] ?? "application/octet-stream", "cache-control": "no-store" };
    if (PUBLIC.test(pathname)) headers["access-control-allow-origin"] = "*";
    if (pathname === "/runtime/sandbox-worker.js") headers["content-security-policy"] = WORKER_CSP;
    return new Response(await readFile(path), { headers });
  } catch { return new Response("Not found", { status: 404 }); }
}
function serve(port, handler) {
  createServer(async (req, res) => {
    try {
      const chunks = []; for await (const c of req) chunks.push(c);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const r = await handler(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body }));
      res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) { console.error(e); res.writeHead(500); res.end(); }
  }).listen(port, "localhost", () => console.log(`http://localhost:${port}/`));
}
const ledger = memoryLedger();
serve(8080, (r) => { const { pathname } = new URL(r.url); return pathname.startsWith("/api/") ? qualifyApi(r, { appOrigin: APP, ledger }) : file("site", pathname); });
for (const site of sites) {
  const inbox = memoryInbox();
  serve(Number(new URL(site.origin).port), (r) => {
    const { pathname } = new URL(r.url);
    if (pathname.startsWith("/api/")) return trialSiteApi(r, { appOrigin: APP, siteOrigin: site.origin, ledger, inbox, site });
    if (pathname === "/site.json") return Response.json({ ...site, appOrigin: APP });
    return file("trial-site", pathname);
  });
}
