# TubeHaus: notes for coding agents

TubeHaus is a self-hosted YouTube front end. This checkout is a fork's work branch for **LG webOS TVs**:
`webos-legacy` (webOS 4–6, tested on two TVs) and `webos3` (adds an experimental build for webOS 3). For a person
testing on a webOS 3 TV, start with [TESTING-WEBOS3.md](TESTING-WEBOS3.md).

## Layout

- `server/tubehaus_server.py`: the server (Python, one file): API, its own YouTube engine, streams. Runs in the
  `ghcr.io/biolend83/tubehaus` image; this branch doesn't change it.
- `web/`: the web app, plain ES modules, no build step. `web/index.html` is every page; `web/y/*.js` the code
  (`main.js` starts it, `player.js` wraps Shaka Player, `tv.js` is TV mode: remote keys and focus, `core.js`,
  `pages.js`, `watch.js`, …); `web/y/app.css` + `spatial.css` the styles; `web/y/lang/*.js` translations (the
  source language is Korean). Served as files by Caddy (`deploy/Caddyfile.docker`), the rest proxied to the server.
- `tv-apps/`: the TV apps. `start.html` is the whole app (it remembers the server's address and opens it);
  `webos/appinfo.json`; `build-webos.sh` builds the `.ipk`. On the TV the web app runs from the server, so fixing the
  web app needs no reinstall on the TV.
- `scripts/legacy/`: builds `web/y/legacy/` (below). `scripts/tv/`: tools for TVs (below).

## Builds for older TV browsers

The modules need Chromium 80+. Older TV browsers load one classic script instead, chosen in `web/index.html`
(and `web/y/auth.html`) by two syntax tests:

| webOS | TVs | Chromium | loads |
|---|---|---|---|
| 22+ | 2022– | 87+ | the modules |
| 4, 5, 6 | 2018–21 | 53, 68, 79 | `web/y/legacy/index.js` (esbuild, target chrome53) |
| 3 | 2016–17 | 38 | `web/y/legacy/index38.js` (esbuild bundle → SWC to ES5, experimental) |

`localStorage["tubehaus.legacy"] = "38"` makes a newer browser take the Chromium 38 way (bundle **and** CSS),
to try it on a TV that is easier to get at.

- **JS polyfills**: `scripts/legacy/polyfills.js` (both builds), `polyfills38.js` (38 only: KeyboardEvent.key,
  listener options, play() promise, closest, CSS.escape), plus core-js, whatwg-fetch and intersection-observer
  in the 38 build. Polyfills go in **front** of the bundle as text (bundler helpers read some at start).
- **CSS**: `web/y/legacy.js` (plain ES5, loaded on every browser without `color-mix()`) rewrites the page's
  stylesheets into one `<style>`: color-mix, :is(), dvh, aspect-ratio, :focus-visible, flex gap (as margins),
  env(), min()/max()/clamp() (worked out in px), CSS grid (as flex + per-child widths, Chromium < 57), and for
  Chromium < 49 (no CSS variables): every `var()` resolved from the rules matching `<html>` (redone on theme
  change), nested calc() flattened, -webkit-filter, `:not(a, b)` split, var() in style attributes. Gap and grid
  read the browser's CSSOM where custom properties exist, the stylesheets' own parsed text where they don't.
- **After any change in `web/y/`**: `cd scripts/legacy && npm ci && npm run build && npm run check`, and commit
  `web/y/legacy/` with it. CI fails if the built files differ or don't parse at their level (`check.mjs`:
  ES2019-minus for the 53 build, ES5 for the 38 build, `legacy.js` and `start.html`).

**Rules that keep old TVs working**

- `web/y/legacy.js` and `tv-apps/start.html` run unbuilt on every TV: ES5 only, no fetch (use XMLHttpRequest),
  nothing newer than Chromium 38 without a check.
- Anything in `web/y/*.js` is fine to write modern; the build lowers syntax. A *new browser API* the app relies on
  needs a polyfill (or a guard) for Chromium 38/53, like the ones above.
- Inline `<script>`s in `web/index.html` run before any polyfill: ES5, guard every newer API.

## Looking into the TV

The TV must be in Developer Mode and known to the webOS CLI (`ares-setup-device --list`). `scripts/tv/cdp.mjs`
talks to the running app through its DevTools (it starts `ares-inspect` itself):

```sh
node scripts/tv/cdp.mjs tv url
node scripts/tv/cdp.mjs tv eval '({ ua: navigator.userAgent, step: window.__step, legacy38: !!window.__legacy38 })'
node scripts/tv/cdp.mjs tv shot /tmp/tv.png            # then look at the image
node scripts/tv/cdp.mjs tv keys Down,Down,Enter 'document.activeElement.className'
node scripts/tv/cdp.mjs tv open http://192.168.1.50:8080/feed/music
```

- Old DevTools (Chromium 53 and older) don't wait for promises: leave a result on `window` and read it next call.
- Screenshots don't include video (it is on the TV's own video layer); read `video.videoWidth`,
  `getVideoPlaybackQuality()` etc. instead.
- To try changes to `web/` without deploying: `node scripts/tv/serve.mjs --upstream http://<server>:8080` serves
  this checkout's web app on port 8797 and proxies the rest; move the TV app there with `cdp.mjs … open`.
- The server logs what TVs report (`/api/p/plog`): `docker compose logs tubehaus | grep player` (`ev=error`,
  `ev=reject`, `ev=legacycss`, `ev=alive10s … step=rendered`).
- `ares-device -i -d tv` gives the model and the SDK version (webOS 3.x, 4.x …). The firmware version (e.g.
  05.50.70) is not the webOS version; the browser's `Chrome/NN` in the user agent is what decides.

## What we learned on real TVs (webOS 4 and 5)

- **Playback**: Shaka asks by full codec names (`vp09.00.51.08`); Chromium 53 knows only `vp9`, so all VP9 (and
  with it 1440p/4K) was dropped. `polyfills.js` maps the name; Shaka's own fix for this is off on webOS.
  Chromium 53 has **no Opus**; VP9 + AAC works. Without SourceBuffer.changeType the player prefers VP9.
- `play()` called while a video loads rejects with AbortError: not an autoplay refusal (the player used to mute).
- Menu items are `.mi[data-a]` divs; TV navigation (`tv.js`) focuses them and OK clicks them.
- Missing `env()` (Chromium 68) collapsed the masthead (`--mast`) and dropped the side menu down the page.
- The page's static text is Korean until translated; it stays hidden until then (`i18n-wait`).
- 2018/2020 LG TVs trust ZeroSSL certificates (HTTPS through Caddy worked on both).

## Conventions

- Commit messages: a short title saying what changed for the user, then why; the repo's style is plain prose.
- Don't edit generated files (`web/y/legacy/*`, `server/sabr/vendor.mjs`): change the source and rebuild.
- `git push` goes to the fork (`origin`); `upstream` is the original project.
