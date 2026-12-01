// Older TV browsers (Chromium 85: 2022 Samsung TVs, #106) don't know color-mix(), :is(), aspect-ratio or dvh, and
// drop every rule that uses them. Here the page's own stylesheets are rewritten for them: color-mix() becomes the
// mixed colour (worked out again when the theme changes), :is(a, b) x becomes a x, b x, dvh becomes vh, and
// aspect-ratio becomes a height from the element's width. Newer browsers never load this file.
// Older still (Chromium 68-83: LG webOS 5 and 6), two more: :focus-visible (Chromium 86; a rule that names it is
// dropped whole, and the TV's focus ring with it) becomes :focus, and flex gap (Chromium 84) becomes margins (below).
// And on webOS 5 (Chromium 68): env() (Chromium 69) becomes its fallback (TVs have no notch: the masthead's height
// --mast is built from it, and without it the masthead shrinks and the side menu falls down the page), and min(),
// max() and clamp() (Chromium 79) become the size they work out to on this screen (below).
// And on webOS 4 (Chromium 53, no CSS grid at all): a grid becomes a wrapping flex box whose children get the grid's
// column widths, places and gaps (below).
// And on webOS 3 (Chromium 38, experimental: no CSS variables at all): each var() is written as its value, gap and
// grid read the stylesheets' own text, calc() isn't nested, filter gets its -webkit- name and :not(a, b) is split
// (below). localStorage "tubehaus.legacy" = "38" takes this way on a newer browser too, to try it there.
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
      // a rule that gives the height and not the width (a Short: height: 100%; aspect-ratio: 9/16) wants the width
      // from the height; any other, the height from the width
      var byHeight = /(^|[;\s])height\s*:/.test(body) && !/(^|[;\s])width\s*:/.test(body);
      ratios.push([sel.trim(), (+h || 1) / +w, byHeight]);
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
  // Chromium 53 (webOS 4) doesn't know gap at all and drops it from what it parsed: each gap is also written as a
  // custom property (--lg-gap, --lg-row-gap, --lg-column-gap), which every browser keeps, and read from there
  function gapVars(css) {
    return css.replace(/(^|[{;\s])(row-gap|column-gap|gap)(\s*:\s*)([^;{}]+)/g, function (all, lead, prop, colon, v) {
      return all + "; --lg-" + prop + ": " + v.replace(/\s*!important\s*$/, "");
    });
  }
  function words(v) { return (v.match(/(?:[^\s(]+|\([^()]*(?:\([^()]*\)[^()]*)*\))+/g) || []); }
  function collect(rules, media, autos) {
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.cssRules && r.media) { collect(r.cssRules, r.media.mediaText, autos); continue; }
      if (!r.selectorText || !r.style) continue;
      var g = words(r.style.getPropertyValue("--lg-gap").trim());
      var rg = r.style.getPropertyValue("--lg-row-gap").trim() || g[0] || "", cg = r.style.getPropertyValue("--lg-column-gap").trim() || g[1] || g[0] || "";
      if (rg || cg) {
        try { document.querySelector(r.selectorText); } catch (e) { continue; }
        gapRules.push({ sel: r.selectorText, r: gapValue(rg), c: gapValue(cg), media: media });
      }
      var ml = r.style.marginLeft === "auto", mt = r.style.marginTop === "auto";
      if (ml || mt) autos.push((media ? "@media " + media + " { " : "") + r.selectorText + " { " +
        (ml ? "margin-left: auto; " : "") + (mt ? "margin-top: auto; " : "") + "}" + (media ? " }" : ""));
    }
  }
  // without CSS variables: the same from the parsed stylesheets; the gaps become the children's own margins (a child
  // that a "margin-left/top: auto" rule pushes keeps its auto margin)
  var autoRules = [];
  function collectParsed() {
    parsed.forEach(function (r) {
      var g = [], rg = "", cg = "", ml = false, mt = false;
      r.d.forEach(function (d) {
        var v = resolveVars(d[1], getVar);
        if (d[0] === "gap") g = words(v);
        else if (d[0] === "row-gap") rg = v;
        else if (d[0] === "column-gap") cg = v;
        else if (d[0] === "margin-left") ml = ml || v === "auto";
        else if (d[0] === "margin-top") mt = mt || v === "auto";
        else if (d[0] === "margin") {   // top, right, bottom, left as the shorthand gives them
          var m = words(v), top = m[0], left = m.length === 4 ? m[3] : m.length > 1 ? m[1] : m[0];
          ml = ml || left === "auto"; mt = mt || top === "auto";
        }
      });
      rg = rg || g[0] || ""; cg = cg || g[1] || g[0] || "";
      try { document.querySelector(r.sel); } catch (e) { return; }
      if (rg || cg) gapRules.push({ sel: r.sel, r: gapValue(rg), c: gapValue(cg), media: r.media });
      if (ml || mt) autoRules.push({ sel: r.sel, media: r.media, ml: ml, mt: mt });
    });
  }
  function autoOf(k) {
    var a = { ml: false, mt: false };
    autoRules.forEach(function (r) { var on = false; try { on = (!r.media || matchMedia(r.media).matches) && k.matches(r.sel); } catch (e) { } if (on) { a.ml = a.ml || r.ml; a.mt = a.mt || r.mt; } });
    return a;
  }
  function gapInline(el, mode, g) {
    [].forEach.call(el.children, function (k) { if (k.dataset.fgm) { k.style.marginLeft = k.style.marginTop = k.style.marginRight = k.style.marginBottom = ""; delete k.dataset.fgm; } });
    if (!mode) return;
    [].filter.call(el.children, function (k) { return getComputedStyle(k).display !== "none"; }).forEach(function (k, i) {
      var a = autoOf(k);
      if (mode === "r" && i && !a.ml) k.style.marginLeft = g.c;
      else if (mode === "c" && i && !a.mt) k.style.marginTop = g.r;
      else if (mode === "w") { k.style.marginRight = g.c; k.style.marginBottom = g.r; }
      k.dataset.fgm = "1";
    });
  }
  function gapSetup() {
    var autos = [];
    if (noVars) { collectParsed(); gapAll = gapRules.map(function (g) { return g.sel; }).join(", "); return; }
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
      var el = els[i], key = page + "|" + (el.getAttribute("class") || "") + "|" + el.children.length;
      now.add(el);
      if (gapSeen.get(el) === key) continue;
      gapSeen.set(el, key);
      var g = null;   // the last rule in the stylesheet that applies (close enough: specificity is not weighed)
      for (var j = gapRules.length - 1; j >= 0; j--) if (on[j] && el.matches(gapRules[j].sel)) { g = gapRules[j]; break; }
      var cs = getComputedStyle(el), mode = "";
      if (g && /flex/.test(cs.display) && !el.hasAttribute("data-lg")) mode = cs.flexWrap !== "nowrap" ? "w" : /column/.test(cs.flexDirection) ? "c" : "r";
      if (noVars) { if (mode) el.setAttribute("data-fg", mode); else el.removeAttribute("data-fg"); gapInline(el, mode, g); continue; }
      if (mode) { el.setAttribute("data-fg", mode); el.style.setProperty("--fg-r", g.r); el.style.setProperty("--fg-c", g.c); }
      else if (el.hasAttribute("data-fg")) el.removeAttribute("data-fg");
    }
    // a box no rule matches any more (its class changed) loses its margins
    var old = document.querySelectorAll("[data-fg]");
    for (var n = 0; n < old.length; n++) if (!now.has(old[n])) { old[n].removeAttribute("data-fg"); gapSeen.delete(old[n]); if (noVars) gapInline(old[n], "", null); }
  }

  // ---- min(), max(), clamp(). Each argument is worked out in px where it can be (px, vw, vh, vmin, vmax, rem and
  // calc() of them, with the page's own variables); a % or a font-relative size can't be known here. Then min()
  // keeps the smallest known one (on a TV the % one is the larger), max() keeps the unknown one if there is one
  // (likewise), clamp() its preferred value when that can't be known. Worked out again on a resize.
  var noEnv = !(window.CSS && CSS.supports("top", "env(safe-area-inset-top, 0px)"));
  var noMath = !(window.CSS && CSS.supports("width", "min(1px, 2px)"));
  function envOut(css) {
    return css.replace(/env\(\s*[\w-]+\s*(?:,\s*([^()]*?))?\s*\)/g, function (_, fb) { return fb || "0px"; });
  }
  function px(expr, root) {
    var unit = { px: 1, vw: innerWidth / 100, vh: innerHeight / 100, vmin: Math.min(innerWidth, innerHeight) / 100,
      vmax: Math.max(innerWidth, innerHeight) / 100, rem: parseFloat(root.fontSize) || 16, "": 1 };
    var t = envOut(value(expr, root)).replace(/calc\(/g, "(").match(/\d*\.?\d+(?:e[+-]?\d+)?[a-z%]*|[-+*\/()]|\S+/gi) || [], i = 0;
    function factor() {
      var k = t[i++];
      if (k === "(") { var v = sum(); if (t[i++] !== ")") throw 0; return v; }
      if (k === "-") return -factor();
      var m = /^(\d*\.?\d+(?:e[+-]?\d+)?)([a-z%]*)$/i.exec(k || "");
      if (!m || !(m[2].toLowerCase() in unit)) throw 0;
      return +m[1] * unit[m[2].toLowerCase()];
    }
    function product() { var v = factor(); while (t[i] === "*" || t[i] === "/") v = t[i++] === "*" ? v * factor() : v / factor(); return v; }
    function sum() { var v = product(); while (t[i] === "+" || t[i] === "-") v = t[i++] === "+" ? v + product() : v - product(); return v; }
    try { var v = sum(); return i === t.length && isFinite(v) ? v : NaN; } catch (e) { return NaN; }
  }
  function topLevel(s) {   // "a, calc(b, c), d" -> its three arguments
    var out = [], depth = 0, from = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === "(") depth++; else if (c === ")") depth--;
      else if (c === "," && !depth) { out.push(s.slice(from, i).trim()); from = i + 1; }
    }
    out.push(s.slice(from).trim());
    return out;
  }
  function pick(fn, args, root) {
    var vals = args.map(function (a) { return px(a, root); });
    var known = vals.filter(function (v) { return v === v; });
    var r = function (v) { return Math.round(v * 100) / 100 + "px"; };
    if (fn === "clamp") return known.length === 3 ? r(Math.max(vals[0], Math.min(vals[1], vals[2]))) : args[1];
    if (!known.length) return args[0];
    if (fn === "min") return r(Math.min.apply(null, known));
    for (var i = 0; i < args.length; i++) if (vals[i] !== vals[i]) return args[i];
    return r(Math.max.apply(null, known));
  }
  function cssMath(css, root) {
    var re = /(^|[^\w-])(min|max|clamp)\(/g, out = "", last = 0, m;
    while ((m = re.exec(css))) {
      var open = re.lastIndex - 1, depth = 0, i = open;
      for (; i < css.length; i++) { var c = css.charAt(i); if (c === "(") depth++; else if (c === ")" && --depth === 0) break; }
      if (i >= css.length) break;
      var args = topLevel(css.slice(open + 1, i)).map(function (a) { return cssMath(a, root); });
      out += css.slice(last, m.index + m[1].length) + pick(m[2], args, root);
      last = re.lastIndex = i + 1;
    }
    return out + css.slice(last);
  }

  // ---- CSS grid (Chromium 57). Each grid property (and every display) is also written as a custom property, which
  // the browser keeps and cascades (media queries and specificity included); "* { --lg-...: initial }" in front keeps
  // children from inheriting them. An element whose --lg-d comes out "grid" gets data-lg (a wrapping flex box; "c": a
  // row that scrolls sideways, grid-auto-flow: column; "p": place-items: center only) and its children their width,
  // order and margins from grid-template-columns, grid-column and the gaps. Done again when children or width change.
  var noGrid = !(window.CSS && CSS.supports("display", "grid"));
  var GRIDPROPS = { "display": "d", "grid-template-columns": "gtc", "grid-template-rows": "gtr", "grid-auto-flow": "gaf",
    "grid-auto-columns": "gac", "grid-column": "gc", "place-items": "pi" };
  function gridVars(css) {
    css = css.replace(/(^|[{;\s])(display|grid-template-columns|grid-template-rows|grid-auto-flow|grid-auto-columns|grid-column|place-items)(\s*:\s*)([^;{}]+)/g,
      function (all, lead, prop, colon, v) { return all + "; --lg-" + GRIDPROPS[prop] + ": " + v.replace(/\s*!important\s*$/, ""); });
    return "* { --lg-d: initial; --lg-gtc: initial; --lg-gtr: initial; --lg-gaf: initial; --lg-gac: initial; --lg-gc: initial; --lg-pi: initial; --lg-gap: initial; --lg-row-gap: initial; --lg-column-gap: initial; }\n" + css;
  }
  var gridAll = "", gridSeen = new WeakMap(), gridStyle = null;
  // without CSS variables: the rules that set display, a grid property or a gap (for the box) and grid-column (for
  // its children), from the parsed stylesheets; an element's values are those of the rules it matches, the last one
  // in the stylesheet winning (close enough: specificity is not weighed)
  var BOXPROPS = { "display": "d", "grid-template-columns": "gtc", "grid-template-rows": "gtr", "grid-auto-flow": "gaf",
    "grid-auto-columns": "gac", "place-items": "pi", "gap": "gap", "row-gap": "row-gap", "column-gap": "column-gap" };
  var boxRules = [], colRules = [], mq = {};
  function info(el, kid) {
    var out = {}, i;
    if (!noVars) {
      var cs = getComputedStyle(el);
      (kid ? ["gc"] : ["d", "gtc", "gtr", "gaf", "gac", "pi", "gap", "row-gap", "column-gap"]).forEach(function (n) { out[n] = cs.getPropertyValue("--lg-" + n).trim(); });
      return out;
    }
    var list = kid ? colRules : boxRules;
    for (i = 0; i < list.length; i++) {
      var r = list[i], on = false;
      if (r.media && !(r.media in mq)) mq[r.media] = matchMedia(r.media).matches;
      try { on = (!r.media || mq[r.media]) && el.matches(r.sel); } catch (e) { }
      if (on) for (var k in r.m) out[k] = r.m[k];
    }
    return out;
  }
  function gridSetup() {
    var sels = [];
    if (noVars) {
      parsed.forEach(function (r) {
        var box = {}, col = {}, nb = 0, nc = 0;
        r.d.forEach(function (d) {
          if (BOXPROPS[d[0]]) { box[BOXPROPS[d[0]]] = resolveVars(d[1], getVar); nb++; }
          else if (d[0] === "grid-column") { col.gc = resolveVars(d[1], getVar); nc++; }
        });
        try { document.querySelector(r.sel); } catch (e) { return; }
        if (nb) boxRules.push({ sel: r.sel, media: r.media, m: box });
        if (nc) colRules.push({ sel: r.sel, media: r.media, m: col });
        if (/grid/.test(box.d || "")) sels.push(r.sel);
      });
    } else (function walk(rules) {
      for (var i = 0; i < rules.length; i++) {
        var r = rules[i];
        if (r.cssRules && r.media) { walk(r.cssRules); continue; }
        if (r.selectorText && r.style && /grid/.test(r.style.getPropertyValue("--lg-d"))) {
          try { document.querySelector(r.selectorText); sels.push(r.selectorText); } catch (e) { }
        }
      }
    })(style.sheet.cssRules);
    gridAll = sels.join(", ");
    gridStyle = document.createElement("style");
    gridStyle.textContent = "[data-lg=g] { display: flex; flex-wrap: wrap; align-content: flex-start; }\n" +
      "[data-lg=c] { display: flex; flex-wrap: nowrap; }\n[data-lg=c] > * { flex-shrink: 0; }\n" +
      "[data-lg=p] { display: flex; align-items: center; justify-content: center; }\n" +
      "[data-lg=g] > *, [data-lg=c] > * { box-sizing: border-box; }";
    document.head.appendChild(gridStyle);
  }
  function lenPx(v, el, root) { var n = px(v, root); return n === n ? n : parseFloat(v) || 0; }
  // grid-template-columns -> [{ px } | { fr } | { auto }]
  function tracks(t, width, gap, root) {
    var out = [];
    words(t.replace(/\s+/g, " ")).forEach(function (w) {
      var m = /^repeat\(\s*([^,]+),\s*(.+)\)$/.exec(w);
      if (m) {
        var inner = words(m[2]), n = parseInt(m[1], 10);
        if (!(n > 0)) {   // auto-fill / auto-fit: as many as the smallest size allows
          var mm = /^minmax\(\s*([^,]+),/.exec(inner[0]), min = lenPx(mm ? mm[1] : inner[0], null, root) || 1;
          n = Math.max(1, Math.floor((width + gap) / (min + gap)));
        }
        for (var i = 0; i < n; i++) inner.forEach(function (x) { out.push(track(x)); });
      } else out.push(track(w));
    });
    function track(x) {
      var mm = /^minmax\(\s*[^,]+,\s*([^)]+)\)$/.exec(x);
      if (mm) x = mm[1].trim();
      if (/fr$/.test(x)) return { fr: parseFloat(x) || 1 };
      if (x === "auto" || /content/.test(x)) return { auto: true };
      return { px: lenPx(x, null, root) };
    }
    return out;
  }
  function gridded() {
    if (!gridAll) return;
    var root = getComputedStyle(document.documentElement), page = document.documentElement.className + " " + innerWidth;
    mq = {};
    var els = document.querySelectorAll(gridAll);
    for (var i = 0; i < els.length; i++) {
      var el = els[i], key = page + "|" + (el.getAttribute("class") || "") + "|" + el.children.length + "|" + el.clientWidth;
      if (gridSeen.get(el) === key) continue;
      gridSeen.set(el, key);
      var cs = getComputedStyle(el), f = info(el), d = f.d || "";
      if (!/grid/.test(d)) { if (el.hasAttribute("data-lg")) { el.removeAttribute("data-lg"); clearKids(el); } continue; }
      var gtc = f.gtc || "", gaf = f.gaf || "", gac = f.gac || "";
      var g = words(f.gap || ""), rg = lenPx(f["row-gap"] || g[0] || "0", el, root), cg = lenPx(f["column-gap"] || g[1] || g[0] || "0", el, root);
      if (/column/.test(gaf)) { sideways(el, gac, cg, rg, f.gtr, root); continue; }
      if (!gtc || gtc === "none") { el.setAttribute("data-lg", /center/.test(f.pi || "") ? "p" : "g"); if (!/center/.test(f.pi || "")) stack(el, rg); continue; }
      el.setAttribute("data-lg", "g");
      columns(el, cs, gtc, cg, rg, root);
    }
  }
  function kids(el) {
    return [].filter.call(el.children, function (k) { return getComputedStyle(k).display !== "none" && !/absolute|fixed/.test(getComputedStyle(k).position); });
  }
  function clearKids(el) {
    [].forEach.call(el.children, function (k) { ["flex", "width", "order", "marginLeft", "marginTop", "marginRight"].forEach(function (p) { k.style[p] = ""; }); });
  }
  // no columns given: one column, the row gap between
  function stack(el, rg) {
    kids(el).forEach(function (k, i) { k.style.flex = "0 0 100%"; k.style.marginTop = i ? rg + "px" : ""; });
  }
  function columns(el, cs, gtc, cg, rg, root) {
    var width = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var t = tracks(gtc, width, cg, root), n = t.length || 1, list = kids(el);
    // place each child: an explicit grid-column where that column is still free in this row, else the next free cell
    var row = 0, col = 0, used = {}, cells = [];
    list.forEach(function (k) {
      var gc = info(k, true).gc || "", span = 1, at = -1;
      if (/^1\s*\/\s*-1$/.test(gc)) { if (col) { row++; col = 0; } at = 0; span = n; }
      else if (/^\d+$/.test(gc)) { at = Math.min(n, +gc) - 1; if (used[row + ":" + at]) { row++; col = 0; } }
      else { while (used[row + ":" + col]) { col++; if (col >= n) { row++; col = 0; } } at = col; }
      for (var s2 = 0; s2 < span; s2++) used[row + ":" + (at + s2)] = 1;
      cells.push({ k: k, row: row, col: at, span: span });
      col = at + span;
      if (col >= n) { row++; col = 0; }
    });
    // widths: fixed ones as given, "auto" as the child's own width, fr shares what is left
    var w = t.map(function (x) { return x.px || 0; });
    t.forEach(function (x, i) {
      if (!x.auto) return;
      cells.forEach(function (c) { if (c.col === i && c.span === 1) { c.k.style.flex = "0 0 auto"; c.k.style.width = ""; w[i] = Math.max(w[i], c.k.offsetWidth); } });
    });
    var fixed = w.reduce(function (a, b) { return a + b; }, 0) + cg * (n - 1);
    var fr = t.reduce(function (a, x) { return a + (x.fr || 0); }, 0);
    t.forEach(function (x, i) { if (x.fr) w[i] = Math.max(0, (width - fixed) * x.fr / fr); });
    var before = function (i) { var s3 = 0; for (var j = 0; j < i; j++) s3 += w[j] + cg; return s3; };
    var lastEnd = {}, last = {};
    cells.sort(function (a, b) { return a.row - b.row || a.col - b.col; }).forEach(function (c, i) {
      var cw = before(c.col + c.span) - before(c.col) - cg;
      var start = lastEnd[c.row] == null ? 0 : lastEnd[c.row] + cg;
      c.k.style.flex = "0 0 " + Math.floor(cw * 100) / 100 + "px";
      c.k.style.width = Math.floor(cw * 100) / 100 + "px";
      c.k.style.order = String(i);
      var ml = Math.round((before(c.col) - start + (start ? cg : 0)) * 100) / 100;
      c.k.style.marginLeft = ml > 0 ? ml + "px" : "";
      c.k.style.marginTop = c.row ? rg + "px" : "";
      c.k.style.marginRight = "";
      lastEnd[c.row] = before(c.col + c.span) - cg;   // this item's right edge
      last[c.row] = c;
    });
    // a row that isn't full: its last item takes the rest of the line, so the next row's first item can't move up
    Object.keys(last).forEach(function (r) {
      var rest = Math.floor(width - lastEnd[r]) - 1;
      if (rest > 0) last[r].k.style.marginRight = rest + "px";
    });
  }
  // grid-auto-flow: column: a row of fixed-width items that scrolls sideways (or N rows, filled column by column)
  function sideways(el, gac, cg, rg, gtr, root) {
    el.setAttribute("data-lg", "c");
    var rows = /repeat\(\s*(\d+)/.exec(gtr || ""), n = rows ? +rows[1] : 1, list = kids(el);
    var size = !gac || gac === "auto" ? "auto" : /^minmax\(/.test(gac) ? words(gac.slice(7, -1).replace(/,/g, " "))[0] : gac;
    if (n > 1) {
      el.style.flexDirection = "column"; el.style.flexWrap = "wrap";
      var h = 0;
      list.forEach(function (k) { h = Math.max(h, k.offsetHeight); });
      el.style.height = n * h + (n - 1) * rg + "px";
    }
    list.forEach(function (k, i) {
      k.style.flex = "0 0 " + size; k.style.width = size === "auto" ? "" : size;
      if (n > 1) { k.style.marginTop = i % n ? rg + "px" : ""; k.style.marginLeft = i >= n ? cg + "px" : ""; }
      else k.style.marginLeft = i ? cg + "px" : "";
    });
  }

  // ---- CSS variables (Chromium 49). See the top; parse() also feeds gap and grid there
  var forced = (function () { try { return localStorage.getItem("tubehaus.legacy") === "38"; } catch (e) { return false; } })();
  var noVars = forced || !(window.CSS && CSS.supports("--lg-probe", "0"));
  var noFilter = !(window.CSS && CSS.supports("filter", "none"));
  // overflow: clip is Chromium 90+: before it, html's "overflow-x: clip" was dropped and the page could be scrolled
  // sideways (focus moving right pulled the whole page left). hidden does the same on <html> (it goes to the viewport)
  var noClip = !(window.CSS && CSS.supports("overflow-x", "clip"));
  // appearance without -webkit- is Chromium 84+: before it the switches were drawn over a native checkbox
  // backdrop-filter is Chromium 76+: without the blur the see-through top bar shows the page through its text
  var noBlur = !(window.CSS && (CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)")));
  var noAppearance = !(window.CSS && CSS.supports("appearance", "none"));
  var noNotList = (function () { try { document.querySelector(":not(a, b)"); return false; } catch (e) { return true; } })();
  var parsed = [], getVar = function () { return null; };
  function closing(s, open, a, b) {   // where the a...b that starts at open ends
    for (var d = 0, i = open; i < s.length; i++) { var c = s.charAt(i); if (c === a) d++; else if (c === b && --d === 0) return i; }
    return s.length;
  }
  function decls(body) {   // "a: b; c: url(x;y)" -> [["a", "b"], ["c", "url(x;y)"]]
    var out = [], depth = 0, q = "", from = 0;
    for (var i = 0; i <= body.length; i++) {
      var c = body.charAt(i);
      if (q) { if (c === q && body.charAt(i - 1) !== "\\") q = ""; continue; }
      if (c === '"' || c === "'") q = c;
      else if (c === "(") depth++;
      else if (c === ")") depth--;
      else if ((c === ";" && !depth) || i === body.length) {
        var t = body.slice(from, i), k = t.indexOf(":");
        if (k > 0) out.push([t.slice(0, k).trim().toLowerCase(), t.slice(k + 1).replace(/\s*!important\s*$/, "").trim()]);
        from = i + 1;
      }
    }
    return out;
  }
  // the rules in order, [{ sel, media, d: [[property, value], ...] }]; inside @media too, other @-blocks skipped
  function parse(css, media, out) {
    css = css.replace(/\/\*[\s\S]*?\*\//g, "");
    for (var i = 0; i < css.length;) {
      var open = css.indexOf("{", i);
      if (open < 0) break;
      var head = css.slice(i, open), close = closing(css, open, "{", "}");
      head = head.slice(head.lastIndexOf(";") + 1).trim();   // after @charset / @import
      if (/^@media/i.test(head)) parse(css.slice(open + 1, close), head.replace(/^@media\s*/i, ""), out);
      else if (head && head.charAt(0) !== "@") out.push({ sel: head, media: media, d: decls(css.slice(open + 1, close)) });
      i = close + 1;
    }
    return out;
  }
  // a variable's value: from the rules that apply to <html> now (theme, TV), else the first rule that sets it
  function varTable() {
    var root = {}, any = {}, html = document.documentElement;
    parsed.forEach(function (r) {
      var defs = r.d.filter(function (d) { return d[0].indexOf("--") === 0; });
      if (!defs.length) return;
      var on = false;
      try { on = (!r.media || matchMedia(r.media).matches) && html.matches(r.sel); } catch (e) { }
      defs.forEach(function (d) { if (on) root[d[0]] = d[1]; if (!(d[0] in any)) any[d[0]] = d[1]; });
    });
    return function (n) { return n in root ? root[n] : n in any ? any[n] : null; };
  }
  function resolveVars(css, get, depth) {
    depth = depth || 0;
    var out = "", i = 0, at;
    while ((at = css.indexOf("var(", i)) >= 0) {
      var end = closing(css, at + 3, "(", ")"), inner = css.slice(at + 4, end), k = inner.indexOf(",");
      var v = get((k < 0 ? inner : inner.slice(0, k)).trim());
      if (v == null || v === "") v = k < 0 ? "" : inner.slice(k + 1).trim();
      out += css.slice(i, at) + (depth < 8 ? resolveVars(v, get, depth + 1) : v);
      i = end + 1;
    }
    return out + css.slice(i);
  }
  function flatCalc(css) {   // calc(1px + calc(2px * 3)) -> calc(1px + (2px * 3)): older browsers don't nest calc()
    var out = "", i = 0, at;
    while ((at = css.indexOf("calc(", i)) >= 0) {
      var end = closing(css, at + 4, "(", ")");
      out += css.slice(i, at) + "calc(" + css.slice(at + 5, end).replace(/calc\(/g, "(") + ")";
      i = end + 1;
    }
    return out + css.slice(i);
  }
  // var() in an element's own style attribute (and the variables it sets for itself, where it sets them)
  function inlineVars() {
    if (!noVars) return;
    var els = document.querySelectorAll('[style*="var"]');   // no "(" in the selector: some engines trip on it
    for (var i = 0; i < els.length; i++) {
      if (els[i].getAttribute("style").indexOf("var(--") < 0) continue;
      var own = {};
      decls(els[i].getAttribute("style")).forEach(function (d) { if (d[0].indexOf("--") === 0) own[d[0]] = d[1]; });
      els[i].setAttribute("style", flatCalc(resolveVars(els[i].getAttribute("style"), function (n) { return n in own ? own[n] : getVar(n); })));
    }
  }

  function build() {
    var root = getComputedStyle(document.documentElement);
    if (noVars) getVar = varTable();
    style.textContent = sources.map(function (s) {
      if (noVars) s = flatCalc(resolveVars(s, getVar));
      s = mix(s, root);
      return noMath ? cssMath(s, root) : s;
    }).join("\n");
  }
  function sized() {
    ratios.forEach(function (r) {
      var els; try { els = document.querySelectorAll(r[0]); } catch (e) { return; }
      for (var i = 0; i < els.length; i++) {
        var el = els[i], cs = getComputedStyle(el);
        if (cs.aspectRatio) continue;
        // after gap and grid have set the widths; the layout size, not the drawn one (a focused thumbnail is scaled)
        var box = { width: el.offsetWidth, height: el.offsetHeight };
        if (r[2]) {
          // the width from the height (max-width still caps it); only widths set here (data-arw) are set again
          if (box.height > 0 && (!el.style.width || el.dataset.arw)) { el.style.width = Math.round(box.height / r[1]) + "px"; el.dataset.arw = "1"; }
          continue;
        }
        // only heights set here (data-arh) are set again: one the page set itself is left alone
        if (box.width > 0 && (!el.style.height || el.dataset.arh)) { el.style.height = Math.round(box.width * r[1]) + "px"; el.dataset.arh = "1"; }
      }
    });
  }

  // by XMLHttpRequest: Chromium 38 has no fetch (its polyfill comes with the app, after this)
  function get(url) {
    return new Promise(function (ok, no) {
      var x = new XMLHttpRequest();
      x.open("GET", url);
      x.onload = function () { if (x.status >= 200 && x.status < 300) ok(x.responseText); else no(new Error(x.status)); };
      x.onerror = no;
      x.send();
    });
  }
  Promise.all(links.map(function (l) { return get(l.href); })).then(function (texts) {
    sources = texts.map(function (t) {
      if (noFocusVisible) t = t.replace(/:focus-visible/g, ":focus");
      if (!noVars && (!flexGap || noGrid)) t = gapVars(t);
      if (!noVars && noGrid) t = gridVars(t);
      if (noEnv) t = envOut(t);
      if (noAppearance) t = t.replace(/(^|[{;\s])appearance(\s*:)/g, "$1-webkit-appearance$2");
      if (noClip) t = t.replace(/(overflow(?:-[xy])?\s*:\s*)clip\b/g, "$1hidden");
      if (noFilter) t = t.replace(/(^|[{;\s])filter(\s*:)/g, "$1-webkit-filter$2");
      if (noNotList) t = t.replace(/:not\(([^()]*,[^()]*)\)/g, function (_, list) { return list.split(",").map(function (x) { return ":not(" + x.trim() + ")"; }).join(""); });
      t = selectors(t.replace(/(\d)dvh/g, "$1vh")); aspects(t); return t;
    });
    if (noBlur) sources.push("#mast, .chips, #bnav { background: var(--bg); }");
    if (noVars) sources.forEach(function (t) { parse(t, "", parsed); });
    build();
    if (!flexGap) gapSetup();
    if (noGrid) gridSetup();
    links.forEach(function (l) { l.disabled = true; });
    // the theme lives on <html> (its class and data attributes): mixed colours again when it changes
    new MutationObserver(function () { build(); later(); }).observe(document.documentElement, { attributes: true });
    var due = false;
    function later() { if (!due) { due = true; requestAnimationFrame(function () { due = false; inlineVars(); gapped(); gridded(); sized(); }); } }
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    addEventListener("resize", later);
    if (noMath) addEventListener("resize", build);
    inlineVars();
    gapped();
    gridded();
    sized();
  }).catch(function (e) { if (window.__beacon) window.__beacon({ ev: "legacycss", msg: String(e && (e.stack || e.message) || e).slice(0, 180) }); });
})();
