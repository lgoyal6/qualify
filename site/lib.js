// core/score.mjs
var TEAM = "team";
var known = (v) => v !== undefined && v !== null && v !== "" && v !== "unknown";
function atom({ var: name, op, value }, answers) {
  const a = Object.hasOwn(answers, name) ? answers[name] : undefined;
  if (!known(a))
    return null;
  if (op === "is")
    return typeof a === typeof value ? a === value : null;
  if (typeof a !== "number" || !Number.isFinite(a) || typeof value !== "number")
    return null;
  switch (op) {
    case "<":
      return a < value;
    case "<=":
      return a <= value;
    case ">":
      return a > value;
    case ">=":
      return a >= value;
    default:
      return null;
  }
}
function evaluate(rule, answers) {
  if (!rule || typeof rule !== "object")
    return null;
  if (Array.isArray(rule.all)) {
    if (!rule.all.length)
      return null;
    const r = rule.all.map((x) => evaluate(x, answers));
    return r.includes(false) ? false : r.includes(null) ? null : true;
  }
  if (Array.isArray(rule.any)) {
    if (!rule.any.length)
      return null;
    const r = rule.any.map((x) => evaluate(x, answers));
    return r.includes(true) ? true : r.includes(null) ? null : false;
  }
  if ("not" in rule) {
    const r = evaluate(rule.not, answers);
    return r === null ? null : !r;
  }
  return typeof rule.var === "string" ? atom(rule, answers) : null;
}
function scoreItem(item, answers) {
  const r = evaluate(item.rule, answers);
  if (r === null || item.kind !== "inclusion" && item.kind !== "exclusion")
    return "unknown";
  return item.kind === "inclusion" === r ? "pass" : "block";
}
function scoreTrial(items, answers) {
  const results = items.map((item) => ({ id: item.id, kind: item.kind, text: item.text, result: scoreItem(item, answers) }));
  const count = (k) => results.filter((r) => r.result === k).length;
  const pass = count("pass"), block = count("block"), unknown = count("unknown");
  const verdict = block ? "ruled_out" : pass > 0 && unknown <= results.length / 2 ? "likely" : "not_enough_information";
  return { verdict, pass, block, unknown, total: results.length, results };
}
function varsIn(rule, out = new Set) {
  if (!rule || typeof rule !== "object")
    return out;
  for (const r of rule.all ?? rule.any ?? [])
    varsIn(r, out);
  if (rule.not)
    varsIn(rule.not, out);
  if (typeof rule.var === "string")
    out.add(rule.var);
  return out;
}
// data/questions.mjs
var yn = (ask, help) => ({ type: "yesno", ask, ...help && { help } });
var num = (ask, unit, min, max, step = 1, help) => ({ type: "number", ask, unit, min, max, step, ...help && { help } });
var pick = (ask, options, help) => ({ type: "number", ask, options, ...help && { help } });
var QUESTIONS = {
  age: num("How old are you?", "years", 0, 120),
  female: yn("Were you assigned female at birth?"),
  ecog: pick("How active are you on a normal day?", { 0: "Fully active", 1: "Light work, but nothing strenuous", 2: "Up and about, but not able to work", 3: "In bed or a chair more than half the day", 4: "In bed or a chair all day" }, "Doctors call this ECOG performance status."),
  pregnant: yn("Are you pregnant?"),
  breastfeeding: yn("Are you breastfeeding?"),
  contraception_ok: yn("If it applies to you, would you use highly effective birth control or abstain during the study?"),
  english: yn("Can you read, write and speak English comfortably?"),
  can_attend: yn("Could you attend the study visits and follow the study instructions?"),
  other_trial: yn("Are you in another clinical trial right now, or did you finish one in the last few weeks?"),
  serious_illness: yn("Do you have an infection or another serious health condition that is not under control?"),
  heart_disease: yn("Has a doctor told you that you have significant heart disease or a long QT interval?"),
  heart_lung_uncontrolled: yn("Do you have a heart or lung condition that is not under control or limits exercise?"),
  mi_stroke_1y: yn("Have you had a heart attack or stroke in the past year?"),
  kidney_disease: yn("Do you have kidney disease at stage 3 or worse, or are you on dialysis?"),
  stage: pick("What stage is your breast cancer?", { 0: "Stage 0 (DCIS)", 1: "Stage 1", 2: "Stage 2", 3: "Stage 3", 4: "Stage 4 (metastatic)" }, "It is on your pathology report or in your visit summary."),
  locally_advanced: yn("Has your doctor called the cancer locally advanced?"),
  hr_positive: yn("Is the cancer hormone receptor positive (ER or PR positive)?"),
  er_positive: yn("Is it estrogen receptor (ER) positive?"),
  her2_positive: yn("Is it HER2 positive?"),
  postmenopausal: yn("Have you gone through menopause?"),
  new_dx: yn("Were you diagnosed recently, before any treatment?"),
  recent_dx_3mo: yn("Was your biopsy or first surgery in the last 3 months?"),
  bc_treated: yn("Have you had any treatment for this cancer yet?"),
  progressed: yn("Has the cancer grown or spread after standard treatment?"),
  surgery_first: yn("Is surgery planned as your first treatment?"),
  ui_health_surgery: yn("Is your surgery planned at UI Health in Chicago?"),
  tissue_ok: yn("Would you allow a tumor sample to be used for testing?"),
  brain_mets_unstable: yn("Do you have cancer in the brain that is untreated or causing symptoms?"),
  bone_mets: yn("Has the cancer spread to your bones?"),
  unstable_bone_mets: yn("Has a doctor said a bone is weak from cancer and could break?"),
  mobility_limits: yn("Do balance or movement problems make exercise unsafe for you?"),
  doctor_clearance: yn("Would your doctor clear you to exercise?"),
  endocrine_therapy: yn("Are you taking hormone therapy for the cancer?"),
  osteoporosis: yn("Do you have osteoporosis on a bone scan, or a past spine or hip fracture from weak bones?"),
  severe_osteoporosis: yn("Do you have very severe osteoporosis (T-score below -4) or a spine fracture?"),
  bone_drug: yn("Have you had an IV bisphosphonate or a denosumab shot for cancer in the bones?"),
  dental_unhealed: yn("Do you have a dental or mouth surgery that has not healed?"),
  onj: yn("Have you ever had osteonecrosis of the jaw?"),
  letrozole_allergy: yn("Have you had an allergic reaction to letrozole or a similar drug?"),
  on_ai: yn("Do you take an aromatase inhibitor, started within the last 5 years?", "Anastrozole, letrozole or exemestane."),
  ai_joint_pain: yn("Did joint pain start or get worse after you began that medicine?"),
  joint_pain_score: num("How bad was your worst joint pain in the past week?", "out of 10", 0, 10),
  stopping_ai: yn("Do you plan to stop the aromatase inhibitor in the next 6 months?"),
  chemo_radiation_now: yn("Are you having chemotherapy, radiation or another active cancer treatment now, apart from hormone therapy?"),
  exercise_minutes: num("How many minutes a week do you do moderate or hard exercise?", "minutes", 0, 3000, 5),
  mind_body_2x: yn("Do you do Tai Chi, yoga or Pilates twice a week or more?"),
  inflammatory_arthritis: yn("Do you have inflammatory arthritis, such as rheumatoid arthritis?"),
  recent_surgery_6w: yn("Have you had surgery or a joint injection in the last 6 weeks?"),
  steroid_opioid_change: yn("Did you start or change a steroid or opioid in the last 4 weeks?"),
  restricted_diet: yn("Do you follow a Mediterranean or vegan diet, or have food limits that would rule out a Mediterranean diet?"),
  food_storage: yn("Do you have somewhere safe to store and reheat food?"),
  meals_provided: yn("Do you live somewhere that provides your meals?"),
  gi_surgery: yn("Have you had part of your stomach or intestines removed?"),
  diabetes: yn("Do you have type 1 or type 2 diabetes?"),
  autoimmune: yn("Do you have an autoimmune or inflammatory disease, or a weak immune system?"),
  a1c: num("What was your last A1C?", "%", 3, 20, 0.1, "It is on your most recent diabetes blood test."),
  height_in: num("How tall are you?", "inches", 36, 96, 0.5),
  weight_lb: num("What do you weigh?", "pounds", 50, 900),
  insulin: yn("Do you use insulin?"),
  metformin_stable_90d: yn("Have you taken metformin at the same daily dose for at least 90 days?"),
  other_diabetes_drug: yn("Do you take any diabetes medicine other than metformin or an SGLT2 inhibitor?", "SGLT2 inhibitors include Jardiance and Farxiga."),
  diabetes_meds: num("How many different diabetes medicines do you take?", "medicines", 0, 10),
  meds_stable_90d: yn("Have your diabetes medicines and doses stayed the same for 90 days?"),
  dpp4: yn("Do you take a DPP-4 inhibitor, such as Januvia or Tradjenta?"),
  su_plus_insulin: yn("In the last 90 days, did you take a sulfonylurea and insulin together?", "Sulfonylureas include glipizide, glimepiride and glyburide."),
  glp1_90d: yn("Have you used a GLP-1 medicine in the last 90 days?", "Such as Ozempic, Mounjaro or Trulicity."),
  obesity_drug_90d: yn("Have you taken a weight-loss medicine in the last 90 days?"),
  cgm_90d: yn("Have you used a continuous glucose monitor in the last 90 days?"),
  t1d: yn("Do you have type 1 diabetes?"),
  dka: yn("Have you ever had diabetic ketoacidosis or a hyperosmolar coma?"),
  retinopathy: yn("Has an eye doctor found diabetic damage in your eyes?"),
  severe_hypo_6mo: yn("In the last 6 months, did you have a low blood sugar that needed someone else's help?"),
  hypo_unaware: yn("Do you often not notice when your blood sugar is low?"),
  weight_change_90d: yn("Has your weight changed by more than 5% in the last 90 days?"),
  obesity_procedure: yn("Have you had, or do you plan, surgery or a device for weight loss?"),
  diet_failed: yn("Have you tried to lose weight by dieting without success at least once?"),
  heart_failure_severe: yn("Do you have heart failure that limits you during light activity or at rest?"),
  heart_event_60d: yn("In the last 60 days, did you have a heart attack, a stroke, a hospital stay for heart failure, or a procedure to open an artery?"),
  pancreatitis: yn("Have you ever had pancreatitis?"),
  kidney_failure: yn("Have you had kidney failure (stage 5)?"),
  smartphone: yn("Do you have a smartphone you could use for the study?"),
  wear_sensor_ok: yn("Would you wear a glucose sensor for the whole study?"),
  skin_condition: yn("Do you have burns, tattoos, scars or a skin condition where a sensor would go?"),
  adhesive_allergy: yn("Are you severely allergic to medical tape or adhesive?"),
  scan_planned: yn("Do you have an MRI, CT scan or diathermy planned?"),
  hydroxyurea: yn("Do you take hydroxyurea?"),
  industry_job: yn("Do you work for a drug or medical device maker, or in market research, advertising or public relations?")
};
var DERIVED = {
  bc: { type: "yesno", from: ["condition"] },
  t2d: { type: "yesno", from: ["condition"] },
  metastatic: { type: "yesno", from: ["stage"] },
  bmi: { type: "number", from: ["height_in", "weight_lb"] }
};
function derive({ condition, ...a }) {
  const out = { ...a, ...condition && { bc: condition === "breast_cancer", t2d: condition === "type_2_diabetes" } };
  if (typeof a.stage === "number")
    out.metastatic = a.stage === 4;
  if (a.er_positive === true)
    out.hr_positive = true;
  if (a.female === false || a.age >= 60)
    out.pregnant = out.breastfeeding = false;
  if (a.height_in > 0 && a.weight_lb > 0)
    out.bmi = Math.round(7030 * a.weight_lb / a.height_in ** 2) / 10;
  return out;
}
// lib/registry.mjs
var API = "https://clinicaltrials.gov/api/v2/studies";
var SEARCH = { breast_cancer: "breast cancer", type_2_diabetes: "type 2 diabetes" };
var sourceText = (e) => JSON.stringify([e.eligibilityCriteria, e.minimumAge ?? null, e.maximumAge ?? null, e.sex ?? null]);
async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok)
    throw new Error(`ClinicalTrials.gov answered ${r.status}`);
  return r.json();
}
async function liveStatus(trial) {
  const { protocolSection: p } = await get(`${API}/${trial.id}?fields=protocolSection.statusModule,protocolSection.eligibilityModule`);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sourceText(p.eligibilityModule)));
  const hex = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { open: p.statusModule.overallStatus === "RECRUITING", unchanged: hex === trial.sourceHash };
}
async function newestTrials(condition) {
  const q = new URLSearchParams({ "query.cond": SEARCH[condition], "query.locn": "United States", "filter.overallStatus": "RECRUITING", sort: "StudyFirstPostDate:desc", pageSize: "20", fields: "NCTId,BriefTitle,StudyFirstPostDate" });
  const { studies } = await get(`${API}?${q}`);
  return studies.map(({ protocolSection: p }) => ({ id: p.identificationModule.nctId, title: p.identificationModule.briefTitle, posted: p.statusModule.studyFirstPostDateStruct.date }));
}
// node_modules/@sibylline-labs/mandate/dist/core/encoding/canonical-json.js
function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => item === undefined ? "null" : canonicalJson(item));
    return `[${items.join(",")}]`;
  }
  const record = value;
  const entries = Object.keys(record).filter((key) => record[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
  return `{${entries.join(",")}}`;
}
// node_modules/@sibylline-labs/mandate/dist/core/encoding/base64url.js
var textEncoder = new TextEncoder;
var textDecoder = new TextDecoder("utf-8", { fatal: true });
var BASE64URL_RE = /^[A-Za-z0-9_-]*$/;
function utf8Encode(text) {
  const encoded = textEncoder.encode(text);
  const out = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  out.set(encoded);
  return out;
}
function utf8Decode(bytes) {
  try {
    return textDecoder.decode(bytes);
  } catch {
    return null;
  }
}
function base64UrlEncode(bytes) {
  let binary = "";
  for (let i = 0;i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function base64UrlDecode(text) {
  if (!BASE64URL_RE.test(text) || text.length % 4 === 1)
    return null;
  if (text.length === 0)
    return new Uint8Array(new ArrayBuffer(0));
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - text.length % 4) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0;i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return base64UrlEncode(bytes) === text ? bytes : null;
  } catch {
    return null;
  }
}
// node_modules/@sibylline-labs/mandate/dist/core/encoding/ulid.js
var CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
var ULID_PATTERN_SOURCE = "[0-9A-HJKMNP-TV-Z]{26}";
var ULID_RE = new RegExp(`^${ULID_PATTERN_SOURCE}$`);
function createUlidFactory(nowMs = () => Date.now()) {
  return () => {
    let time = Math.max(0, Math.floor(nowMs()));
    let out = "";
    for (let i = 0;i < 10; i++) {
      out = CROCKFORD[time % 32] + out;
      time = Math.floor(time / 32);
    }
    const random = crypto.getRandomValues(new Uint8Array(16));
    for (let i = 0;i < 16; i++) {
      out += CROCKFORD[random[i] % 32];
    }
    return out;
  };
}
function generateUlid() {
  return createUlidFactory()();
}
// node_modules/@sibylline-labs/mandate/dist/core/crypto/hash.js
async function sha256(input) {
  let bytes;
  if (typeof input === "string") {
    bytes = utf8Encode(input);
  } else {
    bytes = new Uint8Array(new ArrayBuffer(input.byteLength));
    bytes.set(input);
  }
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(digest);
}
async function sha256Base64Url(input) {
  return base64UrlEncode(await sha256(input));
}
// node_modules/@sibylline-labs/mandate/dist/core/crypto/jwk.js
var ECDSA_P256 = { name: "ECDSA", namedCurve: "P-256" };
var isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var is32ByteB64Url = (v) => {
  if (typeof v !== "string" || v.length !== 43)
    return false;
  const bytes = base64UrlDecode(v);
  return bytes !== null && bytes.length === 32;
};
function normalizeP256PrivateJwk(raw) {
  if (!isRecord(raw))
    return null;
  if (raw.kty !== "EC" || raw.crv !== "P-256")
    return null;
  if (!is32ByteB64Url(raw.x) || !is32ByteB64Url(raw.y) || !is32ByteB64Url(raw.d))
    return null;
  return {
    kty: "EC",
    crv: "P-256",
    x: raw.x,
    y: raw.y,
    d: raw.d,
    ...typeof raw.kid === "string" && raw.kid.length > 0 && raw.kid.length <= 128 ? { kid: raw.kid } : {}
  };
}
async function importP256SignKey(raw) {
  const jwk = normalizeP256PrivateJwk(raw);
  if (jwk === null)
    return null;
  try {
    return await crypto.subtle.importKey("jwk", { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d }, ECDSA_P256, false, ["sign"]);
  } catch {
    return null;
  }
}
// node_modules/@sibylline-labs/mandate/dist/core/crypto/jws.js
var DEFAULT_MAX_JWS_LENGTH = 8192;
var isRecord2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function parseCompactJws(raw, maxLength = DEFAULT_MAX_JWS_LENGTH) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > maxLength)
    return null;
  const parts = raw.split(".");
  if (parts.length !== 3)
    return null;
  const [headerSegment, payloadSegment, signatureSegment] = parts;
  if (!headerSegment || !payloadSegment || !signatureSegment)
    return null;
  const headerBytes = base64UrlDecode(headerSegment);
  const payloadBytes = base64UrlDecode(payloadSegment);
  const signature = base64UrlDecode(signatureSegment);
  if (headerBytes === null || payloadBytes === null || signature === null)
    return null;
  const headerText = utf8Decode(headerBytes);
  const payloadText = utf8Decode(payloadBytes);
  if (headerText === null || payloadText === null)
    return null;
  let header;
  let payload;
  try {
    header = JSON.parse(headerText);
    payload = JSON.parse(payloadText);
  } catch {
    return null;
  }
  if (!isRecord2(header) || !isRecord2(payload) || typeof header.alg !== "string")
    return null;
  if (header.typ !== undefined && typeof header.typ !== "string")
    return null;
  if (header.kid !== undefined && typeof header.kid !== "string")
    return null;
  return {
    headerSegment,
    payloadSegment,
    signatureSegment,
    header,
    payload,
    signature
  };
}
async function signCompactEs256Jws(payload, privateKey, headerOptions) {
  const header = {
    alg: "ES256",
    ...headerOptions?.typ !== undefined ? { typ: headerOptions.typ } : {},
    ...headerOptions?.kid !== undefined ? { kid: headerOptions.kid } : {}
  };
  const headerSegment = base64UrlEncode(utf8Encode(canonicalJson(header)));
  const payloadSegment = base64UrlEncode(utf8Encode(canonicalJson(payload)));
  const signingInput = utf8Encode(`${headerSegment}.${payloadSegment}`);
  const sigBuffer = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, signingInput);
  return `${headerSegment}.${payloadSegment}.${base64UrlEncode(new Uint8Array(sigBuffer))}`;
}
// node_modules/@sibylline-labs/mandate/dist/core/claims/types.js
function mandateChainDigest(digests) {
  return sha256Base64Url(canonicalJson(digests));
}
function canonicalRootRequestBytes(request) {
  return utf8Encode(canonicalJson(request));
}
function rootRequestDigest(request) {
  return sha256Base64Url(canonicalRootRequestBytes(request));
}
// node_modules/@sibylline-labs/mandate/dist/core/http/types.js
var MANDATE_PROOF_HEADER = "X-Mandate-Proof";
var MANDATE_POP_HEADER = "X-Mandate-Pop";
var MANDATE_POP_JWS_TYP = "mandate-pop+jws";
var MANDATE_POP_VERSION = 1;

// node_modules/@sibylline-labs/mandate/dist/core/http/sign.js
var METHOD_RE = /^[A-Za-z]{2,16}$/;
function normalizeHttpRequest(input) {
  if (typeof input !== "object" || input === null)
    return null;
  if (typeof input.method !== "string" || !METHOD_RE.test(input.method.trim()))
    return null;
  if (typeof input.url !== "string" || input.url.length === 0 || input.url.length > 8192)
    return null;
  let parsed;
  try {
    parsed = new URL(input.url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
    return null;
  if (parsed.username !== "" || parsed.password !== "")
    return null;
  const query = parsed.search.startsWith("?") ? parsed.search.slice(1) : "";
  return {
    method: input.method.trim().toUpperCase(),
    origin: parsed.origin,
    host: parsed.host,
    path: parsed.pathname,
    query
  };
}
function toBodyBytes(body) {
  if (body === undefined || body === null)
    return;
  if (typeof body === "string")
    return utf8Encode(body);
  if (body instanceof ArrayBuffer) {
    const out2 = new Uint8Array(new ArrayBuffer(body.byteLength));
    out2.set(new Uint8Array(body));
    return out2;
  }
  const out = new Uint8Array(new ArrayBuffer(body.byteLength));
  out.set(body);
  return out;
}
function isFetchRequest(input) {
  return typeof Request !== "undefined" && input instanceof Request;
}
async function readHttpBodyBytes(input, bodyOverride) {
  if (bodyOverride !== undefined)
    return toBodyBytes(bodyOverride);
  if (isFetchRequest(input)) {
    if (input.body === null)
      return;
    const buf = await input.clone().arrayBuffer();
    return new Uint8Array(buf);
  }
  return toBodyBytes(input.body);
}
function encodeProofHeader(proof) {
  return base64UrlEncode(utf8Encode(canonicalJson(proof)));
}
async function computeProofChainDigest(proof) {
  const digests = [await rootRequestDigest(proof.root.request)];
  for (const rawLink of proof.links) {
    const parsed = parseCompactJws(rawLink);
    if (parsed === null) {
      throw new TypeError("signHttpRequest: proof contains a malformed delegation link JWS");
    }
    digests.push(await sha256Base64Url(canonicalJson(parsed.payload)));
  }
  return mandateChainDigest(digests);
}
async function signHttpRequest(request, proof, leafPrivateKey, options = {}) {
  const normalized = normalizeHttpRequest(request);
  if (normalized === null) {
    throw new TypeError("signHttpRequest: invalid HTTP request method or URL");
  }
  let signKey;
  if (typeof CryptoKey !== "undefined" && leafPrivateKey instanceof CryptoKey) {
    signKey = leafPrivateKey;
  } else {
    const imported = await importP256SignKey(leafPrivateKey);
    if (imported === null) {
      throw new TypeError("signHttpRequest: invalid P-256 leaf private JWK");
    }
    signKey = imported;
  }
  const bodyBytes = await readHttpBodyBytes(request, options.body);
  const bodySha256 = bodyBytes !== undefined && (bodyBytes.byteLength > 0 || options.includeEmptyBodyHash === true) ? await sha256Base64Url(bodyBytes) : undefined;
  const chainDigest = options.chainDigest ?? await computeProofChainDigest(proof);
  const iat = options.iat ?? Math.floor(Date.now() / 1000);
  const jti = options.jti ?? generateUlid();
  const payload = {
    v: MANDATE_POP_VERSION,
    method: normalized.method,
    origin: normalized.origin,
    path: normalized.path,
    query: normalized.query,
    ...bodySha256 !== undefined ? { body_sha256: bodySha256 } : {},
    iat,
    jti,
    chain_digest: chainDigest
  };
  const pop = await signCompactEs256Jws(payload, signKey, {
    typ: MANDATE_POP_JWS_TYP
  });
  const proofHeader = options.encodeProofHeader === false ? canonicalJson(proof) : encodeProofHeader(proof);
  return {
    pop,
    proofHeader,
    headers: {
      [MANDATE_PROOF_HEADER]: proofHeader,
      [MANDATE_POP_HEADER]: pop
    },
    payload,
    chainDigest
  };
}
// permission/terms.mjs
var site = { type: "enum", required: true };
var verb = (params, template) => ({ params, template, role_eligible: false, direct_root_only: true, enforcement_locus: "server", move_grace: null, internal: false, defaults: {} });
var REGISTRY = {
  "trial:send_match": verb({ site }, "Tell {site} that I am a likely match for one of its trials"),
  "trial:share_records": verb({ site }, "Send my medical records to {site}"),
  "permission:revoke": verb({}, "Cancel this permission")
};
var sendMatch = (host) => `mandate:trial:send_match?site=${host}`;
var REVOKE = "mandate:permission:revoke";

// permission/agent.mjs
var publicJwk = async (key) => {
  const { x, y } = await crypto.subtle.exportKey("jwk", key);
  return { kty: "EC", crv: "P-256", x, y };
};
var bytes = (b) => base64UrlEncode(new Uint8Array(b));
async function createAgentKey() {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  return { privateKey: pair.privateKey, publicJwk: await publicJwk(pair.publicKey) };
}
var draftPermission = ({ agentJwk, hosts, hours, maxUses, now = Math.floor(Date.now() / 1000) }) => ({
  request_id: generateUlid(),
  iat: now,
  exp: now + Math.round(hours * 3600),
  max_depth: 0,
  max_uses: maxUses,
  scopes: [...hosts.map(sendMatch), REVOKE],
  principal: { _tag: "member", member_id: `mem_${generateUlid()}` },
  cnf: { jwk: agentJwk }
});
async function createPasskey(rpId) {
  const c = await navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)),
    rp: { name: "Qualify", id: rpId },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "Qualify permission", displayName: "Qualify permission" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }],
    attestation: "none",
    authenticatorSelection: { userVerification: "required", residentKey: "preferred" }
  } });
  const spki = c.response.getPublicKey();
  if (!spki)
    throw new Error("This passkey type is not supported.");
  const key = await crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
  return { id: bytes(c.rawId), publicJwk: await publicJwk(key), rpId };
}
async function approve(terms, passkey) {
  const a = await navigator.credentials.get({ publicKey: {
    challenge: base64UrlDecode(await rootRequestDigest(terms)),
    rpId: passkey.rpId,
    userVerification: "required",
    allowCredentials: [{ type: "public-key", id: base64UrlDecode(passkey.id) }]
  } });
  return { version: "mandate-proof@1", links: [], root: { request: terms, public_key_jwk: passkey.publicJwk, webauthn: {
    rpId: passkey.rpId,
    credentialId: bytes(a.rawId),
    authenticatorData: bytes(a.response.authenticatorData),
    clientDataJSON: bytes(a.response.clientDataJSON),
    signature: bytes(a.response.signature)
  } } };
}
async function agentRequest(url, body, proof, privateKey, opts) {
  const text = JSON.stringify(body);
  const { headers } = await signHttpRequest({ method: "POST", url, body: text }, proof, privateKey, opts);
  return new Request(url, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: text });
}
export {
  varsIn,
  scoreTrial,
  newestTrials,
  liveStatus,
  draftPermission,
  derive,
  createPasskey,
  createAgentKey,
  approve,
  agentRequest,
  TEAM,
  QUESTIONS,
  DERIVED
};
