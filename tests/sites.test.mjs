import test from "node:test";
import assert from "node:assert/strict";
import { createSoftAuthenticator } from "@sibylline-labs/mandate/testing";
import { memoryLedger } from "../permission/ledger.mjs";
import { memoryInbox, qualifyApi, trialSiteApi } from "../server/handlers.mjs";
import { agentRequest, createAgentKey, draftPermission } from "../permission/agent.mjs";
const APP = "http://localhost:8080", SITE = "http://localhost:8091";
const GOOD = { trial: "NCT07905001", verdict: "likely", checklist: "0123456789ab" };
async function setup() {
  const key = await createSoftAuthenticator({ rpId: "localhost", origin: APP }), agent = await createAgentKey();
  const proof = await key.signRootProof(draftPermission({ agentJwk: agent.publicJwk, hosts: ["localhost:8091"], hours: 24, maxUses: 5 }));
  const ledger = memoryLedger(), inbox = memoryInbox();
  const env = { appOrigin: APP, siteOrigin: SITE, ledger, inbox, site: { trials: ["NCT07905001"], wantsRecords: true } };
  const post = async (path, body) => { const r = await trialSiteApi(await agentRequest(SITE + path, body, proof, agent.privateKey), env); return { status: r.status, ...(await r.json()) }; };
  const revoke = async () => (await qualifyApi(await agentRequest(APP + "/api/permission/revoke", {}, proof, agent.privateKey), { appOrigin: APP, ledger })).json();
  return { post, revoke, inbox, env };
}
test("a match is admitted and the site stores no personal detail", async () => {
  const s = await setup(), r = await s.post("/api/match", GOOD);
  assert.equal(r.status, 200); assert.match(r.reference, /^Q-[2-9A-Z]{6}$/); assert.equal(r.request.path, "/api/records");
  assert.deepEqual(Object.keys((await s.inbox.list())[0]).sort(), ["admitted", "at", "reference", "trial"]);
});
test("a bot is refused, and so is anything beyond the three fields", async () => {
  const s = await setup();
  const bot = await trialSiteApi(new Request(SITE + "/api/match", { method: "POST", body: JSON.stringify(GOOD) }), s.env);
  assert.equal(bot.status, 401);
  assert.equal((await s.post("/api/match", { ...GOOD, a1c: 8.1 })).code, "extra_data");
  assert.equal((await s.post("/api/match", { ...GOOD, trial: "NCT00000001" })).code, "bad_message");
  assert.equal((await s.post("/api/match", null)).code, "extra_data");
});
test("medical records are refused by the permission itself", async () => {
  assert.equal((await (await setup()).post("/api/records", { records: "x" })).code, "not_covered");
});
test("cancel at Qualify, and the study site refuses the next request", async () => {
  const s = await setup();
  assert.equal((await s.post("/api/match", GOOD)).ok, true);
  assert.equal((await s.revoke()).ok, true);
  assert.equal((await s.post("/api/match", GOOD)).code, "revoked");
});
