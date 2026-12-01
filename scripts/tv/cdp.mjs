// Look into the TubeHaus TV app on an LG webOS TV in Developer Mode, through its DevTools (ares-inspect):
//
//   node scripts/tv/cdp.mjs <device> url                        the page the app shows
//   node scripts/tv/cdp.mjs <device> eval '<js expression>'     its value (JSON); see the note on promises below
//   node scripts/tv/cdp.mjs <device> shot <file.png>            a screenshot of the page (not the video: the TV
//                                                               draws video on its own layer, it comes out black)
//   node scripts/tv/cdp.mjs <device> keys Down,Down,Enter ['<js>']   remote key presses (Up Down Left Right Enter
//                                                               Back), 0.6 s apart; with <js>, its value after each
//   node scripts/tv/cdp.mjs <device> open <url>                 move the app to another address (reload)
//
// <device> is a name from `ares-setup-device --list`. Needs Node 22+ (WebSocket) and the webOS CLI
// (npm i -g @webos-tools/cli). The app's id is io.github.biolend83.tubehaus (tv-apps/webos/appinfo.json).
//
// Promises: webOS 5 and newer (Chromium 68+) wait for a promise the expression returns. Older DevTools (webOS 4,
// Chromium 53; webOS 3) don't: start the work with one eval that leaves its result on window (window.__r = ...),
// then read it with a second eval a moment later.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const [device, cmd, ...rest] = process.argv.slice(2);
const APP = "io.github.biolend83.tubehaus";
const KEYS = { Up: ["ArrowUp", 38], Down: ["ArrowDown", 40], Left: ["ArrowLeft", 37], Right: ["ArrowRight", 39], Enter: ["Enter", 13], Back: ["GoBack", 461] };
if (!device || !cmd) { console.error("usage: node scripts/tv/cdp.mjs <device> url|eval|shot|keys|open ..."); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const inspector = spawn("ares-inspect", ["-d", device, "-a", APP], { stdio: ["ignore", "pipe", "pipe"] });
const done = (code) => { try { inspector.kill(); } catch { } process.exit(code); };

const port = await new Promise((ok, no) => {
  let out = "";
  const read = (b) => { out += b; const m = /localhost:(\d+)/.exec(out); if (m) ok(m[1]); else if (/ERR!/.test(out)) no(new Error(out.trim())); };
  inspector.stdout.on("data", read); inspector.stderr.on("data", read);
  setTimeout(() => no(new Error("ares-inspect gave no address in 30 s (is the TV on, Developer Mode on, the app open?)\n" + out)), 30000);
}).catch((e) => { console.error(e.message); done(1); });

let pages = [];
for (let i = 0; i < 20 && !pages.length; i++) {
  try { pages = (await (await fetch(`http://localhost:${port}/json`)).json()).filter((p) => p.webSocketDebuggerUrl); } catch { }
  if (!pages.length) await sleep(500);
}
if (!pages.length) { console.error("no page to inspect"); done(1); }
if (cmd === "url") { console.log(pages[0].url); done(0); }

const sock = new WebSocket(pages[0].webSocketDebuggerUrl);
let id = 0;
const wait = new Map();
const call = (method, params = {}) => new Promise((res) => { const i = ++id; wait.set(i, res); sock.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => {
  const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.error) return { error: r.error.message };
  if (r.result.exceptionDetails) return { exception: r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text };
  return r.result.result.value;
};
sock.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } };
await new Promise((ok) => { sock.onopen = ok; });

if (cmd === "eval") console.log(JSON.stringify(await ev(rest.join(" ")), null, 1));
else if (cmd === "shot") {
  const r = await call("Page.captureScreenshot", { format: "png" });
  if (!r.result) { console.error(JSON.stringify(r.error || r)); done(1); }
  writeFileSync(rest[0] || "tv.png", Buffer.from(r.result.data, "base64"));
  console.log("saved", rest[0] || "tv.png");
} else if (cmd === "keys") {
  for (const k of (rest[0] || "").split(",").filter(Boolean)) {
    if (!KEYS[k]) { console.error("unknown key " + k + " (" + Object.keys(KEYS).join(" ") + ")"); done(2); }
    const [key, code] = KEYS[k];
    for (const type of ["rawKeyDown", "keyUp"]) await call("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code });
    await sleep(600);
    console.log(k.padEnd(6), rest[1] ? JSON.stringify(await ev(rest[1])) : "");
  }
} else if (cmd === "open") {
  await ev(`location.href = ${JSON.stringify(rest[0])}; "ok"`);
  console.log("opening", rest[0]);
} else { console.error("unknown command " + cmd); done(2); }
sock.close();
done(0);
