// The check a site runs before it lets an agent act: did a real person approve this, for this site, and is it still valid?
import { verifyHttpRequest } from "@sibylline-labs/mandate";
import { REGISTRY, scopeFor } from "./terms.mjs";

const PLAIN = {
  missing_proof: "No permission attached. An agent needs a person's approval to act here.",
  missing_pop: "The permission was sent without the agent's own signature.",
  pop_invalid_signature: "This agent is not the one the person approved.",
  pop_body_mismatch: "The message changed after it was signed.",
  pop_request_mismatch: "The signature belongs to a different request.",
  pop_expired: "The signed request is too old.",
  expired: "The permission has expired.",
  not_covered: "The person did not approve this action on this site.",
  user_verification_required: "The approval was not confirmed with a passkey check.",
  revoked: "The person cancelled this permission.",
  replayed: "This signed request was already used.",
  used_up: "The permission has reached its limit.",
  ledger_unavailable: "Permission status could not be checked, so the request was refused.",
};
const refuse = (code, detail) => ({ ok: false, status: ["not_covered", "revoked", "used_up"].includes(code) ? 403 : code === "ledger_unavailable" ? 503 : 401, code, reason: PLAIN[code] ?? "The permission is not valid.", detail });

/** appOrigin: where people approve. siteOrigin: this site. ledger: see ledger.mjs. */
export async function checkAgent(request, { appOrigin, siteOrigin, ledger, now = Math.floor(Date.now() / 1000) }) {
  const v = await verifyHttpRequest(request, {
    expectedRpId: new URL(appOrigin).hostname, expectedWebAuthnOrigin: appOrigin, expectedRequestOrigin: siteOrigin,
    registry: REGISTRY, scopeMapper: scopeFor, now,
  });
  if (!v.ok) return refuse(v.code, v.detail);
  // Refuse any route or action not listed in terms.mjs.
  if (!v.requiredScope || !v.coveredBy) return refuse("not_covered", "unknown action");
  if (v.depth !== 0) return refuse("not_covered", "passed-on permissions are not accepted");
  try {
    if (v.requiredScope === "mandate:permission:revoke") { await ledger.revoke(v.rootDigest, v.root.exp); return { ok: true, revoked: true, permission: v.rootDigest }; }
    const result = await ledger.use(v.rootDigest, { jti: v.pop.jti, maxUses: v.root.max_uses }, v.root.exp);
    return result === "ok" ? { ok: true, permission: v.rootDigest, allowed: v.coveredBy } : refuse(result);
  } catch { return refuse("ledger_unavailable"); }
}
