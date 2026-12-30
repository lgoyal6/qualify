// Compact rule notation used in checklist sources: "age >= 18 & (copd | asthma) & !pregnant". "-" means not compiled.
export function parseRule(src) {
  if (src.trim() === "-") return null;
  const t = src.match(/\s*(>=|<=|[<>&|!()]|-?\d+(?:\.\d+)?|[a-z][a-z0-9_]*)/gy) ?? [];
  if (t.join("").trim() !== src.trim()) throw new Error(`Cannot read rule: ${src}`);
  const toks = t.map((x) => x.trim());
  let i = 0;
  const group = (op, key, next) => {
    const xs = [next()];
    while (toks[i] === op) { i++; xs.push(next()); }
    return xs.length > 1 ? { [key]: xs } : xs[0];
  };
  const or = () => group("|", "any", and);
  const and = () => group("&", "all", unary);
  const unary = () => {
    if (toks[i] === "!") { i++; return { not: unary() }; }
    if (toks[i] === "(") { i++; const r = or(); if (toks[i++] !== ")") throw new Error(`Missing ) in ${src}`); return r; }
    const name = toks[i++];
    if (!/^[a-z]/.test(name ?? "")) throw new Error(`Expected a name in ${src}`);
    if ([">=", "<=", ">", "<"].includes(toks[i])) {
      const op = toks[i++], value = Number(toks[i++]);
      if (!Number.isFinite(value)) throw new Error(`Expected a number in ${src}`);
      return { var: name, op, value };
    }
    return { var: name, op: "is", value: true };
  };
  const r = or();
  if (i !== toks.length) throw new Error(`Unexpected "${toks[i]}" in ${src}`);
  return r;
}
