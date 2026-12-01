// The language each file for older TV browsers must be in (CI runs this after the build):
//   legacy/index.js, auth.js         ES2016 + optional catch binding (Chromium 53, LG webOS 4)
//   legacy/index38.js, auth38.js     ES5 (Chromium 38, LG webOS 3)
//   y/legacy.js, tv-apps/start.html  ES5: they run as they are, before any polyfill, on every TV
// A file that doesn't parse here would stop the whole app on those TVs.
import { parse } from "acorn";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FILES = [
  ["web/y/legacy/index.js", 2019], ["web/y/legacy/auth.js", 2019],   // 2019 for "catch {", which Chromium 53 has; nothing newer
  ["web/y/legacy/index38.js", 5], ["web/y/legacy/auth38.js", 5],
  ["web/y/legacy.js", 5], ["tv-apps/start.html", 5],
];
let fail = 0;
for (const [file, es] of FILES) {
  let src = readFileSync(join(ROOT, file), "utf8");
  if (file.endsWith(".html")) src = [...src.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n;\n");
  try { parse(src, { ecmaVersion: es, sourceType: "script" }); console.log(`ok   ES${es === 5 ? 5 : es}  ${file}`); }
  catch (e) { fail = 1; console.log(`FAIL ES${es}  ${file}: ${e.message}`); }
}
// The ES2019 parse above still lets through syntax Chromium 53 lacks: async functions (55), object spread (60), regex
// lookbehind and named groups (62-64), \p{...} (64). esbuild's chrome53 target and the regex step rewrite them;
// this makes sure none came back.
for (const file of ["web/y/legacy/index.js", "web/y/legacy/auth.js"]) {
  const src = readFileSync(join(ROOT, file), "utf8");
  const bad = [[/\basync\s+function\b|\basync\s*\(/, "async function"], [/\(\?<[=!a-zA-Z]/, "regex lookbehind or named group"], [/\\p\{/, "\\p{ in a regex"]]
    .filter(([re]) => re.test(src)).map(([, what]) => what);
  if (bad.length) { fail = 1; console.log(`FAIL Chromium 53  ${file}: ${bad.join(", ")}`); }
}
process.exit(fail);
