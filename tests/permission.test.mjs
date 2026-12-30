import test from "node:test";
import assert from "node:assert/strict";
import { checkMandateRegistry } from "@sibylline-labs/mandate";
import { createSoftAuthenticator } from "@sibylline-labs/mandate/testing";
import { REGISTRY } from "../permission/terms.mjs";
import { memoryLedger, durableLedger, PermissionLedger } from "../permission/ledger.mjs";
import { checkAgent } from "../permission/check.mjs";
import { agentRequest, createAgentKey, draftPermission } from "../permission/agent.mjs";

const APP = "http://localhost:8080", SITE = "http://localhost:8091", OTHER = "http://localhost:8092";
const BODY = { trial: "NCT00000000", verdict: "likely" };

async function setup({ hours = 24, maxUses = 3, signer, ledger = memoryLedger() } = {}) {
  const passkey = await createSoftAuthenticator({ rpId: "localhost", origin: APP });
  const agent = await createAgentKey();
  const terms = draftPermission({ agentJwk: agent.publicJwk, hosts: ["localhost:8091"], hours, maxUses });
  const proof = await passkey.signRootProof(terms, signer);
  const send = (path = "/api/match", { origin = SITE, key = agent.privateKey, body = BODY, opts } = {}) => agentRequest(origin + path, body, proof, key, opts);
  const check = (req, siteOrigin = SITE, now) => checkAgent(req, { appOrigin: APP, siteOrigin, ledger, now });
  return { terms, proof, send, check, agent };
}
const refused = (r, code) => { assert.equal(r.ok, false); assert.equal(r.code, code); assert.ok(r.reason.length > 10); };

test("registry is valid and the agent key cannot be exported", async () => {
  assert.deepEqual(checkMandateRegistry(REGISTRY), []);
  const { agent } = await setup();
  await assert.rejects(crypto.subtle.exportKey("jwk", agent.privateKey));
});
test("an approved agent gets in", async () => {
  const s = await setup();
  const r = await s.check(await s.send());
  assert.equal(r.ok, true, JSON.stringify(r));
});
test("no permission", async () => {
  const s = await setup();
  refused(await s.check(new Request(SITE + "/api/match", { method: "POST", body: "{}" })), "missing_proof");
});
test("stolen permission: without the agent's key, or with another key", async () => {
  const s = await setup();
  const h = new Headers((await s.send()).headers); h.delete("x-mandate-pop");
  refused(await s.check(new Request(SITE + "/api/match", { method: "POST", headers: h, body: JSON.stringify(BODY) })), "missing_pop");
  refused(await s.check(await s.send(undefined, { key: (await createAgentKey()).privateKey })), "pop_invalid_signature");
});
test("replayed request", async () => {
  const s = await setup(), req = await s.send();
  assert.equal((await s.check(req.clone())).ok, true);
  refused(await s.check(req), "replayed");
});
test("changed body", async () => {
  const s = await setup(), req = await s.send();
  refused(await s.check(new Request(req.url, { method: "POST", headers: req.headers, body: JSON.stringify({ ...BODY, records: "all" }) })), "pop_body_mismatch");
});
test("asking for medical records, and a site the person did not choose", async () => {
  const s = await setup();
  refused(await s.check(await s.send("/api/records")), "not_covered");
  refused(await s.check(await s.send("/api/anything")), "not_covered");
  refused(await s.check(await s.send("/api/match", { origin: OTHER }), OTHER), "not_covered");
});
test("a request signed for one site does not work at another", async () => {
  const s = await setup();
  assert.equal((await s.check(await s.send(), OTHER)).ok, false);
});
test("expired", async () => {
  const s = await setup({ hours: 1 }), later = s.terms.exp + 5;
  refused(await s.check(await s.send(undefined, { opts: { iat: later } }), SITE, later), "expired");
});
test("use limit, also under concurrent requests", async () => {
  const s = await setup({ maxUses: 2 });
  const reqs = await Promise.all([1, 2, 3, 4].map(() => s.send()));
  const rs = await Promise.all(reqs.map((r) => s.check(r)));
  assert.equal(rs.filter((r) => r.ok).length, 2);
  assert.ok(rs.filter((r) => !r.ok).every((r) => r.code === "used_up"));
});
test("revoked: the next request fails", async () => {
  const s = await setup();
  assert.equal((await s.check(await s.send())).ok, true);
  assert.equal((await s.check(await s.send("/api/permission/revoke", { origin: APP }), APP)).revoked, true);
  refused(await s.check(await s.send()), "revoked");
});
test("approval without the passkey check, from a fake origin, or with edited terms", async () => {
  const noUv = await setup({ signer: { flags: 0x01 } });
  refused(await noUv.check(await noUv.send()), "user_verification_required");
  const phish = await setup({ signer: { origin: "https://evil.example" } });
  assert.equal((await phish.check(await phish.send())).ok, false);
  const s = await setup();
  const edited = structuredClone(s.proof); edited.root.request.max_uses = 9999;
  assert.equal((await s.check(await agentRequest(SITE + "/api/match", BODY, edited, s.agent.privateKey))).ok, false);
});
test("ledger down means refused", async () => {
  const s = await setup({ ledger: { use: async () => { throw new Error("down"); } } });
  refused(await s.check(await s.send()), "ledger_unavailable");
});
test("the Durable Object version behaves the same and stores no health data", async () => {
  const objects = new Map(), store = new Map();
  const ns = { idFromName: (n) => n, get: (id) => {
    if (!objects.has(id)) objects.set(id, new PermissionLedger({ storage: { get: async (k) => structuredClone(store.get(id + k)), put: async (k, v) => store.set(id + k, structuredClone(v)), setAlarm: async () => {} } }));
    return { fetch: (u, i) => objects.get(id).fetch(new Request(u, i)) };
  } };
  const s = await setup({ maxUses: 1, ledger: durableLedger(ns) });
  assert.equal((await s.check(await s.send())).ok, true);
  refused(await s.check(await s.send()), "used_up");
  assert.deepEqual(Object.keys([...store.values()][0]).sort(), ["revoked", "seen"]);
});
