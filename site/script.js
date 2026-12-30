// The page: questions, matches, the permission and the agent that uses it. Health answers never leave this file's
// storage in the visitor's browser. The only outgoing messages are built in deliver() and revoke().
import { agentRequest, approve, createAgentKey, createPasskey, DERIVED, derive, draftPermission, liveStatus, newestTrials, QUESTIONS, scoreTrial, TEAM, varsIn } from "./lib.js";

const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null)); return e; };
const CONDITIONS = { breast_cancer: "Breast cancer", type_2_diabetes: "Type 2 diabetes" };
const VERDICTS = { likely: "Likely match", not_enough_information: "Not enough information yet", ruled_out: "Ruled out by your answers" };
const RESULTS = { pass: "Fits", block: "Rules you out", unknown: "Study team to check" };
const REPLAY_TRIAL = "NCT07905001";
const CHECK_EVERY_MINUTES = 15;
const EXAMPLE = { condition: "breast_cancer", age: 52, female: true, stage: 4, hr_positive: true, her2_positive: false, ecog: 1, can_attend: true, tissue_ok: true, pregnant: false, breastfeeding: false, contraception_ok: true, brain_mets_unstable: false, serious_illness: false, heart_disease: false, other_trial: false, progressed: true };
const date = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const time = (ms) => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** One record in IndexedDB. It can hold the agent's signing key without ever exposing the key itself. */
const store = {
  open: () => new Promise((ok, no) => { const r = indexedDB.open("qualify", 1); r.onupgradeneeded = () => r.result.createObjectStore("s"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }),
  async run(mode, f) { const db = await this.open(); return new Promise((ok, no) => { const r = f(db.transaction("s", mode).objectStore("s")); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
  load() { return this.run("readonly", (s) => s.get("state")); },
  save(v) { return this.run("readwrite", (s) => s.put(v, "state")); },
};
const empty = () => ({ answers: {}, example: false, replayed: false, permission: null, sent: {}, log: [], references: {} });

export class Page {
  constructor(trials, sites, fetched) { this.trials = trials; this.sites = sites; this.fetched = fetched; this.state = empty(); this.busy = false; this.newest = null; }

  static async start() {
    const [{ trials, fetched }, { sites }] = await Promise.all(["data/trials.json", "data/sites.json"].map(async (u) => (await fetch(u)).json()));
    const page = new Page(trials, sites, fetched);
    try { page.state = { ...empty(), ...(await store.load()) }; } catch { page.storageOff = true; }
    for (const site of sites) $(`[data-site="${site.id}"]`).href = site.origin + "/";
    page.wire(); page.render();
    setInterval(() => page.permissionStatus() === "active" && page.checkNow().catch(() => {}), CHECK_EVERY_MINUTES * 60000);
    return page;
  }

  // ---- reading
  siteFor(id) { return this.sites.find((s) => s.trials.includes(id)); }
  trial(id) { return this.visibleTrials().find((t) => t.id === id); }
  visibleTrials() {
    const s = this.state;
    return this.trials.filter((t) => t.condition === s.answers.condition && !(s.example && !s.replayed && t.id === REPLAY_TRIAL));
  }
  score(t) { return scoreTrial(t.items, derive(this.state.answers)); }
  permissionStatus() {
    const p = this.state.permission;
    return !p ? "none" : p.revoked ? "cancelled" : p.proof.root.request.exp * 1000 < Date.now() ? "expired" : "active";
  }
  /** Unanswered questions, the ones that settle the most open trials first. */
  nextQuestions() {
    const given = this.state.answers, known = derive(given), votes = new Map();
    for (const t of this.visibleTrials()) {
      const { verdict, results } = this.score(t);
      if (verdict === "ruled_out") continue;
      const wanted = new Set();
      t.items.forEach((item, i) => { if (results[i].result === "unknown") for (const v of varsIn(item.rule)) if (v !== TEAM) for (const q of DERIVED[v]?.from ?? [v]) wanted.add(q); });
      for (const q of wanted) if (QUESTIONS[q] && !(q in given) && !(q in known)) votes.set(q, (votes.get(q) ?? 0) + 1);
    }
    const order = Object.keys(QUESTIONS);
    return [...votes].sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0])).map(([id]) => id);
  }
  /** What the assistant may see: never an answer, only results the visitor can also see on the page. */
  getState() {
    const list = this.visibleTrials().map((t) => { const s = this.score(t); return { id: t.id, title: t.title, sponsor: t.sponsor, result: VERDICTS[s.verdict], fits: s.pass, for_study_team: s.unknown, demo_site: this.siteFor(t.id)?.name, sent: !!this.state.sent[t.id] }; });
    const p = this.state.permission;
    return {
      condition: CONDITIONS[this.state.answers.condition] ?? "not chosen", questions_answered: Object.keys(this.state.answers).filter((k) => k !== "condition").length,
      next_question: QUESTIONS[this.nextQuestions()[0]]?.ask ?? null, trials: list,
      permission: { status: this.permissionStatus(), ...(p && { sites: p.siteIds.map((i) => this.sites.find((s) => s.id === i).name), ends: time(p.proof.root.request.exp * 1000), limit: p.proof.root.request.max_uses }) },
      facts: $("#facts").textContent.replace(/\s+/g, " ").trim(), checklists_checked: date(this.fetched.slice(0, 10)),
    };
  }
  checklist(id) {
    if (!id) return { ok: true, trials: this.trials.map((t) => ({ id: t.id, title: t.title, condition: CONDITIONS[t.condition], posted: t.posted })) };
    const t = this.trials.find((x) => x.id === id);
    return t ? { ok: true, id, title: t.title, link: `https://clinicaltrials.gov/study/${id}`, criteria: t.items.map((i) => ({ kind: i.kind, text: i.text.slice(0, 400), can_be_asked: !!i.rule })) } : { ok: false, reason: "That trial is not on this page." };
  }

  // ---- changing
  async commit() { this.render(); try { await store.save(this.state); } catch { this.storageOff = true; } }
  log(text, kind = "info", at = null) { this.state.log = [{ at: at ?? time(Date.now()), text, kind }, ...this.state.log].slice(0, 40); }
  setCondition(c) {
    if (!CONDITIONS[c]) return { ok: false, reason: "Choose breast cancer or type 2 diabetes." };
    this.state.answers = { ...this.state.answers, condition: c }; this.newest = null; this.commit(); return { ok: true };
  }
  answer(id, value) {
    const q = QUESTIONS[id];
    const ok = value === "unknown" || (q?.type === "yesno" ? typeof value === "boolean" : q?.options ? value in q.options : Number.isFinite(value) && value >= q?.min && value <= q?.max);
    if (!ok) return { ok: false, reason: q?.options || q?.type === "yesno" ? "Choose one of the answers." : `Enter a number from ${q.min} to ${q.max}.` };
    this.state.answers = { ...this.state.answers, [id]: value }; this.commit(); return { ok: true };
  }
  clearAnswer(id) { const { [id]: _, ...rest } = this.state.answers; this.state.answers = rest; this.commit(); }
  async deleteEverything() {
    if (this.permissionStatus() === "active") { const r = await this.revoke(); if (!r.ok) return r; }
    this.state = empty(); this.newest = null; await this.commit(); return { ok: true };
  }
  clearAnswers() { this.state = { ...empty(), permission: this.state.permission, passkey: this.state.passkey }; this.newest = null; this.commit(); }
  loadExample() { this.state = { ...empty(), example: true, answers: { ...EXAMPLE }, permission: this.state.permission, passkey: this.state.passkey }; this.commit(); }

  async sign({ siteIds, hours, maxUses }) {
    if (!siteIds.length) return { ok: false, reason: "Choose at least one study site." };
    if (!window.PublicKeyCredential) return { ok: false, reason: "This browser does not support passkeys. Try a current version of Chrome, Safari, Edge or Firefox." };
    try {
      const passkey = this.state.passkey ?? await createPasskey(location.hostname);
      this.state.passkey = passkey; await store.save(this.state);
      const agent = await createAgentKey();
      const terms = draftPermission({ agentJwk: agent.publicJwk, hosts: siteIds.map((i) => new URL(this.sites.find((s) => s.id === i).origin).host), hours, maxUses });
      const proof = await approve(terms, passkey);
      this.state.permission = { proof, key: agent.privateKey, siteIds, revoked: false };
      this.log(`You signed a permission for ${siteIds.map((i) => this.sites.find((s) => s.id === i).name).join(" and ")}. It ends ${time(terms.exp * 1000)}.`, "good");
      await this.commit(); return { ok: true };
    } catch (e) {
      if (e.name === "NotAllowedError") { return { ok: false, reason: "The passkey step was cancelled, so nothing was signed. If you deleted your Qualify passkey, choose Delete everything and start again." }; }
      return { ok: false, reason: `The passkey step failed: ${e.message}` };
    }
  }
  async revoke() {
    const p = this.state.permission;
    if (this.permissionStatus() !== "active") return { ok: false, reason: "There is no active permission to cancel." };
    try {
      const r = await fetch(await agentRequest(new URL("/api/permission/revoke", location.origin).href, {}, p.proof, p.key));
      const body = await r.json(); if (!body.ok) return body;
    } catch { return { ok: false, reason: "Could not reach Qualify to cancel. The permission is still active. Try again." }; }
    p.revoked = true; this.log("You cancelled the permission. Study sites now refuse this agent.", "stop"); await this.commit(); return { ok: true };
  }

  /** Read-only check before a match is sent. */
  canSend(id) {
    const t = this.trial(id), site = this.siteFor(id), p = this.state.permission;
    if (!t || !site) return { ok: false, reason: "That trial is not on this page." };
    if (this.score(t).verdict !== "likely") return { ok: false, reason: "Only a likely match can be sent. Answer more questions first." };
    if (this.state.sent[id]) return { ok: false, reason: `${site.name} already has this. Your reference is on the page.` };
    if (this.permissionStatus() !== "active") return { ok: false, reason: "Sign a permission on the page first." };
    if (!p.siteIds.includes(site.id)) return { ok: false, reason: `Your permission does not cover ${site.name}.` };
    return { ok: true, site: site.name, title: t.title };
  }
  message(t) { return { trial: t.id, verdict: "likely", checklist: t.version }; }
  /** The one place a match leaves the browser. */
  async deliver(t, at) {
    const site = this.siteFor(t.id), { proof, key } = this.state.permission;
    const r = await fetch(await agentRequest(`${site.origin}/api/match`, this.message(t), proof, key));
    const body = await r.json();
    if (!body.ok) { this.log(`${site.name} refused: ${body.reason}`, "stop", at); return { ok: false, reason: body.reason }; }
    this.state.sent[t.id] = body.reference;
    this.log(`${site.name} checked the permission and let the agent in. Reference ${body.reference}.`, "good", at);
    if (body.request) this.log(`${site.name} asked for ${body.request.asks_for}. The agent refused: your permission covers a likely match and nothing else.`, "stop", at);
    return { ok: true, site: site.name, reference: body.reference };
  }
  async send(id, at) {
    const check = this.canSend(id); if (!check.ok) return check;
    const t = this.trial(id);
    let live; try { live = await liveStatus(t); } catch { return { ok: false, reason: "ClinicalTrials.gov did not answer, so the agent could not confirm the trial is still open. Nothing was sent." }; }
    if (!live.open) return { ok: false, reason: "ClinicalTrials.gov says this trial is no longer recruiting. Nothing was sent." };
    if (!live.unchanged) return { ok: false, reason: "The trial's rules changed since our checklist was made. Nothing was sent." };
    this.log(`ClinicalTrials.gov confirms ${id} is recruiting and its rules have not changed.`, "info", at);
    try { return await this.deliver(t, at); } catch { return { ok: false, reason: `${check.site} could not be reached. Nothing was recorded.` }; } finally { await this.commit(); }
  }
  /** Looks for new trials, then sends every likely match the permission covers. */
  async checkNow() {
    const c = this.state.answers.condition; if (!c) return { ok: false, reason: "Choose a condition first." };
    if (this.busy) return { ok: false, reason: "A check is already running." };
    this.busy = true; this.render();
    try {
      const known = new Set(this.trials.map((t) => t.id));
      this.newest = (await newestTrials(c)).filter((t) => !known.has(t.id)).slice(0, 5);
      const sent = [], held = [];
      for (const t of this.visibleTrials()) if (this.canSend(t.id).ok) { const r = await this.send(t.id); (r.ok ? sent : held).push(r.ok ? `${r.site} (${t.id})` : `${t.id}: ${r.reason}`); }
      this.log(`Checked ClinicalTrials.gov. ${sent.length ? `Told ${sent.join(", ")}.` : "No new match to send."}`);
      held.forEach((h) => this.log(h, "stop"));
      return { ok: true, sent, held, new_without_checklist: this.newest };
    } catch { return { ok: false, reason: "ClinicalTrials.gov did not answer. Try again in a minute." }; } finally { this.busy = false; await this.commit(); }
  }
  /** Only looks. Sends nothing to a study site. */
  async lookForNew() {
    const c = this.state.answers.condition; if (!c) return { ok: false, reason: "Choose a condition on the page first." };
    const known = new Set(this.trials.map((t) => t.id));
    try { this.newest = (await newestTrials(c)).filter((t) => !known.has(t.id)).slice(0, 5); } catch { return { ok: false, reason: "ClinicalTrials.gov did not answer. Try again in a minute." }; }
    this.render(); return { ok: true, note: "These trials have no checklist here yet, so no result is known.", trials: this.newest };
  }
  /** Uses the cancelled permission for real, so the visitor sees the study site refuse it. */
  async tryCancelled() {
    const t = this.trials.find((x) => this.state.permission.siteIds.includes(this.siteFor(x.id).id));
    try { return await this.deliver(t); } catch { return { ok: false, reason: "The study site could not be reached." }; } finally { await this.commit(); }
  }
  async replay() {
    if (!this.state.example) return { ok: false, reason: "Load the example patient first." };
    if (this.permissionStatus() !== "active" || !this.state.permission.siteIds.includes(this.siteFor(REPLAY_TRIAL).id)) return { ok: false, reason: `Sign a permission that includes ${this.siteFor(REPLAY_TRIAL).name} first.` };
    const t = this.trials.find((x) => x.id === REPLAY_TRIAL), day = date(t.posted).replace(/, \d+$/, "");
    const pause = () => new Promise((ok) => setTimeout(ok, 1100));
    this.busy = true; this.state.replayed = false; delete this.state.sent[t.id]; this.render();
    try {
      document.body.classList.add("night");
      this.log("She is asleep. Her agent checks for new trials.", "info", `${day}, 3:00 AM`); this.render(); await pause();
      this.state.replayed = true; this.log(`New trial posted: ${t.title}.`, "info", `${day}, 3:00 AM`); this.render(); await pause();
      this.log("The agent checks it against her answers, inside her browser. Likely match.", "good", `${day}, 3:01 AM`); this.render(); await pause();
      return await this.send(t.id, `${day}, 3:01 AM`);
    } finally { this.busy = false; document.body.classList.remove("night"); await this.commit(); }
  }
  emailDraft(t) {
    const c = t.contact; if (!c?.email) return null;
    const body = `Hello${c.name ? " " + c.name : ""},\n\nI am interested in "${t.title}" (${t.id}). I went through the public eligibility list and I may be a match. Could someone from the study team call or write to me about the next step?\n\nThank you`;
    return `mailto:${c.email}?subject=${encodeURIComponent(`Interested in ${t.id}`)}&body=${encodeURIComponent(body)}`;
  }

  // ---- drawing
  show(id, value) {
    const q = QUESTIONS[id];
    return value === "unknown" ? "Not sure" : q.type === "yesno" ? (value ? "Yes" : "No") : q.options ? q.options[value] : `${value} ${q.unit}`.replace(" %", "%");
  }
  wire() {
    document.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-do]"); if (!b) return;
      const { do: act, id } = b.dataset;
      document.querySelectorAll("[data-note]").forEach((x) => { x.textContent = ""; });
      const slow = { sign: () => this.sign({ siteIds: [...document.querySelectorAll("#slip-sites input:checked")].map((i) => i.value), hours: Number($("#slip-hours").value), maxUses: Number($("#slip-uses").value) }), revoke: () => this.revoke(), send: () => this.send(id), check: () => this.checkNow(), tryCancelled: () => this.tryCancelled(), replay: () => this.replay(), erase: () => this.deleteEverything() };
      if (act === "condition") this.setCondition(id);
      else if (act === "restart") this.clearAnswers();
      else if (act === "example") { this.loadExample(); $("#questions").scrollIntoView(); }
      else if (act === "yes" || act === "no" || act === "unsure") this.answer(id, act === "unsure" ? "unknown" : act === "yes");
      else if (act === "edit") { this.clearAnswer(id); this.asking = id; this.render(); }
      else if (slow[act]) {
        b.disabled = true; $("#notice").textContent = "Working…";
        const r = await slow[act](); this.render(); $("#notice").textContent = r.ok ? "Done." : r.reason;
        const near = $(`[data-note="${act}${id ? "-" + id : ""}"]`); if (near) near.textContent = r.ok ? "" : r.reason;
        b.disabled = false; return;
      }
      if (["yes", "no", "unsure", "condition", "edit", "restart"].includes(act)) $("#ask :is(button, input, select)")?.focus({ preventScroll: true });
    });
    $("#ask").addEventListener("submit", (e) => {
      e.preventDefault(); const f = e.target, input = f.querySelector("input, select");
      const r = this.answer(f.dataset.id, input.value === "" ? NaN : Number(input.value));
      input.setCustomValidity?.(r.ok ? "" : r.reason); if (!r.ok) input.reportValidity(); else $("#ask :is(button, input, select)")?.focus({ preventScroll: true });
    });
    $("#ask").addEventListener("input", (e) => e.target.setCustomValidity?.(""));
  }
  render() { this.drawSheets(); this.drawQuestion(); this.drawTrials(); this.drawSlip(); this.drawLog(); }

  drawSheets() {
    const a = this.state.answers, ids = Object.keys(a).filter((k) => k !== "condition").reverse();
    const best = this.visibleTrials().find((t) => this.score(t).verdict === "likely");
    $("#example-note").hidden = !this.state.example; $("#storage-note").hidden = !this.storageOff;
    $("#mine").replaceChildren(...(a.condition ? [el("li", {}, el("span", { textContent: "Condition" }), el("b", { textContent: CONDITIONS[a.condition] }), (() => { const b = el("button", { className: "quiet", textContent: "Change" }); b.dataset.do = "restart"; b.setAttribute("aria-label", "Change condition and clear the answers"); return b; })())] : []),
      ...ids.map((id) => el("li", {}, el("span", { textContent: QUESTIONS[id].ask }), el("b", { textContent: this.show(id, a[id]) }), (() => { const b = el("button", { className: "quiet", textContent: "Change" }); b.dataset.do = "edit"; b.dataset.id = id; b.setAttribute("aria-label", `Change: ${QUESTIONS[id].ask}`); return b; })())));
    $("#mine-empty").hidden = !!a.condition;
    $("#theirs").replaceChildren(...(best ? [["Trial", best.id], ["Result", "Likely match"], ["Checklist version", best.version], ["Proof", "Your signed permission"]] : [["Trial", "None yet"], ["Result", "None yet"]]).map(([k, v]) => el("li", {}, el("span", { textContent: k }), el("b", { textContent: v }))),
      ...ids.slice(0, 14).map(() => { const li = el("li", { className: "blank" }); li.setAttribute("aria-hidden", "true"); return li; }));
    $("#theirs-count").textContent = ids.length ? `${ids.length} ${ids.length === 1 ? "answer stays" : "answers stay"} on your sheet.` : "Your answers will never appear here.";
  }
  drawQuestion() {
    const box = $("#ask"), a = this.state.answers;
    const btn = (act, id, text) => { const b = el("button", { type: "button", textContent: text }); b.dataset.do = act; b.dataset.id = id; return b; };
    if (!a.condition) { box.replaceChildren(el("h3", { textContent: "Which condition are you looking for a trial for?" }), el("div", { className: "choices" }, ...Object.entries(CONDITIONS).map(([k, v]) => btn("condition", k, v)))); return; }
    const open = this.nextQuestions(), id = this.asking && !(this.asking in a) ? this.asking : open[0]; this.asking = null;
    if (!id) { box.replaceChildren(el("h3", { textContent: "No more questions" }), el("p", { textContent: "The rest is for the study teams to check. See your trials below." })); return; }
    const q = QUESTIONS[id]; box.dataset.id = id;
    const label = el("h3", { id: "ask-label", textContent: q.ask }), help = q.help && el("p", { className: "help", textContent: q.help });
    let field;
    if (q.type === "yesno") field = [el("div", { className: "choices" }, btn("yes", id, "Yes"), btn("no", id, "No"), btn("unsure", id, "Not sure"))];
    else {
      const input = q.options ? el("select", { required: true }, el("option", { value: "", textContent: "Choose one" }), ...Object.entries(q.options).map(([v, t]) => el("option", { value: v, textContent: t })))
        : el("input", { type: "number", min: q.min, max: q.max, step: q.step, required: true, inputMode: "decimal" });
      input.setAttribute("aria-labelledby", "ask-label");
      field = [el("div", { className: "choices" }, input, q.unit ? el("span", { textContent: q.unit }) : null, el("button", { type: "submit", textContent: "Save answer" }), btn("unsure", id, "Not sure"))];
    }
    box.replaceChildren(label, ...(help ? [help] : []), ...field, el("p", { className: "left", textContent: `${open.length} ${open.length === 1 ? "question" : "questions"} could still change a result. Stop whenever you like.` }));
  }
  drawTrials() {
    const opened = new Set([...document.querySelectorAll("#trials details[open]")].map((d) => d.dataset.id)), rank = { likely: 0, not_enough_information: 1, ruled_out: 2 };
    const list = this.visibleTrials().map((t) => ({ t, s: this.score(t) })).sort((a, b) => rank[a.s.verdict] - rank[b.s.verdict] || b.s.pass / b.s.total - a.s.pass / a.s.total);
    $("#trials-empty").hidden = list.length > 0;
    $("#trials").replaceChildren(...list.map(({ t, s }) => {
      const site = this.siteFor(t.id), ref = this.state.sent[t.id], d = el("details", { open: opened.has(t.id) }); d.dataset.id = t.id;
      d.append(el("summary", { textContent: `See all ${s.total} rules in the trial's own words` }), el("ul", { className: "rules" }, ...s.results.map((r) => el("li", { className: r.result }, el("b", { textContent: RESULTS[r.result] }), el("span", { textContent: `${r.kind === "exclusion" ? "Must not apply: " : ""}${r.text}` })))));
      const actions = el("div", { className: "actions" });
      if (ref) actions.append(el("p", { className: "sent" }, "Sent to ", site.name, ". Your reference is ", el("b", { textContent: ref }), "."));
      else if (s.verdict === "likely") {
        const b = el("button", { textContent: `Send to ${site.name}` }); b.dataset.do = "send"; b.dataset.id = t.id; b.disabled = this.busy; actions.append(b);
        const mail = this.emailDraft(t); if (mail && !this.state.example) actions.append(el("a", { href: mail, textContent: "Write to the real study team" }));
      }
      const note = el("p", { className: "note" }); note.dataset.note = `send-${t.id}`; actions.append(note);
      const tally = el("div", { className: "tally", role: "img", ariaLabel: `${s.pass} fit, ${s.block} rule you out, ${s.unknown} for the study team` }, ...s.results.map((r) => el("i", { className: r.result })));
      const counts = el("p", { className: "counts", textContent: s.block ? `${s.block} ${s.block === 1 ? "rule does" : "rules do"} not fit your answers.` : `${s.pass} of ${s.total} rules fit. ${s.unknown} left to answer or for the study team to check.` });
      return el("li", { className: `trial ${s.verdict}` },
        el("h3", {}, el("a", { href: `https://clinicaltrials.gov/study/${t.id}`, target: "_blank", rel: "noopener", textContent: t.title })),
        el("div", { className: "side" }, el("p", { className: "verdict", textContent: VERDICTS[s.verdict] }), tally, counts),
        el("p", { className: "meta", textContent: `${t.sponsor}. Posted ${date(t.posted)}. ${t.places.length === 1 ? t.places[0] : `${t.places.length} places in the US`}.` }),
        d, actions);
    }));
    $("#newest").hidden = !this.newest?.length;
    $("#newest ul").replaceChildren(...(this.newest ?? []).map((t) => el("li", {}, el("a", { href: `https://clinicaltrials.gov/study/${t.id}`, target: "_blank", rel: "noopener", textContent: t.title }), ` Posted ${date(t.posted)}.`)));
  }
  drawSlip() {
    const st = this.permissionStatus(), p = this.state.permission, r = p?.proof.root.request;
    $("#slip").className = `slip ${st}`; $("#slip-form").hidden = st === "active"; $("#slip-done").hidden = st === "none";
    if (!$("#slip-sites input")) $("#slip-sites").append(...this.sites.map((s) => el("label", {}, el("input", { type: "checkbox", value: s.id, checked: true }), ` ${s.name} (demo)`)));
    if (p) {
      $("#slip-status").textContent = { active: "Signed with your passkey", cancelled: "Cancelled", expired: "Ended" }[st];
      $("#slip-terms").textContent = `${p.siteIds.map((i) => this.sites.find((s) => s.id === i).name).join(" and ")}. Up to ${r.max_uses} messages. Ends ${time(r.exp * 1000)}.`;
      $("#slip-sign").textContent = `Signature ${p.proof.root.webauthn.signature.slice(0, 24)}…`;
    }
    for (const [act, on] of Object.entries({ revoke: st === "active", tryCancelled: st === "cancelled", check: true, replay: this.state.example })) { const b = $(`[data-do="${act}"]`); b.hidden = !on; b.disabled = this.busy; }
    $("#watching").textContent = st === "active" ? `While this tab is open, the agent checks every ${CHECK_EVERY_MINUTES} minutes and tells the sites above about any likely match.` : "Without a signed permission, the agent can look but it cannot contact anyone.";
  }
  drawLog() {
    $("#log-empty").hidden = this.state.log.length > 0;
    $("#log").replaceChildren(...this.state.log.map((l) => el("li", { className: l.kind }, el("time", { textContent: l.at }), el("span", { textContent: l.text }))));
  }
}
export const App = { page: await Page.start() };
