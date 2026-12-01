// What the web app uses that Chromium 53-79 (LG webOS 4, 5 and 6) does not have. esbuild rewrites the newer
// syntax (async, ?., ??, ...) but not missing functions; only the ones the app (or esbuild's own helpers) calls are
// here, each only where the browser lacks it. build.mjs puts this file in front of the bundle, as plain text, because
// esbuild's helpers at the top of the bundle take some of these (Object.getOwnPropertyDescriptors) as they start.
// Array.prototype.at and Object.hasOwn come from index.html for every browser.
(function () {
  function def(o, name, fn) {
    if (!o[name]) Object.defineProperty(o, name, { configurable: true, writable: true, value: fn });
  }

  // ---- Chromium 54-58 (webOS 4)
  def(Object, "values", function (o) { return Object.keys(o).map(function (k) { return o[k]; }); });
  def(Object, "entries", function (o) { return Object.keys(o).map(function (k) { return [k, o[k]]; }); });
  def(Object, "getOwnPropertyDescriptors", function (o) {
    var out = {};
    Reflect.ownKeys(o).forEach(function (k) { out[k] = Object.getOwnPropertyDescriptor(o, k); });
    return out;
  });
  function pad(s, n, fill, start) {
    s = String(s); n = n >> 0; fill = fill === undefined ? " " : String(fill);
    if (s.length >= n || !fill) return s;
    var add = "";
    while (add.length < n - s.length) add += fill;
    add = add.slice(0, n - s.length);
    return start ? add + s : s + add;
  }
  def(String.prototype, "padStart", function (n, fill) { return pad(this, n, fill, true); });
  def(String.prototype, "padEnd", function (n, fill) { return pad(this, n, fill, false); });

  // append, prepend, before, after, replaceWith (Chromium 54): strings become text
  function nodes(args) {
    var f = document.createDocumentFragment();
    for (var i = 0; i < args.length; i++) f.appendChild(args[i] instanceof Node ? args[i] : document.createTextNode(String(args[i])));
    return f;
  }
  [Element.prototype, Document.prototype, DocumentFragment.prototype].forEach(function (p) {
    def(p, "append", function () { this.appendChild(nodes(arguments)); });
    def(p, "prepend", function () { this.insertBefore(nodes(arguments), this.firstChild); });
  });
  [Element.prototype, CharacterData.prototype, DocumentType.prototype].forEach(function (p) {
    def(p, "before", function () { if (this.parentNode) this.parentNode.insertBefore(nodes(arguments), this); });
    def(p, "after", function () { if (this.parentNode) this.parentNode.insertBefore(nodes(arguments), this.nextSibling); });
    def(p, "replaceWith", function () { if (this.parentNode) this.parentNode.replaceChild(nodes(arguments), this); });
  });

  // new URLSearchParams({ a: 1 }) (Chromium 61): older ones read the object as the text "[object Object]"
  if (new URLSearchParams({ a: "1" }).get("a") !== "1") {
    var USP = URLSearchParams;
    var Fixed = function (init) {
      if (init && typeof init === "object" && !(init instanceof USP) && typeof init[Symbol.iterator] !== "function") {
        var u = new USP();
        Object.keys(init).forEach(function (k) { u.append(k, init[k]); });
        return u;
      }
      return new USP(init);
    };
    Fixed.prototype = USP.prototype;
    window.URLSearchParams = Fixed;
  }

  // scrollTo({ top, left }) and scrollIntoView({ block }) (Chromium 61). Smooth scrolling comes with them, so it is
  // left out: these jump. block "center" / "nearest" use Chrome's own scrollIntoViewIfNeeded (the TV's focus does)
  if (!("scrollBehavior" in document.documentElement.style)) {
    var winTo = window.scrollTo, winBy = window.scrollBy;
    window.scrollTo = function (a, b) {
      if (a && typeof a === "object") return winTo.call(window, a.left != null ? a.left : pageXOffset, a.top != null ? a.top : pageYOffset);
      return winTo.apply(window, arguments);
    };
    window.scrollBy = function (a, b) {
      if (a && typeof a === "object") return winBy.call(window, a.left || 0, a.top || 0);
      return winBy.apply(window, arguments);
    };
    var elTo = function (a, b) {
      if (a && typeof a === "object") { if (a.left != null) this.scrollLeft = a.left; if (a.top != null) this.scrollTop = a.top; }
      else { this.scrollLeft = a; this.scrollTop = b; }
    };
    if (!Element.prototype.scrollTo) Element.prototype.scrollTo = elTo;
    if (!Element.prototype.scrollBy) Element.prototype.scrollBy = function (a, b) {
      if (a && typeof a === "object") elTo.call(this, { left: this.scrollLeft + (a.left || 0), top: this.scrollTop + (a.top || 0) });
      else elTo.call(this, this.scrollLeft + a, this.scrollTop + b);
    };
    var into = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (o) {
      if (!o || typeof o !== "object") return into.call(this, o === undefined ? true : o);
      if ((o.block === "center" || o.block === "nearest") && this.scrollIntoViewIfNeeded) return this.scrollIntoViewIfNeeded(o.block === "center");
      return into.call(this, o.block !== "end");
    };
  }

  // VP9 by its full name (vp09.00.51.08, Chromium 57). webOS 4 knows VP9 only as "vp9", so Shaka (which asks by the
  // full name) dropped every VP9 track, and with them 1440p and 4K, which YouTube has only in VP9: 1080p H.264 was
  // the best left. Shaka has this same fix but leaves it off on webOS. Only profile 0 (8-bit): HDR (profile 2) can't
  // be named on these browsers. Here before Shaka loads, which keeps the browser's own function from the start.
  if (window.MediaSource && MediaSource.isTypeSupported('video/webm; codecs="vp9"') && !MediaSource.isTypeSupported('video/webm; codecs="vp09.00.10.08"')) {
    var vp9 = function (t) { return typeof t === "string" ? t.replace(/vp09\.00\.\d+\.08(?:\.[\d.]+)?/g, "vp9") : t; };
    var isType = MediaSource.isTypeSupported.bind(MediaSource), addBuf = MediaSource.prototype.addSourceBuffer;
    MediaSource.isTypeSupported = function (t) { return isType(vp9(t)); };
    MediaSource.prototype.addSourceBuffer = function (t) { return addBuf.call(this, vp9(t)); };
  }

  // ---- Chromium 63-76 (webOS 4 and 5)
  def(Promise.prototype, "finally", function (f) {
    return this.then(function (v) { return Promise.resolve(f()).then(function () { return v; }); },
      function (e) { return Promise.resolve(f()).then(function () { throw e; }); });
  });
  def(String.prototype, "trimStart", function () { return String(this).replace(/^\s+/, ""); });
  def(String.prototype, "trimEnd", function () { return String(this).replace(/\s+$/, ""); });
  def(Object, "fromEntries", function (entries) {
    var o = {};
    Array.from(entries, function (e) { o[e[0]] = e[1]; });
    return o;
  });
  def(Array.prototype, "flat", function (depth) {
    var d = depth === undefined ? 1 : Math.trunc(depth) || 0, out = [];
    (function add(a, n) {
      for (var i = 0; i < a.length; i++) {
        if (!(i in a)) continue;
        if (Array.isArray(a[i]) && n > 0) add(a[i], n - 1); else out.push(a[i]);
      }
    })(this, d);
    return out;
  });
  def(Promise, "allSettled", function (items) {
    return Promise.all(Array.from(items, function (p) {
      return Promise.resolve(p).then(
        function (value) { return { status: "fulfilled", value: value }; },
        function (reason) { return { status: "rejected", reason: reason }; });
    }));
  });

  // Intl.RelativeTimeFormat (Chromium 71): i18n.js makes one when it loads, so without it nothing starts.
  // This one only says it in English ("3 days ago", "in 2 hours"); the rest of the interface stays translated.
  if (typeof Intl === "object" && !Intl.RelativeTimeFormat) {
    var RelativeTimeFormat = function () { };
    RelativeTimeFormat.prototype.format = function (value, unit) {
      var n = Number(value), u = String(unit).replace(/s$/, ""), a = Math.abs(n);
      var words = a + " " + u + (a === 1 ? "" : "s");
      return n < 0 || Object.is(n, -0) ? words + " ago" : "in " + words;
    };
    Intl.RelativeTimeFormat = RelativeTimeFormat;
  }
})();
