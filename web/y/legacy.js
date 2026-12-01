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
      if (g && /flex/.test(cs.display) && !el.hasAttribute("data-lg")) mode = cs.flexWrap !== "nowrap" ? "w" : /column/.test(cs.flexDirection) ? "c" : "r";
      if (mode) { el.setAttribute("data-fg", mode); el.style.setProperty("--fg-r", g.r); el.style.setProperty("--fg-c", g.c); }
      else if (el.hasAttribute("data-fg")) el.removeAttribute("data-fg");
    }
    // a box no rule matches any more (its class changed) loses its margins
    var old = document.querySelectorAll("[data-fg]");
    for (var n = 0; n < old.length; n++) if (!now.has(old[n])) { old[n].removeAttribute("data-fg"); gapSeen.delete(old[n]); }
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
  function gridSetup() {
    var sels = [];
    (function walk(rules) {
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
  function cssv(cs, name) { return cs.getPropertyValue("--lg-" + name).trim(); }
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
    var els = document.querySelectorAll(gridAll);
    for (var i = 0; i < els.length; i++) {
      var el = els[i], key = page + "|" + (el.getAttribute("class") || "") + "|" + el.children.length + "|" + el.clientWidth;
      if (gridSeen.get(el) === key) continue;
      gridSeen.set(el, key);
      var cs = getComputedStyle(el), d = cssv(cs, "d");
      if (!/grid/.test(d)) { if (el.hasAttribute("data-lg")) { el.removeAttribute("data-lg"); clearKids(el); } continue; }
      var gtc = cssv(cs, "gtc"), gaf = cssv(cs, "gaf"), gac = cssv(cs, "gac");
      var g = words(cssv(cs, "gap") || ""), rg = lenPx(cssv(cs, "row-gap") || g[0] || "0", el, root), cg = lenPx(cssv(cs, "column-gap") || g[1] || g[0] || "0", el, root);
      if (/column/.test(gaf)) { sideways(el, gac, cg, rg, cssv(cs, "gtr"), root); continue; }
      if (!gtc || gtc === "none") { el.setAttribute("data-lg", /center/.test(cssv(cs, "pi")) ? "p" : "g"); if (!/center/.test(cssv(cs, "pi"))) stack(el, rg); continue; }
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
      var gc = cssv(getComputedStyle(k), "gc"), span = 1, at = -1;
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

  function build() {
    var root = getComputedStyle(document.documentElement);
    style.textContent = sources.map(function (s) { s = mix(s, root); return noMath ? cssMath(s, root) : s; }).join("\n");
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

  // overflow: clip is Chromium 90+: before it, html's "overflow-x: clip" was dropped and the page could be scrolled
  // sideways (focus moving right pulled the whole page left). hidden does the same on <html> (it goes to the viewport)
  var noClip = !(window.CSS && CSS.supports("overflow-x", "clip"));
  // backdrop-filter is Chromium 76+: without the blur the see-through top bar shows the page through its text
  var noBlur = !(window.CSS && (CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)")));
  // appearance without -webkit- is Chromium 84+: before it the switches were drawn over a native checkbox
  var noAppearance = !(window.CSS && CSS.supports("appearance", "none"));
  Promise.all(links.map(function (l) { return fetch(l.href).then(function (r) { return r.text(); }); })).then(function (texts) {
    sources = texts.map(function (t) {
      if (noFocusVisible) t = t.replace(/:focus-visible/g, ":focus");
      if (!flexGap || noGrid) t = gapVars(t);
      if (noGrid) t = gridVars(t);
      if (noEnv) t = envOut(t);
      if (noAppearance) t = t.replace(/(^|[{;\s])appearance(\s*:)/g, "$1-webkit-appearance$2");
      if (noClip) t = t.replace(/(overflow(?:-[xy])?\s*:\s*)clip\b/g, "$1hidden");
      t = selectors(t.replace(/(\d)dvh/g, "$1vh")); aspects(t); return t;
    });
    if (noBlur) sources.push("#mast, .chips, #bnav { background: var(--bg); }");
    build();
    if (!flexGap) gapSetup();
    if (noGrid) gridSetup();
    links.forEach(function (l) { l.disabled = true; });
    // the theme lives on <html> (its class and data attributes): mixed colours again when it changes
    new MutationObserver(function () { build(); later(); }).observe(document.documentElement, { attributes: true });
    var due = false;
    function later() { if (!due) { due = true; requestAnimationFrame(function () { due = false; gapped(); gridded(); sized(); }); } }
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    addEventListener("resize", later);
    if (noMath) addEventListener("resize", build);
    gapped();
    gridded();
    sized();
  }).catch(function () {});
})();
