// The web app from this checkout, in front of a running TubeHaus: for trying changes to web/ on a TV without
// deploying them. It answers like deploy/Caddyfile.docker for the app's own files (/y/*, the pages, /login and
// /signup) and passes everything else to the TubeHaus at --upstream (its sign-in check and API included).
//
//   node scripts/tv/serve.mjs --upstream http://192.168.1.10:8080 [--port 8797]
//
// Then open http://<this computer's address>:8797 in the TV app (or move an open one there, see CLAUDE.md).
// Nothing is cached: every reload gets the files as they are on disk.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, normalize, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const arg = (name, d) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : d; };
const UP = new URL(arg("upstream", "http://127.0.0.1:8080"));
const PORT = +arg("port", 8797);
const WEB = resolve(dirname(fileURLToPath(import.meta.url)), "../../web");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png",
  ".woff2": "font/woff2", ".woff": "font/woff", ".ico": "image/x-icon" };
const PAGES = /^\/($|watch$|results$|shorts($|\/)|channel\/|c\/|user\/|@|playlist$|feed\/|settings$|hashtag\/)/;
const NOT_PAGES = /^\/feed\/(channel|playlist|private|webhook)/;

async function file(res, rel) {
  const path = normalize(join(WEB, rel));
  if (!path.startsWith(WEB + "/")) { res.writeHead(403).end(); return; }
  try {
    if (!(await stat(path)).isFile()) throw 0;
    res.writeHead(200, { "Content-Type": TYPES[extname(path)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(await readFile(path));
  } catch { res.writeHead(404).end(); }
}

http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const html = /text\/html/.test(req.headers.accept || "") && /^(GET|HEAD)$/.test(req.method);
  if (u.pathname.startsWith("/y/")) return file(res, decodeURIComponent(u.pathname));
  if (u.pathname === "/login" || u.pathname === "/signup") return file(res, "/y/auth.html");
  if (html && PAGES.test(u.pathname) && !NOT_PAGES.test(u.pathname) && !u.searchParams.has("classic")) return file(res, "/index.html");
  // the rest to the TubeHaus (streams pass through as they come)
  const up = http.request({ host: UP.hostname, port: UP.port || 80, method: req.method, path: req.url,
    headers: { ...req.headers, host: UP.host } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on("error", (e) => { if (!res.headersSent) res.writeHead(502); res.end(String(e)); });
  req.pipe(up);
}).listen(PORT, "0.0.0.0", () => console.log(`web/ from this checkout on :${PORT}, the rest from ${UP.origin}`));
