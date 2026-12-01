// What the web app uses that Chromium 68-79 (LG webOS 5 and 6) does not have. esbuild rewrites the newer
// syntax (?., ??, ||=, ...) but not missing functions; only the ones the app calls are here, each only where
// the browser lacks it. Array.prototype.at and Object.hasOwn come from index.html for every browser.

if (!Object.fromEntries) {
  Object.fromEntries = function (entries) {
    var o = {};
    for (var e of entries) o[e[0]] = e[1];
    return o;
  };
}

if (!Array.prototype.flat) {
  Object.defineProperty(Array.prototype, "flat", {
    configurable: true, writable: true,
    value: function flat(depth) {
      var d = depth === undefined ? 1 : Math.trunc(depth) || 0;
      var out = [];
      (function add(a, n) {
        for (var i = 0; i < a.length; i++) {
          if (!(i in a)) continue;
          if (Array.isArray(a[i]) && n > 0) add(a[i], n - 1); else out.push(a[i]);
        }
      })(this, d);
      return out;
    },
  });
}

if (!Promise.allSettled) {
  Promise.allSettled = function (items) {
    return Promise.all(Array.from(items, function (p) {
      return Promise.resolve(p).then(
        function (value) { return { status: "fulfilled", value: value }; },
        function (reason) { return { status: "rejected", reason: reason }; });
    }));
  };
}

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
