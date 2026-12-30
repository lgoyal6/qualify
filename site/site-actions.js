// What the assistant can do on this page. Each action calls the same method as the page's own button.
// No action returns a health answer: get_prescreen_state gives results only.
import { App } from "./script.js";
const ids = () => App.page.trials.map((t) => t.id);
const none = { type: "object", properties: {}, additionalProperties: false };

export function registerActions(actions) {
  actions.register({
    name: "get_prescreen_state", effect: "read", inputSchema: none, execute: () => App.page.getState(),
    description: "Read the visitor's condition, each trial's result, the next unanswered question, the permission's status and the page's facts and limits. Health answers are never included. Call it before answering about the visitor's trials or permission, and again in each turn that needs it.",
  });
  actions.register({
    name: "read_trial_rules", effect: "read", execute: ({ trial_id }) => App.page.checklist(trial_id),
    description: "Read one trial's eligibility rules in its own words, with its link. Without trial_id, list the trials that have a checklist. Call it to explain a trial. It does not say how the visitor's answers compare.",
    inputSchema: { type: "object", additionalProperties: false, properties: { trial_id: { type: "string", enum: ids(), description: "Trial id, such as NCT07905001, from website_get_prescreen_state or this tool's list." } } },
  });
  actions.register({
    name: "look_for_new_trials", effect: "read", inputSchema: none, execute: () => App.page.lookForNew(), timeoutMs: 30000,
    description: "Search ClinicalTrials.gov now for newly posted trials for the visitor's condition that have no checklist here yet. Contacts no study site. Call it only when the visitor asks for newer trials.",
  });
  actions.register({
    name: "send_likely_match", effect: "irreversible", timeoutMs: 45000, slyData: { writes: ["trial_reference"] },
    description: "Tell the demo study site for one trial that the visitor is a likely match, using the permission they signed. Call it only when the visitor asks. In the same turn, first call website_get_prescreen_state: the result must be Likely match and the permission active. The browser asks the visitor to confirm. The reference code is private: the page shows it, so do not ask for it or make one up.",
    inputSchema: { type: "object", additionalProperties: false, required: ["trial_id"], properties: { trial_id: { type: "string", enum: ids(), description: "Trial id from website_get_prescreen_state." } } },
    execute: async ({ trial_id }) => { const { reference, ...r } = await App.page.send(trial_id); return reference ? { ...r, sly_data: { trial_reference: reference } } : r; },
  });
  actions.register({
    name: "cancel_permission", effect: "irreversible", inputSchema: none, timeoutMs: 30000, execute: () => App.page.revoke(),
    description: "Cancel the visitor's signed permission, so study sites refuse the agent from then on. Call it only when the visitor asks. The browser asks them to confirm. To allow messages again they must sign a new permission on the page.",
  });
}
