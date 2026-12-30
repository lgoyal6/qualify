// Scores eval/compiled.txt against the doctors' labels. No model, no network. Usage: node eval/run.mjs [--misses]
import { readFileSync } from "node:fs";
import { parseRule } from "../core/dsl.mjs";
import { scoreItem, varsIn } from "../core/score.mjs";
const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
const labels = JSON.parse(read("./labels.json"));
const criteria = new Map(JSON.parse(read("./blind.json")).flatMap((p) => p.criteria.map((c) => [String(c.id), { ...c, pair: p.id, note: p.note }])));
const truth = { "not excluded": "pass", included: "pass", excluded: "block", "not included": "block", "not enough information": "unknown", "not applicable": "n/a" };

function parseAnswers(s) {
  const a = {};
  for (const tok of s.split(/\s+/).filter(Boolean)) {
    const [k, v] = tok.split("=");
    if (v !== undefined) a[k] = Number(v); else if (k[0] === "!") a[k.slice(1)] = false; else a[k] = true;
  }
  return a;
}
const words = (s) => new Set((s.toLowerCase().match(/[a-z]{5,}/g) ?? []).filter((w) => !/^(patient|patients|study|trial|years|older|history|within|prior|informed|consent)$/.test(w)));
// Baseline: any shared medical-looking word counts as "present"; no overlap counts as "absent".
const keyword = (c) => { const n = words(c.note); const hit = [...words(c.text)].some((w) => n.has(w)); return (c.kind === "inclusion") === hit ? "pass" : "block"; };

const rows = []; let answers = {};
for (const line of read("./compiled.txt").split("\n")) {
  if (!line.trim() || line[0] === "#" && line[1] !== "#") continue;
  if (line.startsWith("## ")) { answers = parseAnswers(line.slice(6)); continue; }
  const [, id, src] = line.match(/^(\d+): (.+)$/);
  const c = criteria.get(id); if (!c) throw new Error(`No criterion ${id}`);
  const rule = parseRule(src); varsIn(rule);
  rows.push({ id, pair: c.pair, kind: c.kind, text: c.text, compiled: !!rule, got: scoreItem({ ...c, rule }, answers), base: keyword(c), yes: "pass", want: truth[labels[id]] });
}
const judged = rows.filter((r) => r.want !== "n/a");
const pct = (a, b) => `${a}/${b}` + (b ? ` (${Math.round((100 * a) / b)}%)` : "");
const n = (f, xs = judged) => xs.filter(f).length;
const report = (k) => ({
  "agrees with doctors": pct(n((r) => r[k] === r.want), judged.length),
  "doctor-confirmed blockers caught": pct(n((r) => r.want === "block" && r[k] === "block"), n((r) => r.want === "block")),
  "blockers wrongly passed": pct(n((r) => r.want === "block" && r[k] === "pass"), n((r) => r.want === "block")),
  "false blocks": pct(n((r) => r[k] === "block" && r.want !== "block"), n((r) => r[k] === "block")),
  "left unknown": pct(n((r) => r[k] === "unknown"), judged.length),
});
console.log(`${rows.length} criteria, ${new Set(rows.map((r) => r.pair)).size} patient-trial pairs, ${rows.length - judged.length} marked not applicable by doctors and left out, ${n((r) => !r.compiled, rows)} not compiled`);
console.table({ Qualify: report("got"), "Keyword baseline": report("base"), "Always say pass": report("yes") });
if (process.argv.includes("--page")) {
  const { writeFileSync } = await import("node:fs");
  const table = Object.entries({ Qualify: report("got"), "Keyword matching": report("base"), "Always saying it fits": report("yes") });
  const cols = Object.keys(table[0][1]);
  const lines = judged.filter((r) => r.got !== r.want && (r.got === "block" || r.want === "block")).map((r) => `<tr><td>${r.text.slice(0, 160).replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</td><td>${{ pass: "Fits", block: "Rules out", unknown: "Unknown" }[r.got]}</td><td>${{ pass: "Fits", block: "Rules out", unknown: "Not enough information" }[r.want]}</td></tr>`).join("\n");
  const html = read("./accuracy.template.html").replace("{{HEAD}}", cols.map((c) => `<th scope="col">${c[0].toUpperCase() + c.slice(1)}</th>`).join("")).replace("{{ROWS}}", table.map(([k, v]) => `<tr><th scope="row">${k}</th>${cols.map((c) => `<td>${v[c]}</td>`).join("")}</tr>`).join("\n"))
    .replace("{{MISSES}}", lines).replaceAll("{{N}}", judged.length).replaceAll("{{PAIRS}}", new Set(rows.map((r) => r.pair)).size).replaceAll("{{BLOCKERS}}", n((r) => r.want === "block")).replaceAll("{{WRONG}}", n((r) => r.want === "block" && r.got === "pass")).replaceAll("{{SKIPPED}}", rows.length - judged.length);
  writeFileSync(new URL("../site/accuracy.html", import.meta.url), html);
}
const conf = {}; for (const r of judged) ((conf[`doctor: ${r.want}`] ??= { pass: 0, block: 0, unknown: 0 })[r.got]++);
console.table(conf);
if (process.argv.includes("--misses")) for (const r of judged.filter((r) => r.got !== r.want && (r.got === "block" || r.want === "block"))) console.log(r.pair, r.id, r.kind, "| ours", r.got, "| doctor", r.want, "|", r.text.slice(0, 130));
