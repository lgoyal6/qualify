import test from "node:test";
import assert from "node:assert/strict";
import { evaluate, scoreItem, scoreTrial, ruleProblems, varsIn } from "../core/score.mjs";

const preg = { id: "e1", kind: "exclusion", text: "Pregnant", rule: { var: "pregnant", op: "is", value: true } };
const a1c = { id: "i1", kind: "inclusion", text: "HbA1c 7.0 to 10.5%", rule: { all: [{ var: "a1c", op: ">=", value: 7 }, { var: "a1c", op: "<=", value: 10.5 }] } };

test("a missing answer is unknown for both kinds, never a pass", () => {
  for (const a of [{}, { pregnant: null }, { pregnant: "unknown" }, { pregnant: "" }]) assert.equal(scoreItem(preg, a), "unknown");
  assert.equal(scoreItem(a1c, {}), "unknown");
});
test("exclusion and inclusion point opposite ways", () => {
  assert.equal(scoreItem(preg, { pregnant: true }), "block");
  assert.equal(scoreItem(preg, { pregnant: false }), "pass");
  assert.equal(scoreItem(a1c, { a1c: 7 }), "pass");
  assert.equal(scoreItem(a1c, { a1c: 10.6 }), "block");
});
test("wrong types, prototype names and uncompiled rules stay unknown", () => {
  assert.equal(scoreItem(a1c, { a1c: "8" }), "unknown");
  assert.equal(scoreItem(preg, { pregnant: "no" }), "unknown");
  assert.equal(scoreItem({ ...preg, rule: { var: "toString", op: "is", value: true } }, {}), "unknown");
  assert.equal(scoreItem({ ...preg, rule: null }, { pregnant: false }), "unknown");
  assert.equal(scoreItem({ ...preg, kind: "other" }, { pregnant: false }), "unknown");
});
test("groups settle early only when the answers really settle them", () => {
  const x = { var: "x", op: "is", value: true }, y = { var: "y", op: "is", value: true };
  assert.equal(evaluate({ any: [x, y] }, { x: true }), true);
  assert.equal(evaluate({ any: [x, y] }, { x: false }), null);
  assert.equal(evaluate({ all: [x, y] }, { x: false }), false);
  assert.equal(evaluate({ not: { all: [x, y] } }, { x: true }), null);
  assert.equal(evaluate({ all: [] }, {}), null);
});
test("one block rules out; mostly unknown is not a match", () => {
  assert.equal(scoreTrial([preg, a1c], { pregnant: true, a1c: 8 }).verdict, "ruled_out");
  assert.equal(scoreTrial([preg, a1c], { pregnant: false, a1c: 8 }).verdict, "likely");
  assert.equal(scoreTrial([preg, a1c, { ...a1c, rule: null }, { ...a1c, rule: null }, { ...a1c, rule: null }], { pregnant: false, a1c: 8 }).verdict, "not_enough_information");
  assert.equal(scoreTrial([], {}).verdict, "not_enough_information");
});
test("a threshold the source never states is rejected", () => {
  const vars = { a1c: { type: "number" }, p: { type: "number" } };
  assert.deepEqual(ruleProblems(a1c.rule, vars, a1c.text), []);
  assert.equal(ruleProblems({ var: "a1c", op: ">=", value: 6.5 }, vars, a1c.text).length, 1);
  assert.deepEqual(ruleProblems({ var: "p", op: ">=", value: 100000 }, vars, "platelets at least 100,000"), []);
  assert.deepEqual(ruleProblems({ var: "a1c", op: "<=", value: 3 }, vars, "clinical stage I-III"), []);
  assert.equal(ruleProblems({ var: "a1c", op: "<=", value: 4 }, vars, "clinical stage I-III").length, 1);
  assert.equal(ruleProblems({ var: "nope", op: "is", value: true }, vars, "").length, 1);
  assert.deepEqual([...varsIn({ any: [a1c.rule, { not: preg.rule }] })], ["a1c", "pregnant"]);
});
test("the study-team part can block but never pass", () => {
  const item = { kind: "inclusion", rule: { all: [{ var: "t2d", op: "is", value: true }, { var: "team", op: "is", value: true }] } };
  assert.equal(scoreItem(item, { t2d: false }), "block");
  assert.equal(scoreItem(item, { t2d: true }), "unknown");
});
