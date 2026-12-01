// Older TV browsers (Chromium 85: 2022 Samsung TVs, #106) don't know color-mix(), :is(), aspect-ratio or dvh, and
// drop every rule that uses them. Here the page's own stylesheets are rewritten for them: color-mix() becomes the
// mixed colour (worked out again when the theme changes), :is(a, b) x becomes a x, b x, dvh becomes vh, and
// aspect-ratio becomes a height from the element's width. Newer browsers never load this file.
// Older still (Chromium 68-83: LG webOS 5 and 6), two more: :focus-visible (Chromium 86; a rule that names it is
// dropped whole, and the TV's focus ring with it) becomes :focus, and flex gap (Chromium 84) becomes margins (below).
(function () {
  var links = [].slice.call(document.querySelectorAll('link[rel="stylesheet"][href*="/y/"]'));
  var sources = [], style = document.createElement("style"), probe = document.createElement("canvas").getContext("2d");
  document.head.appendChild(style);

  function rgba(c) {
    c = c.trim();
    if (c === "transparent") return [0, 0, 0, 0];
    probe.fillStyle = "#000"; probe.fillStyle = c;
    var v = probe.fillStyle, m;
    if (v[0] === "#") return [parseInt(v.substr(1, 2), 16), parseInt(v.substr(3, 2), 16), parseInt(v.substr(5, 2), 16), 1];
    m = v.match(/[\d.]+/g) || [0, 0, 0, 1];
    return [+m[0], +m[1], +m[2], m[3] == null ? 1 : +m[3]];
  }
  function value(s, root) {
    return s.replace(/var\((--[\w-]+)(?:,([^()]*))?\)/g, function (_, n, d) { return root.getPropertyValue(n).trim() || (d || "").trim(); });
  }
  // color-mix(in srgb, A p%, B [q%]) with plain arguments (no nested parentheses but var())
  function mix(css, root) {
    return css.replace(/color-mix\(in srgb,\s*((?:[^(),]|\([^()]*\))+?)\s+([\d.]+)%\s*,\s*((?:[^(),]|\([^()]*\))+?)(?:\s+[\d.]+%)?\s*\)/g, function (_, a, p, b) {
      var x = rgba(value(a, root)), y = rgba(value(b, root)), t = +p / 100;
      var al = x[3] * t + y[3] * (1 - t);
      if (al <= 0) return "rgba(0,0,0,0)";
      var ch = [0, 1, 2].map(function (i) { return Math.round((x[i] * x[3] * t + y[i] * y[3] * (1 - t)) / al); });
      return "rgba(" + ch.join(",") + "," + al.toFixed(3) + ")";
    });
  }
  // :is(a, b) inside a selector: one selector per choice
  function expand(sel) {
    var m = sel.match(/:is\(([^()]*)\)/);
    if (!m) return [sel];
    var out = [];
    m[1].split(",").forEach(function (c) { out = out.concat(expand(sel.replace(m[0], c.trim()))); });
    return out;
  }
  function selectors(css) {
    return css.replace(/([^{}@;]+)\{/g, function (all, sel) {
      if (sel.indexOf(":is(") < 0) return all;
      // a comment (or the line break) in front stays as it was
      var cut = sel.lastIndexOf("*/") + 1;
      var lead = cut > 0 ? sel.slice(0, cut + 1) : (sel.match(/^\s*/) || [""])[0];
      sel = sel.slice(lead.length);
      var list = [];
      sel.split(/,(?![^()]*\))/).forEach(function (s) { list = list.concat(expand(s.trim())); });
      return lead + list.join(", ") + " {";
    });
  }
  // aspect-ratio: kept for a script that sets the height (below); the rest as it is
  var ratios = [];
  function aspects(css) {
    return css.replace(/([^{}@;]+)\{([^{}]*aspect-ratio:\s*([\d.]+)\s*(?:\/\s*([\d.]+))?[^{}]*)\}/g, function (all, sel, body, w, h) {
      ratios.push([sel.trim(), (+h || 1) / +w]);
      return all;
    });
  }
  // ---- flex gap. The browser keeps gap in what it parsed (grids have it since Chromium 66) but flex boxes ignore it.
  // The rules that set one are read from that; a flex box they match gets data-fg (r: a row, c: a column, w: wrapping)
  // and its gap as --fg-r / --fg-c, and the rules in gapStyle space its children with margins instead. They come after
  // the page's rules, so a child's own "margin: 0" doesn't undo the gap; the few "margin-left/top: auto" (pushing a
  // child to the end) are written again after them. Close enough: not exact for hidden first children or wrap's edges.
  var flexGap = (function () {
    var d = document.createElement("div");
    d.style.cssText = "display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden";
    d.appendChild(document.createElement("div"));
    d.appendChild(document.createElement("div"));
    document.body.appendChild(d);
    var ok = d.scrollHeight === 1;
    document.body.removeChild(d);
    return ok;
  })();
  var noFocusVisible = (function () { try { document.querySelector(":focus-visible"); return false; } catch (e) { return true; } })();
  var gapRules = [], gapAll = "", gapSeen = new WeakMap();
  function gapValue(v) { return !v || v === "normal" ? "0px" : v; }
  function collect(rules, media, autos) {
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.cssRules && r.media) { collect(r.cssRules, r.media.mediaText, autos); continue; }
      if (!r.selectorText || !r.style) continue;
      var rg = r.style.rowGap, cg = r.style.columnGap;
      if (rg || cg) {
        try { document.querySelector(r.selectorText); } catch (e) { continue; }
        gapRules.push({ sel: r.selectorText, r: gapValue(rg), c: gapValue(cg), media: media });
      }
      var ml = r.style.marginLeft === "auto", mt = r.style.marginTop === "auto";
      if (ml || mt) autos.push((media ? "@media " + media + " { " : "") + r.selectorText + " { " +
        (ml ? "margin-left: auto; " : "") + (mt ? "margin-top: auto; " : "") + "}" + (media ? " }" : ""));
    }
  }
  function gapSetup() {
    var autos = [];
    try { collect(style.sheet.cssRules, "", autos); } catch (e) { return; }
    if (!gapRules.length) return;
    gapAll = gapRules.map(function (g) { return g.sel; }).join(", ");
    var gs = document.createElement("style");
    gs.textContent = "[data-fg=r] > * + * { margin-left: var(--fg-c); }\n" +
      "[data-fg=c] > * + * { margin-top: var(--fg-r); }\n" +
      "[data-fg=w] > * { margin-right: var(--fg-c); margin-bottom: var(--fg-r); }\n" + autos.join("\n");
    document.head.appendChild(gs);
  }
  function gapped() {
    if (!gapAll) return;
    var page = document.documentElement.className + " " + innerWidth + "x" + innerHeight, on = [], now = new Set();
    for (var k = 0; k < gapRules.length; k++) on.push(!gapRules[k].media || matchMedia(gapRules[k].media).matches);
    var els = document.querySelectorAll(gapAll);
    for (var i = 0; i < els.length; i++) {
      var el = els[i], key = page + "|" + (el.getAttribute("class") || "");
      now.add(el);
      if (gapSeen.get(el) === key) continue;
      gapSeen.set(el, key);
      var g = null;   // the last rule in the stylesheet that applies (close enough: specificity is not weighed)
      for (var j = gapRules.length - 1; j >= 0; j--) if (on[j] && el.matches(gapRules[j].sel)) { g = gapRules[j]; break; }
      var cs = getComputedStyle(el), mode = "";
      if (g && /flex/.test(cs.display)) mode = cs.flexWrap !== "nowrap" ? "w" : /column/.test(cs.flexDirection) ? "c" : "r";
      if (mode) { el.setAttribute("data-fg", mode); el.style.setProperty("--fg-r", g.r); el.style.setProperty("--fg-c", g.c); }
      else if (el.hasAttribute("data-fg")) el.removeAttribute("data-fg");
    }
    // a box no rule matches any more (its class changed) loses its margins
    var old = document.querySelectorAll("[data-fg]");
    for (var n = 0; n < old.length; n++) if (!now.has(old[n])) { old[n].removeAttribute("data-fg"); gapSeen.delete(old[n]); }
  }

  function build() {
    var root = getComputedStyle(document.documentElement);
    style.textContent = sources.map(function (s) { return mix(s, root); }).join("\n");
  }
  function sized() {
    ratios.forEach(function (r) {
      var els; try { els = document.querySelectorAll(r[0]); } catch (e) { return; }
      for (var i = 0; i < els.length; i++) {
        var el = els[i], cs = getComputedStyle(el);
        if (cs.aspectRatio) continue;
        var w = el.getBoundingClientRect().width;
        // only heights set here (data-arh) are set again: one the page set itself is left alone
        if (w > 0 && (!el.style.height || el.dataset.arh)) { el.style.height = Math.round(w * r[1]) + "px"; el.dataset.arh = "1"; }
      }
    });
  }

  Promise.all(links.map(function (l) { return fetch(l.href).then(function (r) { return r.text(); }); })).then(function (texts) {
    sources = texts.map(function (t) {
      if (noFocusVisible) t = t.replace(/:focus-visible/g, ":focus");
      t = selectors(t.replace(/(\d)dvh/g, "$1vh")); aspects(t); return t;
    });
    build();
    if (!flexGap) gapSetup();
    links.forEach(function (l) { l.disabled = true; });
    // the theme lives on <html> (its class and data attributes): mixed colours again when it changes
    new MutationObserver(function () { build(); later(); }).observe(document.documentElement, { attributes: true });
    var due = false;
    function later() { if (!due) { due = true; requestAnimationFrame(function () { due = false; sized(); gapped(); }); } }
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    addEventListener("resize", later);
    sized();
    gapped();
  }).catch(function () {});
})();
