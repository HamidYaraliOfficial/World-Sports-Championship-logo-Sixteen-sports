/* Loaded first. Plain ES5 on purpose: it must run even on very old WebViews.
   1) small polyfills  2) on-screen diagnostics if the game does not start within ~12 s. */
(function () {
  var W = window, D = document, st = { stage: 'boot', err: '', t0: new Date().getTime() };
  W.__boot = st;
  try {
    if (!W.globalThis) { W.globalThis = W; }
    var AP = Array.prototype;
    if (!AP.flat) { Object.defineProperty(AP, 'flat', { configurable: true, writable: true, value: function (d) { d = d === undefined ? 1 : d; var out = []; (function f(a, k) { for (var i = 0; i < a.length; i++) { if (Array.isArray(a[i]) && k > 0) { f(a[i], k - 1); } else { out.push(a[i]); } } })(this, d); return out; } }); }
    if (!AP.flatMap) { Object.defineProperty(AP, 'flatMap', { configurable: true, writable: true, value: function (fn, th) { return this.map(fn, th).flat(1); } }); }
    if (!AP.at) { Object.defineProperty(AP, 'at', { configurable: true, writable: true, value: function (i) { i = Math.trunc(i) || 0; if (i < 0) { i += this.length; } return this[i]; } }); }
    if (!Object.fromEntries) { Object.fromEntries = function (it) { var o = {}; var a = Array.from(it); for (var i = 0; i < a.length; i++) { o[a[i][0]] = a[i][1]; } return o; }; }
    if (!String.prototype.replaceAll) { Object.defineProperty(String.prototype, 'replaceAll', { configurable: true, writable: true, value: function (a, b) { return a instanceof RegExp ? this.replace(a, b) : this.split(a).join(b); } }); }
    if (W.Promise && !Promise.allSettled) { Promise.allSettled = function (ps) { return Promise.all(Array.from(ps).map(function (p) { return Promise.resolve(p).then(function (v) { return { status: 'fulfilled', value: v }; }, function (e) { return { status: 'rejected', reason: e }; }); })); }; }
    if (!W.WeakRef) { W.WeakRef = function (o) { this._o = o; }; W.WeakRef.prototype.deref = function () { return this._o; }; }
    if (!W.FinalizationRegistry) { W.FinalizationRegistry = function () {}; W.FinalizationRegistry.prototype.register = function () {}; W.FinalizationRegistry.prototype.unregister = function () {}; }
    if (W.Element && !Element.prototype.replaceChildren) { Element.prototype.replaceChildren = function () { while (this.firstChild) { this.removeChild(this.firstChild); } for (var i = 0; i < arguments.length; i++) { this.appendChild(typeof arguments[i] === 'string' ? D.createTextNode(arguments[i]) : arguments[i]); } }; }
  } catch (e) { st.err = 'polyfill: ' + e; }
  function chromeVer() { var m = /Chrome\/(\d+)/.exec(W.navigator.userAgent || ''); return m ? m[1] : '?'; }
  function webgl2() { try { var c = D.createElement('canvas'); return !!c.getContext('webgl2'); } catch (e) { return false; } }
  var shown = false;
  function show() {
    if (shown || W.__booted) { return; } shown = true;
    var el = D.createElement('div'); el.setAttribute('id', 'bootErr');
    var lines = ['World Sports Championship', 'The game did not start.', 'Stage: ' + st.stage, 'Error: ' + (st.err || 'none (timeout)'), 'WebView/Chrome: ' + chromeVer() + ' (needs 64+)', 'WebGL2: ' + (webgl2() ? 'yes' : 'no'), 'Screen: ' + W.innerWidth + 'x' + W.innerHeight, 'Hamid & Hamed Yarali'];
    for (var i = 0; i < lines.length; i++) { var d = D.createElement('div'); d.appendChild(D.createTextNode(lines[i])); el.appendChild(d); }
    (D.body || D.documentElement).appendChild(el);
  }
  W.addEventListener('error', function (e) { st.err = (e && e.message ? e.message : 'script error') + (e && e.lineno ? ' @' + e.lineno : ''); if (new Date().getTime() - st.t0 > 1500) { show(); } });
  W.addEventListener('unhandledrejection', function (e) { st.err = 'promise: ' + (e && e.reason && e.reason.message ? e.reason.message : e && e.reason); });
  setTimeout(function () { if (!W.__booted) { show(); } }, 12000);
  W.__bootShow = show;
})();
