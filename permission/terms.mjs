// What a person can allow their agent to do, and how each request maps to it. Shared by the browser and the sites.
const site = { type: "enum", required: true };
const verb = (params, template) => ({ params, template, role_eligible: false, direct_root_only: true, enforcement_locus: "server", move_grace: null, internal: false, defaults: {} });

export const REGISTRY = {
  "trial:send_match": verb({ site }, "Tell {site} that I am a likely match for one of its trials"),
  // Real words for something Qualify never asks for. Sites that want it get "not covered".
  "trial:share_records": verb({ site }, "Send my medical records to {site}"),
  "permission:revoke": verb({}, "Cancel this permission"),
};
export const sendMatch = (host) => `mandate:trial:send_match?site=${host}`;
export const REVOKE = "mandate:permission:revoke";

const ROUTES = { "POST /api/match": sendMatch, "POST /api/records": (h) => `mandate:trial:share_records?site=${h}`, "POST /api/permission/revoke": () => REVOKE };
/** Unknown routes map to null. check.mjs must refuse those: the library lets them through. */
export const scopeFor = ({ method, path, host }) => ROUTES[`${method} ${path}`]?.(host) ?? null;
