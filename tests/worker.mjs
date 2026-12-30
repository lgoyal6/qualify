// The Cloudflare build, run locally: three Workers that share one permission ledger. Run after a deploy dry run has written the configs.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { createSoftAuthenticator } from "@sibylline-labs/mandate/testing";
import { agentRequest, createAgentKey, draftPermission } from "../permission/agent.mjs";
const D = "example.workers.dev", APP = `https://qualify.${D}`, BAY = `https://qualify-bayview.${D}`, FERN = `https://qualify-fernhill.${D}`, out = mkdtempSync(join(tmpdir(), "qw-"));
const built = spawnSync("bun", ["build", "server/worker.js", "--target", "browser", "--outfile", join(out, "w.js")], { encoding: "utf8" }); assert.equal(built.status, 0, built.stderr);
const code = readFileSync(join(out, "w.js"), "utf8");
const ORIGINS = JSON.stringify({ qualify: APP, bayview: BAY, fernhill: FERN });
const worker = (name, role) => ({ name, modules: true, script: code, compatibilityDate: "2026-12-01", routes: [`${{ qualify: APP, bayview: BAY, fernhill: FERN }[role]}/*`], bindings: { ROLE: role, ORIGINS }, serviceBindings: { ASSETS: () => new Response("asset") }, durableObjects: { PERMISSIONS: { className: "PermissionLedger", ...(role !== "qualify" && { scriptName: "qualify" }) }, INBOX: "Inbox" } });
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [worker("qualify", "qualify"), worker("qualify-bayview", "bayview"), worker("qualify-fernhill", "fernhill")] }));
try {
  const key = await createSoftAuthenticator({ rpId: new URL(APP).hostname, origin: APP }), agent = await createAgentKey();
  const proof = await key.signRootProof(draftPermission({ agentJwk: agent.publicJwk, hosts: [new URL(BAY).host, new URL(FERN).host], hours: 24, maxUses: 3 }));
  const send = async (url, body) => { const r = await agentRequest(url, body, proof, agent.privateKey); return (await mf.dispatchFetch(r.url, { method: r.method, headers: Object.fromEntries(r.headers), body: await r.text() })).json(); };
  const match = (trial) => ({ trial, verdict: "likely", checklist: "0123456789ab" });
  assert.equal((await (await mf.dispatchFetch(BAY + "/api/match", { method: "POST", body: "{}" })).json()).ok, false);
  assert.equal((await send(BAY + "/api/match", match("NCT07905001"))).ok, true);
  assert.equal((await send(FERN + "/api/match", match("NCT07866066"))).ok, true);
  assert.equal((await send(BAY + "/api/records", { records: "x" })).code, "not_covered");
  assert.equal((await send(APP + "/api/permission/revoke", {})).ok, true);
  assert.equal((await send(BAY + "/api/match", match("NCT07905001"))).code, "revoked"); assert.equal((await send(FERN + "/api/match", match("NCT07866066"))).code, "revoked");
  const { requests } = await (await mf.dispatchFetch(BAY + "/api/requests")).json(); assert.deepEqual(requests.map((r) => r.admitted), [false, false, true, false]);
  assert.equal((await (await mf.dispatchFetch(APP + "/data/sites.json")).json()).sites[0].origin, BAY);
  console.log("ok three Workers share one permission: sent to both, cancelled once, both refuse");
} finally { await mf.dispose(); rmSync(out, { recursive: true, force: true }); }
