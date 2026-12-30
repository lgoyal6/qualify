// Builds the blinded evaluation set. The labels go to a separate file that is only read by eval/run.mjs.
// Sampling: every patient-trial pair with at least one doctor-confirmed blocker, plus the same number without one,
// ordered by hash so the two groups cannot be told apart.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const rows = JSON.parse(readFileSync(new URL("../.agent-work/labels/all.json", import.meta.url)));
const h = (s) => createHash("sha256").update("qualify-v1:" + s).digest("hex");
const pairs = new Map();
for (const r of rows) {
  const k = `${r.patient_id}|${r.trial_id}`;
  if (!pairs.has(k)) pairs.set(k, []);
  if (r.criterion_text?.trim()) pairs.get(k).push(r);
}
const blocks = (r) => ["excluded", "not included"].includes(r.expert_eligibility);
const all = [...pairs].sort(([a], [b]) => (h(a) < h(b) ? -1 : 1));
const withB = all.filter(([, rs]) => rs.some(blocks)), without = all.filter(([, rs]) => !rs.some(blocks));
const pick = [...withB, ...without.slice(0, withB.length)].sort(([a], [b]) => (h("mix" + a) < h("mix" + b) ? -1 : 1));
const blind = [], labels = {};
pick.forEach(([, rs], i) => {
  const id = `P${String(i + 1).padStart(2, "0")}`;
  blind.push({ id, trial: rs[0].trial_id, title: rs[0].trial_title, note: rs[0].note, criteria: rs.map((r) => ({ id: r.annotation_id, kind: r.criterion_type, text: r.criterion_text })) });
  for (const r of rs) labels[r.annotation_id] = r.expert_eligibility;
});
writeFileSync(new URL("./blind.json", import.meta.url), JSON.stringify(blind, null, 1));
writeFileSync(new URL("./labels.json", import.meta.url), JSON.stringify(labels));
console.log({ totalPairs: all.length, sampledPairs: pick.length, criteria: Object.keys(labels).length, patients: new Set(pick.map(([k]) => k.split("|")[0])).size, chars: JSON.stringify(blind).length });
