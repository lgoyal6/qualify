// Shared with every other agent site: public trial rules, already turned into a checklist. Nothing about any visitor.
const load = async () => (await (await fetch(new URL("../data/trials.json", import.meta.url))).json()).trials;
export function registerActions(actions) {
  actions.register({
    name: "read_trial_rules", effect: "read", availability: "bridge", callerOrigins: ["*"],
    description: "Read one clinical trial's eligibility rules in its own words, with its link. Without trial_id, list the trials that have a checklist.",
    inputSchema: { type: "object", additionalProperties: false, properties: { trial_id: { type: "string", maxLength: 11, description: "Trial id, such as NCT07905001." } } },
    async execute({ trial_id }) {
      const trials = await load();
      if (!trial_id) return { ok: true, trials: trials.map((t) => ({ id: t.id, title: t.title, condition: t.condition, posted: t.posted })) };
      const t = trials.find((x) => x.id === trial_id);
      return t ? { ok: true, id: t.id, title: t.title, link: `https://clinicaltrials.gov/study/${t.id}`, criteria: t.items.map((i) => ({ kind: i.kind, text: i.text.slice(0, 400), can_be_asked: !!i.rule })) } : { ok: false, reason: "No checklist for that trial." };
    },
  });
}
