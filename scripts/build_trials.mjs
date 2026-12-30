// Turns data/checklists.txt plus the trials' own text into site/data/trials.json.
// Every eligibility line of every trial ends up in the output: compiled, or marked for the study team.
// Usage: node scripts/build_trials.mjs [--fetch]   (--fetch downloads a fresh copy from ClinicalTrials.gov)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parseRule } from "../core/dsl.mjs";
import { ruleProblems } from "../core/score.mjs";
import { DERIVED, QUESTIONS } from "../data/questions.mjs";
import { sourceText } from "../lib/registry.mjs";
const at = (p) => new URL(`../${p}`, import.meta.url);
const vars = { ...QUESTIONS, ...DERIVED };

const blocks = readFileSync(at("data/checklists.txt"), "utf8").split("\n## ").slice(1).map((b) => {
  const [head, ...lines] = b.trim().split("\n");
  const [id, condition] = head.split(" ");
  return { id, condition, entries: lines.map((l) => { const i = l.indexOf(" :: "); return { src: l.slice(0, i), words: l.slice(i + 4), used: 0 }; }) };
});
const snapshot = at("data/source_trials.json");
if (process.argv.includes("--fetch") || !existsSync(snapshot)) {
  const url = `https://clinicaltrials.gov/api/v2/studies?filter.ids=${blocks.map((b) => b.id).join(",")}&pageSize=100`;
  const { studies } = await (await fetch(url)).json();
  const slim = studies.map(({ protocolSection: p }) => ({
    id: p.identificationModule.nctId, title: p.identificationModule.briefTitle, sponsor: p.sponsorCollaboratorsModule.leadSponsor.name,
    status: p.statusModule.overallStatus, posted: p.statusModule.studyFirstPostDateStruct.date, updated: p.statusModule.lastUpdatePostDateStruct.date,
    contact: p.contactsLocationsModule?.centralContacts?.[0] ?? null, eligibility: p.eligibilityModule,
    places: [...new Set((p.contactsLocationsModule?.locations ?? []).filter((l) => l.country === "United States").map((l) => `${l.city}, ${l.state}`))],
  }));
  writeFileSync(snapshot, JSON.stringify({ fetched: new Date().toISOString(), studies: slim }, null, 1) + "\n");
}
const { fetched, studies } = JSON.parse(readFileSync(snapshot));

const clean = (s) => s.replace(/\\([<>\[\]^*.\-_~=])/g, "$1").replace(/\s+/g, " ").replace(/^(?:[-*°]\s*|\d+[.\\]*\s+|\d+\.\s*)+/, "").trim();
const problems = [];
const trials = blocks.map(({ id, condition, entries }) => {
  const s = studies.find((x) => x.id === id);
  if (!s) { problems.push(`${id}: not found`); return null; }
  let kind = "inclusion"; const items = [];
  const add = (k, text, src) => {
    const rule = src === undefined ? null : parseRule(src);
    if (rule) for (const p of ruleProblems(rule, vars, text)) problems.push(`${id}: ${p} | ${text.slice(0, 80)}`);
    items.push({ id: `${id}-${items.length + 1}`, kind: k, text, rule });
  };
  // Age limits also live in the registry's own fields.
  const years = (v) => (v ? Number(v.match(/^(\d+) Years$/)?.[1] ?? problems.push(`${id}: age ${v}`)) : null);
  const min = years(s.eligibility.minimumAge), max = years(s.eligibility.maximumAge);
  const range = [min && `age >= ${min}`, max && `age <= ${max}`].filter(Boolean).join(" & ");
  if (range) add("inclusion", `Ages eligible: ${[min && `${min} years or older`, max && `up to ${max} years`].filter(Boolean).join(", ")}`, range);
  for (const raw of s.eligibility.eligibilityCriteria.split("\n")) {
    const text = clean(raw);
    if (!text) continue;
    if (/^exclusion criteria/i.test(text)) { kind = "exclusion"; continue; }
    if (/^inclusion criteria/i.test(text)) continue;
    const hits = entries.filter((e) => text.includes(e.words));
    if (hits.length > 1) problems.push(`${id}: two rules for one line | ${text.slice(0, 80)}`);
    const [e] = hits;
    if (e) e.used++;
    if (e?.src === "~" || (!e && /:$/.test(text))) continue;
    add(kind, text, e?.src === "-" ? undefined : e?.src);
  }
  for (const e of entries) if (e.used !== 1) problems.push(`${id}: matched ${e.used} lines | ${e.words}`);
  const { eligibility, ...meta } = s;
  const version = createHash("sha256").update(JSON.stringify(items)).digest("hex").slice(0, 12);
  return { ...meta, condition, version, sourceHash: createHash("sha256").update(sourceText(eligibility)).digest("hex"), items };
});
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
mkdirSync(at("site/data"), { recursive: true });
writeFileSync(at("site/data/trials.json"), JSON.stringify({ fetched, trials }, null, 1) + "\n");
for (const t of trials) console.log(t.id, t.status, t.posted, `${t.items.filter((i) => i.rule).length}/${t.items.length} lines askable`, t.contact ? "contact" : "no contact", `${t.places.length} US places`);
