// Runs in the patient's browser. The person holds a passkey; the agent holds its own key, which cannot be exported.
import { base64UrlDecode, base64UrlEncode, generateUlid, rootRequestDigest, signHttpRequest } from "@sibylline-labs/mandate";
import { REVOKE, sendMatch } from "./terms.mjs";

const publicJwk = async (key) => { const { x, y } = await crypto.subtle.exportKey("jwk", key); return { kty: "EC", crv: "P-256", x, y }; };
const bytes = (b) => base64UrlEncode(new Uint8Array(b));

export async function createAgentKey() {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  return { privateKey: pair.privateKey, publicJwk: await publicJwk(pair.publicKey) };
}

/** The exact terms the person signs. Nothing else is implied. */
export const draftPermission = ({ agentJwk, hosts, hours, maxUses, now = Math.floor(Date.now() / 1000) }) => ({
  request_id: generateUlid(), iat: now, exp: now + Math.round(hours * 3600), max_depth: 0, max_uses: maxUses,
  scopes: [...hosts.map(sendMatch), REVOKE], principal: { _tag: "member", member_id: `mem_${generateUlid()}` }, cnf: { jwk: agentJwk },
});

export async function createPasskey(rpId) {
  const c = await navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: "Qualify", id: rpId },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "Qualify permission", displayName: "Qualify permission" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }], attestation: "none",
    authenticatorSelection: { userVerification: "required", residentKey: "preferred" },
  } });
  const spki = c.response.getPublicKey();
  if (!spki) throw new Error("This passkey type is not supported.");
  const key = await crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
  return { id: bytes(c.rawId), publicJwk: await publicJwk(key), rpId };
}

export async function approve(terms, passkey) {
  const a = await navigator.credentials.get({ publicKey: {
    challenge: base64UrlDecode(await rootRequestDigest(terms)), rpId: passkey.rpId, userVerification: "required",
    allowCredentials: [{ type: "public-key", id: base64UrlDecode(passkey.id) }],
  } });
  return { version: "mandate-proof@1", links: [], root: { request: terms, public_key_jwk: passkey.publicJwk, webauthn: {
    rpId: passkey.rpId, credentialId: bytes(a.rawId), authenticatorData: bytes(a.response.authenticatorData),
    clientDataJSON: bytes(a.response.clientDataJSON), signature: bytes(a.response.signature),
  } } };
}

/** Sign one request as the agent. Works while the person is away, inside the terms they approved. */
export async function agentRequest(url, body, proof, privateKey, opts) {
  const text = JSON.stringify(body);
  const { headers } = await signHttpRequest({ method: "POST", url, body: text }, proof, privateKey, opts);
  return new Request(url, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: text });
}
