// Drives real Chrome with a virtual passkey, for the browser tests. Set SHOTS to a folder to save screenshots.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// Set APP and BAYVIEW to test the public sites.
export const APP = process.env.APP ?? "http://localhost:8080/", BAYVIEW = process.env.BAYVIEW ?? "http://localhost:8091/";
const shots = process.env.SHOTS, dir = mkdtempSync(join(tmpdir(), "qualify-"));
const chrome = spawn(process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run", "--window-size=1280,900", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const endpoint = await new Promise((ok, no) => { let s = ""; chrome.stderr.on("data", (d) => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); chrome.on("exit", () => no(new Error(s))); setTimeout(() => no(new Error("Chrome did not start")), 30000).unref(); });
const ws = new WebSocket(endpoint); await new Promise((ok) => (ws.onopen = ok));
let n = 0; const waiting = new Map();
export const errors = [], requests = [], on = {};
ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); } else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); else if (m.method === "Network.requestWillBeSent") requests.push(m.params.request); else on[m.method]?.(m.params, m.sessionId); };
const call = (method, params = {}, sessionId) => new Promise((ok, no) => { waiting.set(++n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
export const open = async (url) => { const { targetId } = await call("Target.createTarget", { url: "about:blank" }); const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const c = (m, p) => call(m, p, sessionId); await c("Page.enable"); await c("Runtime.enable"); await c("Network.enable"); await c("WebAuthn.enable"); await c("Emulation.setFocusEmulationEnabled", { enabled: true });
  await c("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await c("Page.navigate", { url });
  const run = async (expression) => { const r = await c("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (expr, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await run(expr).catch(() => false)) return; await new Promise((ok) => setTimeout(ok, 100)); } throw new Error(`Timed out: ${expr}\nLog: ${await run("document.querySelector('#log')?.innerText")}\nNotice: ${await run("document.querySelector('#notice')?.textContent")}`); };
  const click = (sel) => run(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const shot = async (name, sel) => { if (!shots) return; if (sel) await run(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({behavior:"instant"})`); await new Promise((ok) => setTimeout(ok, 1100)); writeFileSync(join(shots, name + ".png"), Buffer.from((await c("Page.captureScreenshot")).data, "base64")); };
  return { c, run, until, click, shot }; };
export const step = (s) => console.log("ok", s);
export async function finish(work) {
  try { await work(); if (errors.length) throw new Error("page errors"); step("no page errors"); }
  catch (e) { console.error("FAILED", e.message, errors); process.exitCode = 1; }
  finally { ws.close(); chrome.kill(); await new Promise((ok) => chrome.on("exit", ok)); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
}
