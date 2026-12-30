// Three-valued eligibility scoring. No model runs here.
// A checklist item: { id, kind: "inclusion"|"exclusion", text, rule }
// A rule: {all:[..]} | {any:[..]} | {not: rule} | {var, op, value} | null (nobody could turn it into a question)
// Results: "pass" | "block" | "unknown". Anything missing or malformed is "unknown", never "pass".

// Stands for the part of a criterion only the study team can judge. It is never asked, so it is always unknown:
// "t2d & team" can rule someone out, but can never count as passed.
export const TEAM = "team";
const known = (v) => v !== undefined && v !== null && v !== "" && v !== "unknown";

function atom({ var: name, op, value }, answers) {
  const a = Object.hasOwn(answers, name) ? answers[name] : undefined;
  if (!known(a)) return null;
  if (op === "is") return typeof a === typeof value ? a === value : null;
  if (typeof a !== "number" || !Number.isFinite(a) || typeof value !== "number") return null;
  switch (op) {
    case "<": return a < value;
    case "<=": return a <= value;
    case ">": return a > value;
    case ">=": return a >= value;
    default: return null;
  }
}

/** Kleene logic: true, false, or null when the answers do not settle it. */
export function evaluate(rule, answers) {
  if (!rule || typeof rule !== "object") return null;
  if (Array.isArray(rule.all)) {
    if (!rule.all.length) return null;
    const r = rule.all.map((x) => evaluate(x, answers));
    return r.includes(false) ? false : r.includes(null) ? null : true;
  }
  if (Array.isArray(rule.any)) {
    if (!rule.any.length) return null;
    const r = rule.any.map((x) => evaluate(x, answers));
    return r.includes(true) ? true : r.includes(null) ? null : false;
  }
  if ("not" in rule) {
    const r = evaluate(rule.not, answers);
    return r === null ? null : !r;
  }
  return typeof rule.var === "string" ? atom(rule, answers) : null;
}

export function scoreItem(item, answers) {
  const r = evaluate(item.rule, answers);
  if (r === null || (item.kind !== "inclusion" && item.kind !== "exclusion")) return "unknown";
  return (item.kind === "inclusion") === r ? "pass" : "block";
}

/** One block rules the trial out. "likely" still lists what the study team must confirm. */
export function scoreTrial(items, answers) {
  const results = items.map((item) => ({ id: item.id, kind: item.kind, text: item.text, result: scoreItem(item, answers) }));
  const count = (k) => results.filter((r) => r.result === k).length;
  const pass = count("pass"), block = count("block"), unknown = count("unknown");
  const verdict = block ? "ruled_out" : pass > 0 && unknown <= results.length / 2 ? "likely" : "not_enough_information";
  return { verdict, pass, block, unknown, total: results.length, results };
}

export function varsIn(rule, out = new Set()) {
  if (!rule || typeof rule !== "object") return out;
  for (const r of rule.all ?? rule.any ?? []) varsIn(r, out);
  if (rule.not) varsIn(rule.not, out);
  if (typeof rule.var === "string") out.add(rule.var);
  return out;
}

/** Problems that make a compiled rule untrustworthy. Every number must appear in the source text. */
export function ruleProblems(rule, vars, text) {
  const bad = [];
  const roman = { I: 1, II: 2, III: 3, IV: 4 };
  const stages = [...text.matchAll(/stage (IV|I{1,3})(?:-(IV|I{1,3}))?/gi)].flatMap((m) => [m[1], m[2]]).filter(Boolean).map((r) => roman[r.toUpperCase()]);
  const nums = new Set(stages.concat((text.replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)?/g) ?? []).map(Number)));
  (function walk(r) {
    if (!r || typeof r !== "object") return bad.push("empty rule");
    const keys = ["all", "any", "not", "var"].filter((k) => k in r);
    if (keys.length !== 1) return bad.push("rule must have exactly one of all, any, not, var");
    if (keys[0] === "all" || keys[0] === "any") {
      if (!Array.isArray(r[keys[0]]) || !r[keys[0]].length) return bad.push("empty group");
      return r[keys[0]].forEach(walk);
    }
    if (keys[0] === "not") return walk(r.not);
    if (r.var === TEAM) return;
    const v = Object.hasOwn(vars, r.var) ? vars[r.var] : null;
    if (!v) return bad.push(`unknown variable ${r.var}`);
    if (v.type === "yesno") { if (r.op !== "is" || typeof r.value !== "boolean") bad.push(`${r.var}: yes/no needs is true/false`); }
    else if (v.type === "number") {
      if (!["<", "<=", ">", ">="].includes(r.op) || typeof r.value !== "number") bad.push(`${r.var}: number needs a comparison`);
      else if (!nums.has(r.value)) bad.push(`${r.var}: ${r.value} is not in the source text`);
    } else bad.push(`${r.var}: bad type`);
  })(rule);
  return bad;
}
