// Shared memory for permissions: what was cancelled, how often each was used, which signed requests were seen.
// A signature alone cannot answer any of those. The Durable Object runs one request at a time, so checks cannot race.

export function decide(state, { jti, maxUses }) {
  if (state.revoked) return "revoked";
  if (state.seen.includes(jti)) return "replayed";
  if (state.seen.length >= maxUses) return "used_up";
  state.seen.push(jti);
  return "ok";
}
const fresh = () => ({ revoked: false, seen: [] });

/** Local development and tests. */
export function memoryLedger() {
  const all = new Map();
  const get = (id) => all.get(id) ?? all.set(id, fresh()).get(id);
  return {
    use: async (id, use) => decide(get(id), use),
    revoke: async (id) => { get(id).revoked = true; },
  };
}

/** Cloudflare: one object per permission. It stores request ids only, never health data, and deletes itself after expiry. */
export class PermissionLedger {
  constructor(ctx) { this.storage = ctx.storage; }
  async fetch(request) {
    const { op, use, exp } = await request.json();
    const state = (await this.storage.get("state")) ?? fresh();
    let result = "ok";
    if (op === "revoke") state.revoked = true; else result = decide(state, use);
    await this.storage.put("state", state);
    await this.storage.setAlarm((exp + 3600) * 1000);
    return Response.json({ result });
  }
  async alarm() { await this.storage.deleteAll(); }
}
export function durableLedger(namespace) {
  const call = async (id, body) => {
    const r = await namespace.get(namespace.idFromName(id)).fetch("https://ledger/", { method: "POST", body: JSON.stringify(body) });
    if (!r.ok) throw new Error("ledger unavailable");
    return (await r.json()).result;
  };
  return { use: (id, use, exp) => call(id, { op: "use", use, exp }), revoke: (id, exp) => call(id, { op: "revoke", exp }) };
}
