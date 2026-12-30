// Live reads from ClinicalTrials.gov. Only the condition or the trial's public id is ever sent.
const API = "https://clinicaltrials.gov/api/v2/studies";
const SEARCH = { breast_cancer: "breast cancer", type_2_diabetes: "type 2 diabetes" };

/** The parts of a record a checklist depends on. If they change, the checklist is out of date. */
export const sourceText = (e) => JSON.stringify([e.eligibilityCriteria, e.minimumAge ?? null, e.maximumAge ?? null, e.sex ?? null]);

async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`ClinicalTrials.gov answered ${r.status}`);
  return r.json();
}
export async function liveStatus(trial) {
  const { protocolSection: p } = await get(`${API}/${trial.id}?fields=protocolSection.statusModule,protocolSection.eligibilityModule`);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sourceText(p.eligibilityModule)));
  const hex = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { open: p.statusModule.overallStatus === "RECRUITING", unchanged: hex === trial.sourceHash };
}
export async function newestTrials(condition) {
  const q = new URLSearchParams({ "query.cond": SEARCH[condition], "query.locn": "United States", "filter.overallStatus": "RECRUITING", sort: "StudyFirstPostDate:desc", pageSize: "20", fields: "NCTId,BriefTitle,StudyFirstPostDate" });
  const { studies } = await get(`${API}?${q}`);
  return studies.map(({ protocolSection: p }) => ({ id: p.identificationModule.nctId, title: p.identificationModule.briefTitle, posted: p.statusModule.studyFirstPostDateStruct.date }));
}
