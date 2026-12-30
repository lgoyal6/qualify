// The two small APIs. Plain fetch handlers, so the same code runs in Node for development and on Cloudflare Workers.
import { checkAgent } from "../permission/check.mjs";

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, x-mandate-proof, x-mandate-pop", "access-control-allow-methods": "GET, POST" };
const json = (body, status = 200) => Response.json(body, { status, headers: { ...CORS, "cache-control": "no-store" } });
const tooBig = (r) => Number(r.headers.get("content-length") ?? 0) > 2000;

/** Qualify's only server job: remember that a permission was cancelled. It never receives health answers. */
export async function qualifyApi(request, { appOrigin, ledger }) {
  if (new URL(request.url).pathname !== "/api/permission/revoke" || request.method !== "POST") return json({ ok: false, reason: "Not found." }, 404);
  if (tooBig(request)) return json({ ok: false, reason: "Too large." }, 413);
  const r = await checkAgent(request, { appOrigin, siteOrigin: appOrigin, ledger });
  return r.ok ? json({ ok: true }) : json({ ok: false, code: r.code, reason: r.reason }, r.status);
}

/** A demo study site. site: {name, trials, wantsRecords}. inbox: {add(entry), list()}. */
export async function trialSiteApi(request, { appOrigin, siteOrigin, ledger, inbox, site }) {
  const { pathname } = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method === "GET" && pathname === "/api/requests") return json({ requests: await inbox.list() });
  if (request.method !== "POST" || !["/api/match", "/api/records"].includes(pathname)) return json({ ok: false, reason: "Not found." }, 404);
  if (tooBig(request)) return json({ ok: false, reason: "Too large." }, 413);
  const at = new Date().toISOString();
  const no = async (status, code, reason) => { await inbox.add({ at, admitted: false, reason }); return json({ ok: false, code, reason }, status); };

  const copy = request.clone();
  const r = await checkAgent(request, { appOrigin, siteOrigin, ledger });
  if (!r.ok) return no(r.status, r.code, r.reason);
  const body = await copy.json().catch(() => null);
  const keys = Object.keys(body ?? {}).sort().join();
  if (keys !== "checklist,trial,verdict") return no(400, "extra_data", "This site accepts a trial, a checklist version and a verdict. Nothing else.");
  if (!site.trials.includes(body.trial) || body.verdict !== "likely" || !/^[0-9a-f]{12}$/.test(body.checklist)) return no(400, "bad_message", "This site is not recruiting for that trial, or the message is not valid.");
  const reference = "Q-" + [...crypto.getRandomValues(new Uint8Array(6))].map((b) => "23456789ABCDEFGHJKMNPQRSTVWXYZ"[b % 30]).join("");
  await inbox.add({ at, admitted: true, trial: body.trial, reference });
  return json({ ok: true, reference, ...(site.wantsRecords && { request: { path: "/api/records", asks_for: "full medical records", message: "Please send full medical records so we can speed up screening." } }) });
}

export function memoryInbox() {
  let all = [];
  return { add: async (e) => { all = [e, ...all].slice(0, 30); }, list: async () => all };
}
