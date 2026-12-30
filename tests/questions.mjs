// A full diabetes questionnaire, a live registry check, the phone layout and the assistant mounting. Needs `npm run dev`.
import assert from "node:assert/strict";
import { APP, finish, open, step } from "./chrome.mjs";
await finish(async () => {
  const p = await open(APP);
  await p.until("document.querySelectorAll('#ask [data-do=condition]').length === 2"); await p.click("[data-id=type_2_diabetes]");
  for (let i = 0; i < 70 && !(await p.run("document.querySelector('#ask h3').textContent === 'No more questions'")); i++) await p.run(`(() => { const f = document.querySelector('#ask'), i = f.querySelector('input,select'); const v = {age:55,a1c:8.2,height_in:66,weight_lb:210,diabetes_meds:1,ecog:0}[f.dataset.id]; if (i) { i.value = v; f.requestSubmit(); } else f.querySelector(['female','english','can_attend','metformin_stable_90d','meds_stable_90d','diet_failed','smartphone','wear_sensor_ok','contraception_ok'].includes(f.dataset.id) ? '[data-do=yes]' : '[data-do=no]').click(); })()`);
  console.log(await p.run("[...document.querySelectorAll('#trials > li')].map(l => l.querySelector('.verdict').textContent + ' | ' + l.querySelector('.counts').textContent).join('\\n') + '\\nanswered ' + document.querySelectorAll('#mine li').length")); step("a full diabetes questionnaire reaches the end");
  await p.c("Page.bringToFront"); await p.click("[data-do=sign]"); await p.until("document.querySelector('#slip').classList.contains('active')"); await p.click("[data-do=check]"); await p.until("document.querySelector('#log').innerText.includes('Checked ClinicalTrials.gov')", 60000); console.log((await p.run("document.querySelector('#log').innerText")).slice(0, 900)); step("live check against ClinicalTrials.gov");
  await p.shot("9-diabetes", "#matches"); await p.c("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true }); await p.shot("10-phone", "#questions"); assert.ok(await p.run("document.documentElement.scrollWidth <= 375"), "phone layout scrolls sideways"); await p.shot("11-phone-trials", "#matches"); await p.shot("12-phone-slip", "#permission");
  await p.until("!document.querySelector('#assistant-status').textContent.startsWith('Connecting')"); console.log(await p.run("document.querySelector('#assistant-status').textContent")); step("assistant mounts");
});
