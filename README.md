# Qualify

People looking for a clinical trial fill in the same health questions again and again, on sites they do not know. Qualify lets a person answer once, in their own browser. Their agent checks trials on ClinicalTrials.gov and, with a permission the person signed with a passkey, tells a study site one thing: likely match. The answers never leave the browser.

The study site gets something too. It can turn away bots without a CAPTCHA, because a real person's approval comes with every request.

Live: https://qualify.modern-renaissance-artifacts.workers.dev/

Built for the Cognizant Open Agentic Web Challenge on the [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) runtime.

## How one match travels

1. The person answers questions. Answers are stored in the browser's IndexedDB (`site/script.js`).
2. Fixed code compares them with each trial's rules and says fits, rules you out, or unknown (`core/score.mjs`). A missing answer is always unknown, never a pass.
3. The person signs a permission with a passkey. It names the study sites, the end date and the number of messages, and is tied to the agent's own key (`permission/agent.mjs`).
4. Before sending, the agent asks ClinicalTrials.gov whether the trial is still open and its rules are unchanged (`lib/registry.mjs`).
5. The study site checks the passkey signature, the agent's signature, the site, the action, the limit and whether the person cancelled (`permission/check.mjs`). It accepts exactly three fields: trial, verdict and checklist version (`server/handlers.mjs`).
6. If the site asks for medical records, the agent refuses, and the permission would not cover it anyway.

## The assistant

Two agents, in `site/qualify.hocon`. The first explains rules and results. Only the second can send a match or cancel the permission, and the browser asks the person before either. The match reference moves as private data (`sly_data`), so the AI model never sees it. The model sees results, not answers.

Any other agent site can call one shared action, `read_trial_rules`, for a trial's rules as a checklist (`site/bridge/bridge-actions.js`).

## What works

| Claim | Where | Check |
|---|---|---|
| A bot with no permission is refused | `permission/check.mjs` | `tests/browser.mjs` |
| Tampered, replayed, expired, over-limit and wrong-site requests are refused | `permission/check.mjs`, `permission/ledger.mjs` | `tests/permission.test.mjs` |
| The only message sent has three fields | `site/script.js` `deliver()` | `tests/browser.mjs` reads the network traffic |
| The AI model receives no health answer | `site/site-actions.js` | `tests/chat.mjs` reads every model request, with a scripted model |
| Cancelling stops every study site | `permission/ledger.mjs` | `tests/worker.mjs`, `tests/browser.mjs` |
| 11 real trials, each rule linked to its source line | `data/checklists.txt` | `scripts/build_trials.mjs` stops if a rule's words or numbers are not in the source |
| Accuracy against doctors' labels | `eval/run.mjs` | `npm run accuracy`; rules were frozen first, hash in `eval/compiled.sha256` |

## What does not work yet

- The two study sites are demos in this repository. No real study site accepts agent messages. For a real trial, Qualify drafts an email the person sends.
- The agent checks for trials only while the tab is open.
- It covers 11 trials for breast cancer and type 2 diabetes. New trials are listed but have no checklist until one is written.
- An AI model (Claude Opus 5.6) wrote the checklists. No clinician has reviewed them.
- The accuracy test is small: 248 rules, 12 of them blocks. Half the rules came back unknown, and 7 of its 15 "rules out" answers did not match the doctors. The same model wrote the rules and read the patient notes. The 11 live trials were not in it.
- "Likely match" for a trial hints at the person's condition. Two sites could notice the same passkey.
- A passkey shows that a person approved. It does not show who they are or that their answers are true.
- The night replay uses a real trial and its real posting date, with a made-up patient and hour.

This is not medical advice.

## Run it

Needs Node 22, Bun and, for the browser tests, Google Chrome.

```
npm install
npm run dev            # http://localhost:8080, study sites on 8091 and 8092
npm test
npm run test:browser   # with npm run dev running
npm run test:worker    # the Cloudflare version, locally
```

`npm run data` rebuilds the trial file and the accuracy page. `npm run lib` rebuilds `site/lib.js`. To change the assistant, edit `site/qualify.hocon` and rebuild with the toolkit's `build_network.mjs`.

## Credits

`site/runtime/` and parts of `site/site.js` and `site/assistant.css` come from cognizant-ai-labs/agentic-web (Apache-2.0). Permissions use [@sibylline-labs/mandate](https://www.npmjs.com/package/@sibylline-labs/mandate) (MIT). The typeface is Atkinson Hyperlegible Next (OFL). Trial data is from ClinicalTrials.gov. Accuracy labels and the made-up patient notes in `eval/` are the [NIH TrialGPT criterion annotations](https://huggingface.co/datasets/ncbi/TrialGPT-Criterion-Annotations) (public domain): Jin et al., "Matching Patients to Clinical Trials with Large Language Models". Everything else is MIT.
