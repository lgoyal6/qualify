// The whole story in real Chrome: bot refused, permission signed, replay, records refused, cancelled. Needs `npm run dev`.
import assert from "node:assert/strict";
import { APP, BAYVIEW, finish, open, requests, step } from "./chrome.mjs";
await finish(async () => {
  const p = await open(APP), site = await open(BAYVIEW);
  await p.until("!!document.querySelector('#ask button')"); await p.shot("1-home");
  await site.until("!!document.querySelector('#bot')"); await site.click("#bot"); await site.until("document.querySelector('#list').innerText.includes('No permission attached')"); step("a bot with no permission is refused");
  await p.click("[data-do=example]"); await p.until("document.querySelectorAll('#trials > li').length === 6"); await p.shot("2-sheets", "#questions"); await p.shot("3-trials", "#matches");
  await p.click("[data-do=replay]"); await p.until("document.querySelector('[data-note=replay]').textContent.includes('Sign a permission')"); step("the agent cannot act before the person signs");
  await p.c("Page.bringToFront"); await p.click("[data-do=sign]"); await p.until("document.querySelector('#slip').classList.contains('active')"); step("permission signed with a passkey"); await p.shot("4-signed", "#permission");
  const before = requests.length; await p.click("[data-do=replay]"); await p.until("document.querySelector('#log').innerText.includes('The agent refused')", 40000); step("replay: trial found, agent admitted, records request refused");
  await p.until("!document.body.classList.contains('night')"); await p.shot("5-replay", "#permission"); await p.shot("6-sheets-after", "#questions");
  const posts = requests.slice(before).filter((r) => r.method === "POST"); assert.equal(posts.length, 1); assert.deepEqual(Object.keys(JSON.parse(posts[0].postData)).sort(), ["checklist", "trial", "verdict"]);
  const all = JSON.stringify(requests.map((r) => [r.url, r.postData])); for (const q of ["hr_positive", "her2_positive", "tissue_ok", "\"age\""]) assert.ok(!all.includes(q), q); step("the only message sent has three fields, and no answer left the browser");
  await site.until("document.querySelector('#list').innerText.includes('Likely match for NCT07905001')"); await site.shot("7-study-site");
  await p.click("[data-do=revoke]"); await p.until("document.querySelector('#slip').classList.contains('cancelled')"); await p.click("[data-do=tryCancelled]"); await p.until("document.querySelector('#log').innerText.includes('The person cancelled')"); step("cancelled, and the next request is refused"); await p.shot("8-cancelled", "#permission");
  await p.c("Page.reload"); await p.until("document.querySelector('#slip')?.classList.contains('cancelled')"); step("state survives a reload");
});
