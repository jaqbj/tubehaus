// Chromium 38 (LG webOS 3, 2016-17) only: what the app needs from the browser itself and that polyfill libraries
// (core-js, whatwg-fetch, intersection-observer, all in front of this) don't give. build.mjs puts it into the
// Chromium 38 build only (legacy/*38.js); webOS 4 and newer never load it.
(function () {
  // ---- KeyboardEvent.key (Chromium 51): TV navigation (tv.js) and the player's keys go by it. From keyCode, with
  // the names LG remotes' keys have in newer browsers
  if (window.KeyboardEvent && !("key" in KeyboardEvent.prototype)) {
    var NAMES = {
      8: "Backspace", 9: "Tab", 13: "Enter", 16: "Shift", 17: "Control", 18: "Alt", 27: "Escape", 32: " ",
      33: "PageUp", 34: "PageDown", 35: "End", 36: "Home", 37: "ArrowLeft", 38: "ArrowUp", 39: "ArrowRight", 40: "ArrowDown",
      46: "Delete", 461: "GoBack", 415: "MediaPlay", 19: "MediaPause", 413: "MediaStop", 417: "MediaFastForward",
      412: "MediaRewind", 10252: "MediaPlayPause", 403: "ColorF0Red", 404: "ColorF1Green", 405: "ColorF2Yellow", 406: "ColorF3Blue",
      188: ",", 190: ".", 191: "/", 186: ";", 222: "'", 219: "[", 221: "]", 189: "-", 187: "=", 192: "`",
    };
    Object.defineProperty(KeyboardEvent.prototype, "key", {
      configurable: true,
      get: function () {
        var c = this.keyCode || this.which;
        if (NAMES[c]) return NAMES[c];
        if (c >= 65 && c <= 90) { var l = String.fromCharCode(c); return this.shiftKey ? l : l.toLowerCase(); }
        if (c >= 48 && c <= 57) return String.fromCharCode(c);
        if (c >= 96 && c <= 105) return String(c - 96);
        if (c >= 112 && c <= 123) return "F" + (c - 111);
        return "Unidentified";
      },
    });
  }

  // ---- addEventListener(type, f, { once, capture, passive }) (Chromium 49 / 55): older ones take the object for
  // "capture: true" and run a "once" listener every time
  var opts = false;
  try {
    var probe = Object.defineProperty({}, "once", { get: function () { opts = true; return false; } });
    window.addEventListener("tubehaus-probe", null, probe);
  } catch (e) { }
  if (!opts) {
    var wrapped = new WeakMap();   // the listener -> its "once" wrappers, so removeEventListener still finds them
    // EventTarget.prototype, and wherever an old browser keeps its own copy (window, nodes, XMLHttpRequest, ...)
    [window.EventTarget && EventTarget.prototype, window.Node && Node.prototype, window.Window && Window.prototype, window,
      window.XMLHttpRequest && XMLHttpRequest.prototype, window.XMLHttpRequestEventTarget && XMLHttpRequestEventTarget.prototype,
      window.MediaSource && MediaSource.prototype, window.SourceBuffer && SourceBuffer.prototype, window.TextTrack && TextTrack.prototype,
      window.TextTrackList && TextTrackList.prototype, window.MediaQueryList && MediaQueryList.prototype].forEach(function (p) {
      if (!p || !Object.prototype.hasOwnProperty.call(p, "addEventListener")) return;
      var add = p.addEventListener, remove = p.removeEventListener;
      p.addEventListener = function (type, f, o) {
        if (!o || typeof o !== "object") return add.call(this, type, f, o);
        var capture = !!o.capture, self = this;
        if (o.once && f) {
          var once = function (e) { remove.call(self, type, once, capture); return typeof f === "function" ? f.call(self, e) : f.handleEvent(e); };
          var m = wrapped.get(f) || {};
          m[type + capture] = once;
          wrapped.set(f, m);
          return add.call(this, type, once, capture);
        }
        return add.call(this, type, f, capture);
      };
      p.removeEventListener = function (type, f, o) {
        var capture = o && typeof o === "object" ? !!o.capture : !!o;
        var m = f && typeof f === "object" || typeof f === "function" ? wrapped.get(f) : null;
        if (m && m[type + capture]) { remove.call(this, type, m[type + capture], capture); delete m[type + capture]; }
        return remove.call(this, type, f, capture);
      };
    });
  }

  // ---- play() returns a promise (Chromium 50): the app chains .then / .catch on it
  if (window.HTMLMediaElement) {
    var play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      var r = play.apply(this, arguments);
      return r && typeof r.then === "function" ? r : Promise.resolve();
    };
  }

  // ---- Element.closest (Chromium 41)
  if (!Element.prototype.closest) {
    Element.prototype.closest = function (sel) {
      for (var el = this; el && el.nodeType === 1; el = el.parentElement) if (el.matches(sel)) return el;
      return null;
    };
  }

  // ---- CSS.escape (Chromium 46): the CSSOM spec's algorithm
  if (window.CSS && !CSS.escape) {
    CSS.escape = function (value) {
      var s = String(value), out = "", first = s.charCodeAt(0);
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c === 0) { out += "�"; continue; }
        if ((c >= 1 && c <= 31) || c === 127 || (i === 0 && c >= 48 && c <= 57) || (i === 1 && c >= 48 && c <= 57 && first === 45)) { out += "\\" + c.toString(16) + " "; continue; }
        if (i === 0 && s.length === 1 && c === 45) { out += "\\" + s.charAt(i); continue; }
        if (c >= 128 || c === 45 || c === 95 || (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122)) { out += s.charAt(i); continue; }
        out += "\\" + s.charAt(i);
      }
      return out;
    };
  }
})();
