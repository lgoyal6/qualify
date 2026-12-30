// The assistant's tools and confirm dialogs in real Chrome, with a scripted stand-in for the AI model. Needs `npm run dev`.
// It also reads everything the page sent to the model and checks that no health answer is in it.
import assert from "node:assert/strict";
import { APP, finish, on, open, step } from "./chrome.mjs";
let script = []; const seen = [];
await finish(async () => {
  const p = await open(APP);
  on["Fetch.requestPaused"] = async ({ requestId, request }) => {
    const headers = [["access-control-allow-origin", "*"], ["access-control-allow-headers", "authorization, content-type, *"], ["content-type", "text/event-stream"]].map(([name, value]) => ({ name, value }));
    if (request.method === "OPTIONS" || !request.postData) return p.c("Fetch.fulfillRequest", { requestId, responseCode: request.method === "OPTIONS" ? 204 : 200, responseHeaders: headers, body: btoa("{}") });
    seen.push(JSON.parse(request.postData)); const s = script.shift() ?? { text: "SCRIPT ENDED" };
    const message = s.tool ? { role: "assistant", content: "", tool_calls: [{ index: 0, id: `c${seen.length}`, type: "function", function: { name: s.tool, arguments: JSON.stringify(s.args ?? {}) } }] } : { role: "assistant", content: s.text };
    await p.c("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: headers, body: btoa(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [{ index: 0, delta: message, finish_reason: s.tool ? "tool_calls" : "stop" }] })}\n\ndata: [DONE]\n\n`) });
  };
  await p.c("Fetch.enable", { patterns: [{ urlPattern: "https://api.otari.ai/*" }] });
  await p.until("!!document.querySelector('#ns-key')"); await p.until("!!document.querySelector('#ask button')");
  await p.click("[data-do=example]"); await p.run(`document.querySelector('.ns-settings').open = true; document.querySelector('#ns-key').value = 'stand-in-key'; document.querySelector('#ns-key').dispatchEvent(new Event('input', {bubbles:true})); document.querySelector('#ns-apply').click()`);
  const say = async (text, steps, end) => { script = [...steps, { text: end }]; const from = seen.length; await p.until("!document.querySelector('#ns-send').disabled"); await p.run(`(() => { const i = document.querySelector('#ns-input'); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', {bubbles:true})); document.querySelector('#ns-send').click(); })()`); return from; };
  const results = (from) => seen.slice(from).flatMap((r) => r.messages.filter((m) => m.role === "tool").map((m) => m.content)).join("\n");
  const ended = (end) => p.until(`document.querySelector('#ns-msgs').innerText.includes(${JSON.stringify(end)})`);
  const act = (tool, args) => [{ tool: "permission_agent", args: { request: "The visitor asked for this." } }, { tool, args }, { text: "Told the assistant." }];
  const dialog = "document.querySelector('dialog.assistant-review')";

  let from = await say("Which trials fit me?", [{ tool: "website_get_prescreen_state" }], "Done one."); await ended("Done one.");
  assert.match(results(from), /Not enough information yet/); step("the assistant reads results from the page");
  from = await say("Send it", act("website_send_likely_match", { trial_id: "NCT07965893" }), "Done two."); await ended("Done two.");
  assert.match(results(from), /Only a likely match can be sent/); step("a match that is not likely opens no dialog and is refused");

  await p.c("Page.bringToFront"); await p.click("[data-do=sign]"); await p.until("document.querySelector('#slip').classList.contains('active')");
  await p.run("(async () => { const { App } = await import('/script.js'); App.page.state.replayed = true; App.page.render(); })()");
  from = await say("Send the new one", act("website_send_likely_match", { trial_id: "NCT07905001" }), "Done three."); await p.until(`!!${dialog}`);
  const words = await p.run(`${dialog}.innerText`); assert.match(words, /Bayview Study Office \(demo\)/); assert.match(words, /does not include your answers/); await p.shot("13-dialog");
  await p.click("dialog.assistant-review .assistant-decline"); await ended("Done three."); assert.equal(await p.run("document.querySelectorAll('.sent').length"), 0); step("declining the dialog sends nothing");
  from = await say("Send it after all", act("website_send_likely_match", { trial_id: "NCT07905001" }), "Done four."); await p.until(`!!${dialog}`); await p.run(`[...${dialog}.querySelectorAll('button')].find(b => b.textContent === 'Send it').click()`); await ended("Done four.");
  const reference = await p.run("document.querySelector('.sent b').textContent"); assert.match(reference, /^Q-/); step("confirming sends the match");
  from = await say("Cancel my permission", act("website_cancel_permission"), "Done five."); await p.until(`!!${dialog}`); await p.run(`[...${dialog}.querySelectorAll('button')].find(b => b.textContent === 'Cancel the permission').click()`); await ended("Done five.");
  assert.ok(await p.run("document.querySelector('#slip').classList.contains('cancelled')")); step("confirming the cancel cancels it");

  const sent = JSON.stringify(seen); assert.ok(!sent.includes(reference), "the model saw the reference");
  for (const secret of ["hr_positive", "her2_positive", "tissue_ok", "pregnant\\\":", "Has the cancer grown or spread after standard treatment"]) assert.ok(!sent.includes(secret), `the model saw ${secret}`);
  assert.ok(seen.length >= 14); step(`none of ${seen.length} model requests held a health answer or the reference`);
});
