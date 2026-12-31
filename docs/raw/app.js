(function () {
  "use strict";

  var DICT = window.HAKI_I18N, LANGS = window.HAKI_LANGS;
  var FEATURES = ["display", "touch", "buttons", "gpu", "wifi", "bluetooth", "audio", "cellular", "charging"];
  var VENDOR = { qualcomm: "Qualcomm", mediatek: "MediaTek" };
  var root = document.documentElement;
  var lang = root.getAttribute("data-lang") || "en";
  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  var $ = function (id) { return document.getElementById(id); };
  var views = { home: $("view-home"), port: $("view-port"), forks: $("view-forks"), fork: $("view-fork"), docs: $("view-docs"), forum: $("view-forum"), feedback: $("view-feedback"), submit: $("view-submit"), admin: $("view-admin") };
  var filters = { q: "", status: "", vendor: "" };
  var allPorts = [];

  // ------------------------------------------------------------ helpers

  function t(key, vars) {
    var s = (DICT[lang] && DICT[lang][key]) || DICT.en[key] || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.replace("{" + k + "}", vars[k]); });
    return s;
  }
  function has(key) { return !!(DICT[lang] && DICT[lang][key]) || !!DICT.en[key]; }

  // el("a", {class: "x", href: "..."}, child, "text", ...): text always goes in as text nodes
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (attrs[k] === null || attrs[k] === undefined || attrs[k] === false) return;
      if (k === "class") node.className = attrs[k];
      else node.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined) continue;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return node;
  }

  function api(path, opts) {
    opts = opts || {};
    var headers = opts.headers || {};
    if (opts.body) headers["Content-Type"] = "application/json";
    return fetch(path, { method: opts.method || "GET", headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) {
            var err = new Error(data.error || ("request failed (" + res.status + ")"));
            err.field = data.field; err.code = data.code; err.status = res.status;
            throw err;
          }
          return data;
        });
      });
  }

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
    } catch (e) {}
    return null;
  }

  function two(n) { return (n < 10 ? "0" : "") + n; }
  function day(ts) {
    if (!ts) return "—";
    var d = new Date(ts * 1000);
    return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
  }
  // "3 days ago" in the reader's language; the exact time is in the title
  function ago(ts) {
    var d = ts - Date.now() / 1000, a = Math.abs(d);
    if (a < 60) return t("upd.now");
    var u = a < 3600 ? ["minute", 60] : a < 86400 ? ["hour", 3600] : a < 30 * 86400 ? ["day", 86400] : a < 365 * 86400 ? ["month", 30.44 * 86400] : ["year", 365.25 * 86400];
    if (!window.Intl || !Intl.RelativeTimeFormat) return day(ts);
    return new Intl.RelativeTimeFormat(lang === "zh" ? "zh-Hans" : lang, { numeric: "auto" }).format(Math.trunc(d / u[1]) || -1, u[0]);
  }
  function timeNode(ts) { return ts ? el("time", { datetime: new Date(ts * 1000).toISOString(), title: new Date(ts * 1000).toLocaleString() }, ago(ts)) : el("span", { class: "soft" }, "—"); }
  function pad(s, n) { s = String(s); return s.length >= n ? s.slice(0, n - 2) + "… " : s + new Array(n - s.length + 1).join(" "); }
  function safeUrl(u) { return /^https:\/\//i.test(u) ? u : "#/"; }
  function tgUrl(handle) { return /^@[A-Za-z0-9_]{3,32}$/.test(handle) ? "https://t.me/" + handle.slice(1) : null; }
  function socLine(p) { return p.soc + (p.soc_model ? " (" + p.soc_model + ")" : ""); }
  function statusLabel(s) { return has("st." + s) ? t("st." + s) : s; }
  function vendorLabel(v) { return VENDOR[v] || t("v.other"); }
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

  // ------------------------------------------------------------ language and theme

  function applyI18n(scope) {
    var each = function (sel, fn) { Array.prototype.forEach.call((scope || document).querySelectorAll(sel), fn); };
    each("[data-i18n]", function (n) { n.textContent = t(n.getAttribute("data-i18n")); });
    each("[data-i18n-ph]", function (n) { n.placeholder = t(n.getAttribute("data-i18n-ph")); });
    each("[data-i18n-aria]", function (n) { n.setAttribute("aria-label", t(n.getAttribute("data-i18n-aria"))); });
    // upper-case headings keep the name as it is written: HACK in capitals, iOS as is
    each("h1 [data-i18n], .paren [data-i18n]", function (n) {
      var parts = n.textContent.split("HackiOS");
      if (parts.length < 2) return;
      n.textContent = "";
      parts.forEach(function (part, i) {
        if (i) { var b = document.createElement("span"); b.className = "brand"; b.textContent = "iOS"; n.appendChild(document.createTextNode("Hack")); n.appendChild(b); }
        n.appendChild(document.createTextNode(part));
      });
    });
  }

  function setLang(next, first) {
    lang = DICT[next] ? next : "en";
    root.lang = lang === "zh" ? "zh-Hans" : lang;
    root.setAttribute("data-lang", lang);
    if (!first) store("hakios-lang", lang);
    Array.prototype.forEach.call($("langs").children, function (b) {
      var on = b.getAttribute("data-lang") === lang;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    applyI18n();
    Array.prototype.forEach.call(document.querySelectorAll(".scr"), scramble);
    if (!first) { renderList(); loadMeta(); renderUpdates(); renderTicker(); renderTerm(); renderPreview(); findRender(); renderForks(); renderWanted(); forum.renderTeaser(); sideRows(); route(true); }
  }

  function buildLangs() {
    LANGS.forEach(function (l) {
      var b = el("button", { type: "button", "data-lang": l[0] }, l[1]);
      b.addEventListener("click", function () { setLang(l[0]); });
      $("langs").appendChild(b);
    });
  }

  // Quick search: Ctrl+K, Cmd+K or "/" (outside a text field) opens one list of the pages, the ports and the settings.
  // Arrows choose, Enter opens, Escape or a click outside closes and gives the focus back.
  function bindPalette() {
    var box = $("pal"), input = $("pal-q"), list = $("pal-list"), items = [], pick = 0, back = null;
    var NAMES = { en: "English", uk: "Українська", ru: "Русский", zh: "中文" };
    var PAGES = [["#/ports", "nav.ports"], ["#/forks", "nav.forks"], ["#/docs", "nav.docs"],
      ["#/forum", "nav.forum"], ["#/feedback", "nav.feedback"], ["#/faq", "nav.faq"], ["#/team", "nav.team"],
      ["#/token", "nav.token"], ["#/submit", "nav.submit"], ["#/rules", "nav.rules"], ["#/privacy", "nav.privacy"]];
    function all() {
      var out = PAGES.map(function (p) { return { group: "pal.pages", label: t(p[1]), hint: "", run: function () { go(p[0]); } }; });
      allPorts.forEach(function (p) {
        out.push({ group: "pal.ports", label: p.codename, hint: [p.device, p.soc].filter(Boolean).join(" · "),
          run: function () { go("#/port/" + p.slug); } });
      });
      out.push({ group: "pal.set", label: t("pal.theme"), hint: "", run: function () { $("theme-btn").click(); } });
      LANGS.forEach(function (l) {
        if (l[0] !== lang) out.push({ group: "pal.set", label: NAMES[l[0]] || l[1], hint: l[1], run: function () { setLang(l[0]); } });
      });
      return out;
    }
    function render() {
      var q = input.value.trim().toLowerCase(), words = q ? q.split(/\s+/) : [], shown = 0, last = "";
      items = all().filter(function (it) {
        var s = (it.label + " " + it.hint).toLowerCase();
        return words.every(function (w) { return s.indexOf(w) >= 0; });
      });
      if (!q) items = items.filter(function (it) { return it.group !== "pal.ports" || shown++ < 5; });    // a few ports until something is typed
      items = items.slice(0, 40);
      pick = Math.min(pick, Math.max(items.length - 1, 0));
      list.textContent = "";
      input.removeAttribute("aria-activedescendant");
      if (!items.length) { list.appendChild(el("p", { class: "pal-empty" }, t("pal.empty"))); return; }
      items.forEach(function (it, i) {
        if (it.group !== last) { list.appendChild(el("p", { class: "pal-group cap" }, t(it.group))); last = it.group; }
        var row = el("button", { type: "button", class: "pal-item", id: "pal-" + i, role: "option", tabindex: "-1" },
          el("b", null, it.label), it.hint ? el("small", null, it.hint) : null);
        row.addEventListener("click", function () { choose(i); });
        row.addEventListener("mousemove", function () { if (pick !== i) { pick = i; mark(false); } });
        list.appendChild(row);
      });
      mark(true);
    }
    function mark(scroll) {
      Array.prototype.forEach.call(list.querySelectorAll(".pal-item"), function (r) {
        var on = r.id === "pal-" + pick;
        r.classList.toggle("on", on);
        r.setAttribute("aria-selected", on ? "true" : "false");
        if (on) { input.setAttribute("aria-activedescendant", r.id); if (scroll) r.scrollIntoView({ block: "nearest" }); }
      });
    }
    function open() {
      if (!box.hidden) return;
      back = document.activeElement;
      box.hidden = false;
      input.value = "";
      pick = 0;
      render();
      input.focus();
    }
    function close() {
      if (box.hidden) return;
      box.hidden = true;
      if (back && back.focus) back.focus();
    }
    function choose(i) {
      var it = items[i];
      if (!it) return;
      back = null;                      // the page changes: the focus is not taken back to where it was
      close();
      it.run();
    }
    input.addEventListener("input", function () { pick = 0; render(); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (items.length) { pick = (pick + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length; mark(true); }
      } else if (e.key === "Enter") { e.preventDefault(); choose(pick); }
      else if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "Tab") e.preventDefault();          // the focus stays in the box while it is open
    });
    box.addEventListener("click", function (e) { if (e.target === box) close(); });
    $("pal-btn").addEventListener("click", open);
    document.addEventListener("keydown", function (e) {
      var tag = e.target.tagName || "", typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tag) || e.target.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.code === "KeyK" || String(e.key).toLowerCase() === "k")) {
        e.preventDefault();
        if (box.hidden) open(); else close();
      } else if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && box.hidden) {
        e.preventDefault();
        open();
      }
    });
  }

  // below 1280 px the menu is a sheet under the bar: the button opens it; a choice in it, a click elsewhere or Escape closes it
  function bindMenu() {
    var top = document.querySelector(".top"), btn = $("menu-btn");
    function set(open) { top.classList.toggle("open", open); btn.setAttribute("aria-expanded", open ? "true" : "false"); }
    btn.addEventListener("click", function () { set(!top.classList.contains("open")); });
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".menu-btn") && (e.target.closest(".nav a") || !e.target.closest(".nav"))) set(false);
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") set(false); });
  }

  function bindTheme() {
    $("theme-btn").addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      store("hakios-theme", next);
    });
  }

  // decode effect: the text settles left to right out of noise
  var GLYPHS = "01<>/\\[]{}#*+=_";
  function scramble(node) {
    var final = node.textContent, step = 0, total = 14;
    if (calm || !final) return;
    var kids = Array.prototype.map.call(node.childNodes, function (k) { return k.cloneNode(true); });   // a styled "iOS" comes back at the end
    clearInterval(node._scr);
    node._scr = setInterval(function () {
      step++;
      var settled = Math.floor(final.length * step / total), out = final.slice(0, settled);
      for (var i = settled; i < final.length; i++) {
        out += final[i] === " " ? " " : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      }
      node.textContent = out;
      if (step >= total) { clearInterval(node._scr); node.textContent = ""; kids.forEach(function (k) { node.appendChild(k); }); }
    }, 38);
  }

  // ------------------------------------------------------------ home: stats, ticker, list, terminal

  // the figures run up once, when they come into view
  function countTo(node, n) {
    n = Number(n) || 0;
    if (calm || !("IntersectionObserver" in window) || node._n !== undefined) { node._n = n; if (!node._run) node.textContent = n; return; }
    node._n = n; node._run = true;
    node.textContent = 0;
    var io = new IntersectionObserver(function (list) {
      if (!list[0].isIntersecting) return;
      io.disconnect();
      var born = performance.now();
      requestAnimationFrame(function step(now) {
        var k = Math.min(1, Math.max(0, now - born) / 1400);
        node.textContent = Math.round(node._n * (1 - Math.pow(1 - k, 4)));
        if (k < 1) requestAnimationFrame(step); else node._run = false;
      });
    });
    io.observe(node);
  }

  function loadMeta() {
    api("/api/meta").then(function (m) {
      countTo($("stat-ports"), m.ports);
      countTo($("stat-socs"), m.socs);
      countTo($("stat-brands"), m.brands);
      countTo($("stat-updated"), m.pushed_week);
    }).catch(function () {});
  }

  function renderTicker() {
    var run = $("ticker"), names = [];
    if (!run) return;                          // the running line of codenames was taken off the page
    allPorts.forEach(function (p) { if (names.indexOf(p.codename) < 0) names.push(p.codename); });
    run.textContent = "";
    if (!names.length) return;
    var set = [];
    while (set.length < 12) { set = set.concat(names, [null]); }
    set.concat(set).forEach(function (n) {
      run.appendChild(n === null ? el("span", { class: "q" }, t("ticker.next")) : el("span", null, n));
    });
  }

  // a dot that beats while the repository was pushed to within the last day
  function fresh(p) { return p.repo_pushed > Date.now() / 1000 - 86400; }
  function pulse(p) { return el("i", { class: "beat" + (fresh(p) ? " live" : ""), "aria-hidden": "true" }); }

  function portRow(p, i, link, grouped) {
    var buildTitle = p.build_name || t("build.default");
    return el(link ? "a" : "div", { class: "port-row", href: link ? "#/port/" + p.slug : null },
      el("span", { class: "num" }, "(" + two(i + 1) + ")"),
      el("span", { class: "code" }, p.codename),
      el("span", { class: "meta" },
        el("b", null, grouped ? buildTitle : p.device),
        grouped ? el("span", { class: "repo-label" }, repoLabel(p.repo)) : null,
        !grouped && p.build_name ? el("span", { class: "build-name" }, p.build_name) : null,
        el("span", null, socLine(p)),
        el("span", null, "Darwin " + p.darwin + " · " + t("by") + " " + p.author),
        p.slug ? el("span", { class: "rating-compact" }, el("span", { class: "rating-stars", "aria-hidden": "true" }, starText(p.rating_avg)),
          el("small", null, p.rating_count ? t("rating.compact", { avg: Number(p.rating_avg || 0).toFixed(1), n: p.rating_count }) : t("rating.none"))) : null,
        p.repo_pushed ? el("span", { class: "upd" }, pulse(p), timeNode(p.repo_pushed), p.commit_msg ? el("em", null, p.commit_msg) : null) : null),
      el("span", { class: "tags" },
        el("span", { class: "tag " + p.status }, statusLabel(p.status)),
        p.official ? el("span", { class: "tag official" }, t("official")) : null));
  }

  function repoLabel(url) {
    try { var u = new URL(url); return u.hostname + "/" + u.pathname.replace(/^\/+|\/+$/g, "").split("/").slice(0, 2).join("/"); }
    catch (e) { return url; }
  }
  function starText(avg) {
    var n = Math.max(0, Math.min(5, Math.round(Number(avg) || 0)));
    return "★".repeat(n) + "☆".repeat(5 - n);
  }

  var listSeq = 0, listState = { ports: null, filtered: false, error: null };
  function loadList() {
    var seq = ++listSeq, qs = [];
    Object.keys(filters).forEach(function (k) { if (filters[k]) qs.push(k + "=" + encodeURIComponent(filters[k])); });
    var filtered = qs.length > 0;
    api("/api/ports" + (filtered ? "?" + qs.join("&") : "")).then(function (data) {
      if (seq !== listSeq) return;
      listState = { ports: data.ports, filtered: filtered, error: null };
      if (!filtered) { allPorts = data.ports; renderTicker(); renderTerm(); sideRows(); renderUpdates(); }
      renderList();
    }).catch(function (e) {
      if (seq !== listSeq) return;
      listState = { ports: null, filtered: filtered, error: e };
      renderList();
    });
  }

  // the newest commits over all ports: one line each
  function renderUpdates() {
    var box = $("updates"), rows = allPorts.filter(function (p) { return p.repo_pushed; });
    rows.sort(function (a, b) { return b.repo_pushed - a.repo_pushed; });
    var seen = {};                                         // two builds of one repository share its last commit
    rows = rows.filter(function (p) { var k = p.repo.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; }).slice(0, 8);
    box.textContent = "";
    if (!rows.length) { box.appendChild(el("p", { class: "cap" }, t("up.none"))); return; }
    rows.forEach(function (p) {
      box.appendChild(el("a", { class: "up-row", href: "#/port/" + p.slug }, pulse(p),
        el("span", { class: "up-main" }, el("b", null, p.device), el("span", null, p.commit_msg || repoLabel(p.repo))),
        el("span", { class: "up-when" }, timeNode(p.repo_pushed), el("small", null, p.author))));
    });
    showLive(rows.slice(0, 5));
  }

  // the same news in the top bar: the freshest repositories take turns, five seconds each
  var live = { rows: [], at: 0, timer: 0 };
  function showLive(rows) {
    var box = $("live");
    if (rows) { live.rows = rows; live.at = 0; }
    clearInterval(live.timer);
    box.hidden = !live.rows.length;
    if (box.hidden) return;
    function put() {
      var p = live.rows[live.at % live.rows.length];
      box.href = "#/port/" + p.slug;
      box.title = p.commit_msg || repoLabel(p.repo);
      box.textContent = "";
      box.appendChild(el("span", { class: "live-dot" }, pulse(p)));
      box.appendChild(el("span", { class: "live-text" }, el("b", null, p.device), el("small", null, t("live.git") + " ", timeNode(p.repo_pushed))));
    }
    put();
    live.timer = setInterval(function () {
      if (document.hidden || root.classList.contains("still") || box.matches(":hover, :focus-visible") || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
      live.at++; put();
    }, 5000);
  }
  // a page left open learns about new commits by itself
  setInterval(function () {
    if (document.hidden || !allPorts.length) return;
    api("/api/ports").then(function (data) { allPorts = data.ports; renderUpdates(); sideRows(); }).catch(function () {});
  }, 5 * 60000);

  function renderList() {
    var list = $("port-list"), s = listState;
    list.textContent = "";
    if (s.error) {
      list.appendChild(el("div", { class: "empty" }, el("b", null, t("empty.err.t")), el("span", { class: "cap" }, s.error.message)));
      return;
    }
    if (!s.ports) return;
    if (!s.ports.length) {
      list.appendChild(el("div", { class: "empty" },
        el("b", null, t(s.filtered ? "empty.none.t" : "empty.zero.t")),
        el("span", { class: "cap" }, t(s.filtered ? "empty.none.d" : "empty.zero.d"))));
    }
    var groups = [], grouped = Object.create(null);
    s.ports.forEach(function (p) {
      var key = (p.brand + "\u0000" + p.device).trim().toLocaleLowerCase();
      if (!grouped[key]) { grouped[key] = { port: p, ports: [] }; groups.push(grouped[key]); }
      grouped[key].ports.push(p);
    });
    var last = function (g) { return Math.max.apply(null, g.ports.map(function (p) { return p.repo_pushed || 0; })); };
    groups.sort(function (a, b) { return last(b) - last(a); });            // what was worked on last comes first
    var shown = s.filtered ? groups : groups.slice(0, HOME_DEVICES);      // the whole list is in the side menu
    shown.forEach(function (g) {
      var p = g.port;
      var group = el("section", { class: "device-group" },
        el("div", { class: "device-group-head" },
          el("div", { class: "device-group-name" },
            el("span", { class: "cap" }, p.brand),
            el("h3", null, p.device),
            el("span", { class: "device-group-chip" }, socLine(p))),
          el("span", { class: "tag device-build-count" }, t("device.builds", { n: g.ports.length }))),
        el("div", { class: "device-builds" }));
      g.ports.forEach(function (port, i) { group.lastChild.appendChild(portRow(port, i, true, true)); });
      list.appendChild(group);
    });
    if (shown.length < groups.length) {
      var more = el("button", { type: "button", class: "btn ghost list-more" }, t("side.all", { n: groups.length }));
      more.addEventListener("click", function () { openSide(more); });
      list.appendChild(more);
    }
    var count = $("list-count");
    count.textContent = t(s.filtered ? "devices.found" : "devices.listed", { n: groups.length });
    if (s.filtered) {                                      // a search from the top of the page narrowed the list
      var all = el("a", { href: "#/ports" }, t("list.all"));
      all.addEventListener("click", function (e) { e.preventDefault(); filters = { q: "", status: "", vendor: "" }; loadList(); });
      count.appendChild(document.createTextNode(" · "));
      count.appendChild(all);
    }
  }

  // ------------------------------------------------------------ the side menu: every port as a plain list

  var HOME_DEVICES = 6, sideOpener = null;
  function sideIsOpen() { return $("side").classList.contains("open"); }

  var sideSort = "updated";
  function sideRow(p, current) {
    var on = p.slug === current;
    return el("a", { class: "side-row" + (on ? " on" : ""), href: "#/port/" + p.slug, "aria-current": on ? "page" : null },
      el("i", { class: "st " + p.status, title: statusLabel(p.status) }),
      el("span", { class: "side-name" }, el("b", null, p.device), el("small", null, p.codename + (p.build_name ? " · " + p.build_name : ""))),
      el("span", { class: "side-soc" }, p.repo_pushed ? timeNode(p.repo_pushed) : "—"));
  }

  function sideRows() {
    var list = $("side-list"), q = $("side-q").value.trim().toLowerCase();
    var here = location.hash.replace(/^#\/?/, "").split("/"), current = here[0] === "port" ? here[1] : "";
    var rows = allPorts.filter(function (p) {
      return !q || [p.codename, p.device, p.brand, p.soc, p.soc_model, p.build_name, p.author].join(" ").toLowerCase().indexOf(q) >= 0;
    });
    list.textContent = "";
    $("side-count").textContent = rows.length === allPorts.length ? String(rows.length) : rows.length + " / " + allPorts.length;
    if (!rows.length) {
      list.appendChild(el("p", { class: "side-none cap" }, t(allPorts.length ? "side.none" : "side.empty")));
      return;
    }
    if (sideSort === "updated") {
      rows.sort(function (a, b) { return (b.repo_pushed || 0) - (a.repo_pushed || 0); }).forEach(function (p) { list.appendChild(sideRow(p, current)); });
      return;
    }
    var brands = Object.create(null), order = [];
    rows.forEach(function (p) {
      var key = p.brand.trim().toLowerCase();
      if (!brands[key]) { brands[key] = { name: p.brand.trim(), ports: [] }; order.push(key); }
      brands[key].ports.push(p);
    });
    order.sort().forEach(function (key) {
      var g = brands[key];
      list.appendChild(el("h3", { class: "side-brand" }, g.name, el("small", null, String(g.ports.length))));
      g.ports.sort(function (a, b) { return a.device.localeCompare(b.device) || a.codename.localeCompare(b.codename); }).forEach(function (p) {
        list.appendChild(sideRow(p, current));
      });
    });
  }

  function openSide(from) {
    if (sideIsOpen()) return;
    sideOpener = from || document.activeElement;
    $("side-q").value = "";
    sideRows();
    $("side-scrim").hidden = false;
    $("side").classList.add("open");
    $("side").setAttribute("aria-hidden", "false");
    root.classList.add("side-open");
    // a phone would cover half the list with its keyboard, so only a device with a pointer gets the caret
    (window.matchMedia && matchMedia("(hover: hover)").matches ? $("side-q") : $("side-close")).focus();
    var on = $("side-list").querySelector(".on");
    if (on) on.scrollIntoView({ block: "center" });
  }

  function closeSide(back) {
    if (!sideIsOpen()) return;
    $("side").classList.remove("open");
    $("side").setAttribute("aria-hidden", "true");
    $("side-scrim").hidden = true;
    root.classList.remove("side-open");
    if (back && sideOpener && sideOpener.focus) sideOpener.focus();
    sideOpener = null;
  }

  function bindSide() {
    $("side-q").addEventListener("input", sideRows);
    $("side-sort").addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      sideSort = b.getAttribute("data-v");
      setChip("side-sort", sideSort);
      sideRows();
      $("side-list").scrollTop = 0;
    });
    $("side-close").addEventListener("click", function () { closeSide(true); });
    $("side-scrim").addEventListener("click", function () { closeSide(true); });
    $("side").addEventListener("click", function (e) { if (e.target.closest && e.target.closest("a")) closeSide(false); });
    document.addEventListener("keydown", function (e) {
      if (!sideIsOpen()) return;
      if (e.key === "Escape") { e.preventDefault(); closeSide(true); return; }
      if (e.key !== "Tab") return;                               // keep the keyboard inside the open menu
      var stops = $("side").querySelectorAll("button, input, a[href]"), first = stops[0], last = stops[stops.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    // "Ports" in the bar, on the first screen and in "← All ports" opens the list where the visitor is
    document.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !e.target.closest) return;
      var a = e.target.closest('.nav a[href="#/ports"], .hero-btns a[href="#/ports"], a.back[href="#/ports"]');
      if (!a) return;
      e.preventDefault();
      openSide(a);
    });
  }

  var termTimer;
  function renderTerm() {
    var out = $("term-out"), lines = ["$ hakios ports --list",
      pad("CODENAME", 14) + pad("SOC", 12) + pad("DARWIN", 16) + pad("STATE", 8) + "BY"];
    allPorts.forEach(function (p) {
      lines.push(pad(p.codename, 14) + pad(p.soc_model || p.soc, 12) + pad(p.darwin, 16) + pad(p.status, 8) + p.author);
    });
    lines.push("", t("term.add", { n: allPorts.length }), "$ ");
    clearInterval(termTimer);
    if (calm) { out.textContent = lines.join("\n"); return; }
    var shown = 0;
    out.textContent = "";
    termTimer = setInterval(function () {
      shown++;
      out.textContent = lines.slice(0, shown).join("\n");
      if (shown >= lines.length) clearInterval(termTimer);
    }, 90);
  }

  function setChip(groupId, value) {
    Array.prototype.forEach.call($(groupId).children, function (c) { c.classList.toggle("on", c.getAttribute("data-v") === value); });
  }

  // ------------------------------------------------------------ home: "is your phone here?"

  var findSeq = 0, findState = null;
  function findRender() {
    var out = $("find-out"), s = findState;
    out.textContent = "";
    if (!s) return;
    s.ports.slice(0, 4).forEach(function (p) {
      out.appendChild(el("a", { href: "#/port/" + p.slug },
        el("span", null, el("b", null, p.codename), p.device),
        el("span", null, (p.soc_model || p.soc) + " →")));
    });
    if (s.ports.length) {
      var more = el("a", { class: "more", href: "#/ports" }, t("find.all"), el("span", null, String(s.ports.length)));
      more.addEventListener("click", function (e) { e.preventDefault(); findToList(); });
      out.appendChild(more);
    } else {
      out.appendChild(el("p", null, t(s.forks.length ? "find.noport" : "find.none")));
    }
    if (s.forks.length) {
      out.appendChild(el("p", { class: "sep" }, t("find.forks")));
      s.forks.slice(0, 3).forEach(function (f) {
        out.appendChild(el("a", { href: "#/fork/" + enc(f.owner) + "/" + enc(f.name) },
          el("span", null, el("b", null, f.owner), f.name + (f.branch !== "main" && f.branch !== "master" ? " · " + f.branch : "")),
          el("span", null, "→")));
      });
    }
    if (!s.ports.length) {
      var want = el("button", { type: "button", class: "more" }, s.voted || t("find.want"));
      want.disabled = !!s.voted;
      want.addEventListener("click", function () {
        vote(s.q).then(function (d) { s.voted = t("find.wanted", { n: d.wanted.votes }); findRender(); })
          .catch(function (e) { s.voted = wantError(e); findRender(); });
      });
      out.appendChild(want);
      out.appendChild(el("a", { class: "more", href: "#/submit" }, t("find.first")));
    }
  }

  // ------------------------------------------------------------ phones people ask for

  function wantError(e) { return e.code === "rate" ? t("wanted.rate") : e.code === "bad_format" ? t("wanted.bad") : t("err.generic"); }

  function vote(name) {
    return api("/api/wanted", { method: "POST", body: { name: name } }).then(function (d) { loadWanted(); return d; });
  }

  var wantedRows = [];
  function loadWanted() {
    api("/api/wanted").then(function (d) { wantedRows = d.wanted; renderWanted(); }).catch(function () {});
  }

  function renderWanted() {
    var list = $("wanted-list");
    list.textContent = "";
    $("wanted").hidden = !wantedRows.length;
    wantedRows.forEach(function (w) {
      var b = el("button", { type: "button", title: t("find.want") }, w.name, el("i", null, "▲ " + w.votes));
      b.addEventListener("click", function () {
        vote(w.name).then(function (d) { $("wanted-msg").textContent = d.counted ? t("find.wanted", { n: d.wanted.votes }) : t("wanted.already"); })
          .catch(function (e) { $("wanted-msg").textContent = wantError(e); });
      });
      list.appendChild(b);
    });
  }

  function findToList() {
    var q = $("find-q").value.trim();
    filters = { q: q, status: "", vendor: "" };
    loadList();
    go("#/ports");
  }

  function bindFind() {
    var timer, input = $("find-q");
    input.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var q = input.value.trim(), seq = ++findSeq;
        if (!q) { findState = null; findRender(); return; }
        api("/api/ports?q=" + encodeURIComponent(q)).then(function (data) {
          if (seq !== findSeq) return;
          findState = { q: q, ports: data.ports, forks: [] };
          findRender();
          // forks come second and are a bonus: their list is read from GitHub and may take a moment
          return api("/api/forks?q=" + encodeURIComponent(q)).then(function (d) {
            if (seq !== findSeq || !d.forks.length) return;
            findState.forks = d.forks;
            findRender();
          });
        }).catch(function () {});
      }, 150);
    });
    input.addEventListener("keydown", function (e) { if (e.key === "Enter" && input.value.trim()) { e.preventDefault(); findToList(); } });
  }

  // the token's contract address, copied in one click
  function bindToken() {
    var btn = $("token-copy");
    btn.addEventListener("click", function () {
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText($("token-addr").textContent).then(function () {
        btn.textContent = t("tk.copied");
        setTimeout(function () { btn.textContent = t("tk.copy"); }, 1400);
      }, function () {});
    });
  }

  // ------------------------------------------------------------ port page

  function specRow(key, v) { return el("div", null, el("dt", null, t(key)), el("dd", null, v)); }
  function sub(letter, key) { return el("h3", { class: "sub" }, el("em", null, "(" + letter + ")"), t(key)); }

  // the account a port was published from, the browser that sent it, or the team
  function canEdit(p) { var me = forum.me(); return !!(adminToken() || mine()[p.id] || (me && p.uid && me.id === p.uid)); }
  function repoRoot(url) { return url.split("/").slice(0, 5).join("/"); }
  // when the repository was last worked on, and the last commit itself
  function updatedLine(p) {
    if (!p.repo_pushed) return null;
    var url = p.commit_sha && /^[0-9a-f]{7,40}$/.test(p.commit_sha) ? repoRoot(p.repo) + "/commit/" + p.commit_sha : null;
    return el("p", { class: "updated" }, pulse(p), el("span", null, t("p.upd") + " ", timeNode(p.repo_pushed)),
      p.commit_msg && url ? el("a", { href: safeUrl(url), target: "_blank", rel: "noopener noreferrer" }, p.commit_msg) : null);
  }

  var portSeq = 0;           // a slow answer for a page the visitor has already left is thrown away
  function showPort(slug, quiet, filePath) {
    var view = views.port, my = ++portSeq;
    code = null;
    Promise.all([api("/api/ports/" + encodeURIComponent(slug)), forum.ready()]).then(function (got) {
      if (my !== portSeq) return;
      var p = got[0].port, tg = tgUrl(p.contact), edit = canEdit(p);
      document.title = p.codename + " — HackiOS Ports";

      var hw = el("div", { class: "hw" });
      FEATURES.forEach(function (f) {
        var s = p.features[f] || "unknown";
        hw.appendChild(el("div", { class: s }, el("span", null, t("feat." + f)), el("b", null, t("fs." + s))));
      });

      var copyBtn = el("button", { type: "button", class: "btn ghost small" }, t("p.copy"));
      copyBtn.addEventListener("click", function () {
        if (!navigator.clipboard) return;
        navigator.clipboard.writeText(p.repo).then(function () {
          copyBtn.textContent = t("p.copied");
          setTimeout(function () { copyBtn.textContent = t("p.copy"); }, 1400);
        }, function () {});
      });

      var title = el("b", { class: "scr" }, p.codename);
      view.textContent = "";
      view.appendChild(el("a", { class: "back cap", href: "#/ports" }, t("back")));
      view.appendChild(el("h2", { class: "paren" }, el("span", null, "("), title, el("span", null, ")")));
      view.appendChild(el("p", { class: "port-head" }, p.device, p.build_name ? " · " + p.build_name : "",
        el("span", { class: "tag " + p.status }, statusLabel(p.status)),
        p.official ? el("span", { class: "tag official" }, t("official")) : null,
        edit ? el("a", { class: "btn ghost small", href: "#/submit/edit/" + p.id }, t(adminToken() ? "adm.edit" : "edit.fix")) : null));
      var upd = updatedLine(p);
      if (upd) view.appendChild(upd);
      view.appendChild(el("div", { class: "port-body" },
        el("section", null, sub("a", "p.a"),
          el("dl", { class: "spec" },
            specRow("spec.device", p.device), p.build_name ? specRow("spec.build", p.build_name) : null, specRow("spec.brand", p.brand), specRow("spec.codename", p.codename),
            specRow("spec.soc", socLine(p)), specRow("spec.vendor", vendorLabel(p.soc_vendor)),
            specRow("spec.darwin", p.darwin), specRow("spec.state", statusLabel(p.status)),
            el("div", null, el("dt", null, t("spec.author")), el("dd", null, p.author, tg ? " · " : null,
              tg ? el("a", { href: tg, target: "_blank", rel: "noopener" }, p.contact) : null)),
            p.uid ? el("div", null, el("dt", null, t("spec.publisher")), el("dd", null,
              el("a", { class: "who", href: "#/forum/u/" + p.uid }, forum.avatar(p.publisher, p.avatar), el("b", null, p.publisher), forum.mark(p.badge)))) : null,
            specRow("spec.listed", day(p.created_at)))),
        el("section", null, sub("b", "p.b"), hw, el("p", { class: "hw-legend" }, t("hw.legend")))));
      view.appendChild(buildRating(p));
      view.appendChild(el("section", { class: "source" }, sub("c", "p.c"),
        el("code", null, p.repo),
        el("div", { class: "row" },
          el("a", { class: "btn", href: safeUrl(p.repo), target: "_blank", rel: "noopener noreferrer" }, t("p.open")),
          copyBtn,
          edit ? el("a", { class: "btn ghost small", href: "#/submit/edit/" + p.id + "/repo" }, t("p.change")) : null),
        el("p", { class: "howto" }, t("p.howto"))));
      view.appendChild(buildCode({ key: "port/" + p.slug, api: "/api/ports/" + p.slug, hash: "#/port/" + p.slug }, p.repo, filePath, !quiet));
      if (p.notes) view.appendChild(el("section", { class: "notes" }, sub("e", "p.d"), el("p", null, p.notes)));
      view.appendChild(forum.portBlock(p.codename));
      if (!quiet) scramble(title);
    }).catch(function (e) {
      if (my !== portSeq) return;
      view.textContent = "";
      view.appendChild(el("a", { class: "back cap", href: "#/ports" }, t("back")));
      view.appendChild(el("div", { class: "empty" },
        el("b", null, t(e.status === 404 ? "p.404.t" : "empty.err.t")),
        el("span", { class: "cap" }, e.status === 404 ? t("p.404.d") : e.message)));
    });
  }

  function buildRating(port) {
    var box = el("section", { class: "rating-widget" });
    var title = el("h3", { class: "sub" }, t("rating.title"));
    var summary = el("div", { class: "rating-summary" });
    var choices = el("div", { class: "rating-choices", role: "group", "aria-label": t("rating.choose") });
    var note = el("p", { class: "rating-note", role: "status" });
    function redraw() {
      summary.textContent = "";
      summary.appendChild(el("span", { class: "rating-stars", "aria-label": t("rating.average", { avg: Number(port.rating_avg || 0).toFixed(1) }) }, starText(port.rating_avg)));
      summary.appendChild(el("b", null, port.rating_count ? t("rating.summary", { avg: Number(port.rating_avg || 0).toFixed(1), n: port.rating_count }) : t("rating.none")));
      choices.textContent = "";
      for (var i = 1; i <= 5; i++) (function (score) {
        var b = el("button", { type: "button", class: "rating-star" + (port.your_rating === score ? " on" : ""),
          "aria-label": t("rating.choose.one", { n: score }), "aria-pressed": port.your_rating === score ? "true" : "false", title: t("rating.choose.one", { n: score }) }, "★");
        b.addEventListener("click", function () {
          Array.prototype.forEach.call(choices.children, function (n) { n.disabled = true; });
          note.textContent = t("rating.sending");
          api("/api/ports/" + encodeURIComponent(port.slug) + "/rating", { method: "POST", body: { rating: score } }).then(function (r) {
            port.rating_avg = r.rating_avg; port.rating_count = r.rating_count; port.your_rating = r.your_rating;
            note.textContent = t("rating.saved"); redraw(); loadList();
          }).catch(function (e) { note.textContent = e.message || t("rating.failed"); redraw(); });
        });
        choices.appendChild(b);
      })(i);
    }
    redraw();
    box.appendChild(title); box.appendChild(summary); box.appendChild(choices);
    box.appendChild(el("p", { class: "rating-hint" }, t("rating.hint")));
    box.appendChild(note);
    return box;
  }

  // ------------------------------------------------------------ port page: reading the code

  var code = null;   // the viewer of the port that is open: its folders, file links and panes

  function fileHash(base, path) { return base + "/code/" + path.split("/").map(encodeURIComponent).join("/"); }
  function parentOf(path) { return path.split("/").slice(0, -1).join("/"); }
  function fmtSize(n) { return n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB"; }

  function codeNote(pane, text, href, label) {
    pane.textContent = "";
    pane.appendChild(el("div", { class: "code-note" }, el("p", null, text),
      href ? el("a", { class: "btn ghost small", href: href, target: "_blank", rel: "noopener noreferrer" }, label) : null));
  }

  // the docs keep translations side by side (porting.md, porting.zh.md): the list shows each page once, in the reader's
  // language when there is one, else in English, else as it is
  function inMyLanguage(entries) {
    var pages = {}, mark = /\.(zh|ru|uk)(?=\.md$)/i;
    entries.forEach(function (e) {
      if (e.type !== "file") return;
      var m = mark.exec(e.name), key = e.name.replace(mark, "").toLowerCase(), its = m ? m[1].toLowerCase() : "";
      (pages[key] = pages[key] || {})[its] = e.name;
    });
    return entries.filter(function (e) {
      if (e.type !== "file") return true;
      var all = pages[e.name.replace(mark, "").toLowerCase()], best = all[lang] || all[""];
      return !best || best === e.name;
    });
  }

  function loadDir(state, dir, ul) {
    return api(state.api + "/code?dir=" + encodeURIComponent(dir)).then(function (data) {
      if (data.supported === false) { var e = new Error("unsupported"); e.unsupported = true; throw e; }
      if (dir === "") state.web = data.web;
      ul.textContent = "";
      if (state.key === "docs") data.entries = inMyLanguage(data.entries);
      if (!data.entries.length) ul.appendChild(el("li", { class: "code-empty" }, t("code.empty")));
      data.entries.forEach(function (entry) {
        var path = dir ? dir + "/" + entry.name : entry.name;
        if (entry.type === "dir") {
          var kids = el("ul", { hidden: true });
          var btn = el("button", { type: "button", class: "dir", "aria-expanded": "false" }, entry.name);
          btn.addEventListener("click", function () { toggleDir(state, path); });
          state.folders[path] = { btn: btn, ul: kids };
          ul.appendChild(el("li", null, btn, kids));
        } else {
          var link = el("a", { class: "file", href: fileHash(state.hash, path) }, entry.name);
          state.links[path] = link;
          ul.appendChild(el("li", null, link));
        }
      });
      return data;
    });
  }

  function toggleDir(state, path) {
    var f = state.folders[path], open = f.btn.getAttribute("aria-expanded") === "true";
    f.btn.setAttribute("aria-expanded", open ? "false" : "true");
    f.ul.hidden = open;
    if (!open && !state.dirs[path]) {
      f.ul.appendChild(el("li", { class: "code-empty" }, t("code.loading")));
      state.dirs[path] = loadDir(state, path, f.ul);
      state.dirs[path].catch(function () { delete state.dirs[path]; f.ul.textContent = ""; });
    }
    return state.dirs[path];
  }

  // resolves once the folder's listing is on the page and unfolded
  function openDir(state, dir) {
    if (dir === "") return state.dirs[""];
    return openDir(state, parentOf(dir)).then(function () {
      var f = state.folders[dir];
      if (!f) throw new Error("no such folder");
      return f.btn.getAttribute("aria-expanded") === "true" ? state.dirs[dir] : toggleDir(state, dir);
    });
  }

  function openFile(path) {
    var state = code;
    if (!state) return;
    state.current = path;
    codeNote(state.pane, t("code.loading"));
    openDir(state, parentOf(path)).catch(function () {}).then(function () {
      Object.keys(state.links).forEach(function (k) { state.links[k].classList.toggle("on", k === state.current); });
    });
    var web = state.web ? state.web.replace("/tree/", "/blob/") + "/" + path.split("/").map(encodeURIComponent).join("/") : null;
    var box = state.section.getBoundingClientRect();
    if (state.reveal && (box.top < 0 || box.top > innerHeight * 0.6)) window.scrollTo(0, box.top + window.scrollY - 60);   // bring the viewer into view
    state.reveal = true;      // every later pick is the visitor's own
    return api(state.api + "/code/file?path=" + encodeURIComponent(path)).then(function (f) {
      if (code === state && state.current === path) renderFile(state, f);
    }).catch(function (e) {
      if (code !== state || state.current !== path) return;
      var key = { too_large: "code.big", binary: "code.bin", not_found: "code.nofile", gone: "code.gone" }[e.code] || "code.fail";
      var linked = e.code === "too_large" || e.code === "binary";
      codeNote(state.pane, t(key), linked && web ? safeUrl(web) : null, t("code.github"));
    });
  }

  function renderFile(state, f) {
    var text = f.text.replace(/\r\n?/g, "\n"), lines = text.split("\n");
    if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
    var isMd = /\.(md|markdown)$/i.test(f.path), asPage = isMd && !state.raw;
    state.shown = f;
    var head = el("div", { class: "code-head" },
      el("b", null, f.path),
      el("span", null, t("code.lines", { n: lines.length }) + " · " + fmtSize(f.size)));
    if (isMd) {
      var flip = el("button", { type: "button" }, t(asPage ? "md.raw" : "md.page"));
      flip.addEventListener("click", function () { state.raw = !state.raw; renderFile(state, f); });
      head.appendChild(flip);
    }
    head.appendChild(el("a", { href: safeUrl(f.web), target: "_blank", rel: "noopener noreferrer" }, t("code.github")));
    state.pane.textContent = "";
    state.pane.appendChild(head);
    if (asPage) { state.pane.appendChild(el("div", { class: "code-scroll page" }, mdRender(lines.join("\n"), state, f.path))); return; }
    var nums = [];
    for (var i = 1; i <= lines.length; i++) nums.push(i);
    var src = el("pre", { class: "src" });
    src.appendChild(highlight(lines.join("\n"), f.path));
    state.pane.appendChild(el("div", { class: "code-scroll" }, el("pre", { class: "gutter", "aria-hidden": "true" }, nums.join("\n")), src));
  }

  // ---- a small Markdown reader. It builds elements and text nodes only: nothing from a file is ever parsed as HTML.

  // where a link in a document leads: outside (http), to another file of the same repository, or nowhere
  function mdLink(state, from, url) {
    if (/^https?:\/\//i.test(url)) return { href: url, out: true };
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.charAt(0) === "#") return null;
    var clean = url.split("#")[0].split("?")[0], parts = clean.charAt(0) === "/" ? [] : parentOf(from).split("/").filter(Boolean), outside = false;
    if (!clean) return null;
    clean.split("/").forEach(function (seg) {
      if (seg === "..") { if (parts.length) parts.pop(); else outside = true; }
      else if (seg && seg !== ".") parts.push(seg);
    });
    return outside || !parts.length ? null : { href: fileHash(state.hash, parts.join("/")), out: false };
  }

  var MD_INLINE = /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)|(!?)\[((?:[^\[\]]|\[[^\]]*\])*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)|\*\*(?=\S)([\s\S]*?\S)\*\*|\*(?=[^\s*])([^*]*?[^\s*])\*|(https?:\/\/[^\s<>)\]]+)/g;

  function mdInline(node, text, state, from) {
    var re = new RegExp(MD_INLINE.source, "g"), last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) node.appendChild(document.createTextNode(text.slice(last, m.index)));
      last = m.index + m[0].length;
      if (m[1]) node.appendChild(el("code", null, m[2]));
      else if (m[5] !== undefined) {
        var to = mdLink(state, from, m[5]), label = m[3] ? "[" + (m[4] || "image") + "]" : m[4];
        if (!to) { mdInline(node, label, state, from); continue; }
        var a = el("a", to.out ? { href: to.href, target: "_blank", rel: "noopener noreferrer" } : { href: to.href });
        if (m[3]) a.appendChild(document.createTextNode(label)); else mdInline(a, label, state, from);
        node.appendChild(a);
      }
      else if (m[6] !== undefined) { var s = el("strong"); mdInline(s, m[6], state, from); node.appendChild(s); }
      else if (m[7] !== undefined) { var e = el("em"); mdInline(e, m[7], state, from); node.appendChild(e); }
      else if (m[8]) node.appendChild(el("a", { href: m[8], target: "_blank", rel: "noopener noreferrer" }, m[8]));
    }
    if (last < text.length) node.appendChild(document.createTextNode(text.slice(last)));
  }

  function mdRender(text, state, from) {
    var root = el("div", { class: "md" }), lines = text.split("\n"), i = 0, para = [], m;
    var LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
    var inline = function (node, s) { mdInline(node, s, state, from); return node; };
    var flush = function () { if (para.length) { root.appendChild(inline(el("p"), para.join(" "))); para = []; } };
    var cells = function (row) { return row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) { return c.trim(); }); };
    while (i < lines.length) {
      var line = lines[i];
      if ((m = /^\s*(```|~~~)/.exec(line))) {
        flush();
        var buf = [];
        for (i++; i < lines.length && lines[i].trim().indexOf(m[1]) !== 0; i++) buf.push(lines[i]);
        i++;
        root.appendChild(el("pre", null, buf.join("\n")));
      } else if ((m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line))) {
        flush();
        root.appendChild(inline(el("h" + Math.min(m[1].length + 2, 6), { class: "l" + m[1].length }), m[2]));
        i++;
      } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
        flush(); root.appendChild(el("hr")); i++;
      } else if (/^\s*>/.test(line)) {
        flush();
        var quote = [];
        for (; i < lines.length && /^\s*>/.test(lines[i]); i++) quote.push(lines[i].replace(/^\s*>\s?/, ""));
        root.appendChild(inline(el("blockquote"), quote.join(" ")));
      } else if (line.indexOf("|") >= 0 && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1]) && lines[i + 1].indexOf("|") >= 0) {
        flush();
        var table = el("table"), headRow = el("tr");
        cells(line).forEach(function (c) { headRow.appendChild(inline(el("th"), c)); });
        table.appendChild(headRow);
        for (i += 2; i < lines.length && lines[i].indexOf("|") >= 0 && lines[i].trim(); i++) {
          var tr = el("tr");
          cells(lines[i]).forEach(function (c) { tr.appendChild(inline(el("td"), c)); });
          table.appendChild(tr);
        }
        root.appendChild(el("div", { class: "md-table" }, table));
      } else if ((m = LIST.exec(line))) {
        flush();
        var list = el(/\d/.test(m[2]) ? "ol" : "ul");
        while (i < lines.length) {
          var item = LIST.exec(lines[i]);
          if (item) {
            var body = item[3];
            for (i++; i < lines.length && /^\s{2,}\S/.test(lines[i]) && !LIST.test(lines[i]); i++) body += " " + lines[i].trim();
            list.appendChild(inline(el("li", { class: item[1].length >= 2 ? "sub" : null }), body));
          } else if (!lines[i].trim() && i + 1 < lines.length && LIST.test(lines[i + 1])) i++;
          else break;
        }
        root.appendChild(list);
      } else if (!line.trim()) {
        flush(); i++;
      } else {
        // a line of raw HTML (centred logos, badges) is reduced to its text
        var plain = /^\s*</.test(line) ? line.replace(/<[^>]*>/g, "").trim() : line.trim();
        if (plain) para.push(plain);
        i++;
      }
    }
    flush();
    return root;
  }

  var KEYWORDS = {
    c: "auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false NULL nullptr class public private protected virtual template typename namespace using new delete this try catch throw func function let var import export async await interface type package fn impl pub mut use match self uint8_t uint16_t uint32_t uint64_t size_t",
    hash: "if then else elif fi for while do done case esac function in return def class import from as with try except finally raise lambda pass yield None True False and or not is export local set unset true false endif ifeq ifneq ifdef ifndef include define"
  };
  var TOKENS = {
    c: /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b0x[0-9a-fA-F]+\b|\b\d+(?:\.\d+)?\b)|(^[ \t]*#[ \t]*[a-z_]+)|\b([A-Za-z_]\w*)\b/gm,
    hash: /(#[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b0x[0-9a-fA-F]+\b|\b\d+(?:\.\d+)?\b)|([^\s\S])|\b([A-Za-z_]\w*)\b/gm
  };
  var FAMILY = { c: "c h cc cpp cxx hpp m mm s dts dtsi js ts go rs swift java kt", hash: "py sh bash zsh mk cmake yml yaml toml conf cfg ini rb pl" };

  function familyOf(path) {
    var name = path.split("/").pop().toLowerCase(), ext = name.indexOf(".") >= 0 ? name.split(".").pop() : "";
    if (/^(makefile|gnumakefile|kconfig|dockerfile)$/.test(name)) return "hash";
    for (var k in FAMILY) if ((" " + FAMILY[k] + " ").indexOf(" " + ext + " ") >= 0 && ext) return k;
    return null;
  }

  // a light highlighter: comments, strings, numbers, keywords. Everything goes in as text nodes.
  function highlight(text, path) {
    var frag = document.createDocumentFragment(), fam = familyOf(path);
    if (!fam || text.length > 200000) { frag.appendChild(document.createTextNode(text)); return frag; }
    var re = TOKENS[fam], words = " " + KEYWORDS[fam] + " ", last = 0, m, plain = "";
    var flush = function () { if (plain) { frag.appendChild(document.createTextNode(plain)); plain = ""; } };
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      plain += text.slice(last, m.index);
      last = m.index + m[0].length;
      var cls = m[1] ? "tk-c" : m[2] ? "tk-s" : m[3] ? "tk-n" : m[4] ? "tk-p" : words.indexOf(" " + m[5] + " ") >= 0 ? "tk-k" : null;
      if (cls) { flush(); frag.appendChild(el("span", { class: cls }, m[0])); } else plain += m[0];
    }
    plain += text.slice(last);
    flush();
    return frag;
  }

  // base: {key, api, hash}: what is being read, where its listing comes from, and the page's address
  function buildCode(base, repoUrl, filePath, reveal) {
    var tree = el("div", { class: "code-tree" }), pane = el("div", { class: "code-pane" }), rootUl = el("ul");
    var box = el("div", { class: "code-grid" }, tree, pane);
    var section = el("section", { class: "codeview" }, base.bare ? null : sub("d", "p.code"), box);
    var state = code = { key: base.key, api: base.api, hash: base.hash, section: section, dirs: {}, folders: {}, links: {}, pane: pane, current: null, web: null };
    tree.appendChild(rootUl);
    codeNote(pane, t("code.loading"));
    state.dirs[""] = loadDir(state, "", rootUl);
    state.dirs[""].then(function (data) {
      if (code !== state) return;
      if (data.truncated) tree.appendChild(el("p", { class: "code-empty" }, t("code.trunc")));
      if (filePath) { state.reveal = reveal; openFile(filePath); return; }
      var readme = data.entries.filter(function (e) { return e.type === "file" && /^(readme|index)(\.|$)/i.test(e.name); })[0];
      var first = function (entries) { return entries.filter(function (e) { return e.type === "file" && /^(readme|index)(\.|$)/i.test(e.name); })[0]; };
      var start = function (path) { if (path) { state.reveal = false; openFile(path); } else { state.reveal = true; codeNote(pane, t("code.pick")); } };
      var local = base.key === "docs" && data.entries.filter(function (e) { return e.type === "dir" && e.name === lang; })[0];
      if (!local) return start(readme && readme.name);
      // the docs have a folder in the reader's language: start there if it has a front page of its own
      api(state.api + "/code?dir=" + encodeURIComponent(lang)).then(function (d) {
        var page = first(d.entries);
        if (code === state) start(page ? lang + "/" + page.name : readme && readme.name);
      }).catch(function () { if (code === state) start(readme && readme.name); });
    }).catch(function (e) {
      if (code !== state) return;
      box.classList.add("off");
      codeNote(pane, t(e.unsupported ? "code.unsupported" : e.code === "gone" ? "code.gone" : "code.fail"), repoUrl ? safeUrl(repoUrl) : null, t("p.open"));
    });
    return section;
  }

  // ------------------------------------------------------------ forks of the project

  var forkFilters = { q: "", active: "", sort: "pushed" };
  var forkState = { items: [], matched: 0, total: null, active: 0, error: null };
  var forkSeq = 0;
  function enc(x) { return encodeURIComponent(x); }

  function loadForks(more) {
    var seq = ++forkSeq, offset = more ? forkState.items.length : 0;
    var qs = "?sort=" + forkFilters.sort + "&offset=" + offset + (forkFilters.active ? "&active=1" : "") +
      (forkFilters.q ? "&q=" + enc(forkFilters.q) : "");
    api("/api/forks" + qs).then(function (d) {
      if (seq !== forkSeq) return;
      forkState = { items: more ? forkState.items.concat(d.forks) : d.forks, matched: d.matched, total: d.total, active: d.active, error: null };
      renderForks();
    }).catch(function (e) {
      if (seq !== forkSeq) return;
      forkState = { items: more ? forkState.items : [], matched: forkState.matched, total: forkState.total, active: forkState.active, error: e };
      renderForks();
    });
  }

  function forkRow(f, i) {
    return el("a", { class: "port-row fork-row", href: "#/fork/" + enc(f.owner) + "/" + enc(f.name) },
      el("span", { class: "num" }, "(" + two(i + 1) + ")"),
      el("span", { class: "code" }, f.owner),
      el("span", { class: "meta" },
        el("b", null, f.full_name),
        f.description ? el("span", null, f.description) : null,
        el("span", null, t("forks.pushed", { d: day(f.pushed) }) + (f.stars ? " · ★ " + f.stars : ""))),
      el("span", { class: "tags" }, f.active ? el("span", { class: "tag official" }, t("forks.tag.active")) : null));
  }

  function renderForks() {
    var list = $("fork-list"), s = forkState, filtered = !!(forkFilters.q || forkFilters.active);
    list.textContent = "";
    if (s.total !== null) {
      $("forks-lead").textContent = t("forks.lead", { n: s.total, a: s.active });
      $("teaser-n").textContent = s.total;
      $("teaser-a").textContent = t("forks.teaser.a", { a: s.active });
      $("forks-teaser").hidden = !s.total;
    }
    s.items.forEach(function (f, i) { list.appendChild(forkRow(f, i)); });
    if (s.error) {
      list.appendChild(el("div", { class: "empty" }, el("b", null, t("empty.err.t")), el("span", { class: "cap" }, t("forks.fail"))));
    } else if (s.total !== null && !s.items.length) {
      list.appendChild(el("div", { class: "empty" }, el("b", null, t("empty.none.t")), el("span", { class: "cap" }, t(filtered ? "forks.none" : "forks.zero"))));
    }
    $("fork-count").textContent = s.total === null ? "" : t("forks.count", { s: s.items.length, n: s.matched });
    $("fork-more").hidden = !!s.error || s.items.length >= s.matched;
  }

  function bindForks() {
    var timer;
    $("fq").addEventListener("input", function (e) {
      clearTimeout(timer);
      timer = setTimeout(function () { forkFilters.q = e.target.value.trim(); loadForks(false); }, 200);
    });
    [["fk-active", "active"], ["fk-sort", "sort"]].forEach(function (pair) {
      $(pair[0]).addEventListener("click", function (e) {
        var b = e.target.closest("button");
        if (!b) return;
        forkFilters[pair[1]] = b.getAttribute("data-v");
        setChip(pair[0], forkFilters[pair[1]]);
        loadForks(false);
      });
    });
    $("fork-more").addEventListener("click", function () { loadForks(true); });
  }

  var MARK = { added: "+", removed: "−", renamed: "→" };

  function compareBlock(c, hash) {
    if (!c) return el("p", { class: "cmp-note" }, t("fork.unknown"));
    var box = el("div", null, el("div", { class: "cmp" },
      el("div", { class: c.ahead ? "hot" : null }, el("b", null, String(c.ahead)), el("span", null, t("fork.ahead"))),
      el("div", null, el("b", null, String(c.behind)), el("span", null, t("fork.behind")))));
    if (!c.ahead) { box.appendChild(el("p", { class: "cmp-note" }, t("fork.same"))); return box; }
    box.appendChild(el("p", { class: "cap changed-h" }, t("fork.files", { n: c.files.length }) + (c.more ? " · " + t("fork.files.more") : "")));
    var ul = el("ul", { class: "changed" });
    c.files.forEach(function (f) {
      var name = f.status === "removed" ? el("span", { class: "gone" }, f.path) : el("a", { href: fileHash(hash, f.path) }, f.path);
      ul.appendChild(el("li", null, el("i", { class: f.status }, MARK[f.status] || "~"), name,
        el("span", { class: "delta" }, "+" + f.additions + " −" + f.deletions)));
    });
    box.appendChild(ul);
    return box;
  }

  function showFork(owner, name, quiet, filePath) {
    var view = views.fork;
    code = null;
    api("/api/forks/" + enc(owner) + "/" + enc(name)).then(function (d) {
      var f = d.fork, up = d.upstream, path = enc(f.owner) + "/" + enc(f.name), hash = "#/fork/" + path;
      document.title = f.full_name + " — HackiOS Ports";

      var toPort = el("button", { type: "button", class: "btn ghost" }, t("fork.toport"));
      toPort.addEventListener("click", function () {
        var form = $("submit-form");
        form.elements.repo.value = f.url;
        if (!form.elements.author.value) form.elements.author.value = f.owner;
        form.dispatchEvent(new Event("input", { bubbles: true }));
        form.hidden = false;
        $("submit-done").hidden = true;
        go("#/submit");
      });

      var title = el("b", { class: "scr" }, f.owner);
      view.textContent = "";
      view.appendChild(el("a", { class: "back cap", href: "#/forks" }, t("back.forks")));
      view.appendChild(el("h2", { class: "paren" }, el("span", null, "("), title, el("span", null, ")")));
      view.appendChild(el("p", { class: "port-head" }, f.full_name,
        f.active ? el("span", { class: "tag official" }, t("forks.tag.active")) : null));
      view.appendChild(el("div", { class: "port-body" },
        el("section", null, sub("a", "fork.a"),
          el("dl", { class: "spec" },
            specRow("fork.repo", f.full_name), specRow("fork.branch", f.branch), specRow("fork.stars", String(f.stars)),
            specRow("fork.created", day(f.created)), specRow("fork.pushed", day(f.pushed)),
            el("div", null, el("dt", null, t("fork.upstream")),
              el("dd", null, el("a", { href: safeUrl(up.url), target: "_blank", rel: "noopener noreferrer" }, up.full_name))))),
        el("section", null, sub("b", "fork.b"), compareBlock(d.compare, hash))));
      view.appendChild(el("section", { class: "source" }, sub("c", "fork.c"),
        el("code", null, f.url),
        el("div", { class: "row" },
          el("a", { class: "btn", href: safeUrl(f.url), target: "_blank", rel: "noopener noreferrer" }, t("p.open")),
          toPort)));
      view.appendChild(buildCode({ key: "fork/" + f.full_name.toLowerCase(), api: "/api/forks/" + path, hash: hash }, f.url, filePath, !quiet));
      if (!quiet) scramble(title);
    }).catch(function (e) {
      view.textContent = "";
      view.appendChild(el("a", { class: "back cap", href: "#/forks" }, t("back.forks")));
      view.appendChild(el("div", { class: "empty" },
        el("b", null, t(e.status === 404 ? "fork.404.t" : "empty.err.t")),
        el("span", { class: "cap" }, t(e.status === 404 ? "fork.404.d" : "forks.fail"))));
    });
  }

  // ------------------------------------------------------------ submit

  // ports sent from this browser: {id: {key, codename}}; the key lets their author fix them later
  var editing = null, flash = "", lastSent = 0, DRAFT = "hakios-draft";
  function mine() { try { return JSON.parse(store("hakios-mine") || "{}") || {}; } catch (e) { return {}; } }
  function mineSet(id, value) {
    var m = mine();
    if (value) m[id] = value; else delete m[id];
    store("hakios-mine", JSON.stringify(m));
  }
  function editHeaders(id) {
    var h = forum.postHeaders(), own = mine()[id];        // the team's token and the visitor's session, whichever there is
    if (own) h["X-Edit-Key"] = own.key;
    return Object.keys(h).length ? h : null;
  }

  function loadDraft(form) {
    try {
      var saved = JSON.parse(store(DRAFT) || "null");
      if (saved) Object.keys(saved).forEach(function (k) {
        var field = form.elements[k];
        if (field && k !== "website" && typeof saved[k] === "string") field.value = saved[k];
      });
    } catch (e) {}
  }

  function setEditUi(on) {
    var set = function (sel, key) { var n = document.querySelector(sel); n.setAttribute("data-i18n", key); n.textContent = t(key); };
    set("#view-submit h2 b", on ? "edit.title" : "sub.title");
    set("#view-submit .lead", on ? "edit.lead" : "sub.lead");
    set("#submit-form button[type=submit]", on ? "edit.save" : "sub.btn");
    document.querySelector("#view-submit .draft-note").hidden = on;
    views.submit.classList.toggle("editing", on);
  }

  // the visitor's ports: the ones published from their account and the ones sent from this browser
  var mineSeq = 0, pageSeq = 0;
  function renderMine() {
    var box = $("mine"), local = mine(), key = forum.postHeaders()["X-Session"], my = ++mineSeq;
    var draw = function (ports) {
      if (my !== mineSeq) return;
      var names = {};
      Object.keys(local).forEach(function (id) { names[id] = local[id].codename || "#" + id; });
      ports.forEach(function (p) { names[p.id] = p.codename + (p.state === "pending" ? " (" + t("edit.waits") + ")" : ""); });
      var ids = Object.keys(names).sort(function (a, b) { return b - a; });
      box.textContent = "";
      box.hidden = !ids.length || views.submit.classList.contains("editing");
      if (box.hidden) return;
      box.appendChild(el("span", { class: "cap" }, t("edit.mine")));
      ids.forEach(function (id) { box.appendChild(el("a", { class: "btn ghost small", href: "#/submit/edit/" + id }, names[id])); });
    };
    draw([]);
    if (key) api("/api/mine", { headers: { "X-Session": key } }).then(function (d) { draw(d.ports); }, function () {});
  }

  // the same form, filled with a port that is already there: for a moderator, or for the port's author
  function startEdit(id, field) {
    var form = $("submit-form"), msg = $("submit-msg"), headers = editHeaders(id), my = ++pageSeq;
    $("submit-done").hidden = true;
    form.hidden = false;
    setEditUi(true);
    renderMine();
    form.reset();
    editing = null;
    Array.prototype.forEach.call(form.elements, function (n) { n.disabled = false; });
    form.hidden = !headers;
    submitGate(!headers);
    if (!headers) return;
    msg.textContent = t("adm.loading");
    api("/api/ports/" + id + "/edit", { headers: headers }).then(function (d) {
      if (my !== pageSeq) return;
      var p = d.port;
      editing = { id: id, headers: headers };
      ["codename", "brand", "device", "build_name", "soc", "soc_model", "darwin", "repo", "author", "contact", "notes"].forEach(function (k) { form.elements[k].value = p[k] || ""; });
      form.elements.soc_vendor.value = p.soc_vendor;
      form.elements.status.value = p.status;
      FEATURES.forEach(function (f) { form.elements["f_" + f].value = (p.features || {})[f] || "unknown"; });
      Array.prototype.forEach.call(form.elements, function (n) { if (n.name) n.disabled = d.locked.indexOf(n.name) >= 0; });
      msg.textContent = d.locked.length ? t("edit.locked") : "";
      renderPreview();
      if (field && form.elements[field]) { form.elements[field].focus(); form.elements[field].select(); form.elements[field].scrollIntoView({ block: "center" }); }
    }).catch(function (e) {
      if (my !== pageSeq) return;
      if (e.status !== 404) { msg.textContent = t("err.generic"); return; }
      if (!adminToken()) mineSet(id, null);
      form.hidden = true;
      submitGate(true);
    });
  }

  function stopEdit() {
    var form = $("submit-form");
    if (views.submit.classList.contains("editing")) {
      editing = null;
      form.hidden = false;
      form.reset();
      Array.prototype.forEach.call(form.elements, function (n) { n.disabled = false; });
      loadDraft(form);
      setEditUi(false);
      $("submit-msg").textContent = "";
    }
    if (flash) { $("submit-msg").textContent = flash; flash = ""; }
    renderMine();
  }

  function buildFeaturePicks() {
    var box = $("feature-picks");
    FEATURES.forEach(function (f) {
      var row = el("div", { class: "pick" }, el("span", { class: "pick-label", "data-i18n": "feat." + f }));
      ["yes", "partial", "no", "unknown"].forEach(function (s) {
        row.appendChild(el("label", null,
          el("input", { type: "radio", name: "f_" + f, value: s, checked: s === "unknown" }),
          el("span", { "data-i18n": s === "unknown" ? "fs.untested" : "fs." + s })));
      });
      box.appendChild(row);
    });
  }

  function formBody(form) {
    var body = { features: {} };
    new FormData(form).forEach(function (v, k) {
      if (k.indexOf("f_") === 0) body.features[k.slice(2)] = v; else body[k] = String(v).trim();
    });
    return body;
  }

  function renderPreview() {
    var b = formBody($("submit-form")), box = $("preview");
    box.textContent = "";
    box.appendChild(portRow({
      codename: b.codename || "codename", device: b.device || "—", build_name: b.build_name || "", soc: b.soc || "—", soc_model: (b.soc_model || "").toUpperCase(),
      darwin: b.darwin || "—", author: b.author || "—", status: b.status || "wip", official: false
    }, allPorts.length, false));
  }

  function errText(err) {
    var f = err.field && has("l." + err.field) ? t("l." + err.field) : (err.field || "");
    if (err.code === "bad_format") return has("err.bad_format." + err.field) ? t("err.bad_format." + err.field) : t("err.bad_format", { f: f });
    if (err.code === "required" || err.code === "too_long") return t("err." + err.code, { f: f });
    if (err.code === "login") return t("fm.e.login");
    if (err.code === "banned") return t("fm.e.banned");
    if (err.code === "words") return t("fm.e.words");
    if (has("err." + err.code) && !/\{f\}/.test(t("err." + err.code))) return t("err." + err.code);
    return err.code ? t("err.generic") : (err.message || t("err.generic"));
  }

  // publishing needs a Telegram sign-in when the server has it on: the box sits above the form, the draft is kept
  function submitGate(stuck) {
    var box = $("submit-sign");
    forum.ready().then(function () {
      var fixing = views.submit.classList.contains("editing"), need = fixing ? stuck === true : forum.mustSign();
      if (fixing && stuck === undefined) return;
      box.textContent = "";
      box.hidden = !need;
      if (!need) return;
      if (forum.mustSign()) box.appendChild(forum.signBox(fixing ? "edit.sign" : "sub.sign"));
      else box.appendChild(el("p", { class: "sign" }, t("edit.none")));
    });
  }

  function bindSubmit() {
    var form = $("submit-form"), msg = $("submit-msg");

    loadDraft(form);

    form.addEventListener("input", function () {
      renderPreview();
      if (views.submit.classList.contains("editing")) return;       // a port being fixed is not the visitor's draft
      var flat = {};
      new FormData(form).forEach(function (v, k) { if (k !== "website") flat[k] = String(v); });
      store(DRAFT, JSON.stringify(flat));
    });

    function fail(err) {
      if (err.code === "login") { forum.dropSession(); submitGate(); }       // the form stays filled in
      msg.textContent = t(views.submit.classList.contains("editing") ? "edit.fail" : "sub.fail", { e: errText(err) });
      var field = err.field && form.elements[err.field];
      if (field && field.focus) { field.classList.add("bad"); field.focus(); }
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      Array.prototype.forEach.call(form.querySelectorAll(".bad"), function (n) { n.classList.remove("bad"); });
      var missing = Array.prototype.filter.call(form.querySelectorAll("[required]"), function (n) { return !n.value.trim(); })[0];
      if (missing) { fail({ code: "required", field: missing.name }); return; }
      var btn = form.querySelector("button[type=submit]");
      if (views.submit.classList.contains("editing")) {
        if (!editing) return;
        btn.disabled = true;
        msg.textContent = t("sub.sending");
        api("/api/ports/" + editing.id + "/edit", { method: "POST", headers: editing.headers, body: formBody(form) }).then(function (r) {
          var own = mine()[editing.id];
          if (own) mineSet(editing.id, { key: own.key, codename: form.elements.codename.value.trim().toLowerCase() || own.codename });
          loadMeta();
          loadList();
          flash = t(r.state === "approved" ? "edit.saved" : "edit.waiting");
          msg.textContent = flash;
          if (r.state === "approved") flash = "";
          go(r.state === "approved" ? "#/port/" + r.slug : adminToken() ? "#/admin" : "#/submit");
        }).catch(fail).then(function () { btn.disabled = false; });
        return;
      }
      if (forum.mustSign()) {
        msg.textContent = t("sub.sign.first");
        $("submit-sign").scrollIntoView({ block: "center" });
        return;
      }
      btn.disabled = true;
      msg.textContent = t("sub.sending");
      api("/api/ports", { method: "POST", headers: forum.postHeaders(), body: formBody(form) }).then(function (r) {
        if (r.id && r.key) { mineSet(r.id, { key: r.key, codename: r.codename }); lastSent = r.id; }
        $("submit-fix").hidden = !(r.id && r.key);
        var live = r.state === "approved" && r.slug;                 // it passed the automatic check and is already listed
        var say = function (id, key) { $(id).setAttribute("data-i18n", key); $(id).textContent = t(key); };
        say("done-title", live ? "done.auto.t" : "done.t");
        say("done-text", live ? "done.auto.p" : "done.p");
        $("submit-open").hidden = !live;
        if (live) { $("submit-open").href = "#/port/" + r.slug; loadMeta(); loadList(); }
        form.reset();
        store(DRAFT, null);
        renderPreview();
        msg.textContent = "";
        form.hidden = true;
        $("submit-done").hidden = false;
        window.scrollTo(0, 0);
      }).catch(fail).then(function () { btn.disabled = false; });
    });

    $("submit-again").addEventListener("click", function () {
      $("submit-done").hidden = true;
      form.hidden = false;
      renderMine();
    });
    $("submit-fix").addEventListener("click", function () { if (lastSent) go("#/submit/edit/" + lastSent); });
  }

  // ------------------------------------------------------------ admin

  function adminToken() { try { return sessionStorage.getItem("hakios-admin") || ""; } catch (e) { return ""; } }

  function loadQueue() {
    var msg = $("admin-msg"), list = $("admin-list"), token = adminToken();
    list.textContent = "";
    forum.loadAdmin($("admin-forum"), token);
    if (!token) { msg.textContent = ""; return; }
    msg.textContent = t("adm.loading");
    api("/api/admin/pending", { headers: { "X-Admin-Token": token } }).then(function (data) {
      msg.textContent = data.ports.length ? t("adm.n", { n: data.ports.length }) : t("adm.empty");
      data.ports.forEach(function (p) {
        var card = el("div", { class: "admin-card" },
          el("h3", null, p.codename),
          el("p", null, p.device + " · " + socLine(p) + " · " + vendorLabel(p.soc_vendor) + "\nDarwin " + p.darwin + " · " +
            statusLabel(p.status) + " · " + p.author + (p.contact ? " " + p.contact : "") + " · " + day(p.created_at)),
          el("p", null, FEATURES.map(function (f) { return f + "=" + p.features[f]; }).join("  ")),
          el("p", null, el("a", { href: safeUrl(p.repo), target: "_blank", rel: "noopener noreferrer" }, p.repo)),
          p.notes ? el("p", null, p.notes) : null,
          p.review_note && has("auto." + p.review_note) ? el("p", { class: "why" }, t("auto.why") + " " + t("auto." + p.review_note)) : null);
        var row = el("div", { class: "row" });
        [["approve", "adm.ok", "btn small"], ["reject", "adm.no", "btn ghost small"]].concat(p.can_ban ? [["ban", "adm.ban", "btn ghost small"]] : []).forEach(function (a) {
          var b = el("button", { type: "button", class: a[2] }, t(a[1]));
          b.addEventListener("click", function () {
            b.disabled = true;
            api("/api/admin/ports/" + p.id + "/" + a[0], { method: "POST", headers: { "X-Admin-Token": token }, body: {} })
              .then(function () { card.remove(); loadMeta(); loadList(); })
              .catch(function (e) { b.disabled = false; msg.textContent = e.message; });
          });
          row.appendChild(b);
        });
        row.appendChild(el("a", { class: "btn ghost small", href: "#/submit/edit/" + p.id }, t("adm.edit")));
        card.appendChild(row);
        list.appendChild(card);
      });
    }).catch(function (e) {
      msg.textContent = e.status === 401 ? t("adm.bad") : e.message;
    });
  }

  function loadManage() {
    var box = $("admin-extra"), token = adminToken();
    box.textContent = "";
    if (!token) return;
    api("/api/admin/all", { headers: { "X-Admin-Token": token } }).then(function (d) {
      var act = function (label, path, row, after) {
        var b = el("button", { type: "button", class: "btn ghost small" }, label);
        b.addEventListener("click", function () {
          b.disabled = true;
          api(path, { method: "POST", headers: { "X-Admin-Token": token }, body: {} })
            .then(function () { row.remove(); after(); })
            .catch(function (e) { b.disabled = false; $("admin-msg").textContent = e.message; });
        });
        return b;
      };
      box.appendChild(el("h3", { class: "sub" }, t("adm.listed")));
      d.ports.forEach(function (p) {
        var row = el("div", { class: "admin-row" }, el("span", null, el("b", null, p.codename), " " + p.device + " · " + p.author + " · ",
          el("a", { href: "#/submit/edit/" + p.id }, t("adm.edit"))));
        var acts = el("span", { class: "row-acts" }, act(t("adm.remove"), "/api/admin/ports/" + p.id + "/remove", row, function () { loadMeta(); loadList(); }));
        if (p.can_ban) acts.appendChild(act(t("adm.ban"), "/api/admin/ports/" + p.id + "/ban", row, function () { loadMeta(); loadList(); loadQueue(); loadManage(); }));
        row.appendChild(acts);
        box.appendChild(row);
      });
      if (d.wanted.length) box.appendChild(el("h3", { class: "sub" }, t("adm.wanted")));
      d.wanted.forEach(function (w) {
        var row = el("div", { class: "admin-row" }, el("span", null, el("b", null, w.name), " ▲ " + w.votes));
        row.appendChild(act(t("adm.delete"), "/api/admin/wanted/" + w.id + "/delete", row, loadWanted));
        box.appendChild(row);
      });
    }).catch(function () {});
  }

  function when(ts) {
    if (!ts) return t("team.never");
    var d = new Date(ts * 1000);
    return day(ts) + " " + two(d.getHours()) + ":" + two(d.getMinutes());
  }
  function actLabel(a) { return has("act." + a) ? t("act." + a) : a; }

  // for the owner: who is on the team, when each was last here, how much each has handled
  function loadTeam() {
    var box = $("admin-team"), token = adminToken();
    box.textContent = "";
    if (!token) return;
    api("/api/admin/team", { headers: { "X-Admin-Token": token } }).then(function (d) {
      var grid = el("div", { class: "team" });
      d.team.forEach(function (m) {
        var by = Object.keys(m.by).sort(function (a, b) { return m.by[b] - m.by[a]; })
          .map(function (a) { return actLabel(a) + ": " + m.by[a]; }).join(" · ");
        grid.appendChild(el("div", { class: "team-card" },
          el("h4", null, m.name, el("span", { class: "tag" + (m.role === "admin" ? " official" : m.role === "mod" ? " home" : " wip") }, t("team.role." + m.role))),
          el("p", null, t("team.seen") + " ", el("b", null, when(m.seen))),
          el("p", null, t("team.done", { total: m.total, week: m.week, day: m.day })),
          by ? el("p", { class: "by" }, by) : null));
      });
      box.appendChild(el("h3", { class: "sub" }, t("team.title")));
      box.appendChild(grid);
      if (d.log.length) box.appendChild(el("h3", { class: "sub" }, t("team.log")));
      d.log.forEach(function (l) {
        box.appendChild(el("div", { class: "admin-row log" }, el("span", null, when(l.at) + " · ", el("b", null, l.who), " · " + actLabel(l.action) + (l.target ? " — " + l.target : ""))));
      });
    }).catch(function () {});                       // a moderator's token does not open the team
  }

  function bindAdmin() {
    $("admin-form").addEventListener("submit", function (e) {
      e.preventDefault();
      try { sessionStorage.setItem("hakios-admin", $("admin-token").value.trim()); } catch (err) {}
      loadQueue();
      loadManage();
      loadTeam();
    });
  }

  // ------------------------------------------------------------ routing

  var HOME_SECTIONS = { ports: "sec-ports", how: "sec-how", team: "sec-team", rules: "sec-rules", faq: "sec-faq",
    privacy: "sec-privacy", token: "sec-token" };

  function show(name) { Object.keys(views).forEach(function (k) { views[k].hidden = k !== name; }); }

  // stay = re-render in place (after a language switch), without moving the page
  function route(stay) {
    var parts = location.hash.replace(/^#\/?/, "").split("/");
    stay = stay === true;
    if (!stay) held = null;
    document.title = t("title");
    forum.leave();
    Array.prototype.forEach.call(document.querySelectorAll(".nav a"), function (a) {     // mark the section the visitor is in
      var on = a.getAttribute("href") === "#/" + ({ fork: "forks", port: "ports" }[parts[0]] || parts[0]);
      a.classList.toggle("on", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    if (parts[0] === "forum") { show("forum"); forum.route(parts, stay); if (!stay) window.scrollTo(0, 0); return; }
    if (parts[0] === "feedback") { show("feedback"); forum.feedback(stay); if (!stay) window.scrollTo(0, 0); return; }
    if (parts[0] === "signin") { show("forum"); if (!stay) forum.signin(parts[1]); return; }      // back from Telegram
    if (parts[0] === "port" && parts[1]) {
      var file = parts[2] === "code" ? parts.slice(3).map(function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } }).join("/") : "";
      var same = !stay && !views.port.hidden && code && code.key === "port/" + parts[1];
      show("port");
      if (same) { if (file && file !== code.current) openFile(file); return; }     // a file picked on the open page
      showPort(parts[1], stay, file);
      if (!stay) window.scrollTo(0, 0);
      return;
    }
    if (parts[0] === "forks") { show("forks"); if (!stay) window.scrollTo(0, 0); return; }
    if (parts[0] === "docs") {
      var docFile = parts[1] === "code" ? parts.slice(2).map(function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } }).join("/") : "";
      var sameDocs = !stay && !views.docs.hidden && code && code.key === "docs";
      show("docs");
      if (sameDocs) { if (docFile && docFile !== code.current) openFile(docFile); return; }
      $("docs-box").textContent = "";
      $("docs-box").appendChild(buildCode({ key: "docs", api: "/api/docs", hash: "#/docs", bare: true }, null, docFile, false));
      if (!stay) window.scrollTo(0, 0);
      return;
    }
    if (parts[0] === "fork" && parts[1] && parts[2]) {
      var dec = function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } };
      var owner = dec(parts[1]), repo = dec(parts[2]);
      var forkFile = parts[3] === "code" ? parts.slice(4).map(dec).join("/") : "";
      var sameFork = !stay && !views.fork.hidden && code && code.key === "fork/" + (owner + "/" + repo).toLowerCase();
      show("fork");
      if (sameFork) { if (forkFile && forkFile !== code.current) openFile(forkFile); return; }
      showFork(owner, repo, stay, forkFile);
      if (!stay) window.scrollTo(0, 0);
      return;
    }
    if (parts[0] === "submit") {
      show("submit");
      if (parts[1] === "edit" && /^\d{1,12}$/.test(parts[2] || "")) { if (!stay) startEdit(parts[2], parts[3]); }
      else stopEdit();
      if (parts[1] !== "edit") submitGate();
      renderPreview();
      if (!stay) window.scrollTo(0, 0);
      return;
    }
    if (parts[0] === "admin") { show("admin"); $("admin-token").value = adminToken(); loadQueue(); loadManage(); loadTeam(); if (!stay) window.scrollTo(0, 0); return; }
    show("home");
    if (stay) return;
    var target = HOME_SECTIONS[parts[0]];
    if (target) holdSection($(target)); else window.scrollTo(0, 0);
  }

  // A link to a section can be opened before the lists above it have loaded. For a few seconds the section is kept
  // under the top bar while the page grows, unless the visitor starts to scroll or click.
  var held = null, heldUntil = 0;
  function toSection(node) { window.scrollTo(0, node.getBoundingClientRect().top + window.scrollY - 56); }   // clear the sticky bar
  function holdSection(node) { held = node; heldUntil = Date.now() + 4000; toSection(node); }
  ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (ev) {
    window.addEventListener(ev, function () { held = null; }, { passive: true });
  });
  if ("ResizeObserver" in window) {
    new ResizeObserver(function () { if (held && Date.now() < heldUntil) toSection(held); }).observe($("view-home"));
  }

  // the terminal's cursor blinks only while it is on screen
  function pauseOffscreen() {
    if (!("IntersectionObserver" in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { e.target.classList.toggle("offscreen", !e.isIntersecting); });
    }, { rootMargin: "120px" });
    Array.prototype.forEach.call(document.querySelectorAll(".term"), function (n) { io.observe(n); });
  }

  var forum = window.HAKI_FORUM({
    t: t, el: el, api: api, store: store, day: day, go: go, adminToken: adminToken,
    current: function () { return location.hash.replace(/^#\/?/, ""); },
    lang: function () { return lang; },
    portSlug: function (codename) {
      for (var i = 0; i < allPorts.length; i++) if (allPorts[i].codename === codename) return allPorts[i].slug;
      return null;
    }
  });

  buildLangs();
  buildFeaturePicks();
  pauseOffscreen();
  bindTheme();
  bindMenu();
  bindPalette();
  bindFind();
  bindSide();
  bindToken();
  bindSubmit();
  bindAdmin();
  bindForks();
  setLang(lang, true);
  loadMeta();
  loadList();
  loadForks(false);
  loadWanted();
  forum.loadTeaser();
  forum.loadMe();
  forum.loadIdeasTeaser();
  window.addEventListener("hashchange", function () { closeSide(false); route(); });
  route();
})();
