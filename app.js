/* GK Practice — static MCQ trainer. No backend, no login.
   Data files call QB.add(...) — see HOW-TO-ADD-QUESTIONS.md */

(function () {
  "use strict";

  // ---------- Question bank ----------
  var BANK = [];
  var seen = {};

  function hash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  // Line format:  Question | Correct answer | Wrong 1 | Wrong 2 | Wrong 3 || Explanation (optional)
  // Directives:   @topic Name    @page 12    # comment
  window.QB = {
    add: function (text, defaults) {
      defaults = defaults || {};
      var topic = defaults.topic || "General";
      var page = defaults.page || "";
      var lines = String(text).split(/\r?\n/);
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (!line || line.charAt(0) === "#") continue;
        if (line.indexOf("@topic") === 0) { topic = line.slice(6).trim(); continue; }
        if (line.indexOf("@page") === 0) { page = line.slice(5).trim(); continue; }
        var expl = "";
        var cut = line.indexOf("||");
        if (cut > -1) { expl = line.slice(cut + 2).trim(); line = line.slice(0, cut); }
        var parts = line.split("|").map(function (p) { return p.trim(); }).filter(Boolean);
        if (parts.length < 3) { console.warn("Skipped (needs question + at least 2 options):", lines[i]); continue; }
        var id = hash(parts[0] + "|" + parts[1]);
        if (seen[id]) continue;
        seen[id] = true;
        BANK.push({ id: id, q: parts[0], a: parts[1], w: parts.slice(2), e: expl, t: topic, p: page });
      }
    }
  };

  // ---------- Storage (best effort) ----------
  var KEY = "gk-practice-v1";
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }
  var state = load();
  state.correct = state.correct || 0;
  state.wrong = state.wrong || 0;
  state.skipped = state.skipped || 0;
  state.mistakes = state.mistakes || {};   // id -> true
  state.topic = state.topic || "__all";
  state.mode = state.mode || "all";

  // ---------- Helpers ----------
  function $(id) { return document.getElementById(id); }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function fmt(n) { return (Math.round(n * 10) / 10).toString(); }
  var LABELS = ["ক", "খ", "গ", "ঘ", "ঙ", "চ"];
  function pageText(p) { return /^[0-9০-৯]+$/.test(p) ? "পৃষ্ঠা " + p : p; }

  // ---------- Deck ----------
  var deck = [], pos = 0, current = null, answered = false, timer = null;

  function pool() {
    return BANK.filter(function (q) {
      if (state.topic !== "__all" && q.t !== state.topic) return false;
      if (state.mode === "mistakes" && !state.mistakes[q.id]) return false;
      return true;
    });
  }
  function rebuild() {
    deck = shuffle(pool().slice());
    pos = 0;
  }

  // ---------- Render ----------
  function renderStats() {
    var score = state.correct - 0.5 * state.wrong;
    $("score").textContent = fmt(score);
    $("nCorrect").textContent = state.correct;
    $("nWrong").textContent = state.wrong;
    $("nSkipped").textContent = state.skipped;
    var att = state.correct + state.wrong;
    $("accuracy").textContent = att ? Math.round((state.correct / att) * 100) + "%" : "–";
    $("nMistakes").textContent = Object.keys(state.mistakes).length;
  }

  function renderTopics() {
    var sel = $("topic");
    var counts = {};
    var order = [];
    BANK.forEach(function (q) {
      if (!counts[q.t]) { counts[q.t] = 0; order.push(q.t); }
      counts[q.t]++;
    });
    sel.innerHTML = "";
    var all = document.createElement("option");
    all.value = "__all"; all.textContent = "All topics (" + BANK.length + ")";
    sel.appendChild(all);
    order.forEach(function (t) {
      var o = document.createElement("option");
      o.value = t; o.textContent = t + " (" + counts[t] + ")";
      sel.appendChild(o);
    });
    if (state.topic !== "__all" && !counts[state.topic]) state.topic = "__all";
    sel.value = state.topic;
    $("mode").value = state.mode;
  }

  function next() {
    clearTimeout(timer);
    answered = false;
    $("feedback").hidden = true;
    $("feedback").className = "feedback";
    $("nextBtn").hidden = true;
    $("skipBtn").hidden = false;

    if (!deck.length) {
      current = null;
      $("qMeta").textContent = "";
      $("question").textContent = state.mode === "mistakes"
        ? "No saved mistakes here yet. Switch to “All questions” to practise."
        : "No questions in this topic yet.";
      $("options").innerHTML = "";
      $("skipBtn").hidden = true;
      $("progress").textContent = "";
      return;
    }
    if (pos >= deck.length) {
      rebuild();
      toast("Round complete — reshuffled");
    }
    current = deck[pos++];
    $("progress").textContent = "Question " + pos + " of " + deck.length;
    $("qMeta").textContent = current.t + (current.p ? " · " + pageText(current.p) : "");
    $("question").textContent = current.q;

    var opts = shuffle([current.a].concat(current.w));
    var box = $("options");
    box.innerHTML = "";
    opts.forEach(function (text, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "opt";
      b.dataset.correct = text === current.a ? "1" : "0";
      var k = document.createElement("span");
      k.className = "key";
      k.textContent = LABELS[i] || (i + 1);
      var s = document.createElement("span");
      s.textContent = text;
      b.appendChild(k); b.appendChild(s);
      b.addEventListener("click", function () { choose(b); });
      box.appendChild(b);
    });
  }

  function choose(btn) {
    if (answered || !current) return;
    answered = true;
    var buttons = $("options").querySelectorAll(".opt");
    buttons.forEach(function (b) { b.disabled = true; });
    var ok = btn.dataset.correct === "1";
    $("skipBtn").hidden = true;

    if (ok) {
      btn.classList.add("right");
      state.correct++;
      if (state.mistakes[current.id]) delete state.mistakes[current.id];
      save(); renderStats();
      toast("+1");
      timer = setTimeout(next, 700);
    } else {
      btn.classList.add("wrong");
      buttons.forEach(function (b) { if (b.dataset.correct === "1") b.classList.add("right"); });
      state.wrong++;
      state.mistakes[current.id] = true;
      save(); renderStats();
      toast("−0.5");
      var fb = $("feedback");
      fb.className = "feedback bad";
      fb.innerHTML = "";
      var h = document.createElement("div");
      h.className = "fb-answer";
      h.textContent = "সঠিক উত্তর: " + current.a;
      fb.appendChild(h);
      if (current.e) {
        var p = document.createElement("div");
        p.className = "fb-expl";
        p.textContent = current.e;
        fb.appendChild(p);
      }
      if (current.p) {
        var src = document.createElement("div");
        src.className = "fb-src";
        src.textContent = "সূত্র: Alal's GK Final Hour, " + pageText(current.p);
        fb.appendChild(src);
      }
      fb.hidden = false;
      $("nextBtn").hidden = false;
      $("nextBtn").focus();
    }
  }

  function skip() {
    if (answered || !current) return;
    state.skipped++;
    save(); renderStats();
    next();
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 900);
  }

  // ---------- Wire up ----------
  document.addEventListener("DOMContentLoaded", function () {
    renderTopics();
    renderStats();
    rebuild();
    next();

    $("topic").addEventListener("change", function () {
      state.topic = this.value; save(); rebuild(); next();
    });
    $("mode").addEventListener("change", function () {
      state.mode = this.value; save(); rebuild(); next();
    });
    $("skipBtn").addEventListener("click", skip);
    $("nextBtn").addEventListener("click", next);
    var resetArmed = false, resetTimer = null;
    $("resetBtn").addEventListener("click", function () {
      var btn = this;
      if (!resetArmed) {              // two-click confirm (no browser dialogs)
        resetArmed = true;
        btn.textContent = "Click again to reset score & mistakes";
        resetTimer = setTimeout(function () { resetArmed = false; btn.textContent = "Reset score"; }, 3000);
        return;
      }
      clearTimeout(resetTimer);
      resetArmed = false;
      btn.textContent = "Reset score";
      state.correct = state.wrong = state.skipped = 0;
      state.mistakes = {};
      save(); renderStats(); rebuild(); next();
      toast("Score reset");
    });

    document.addEventListener("keydown", function (ev) {
      if (ev.target && ev.target.tagName === "SELECT") return;
      var k = ev.key;
      if (/^[1-6]$/.test(k)) {
        var b = $("options").querySelectorAll(".opt")[Number(k) - 1];
        if (b) choose(b);
      } else if (k === "s" || k === "S") {
        skip();
      } else if ((k === "Enter" || k === "n" || k === "N") && answered && !$("nextBtn").hidden) {
        ev.preventDefault();
        next();
      }
    });
  });
})();
