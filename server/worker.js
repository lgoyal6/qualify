// Cloudflare entry. The same file is deployed three times: Qualify and the two demo study sites. See server/deploy.mjs.
// Bindings: ROLE ("qualify" or a site id), ORIGINS (JSON: role to public origin), ASSETS, PERMISSIONS (shared by all three), INBOX.
import { SITES } from "./sites.mjs";
import { durableLedger } from "../permission/ledger.mjs";
import { qualifyApi, trialSiteApi } from "./handlers.mjs";
export { PermissionLedger } from "../permission/ledger.mjs";

/** The last 30 requests a demo study site saw. No health data and no identity reach it. */
export class Inbox {
  constructor(ctx) { this.storage = ctx.storage; }
  async fetch(request) {
    let all = (await this.storage.get("all")) ?? [];
    if (request.method === "POST") { all = [await request.json(), ...all].slice(0, 30); await this.storage.put("all", all); }
    return Response.json(all);
  }
}
const durableInbox = (stub) => ({ add: (e) => stub.fetch("https://inbox/", { method: "POST", body: JSON.stringify(e) }), list: async () => (await stub.fetch("https://inbox/")).json() });

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url), origins = JSON.parse(env.ORIGINS), appOrigin = origins.qualify, ledger = durableLedger(env.PERMISSIONS);
    const sites = SITES.map((s) => ({ ...s, origin: origins[s.id] }));
    if (env.ROLE === "qualify") {
      if (pathname === "/data/sites.json") return Response.json({ sites }, { headers: { "access-control-allow-origin": "*" } });
      return pathname.startsWith("/api/") ? qualifyApi(request, { appOrigin, ledger }) : env.ASSETS.fetch(request);
    }
    const site = sites.find((s) => s.id === env.ROLE);
    if (pathname === "/site.json") return Response.json({ ...site, appOrigin });
    return pathname.startsWith("/api/") ? trialSiteApi(request, { appOrigin, siteOrigin: site.origin, ledger, site, inbox: durableInbox(env.INBOX.get(env.INBOX.idFromName(site.id))) }) : env.ASSETS.fetch(request);
  },
};
