"use strict";
(function () {
  var KEY = "judge-helper-v1";
  var TEAMS = { good: "好人陣營", wolf: "狼人陣營", third: "第三方" };

  function defaultRoles() {
    return [
      { id: "wolf", name: "狼人", team: "wolf", count: 0, night: 2, ability: "每晚與同伴討論，選擇一名玩家殺害。白天隱藏身分。", prompt: "狼人請睜眼，互相確認同伴，並用手勢指出今晚要殺的人。" },
      { id: "seer", name: "預言家", team: "good", count: 0, night: 3, ability: "每晚可查驗一名玩家，法官會告訴你他是好人或狼人。", prompt: "預言家請睜眼，指一位要查驗的玩家；法官比讚（好人）或倒讚（狼人）。" },
      { id: "witch", name: "女巫", team: "good", count: 0, night: 4, ability: "擁有一瓶解藥和一瓶毒藥，各用一次。解藥可救今晚被殺的人，毒藥可毒死任一人。", prompt: "女巫請睜眼。告知今晚被殺的人，詢問是否用解藥；再問是否用毒藥。" },
      { id: "guard", name: "守衛", team: "good", count: 0, night: 1, ability: "每晚守護一名玩家使其不被狼人殺害，不可連續兩晚守同一人。", prompt: "守衛請睜眼，指出今晚要守護的人。" },
      { id: "hunter", name: "獵人", team: "good", count: 0, night: 0, ability: "被投票出局或被狼人殺死時，可開槍帶走一人（被毒死不能開槍）。", prompt: "" },
      { id: "villager", name: "平民", team: "good", count: 0, night: 0, ability: "沒有特殊能力，靠發言與投票找出狼人。", prompt: "" }
    ];
  }
  function suggest(n, roles) {
    var wolves = Math.max(1, Math.round(n / 3));
    var c = { wolf: wolves, seer: 1, witch: n >= 7 ? 1 : 0, hunter: n >= 8 ? 1 : 0, guard: n >= 10 ? 1 : 0 };
    var used = 0, k;
    for (k in c) used += c[k];
    var rest = n - used;
    roles.forEach(function (r) {
      if (c.hasOwnProperty(r.id)) r.count = c[r.id];
      else r.count = 0;
    });
    var v = roles.filter(function (r) { return r.id === "villager"; })[0];
    if (v) v.count = Math.max(0, rest);
  }

  var S;
  function load() {
    try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
    if (!S || !Array.isArray(S.roles)) {
      S = { n: 8, roles: defaultRoles(), assign: [], dealIdx: 0, log: [], timerSec: 30, useTimer: true, sound: false };
      suggest(S.n, S.roles);
    }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  function h(tag, attrs) {
    var el = document.createElement(tag);
    attrs = attrs || {};
    for (var k in attrs) {
      if (k === "text") el.textContent = attrs[k];
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] === true) el.setAttribute(k, "");
      else if (attrs[k] !== false && attrs[k] != null) el.setAttribute(k, attrs[k]);
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null) continue;
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return el;
  }
  function roleById(id) { return S.roles.filter(function (r) { return r.id === id; })[0]; }
  function total() { return S.roles.reduce(function (a, r) { return a + (r.count || 0); }, 0); }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j;
      if (window.crypto && crypto.getRandomValues) { j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); }
      else j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function deadSet() {
    var d = {};
    S.log.forEach(function (e) { e.p.forEach(function (p) { d[p] = true; }); });
    return d;
  }

  // ---------- sound / timer ----------
  var audioCtx = null;
  function beep() {
    if (!S.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 660; g.gain.value = 0.15;
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + 0.4);
    } catch (e) {}
  }
  var timerId = null;
  function stopTimer() { if (timerId) clearInterval(timerId); timerId = null; }

  // ---------- views ----------
  var tab = "setup";
  var TABS = [["setup", "角色設定"], ["deal", "傳手機發牌"], ["night", "夜晚流程"], ["log", "紀錄與勝負"], ["rules", "規則簡介"], ["data", "設定與資料"]];
  var main = document.getElementById("main");
  var tabsEl = document.getElementById("tabs");

  function go(t) {
    stopTimer();
    tab = t; nightIdx = 0; revealed = false;
    renderTabs(); render();
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  function renderTabs() {
    tabsEl.textContent = "";
    TABS.forEach(function (t, i) {
      var b = h("button", { type: "button", role: "tab", id: "tab-" + t[0], "aria-selected": String(tab === t[0]), text: t[1], onclick: function () { go(t[0]); },
        onkeydown: function (e) {
          var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (d) { go(TABS[(i + d + TABS.length) % TABS.length][0]); document.getElementById("tab-" + tab).focus(); }
        } });
      tabsEl.appendChild(b);
    });
  }
  function render() {
    main.textContent = "";
    ({ setup: vSetup, deal: vDeal, night: vNight, log: vLog, rules: vRules, data: vData })[tab]();
  }

  // --- setup ---
  function vSetup() {
    main.appendChild(h("h2", { text: "1. 人數與角色配置" }));
    main.appendChild(h("p", { class: "mute", text: "輸入人數後按「自動建議配置」，再用 ＋／－ 調整。角色名稱、能力與夜晚提示都能改成自創主題。" }));
    var nIn = h("input", { type: "number", id: "n", min: "4", max: "24", value: S.n, "aria-describedby": "sum", onchange: function () {
      S.n = Math.min(24, Math.max(4, parseInt(nIn.value, 10) || 8)); save(); render(); } });
    var card = h("div", { class: "card" },
      h("label", { for: "n", text: "玩家人數（4～24，建議 8～12）" }), nIn,
      h("div", null, h("button", { class: "btn pri", type: "button", text: "自動建議配置", onclick: function () { suggest(S.n, S.roles); save(); render(); } }),
        h("button", { class: "btn", type: "button", text: "新增角色", onclick: function () {
          S.roles.push({ id: "r" + Date.now(), name: "新角色", team: "good", count: 0, night: 0, ability: "", prompt: "" }); save(); render(); } })));
    main.appendChild(card);
    var t = total(), ok = t === S.n;
    main.appendChild(h("p", { id: "sum", class: ok ? "ok" : "warn", role: "status", text: "目前共 " + t + " 張身分牌／" + S.n + " 位玩家 " + (ok ? "✔ 配置正確" : "✘ 數量不符，請調整") }));

    S.roles.forEach(function (r, idx) {
      var out = h("output", { "aria-live": "polite", text: String(r.count) });
      function step(d) { r.count = Math.max(0, Math.min(24, r.count + d)); save(); render(); document.getElementById("plus-" + idx).focus(); }
      var c = h("div", { class: "card" },
        h("div", { class: "row" },
          h("input", { type: "text", "aria-label": "角色名稱", value: r.name, maxlength: "12", onchange: function (e) { r.name = e.target.value.trim() || "未命名"; save(); } }),
          h("div", { class: "stepper" },
            h("button", { type: "button", "aria-label": "減少 " + r.name, text: "－", onclick: function () { step(-1); } }),
            out,
            h("button", { type: "button", id: "plus-" + idx, "aria-label": "增加 " + r.name, text: "＋", onclick: function () { step(1); } }))),
        h("label", { text: "陣營（用於勝負判定提示）" }),
        (function () {
          var s = h("select", { "aria-label": r.name + " 陣營", onchange: function (e) { r.team = e.target.value; save(); } });
          for (var k in TEAMS) { var o = h("option", { value: k, text: TEAMS[k] }); if (r.team === k) o.selected = true; s.appendChild(o); }
          return s;
        })(),
        h("label", { text: "夜晚行動順序（0＝夜晚不睜眼，數字小的先）" }),
        h("input", { type: "number", min: "0", max: "20", value: r.night, "aria-label": r.name + " 夜晚順序", onchange: function (e) { r.night = Math.max(0, parseInt(e.target.value, 10) || 0); save(); } }),
        h("label", { text: "夜晚提示（法官唸的話）" }),
        h("input", { type: "text", style: "width:100%", value: r.prompt, "aria-label": r.name + " 夜晚提示", onchange: function (e) { r.prompt = e.target.value; save(); } }),
        h("label", { text: "能力說明" }),
        h("textarea", { rows: "2", "aria-label": r.name + " 能力說明", onchange: function (e) { r.ability = e.target.value; save(); } , text: r.ability }),
        S.roles.length > 1 ? h("button", { class: "btn dan", type: "button", text: "刪除此角色", onclick: function () {
          if (confirm("刪除「" + r.name + "」？")) { S.roles.splice(idx, 1); save(); render(); } } }) : null);
      main.appendChild(c);
    });
    main.appendChild(h("button", { class: "btn pri big", type: "button", disabled: !ok, text: ok ? "配置完成 → 去發牌" : "數量不符，無法發牌", onclick: function () { startDeal(); } }));
  }

  function startDeal() {
    var pool = [];
    S.roles.forEach(function (r) { for (var i = 0; i < r.count; i++) pool.push(r.id); });
    S.assign = shuffle(pool); S.dealIdx = 0; S.log = []; save();
    go("deal");
  }

  // --- deal ---
  var revealed = false;
  function vDeal() {
    main.appendChild(h("h2", { text: "2. 傳手機發牌" }));
    if (!S.assign.length) {
      main.appendChild(h("p", { text: "尚未發牌。請先完成角色設定。" }));
      main.appendChild(h("button", { class: "btn pri", type: "button", text: "前往角色設定", onclick: function () { go("setup"); } }));
      return;
    }
    var n = S.assign.length;
    if (S.dealIdx >= n) {
      main.appendChild(h("div", { class: "stage" },
        h("div", { class: "huge", text: "✅ 發牌完成" }),
        h("p", { class: "mid", text: "所有 " + n + " 位玩家都看過身分了。" }),
        h("button", { class: "btn pri big", type: "button", text: "開始夜晚流程", onclick: function () { go("night"); } }),
        h("button", { class: "btn", type: "button", text: "重新洗牌發牌", onclick: function () { if (confirm("重新發牌會清除目前紀錄，確定？")) startDeal(); } })));
      return;
    }
    var no = S.dealIdx + 1;
    main.appendChild(h("progress", { max: n, value: S.dealIdx, "aria-label": "發牌進度" }));
    if (!revealed) {
      main.appendChild(h("div", { class: "stage" },
        h("div", { class: "mute", text: "請把手機交給" }),
        h("div", { class: "huge", text: no + " 號玩家" }),
        h("button", { class: "btn pri big", type: "button", id: "act", text: "點一下查看我的身分", onclick: function () { revealed = true; render(); document.getElementById("act").focus(); } }),
        h("p", { class: "mute", text: "確認旁邊沒有人偷看再按。" })));
      document.getElementById("act").focus();
    } else {
      var r = roleById(S.assign[S.dealIdx]) || { name: "?", ability: "", team: "good" };
      main.appendChild(h("div", { class: "stage" },
        h("div", { class: "mute", text: no + " 號玩家，你的身分是" }),
        h("div", { class: "huge open", text: r.name }),
        h("div", null, h("span", { class: "tag", text: TEAMS[r.team] || "" })),
        h("p", { class: "mid", text: r.ability }),
        h("button", { class: "btn pri big", type: "button", id: "act", text: "隱藏並交給下一位", onclick: function () { revealed = false; S.dealIdx++; save(); render(); document.getElementById("act") && document.getElementById("act").focus(); } })));
      document.getElementById("act").focus();
    }
  }

  // --- night ---
  var nightIdx = 0;
  function buildSteps() {
    var rs = S.roles.filter(function (r) { return r.count > 0 && r.night > 0; }).sort(function (a, b) { return a.night - b.night; });
    var st = [{ k: "start" }];
    rs.forEach(function (r) { st.push({ k: "open", r: r }); st.push({ k: "close", r: r }); });
    st.push({ k: "end" });
    return st;
  }
  function holders(r) {
    var d = deadSet(), a = [];
    S.assign.forEach(function (id, i) { if (id === r.id) a.push((i + 1) + "號" + (d[i + 1] ? "（已出局）" : "")); });
    return a.join("、");
  }
  function vNight() {
    main.appendChild(h("h2", { text: "3. 夜晚流程引導" }));
    var steps = buildSteps();
    if (nightIdx >= steps.length) nightIdx = steps.length - 1;
    var s = steps[nightIdx];
    var stage = h("div", { class: "stage" });
    if (s.k === "start") {
      stage.appendChild(h("div", { class: "huge", text: "🌙 天黑請閉眼" }));
      stage.appendChild(h("p", { class: "mid", text: "所有人閉眼、低頭。共 " + (steps.length - 2) / 2 + " 個角色會依序行動。" }));
    } else if (s.k === "end") {
      stage.appendChild(h("div", { class: "huge", text: "☀️ 天亮請睜眼" }));
      stage.appendChild(h("p", { class: "mid", text: "宣布昨晚的死亡名單，並到「紀錄與勝負」登記。" }));
    } else {
      var isOpen = s.k === "open";
      stage.appendChild(h("div", { class: "huge " + (isOpen ? "open" : "closeS"), text: s.r.name + (isOpen ? " 請睜眼 👀" : " 請閉眼 😴") }));
      if (isOpen) {
        if (s.r.prompt) stage.appendChild(h("p", { class: "mid", text: s.r.prompt }));
        if (S.assign.length) stage.appendChild(h("p", { class: "mute", text: "法官備註（勿讓他人看到）：" + (holders(s) || "—") }));
        stage.appendChild(h("p", { class: "mute", text: "即使該角色玩家已出局，也要照常喊，避免洩漏資訊。" }));
        if (S.useTimer) stage.appendChild(timerBox());
      }
    }
    main.appendChild(stage);
    main.appendChild(h("div", { class: "row" },
      h("button", { class: "btn", type: "button", disabled: nightIdx === 0, text: "← 上一步", onclick: function () { stopTimer(); nightIdx--; render(); } }),
      nightIdx < steps.length - 1
        ? h("button", { class: "btn pri", type: "button", id: "nx", style: "flex:1", text: "下一步 →", onclick: function () { stopTimer(); nightIdx++; render(); document.getElementById("nx") && document.getElementById("nx").focus(); } })
        : h("button", { class: "btn pri", type: "button", style: "flex:1", text: "去登記死亡名單", onclick: function () { go("log"); } })));
    main.appendChild(h("p", { class: "mute", text: "第 " + (nightIdx + 1) + " / " + steps.length + " 步" }));
  }
  function timerBox() {
    var left = S.timerSec, running = false;
    var disp = h("div", { class: "timer", role: "timer", text: fmt(left) });
    var btn = h("button", { class: "btn", type: "button", text: "▶ 開始計時", onclick: function () {
      if (running) { stopTimer(); running = false; btn.textContent = "▶ 繼續"; return; }
      if (left <= 0) left = S.timerSec;
      running = true; btn.textContent = "⏸ 暫停";
      stopTimer();
      timerId = setInterval(function () {
        left--; disp.textContent = fmt(Math.max(left, 0));
        if (left <= 0) { stopTimer(); running = false; btn.textContent = "▶ 重新計時"; disp.textContent = "時間到"; beep(); }
      }, 1000);
    } });
    return h("div", null, disp, btn, h("button", { class: "btn", type: "button", text: "重設", onclick: function () { stopTimer(); running = false; left = S.timerSec; disp.textContent = fmt(left); btn.textContent = "▶ 開始計時"; } }));
  }
  function fmt(s) { return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }

  // --- log ---
  function vLog() {
    main.appendChild(h("h2", { text: "4. 紀錄與勝負判定" }));
    if (!S.assign.length) {
      main.appendChild(h("p", { text: "請先完成發牌，才能記錄死亡與判定勝負。" }));
      main.appendChild(h("button", { class: "btn pri", type: "button", text: "前往角色設定", onclick: function () { go("setup"); } }));
      return;
    }
    var dead = deadSet();
    var alive = [], i;
    for (i = 1; i <= S.assign.length; i++) if (!dead[i]) alive.push(i);

    // win check
    var cnt = { good: 0, wolf: 0, third: 0 };
    alive.forEach(function (p) { var r = roleById(S.assign[p - 1]); if (r) cnt[r.team]++; });
    var msg, cls = "mute";
    if (cnt.wolf === 0) { msg = "🎉 提示：狼人陣營已全部出局，好人陣營獲勝！"; cls = "ok"; }
    else if (cnt.wolf >= cnt.good + cnt.third) { msg = "🐺 提示：狼人數量已達或超過其餘存活者，狼人陣營獲勝！"; cls = "warn"; }
    else msg = "遊戲持續中：存活 " + alive.length + " 人（好人 " + cnt.good + "／狼人 " + cnt.wolf + (cnt.third ? "／第三方 " + cnt.third : "") + "）。";
    main.appendChild(h("div", { class: "card", role: "status" }, h("p", { class: "mid " + cls, text: msg }),
      h("p", { class: "mute", text: "此為依規則的簡易提示（屠邊規則之一），實際勝負請依你們的規則裁定。" })));

    function picker(name, legend) {
      var fs = h("fieldset", { class: "card" }, h("legend", { text: legend }));
      var box = h("div", { class: "chips" });
      alive.forEach(function (p) {
        var r = roleById(S.assign[p - 1]);
        box.appendChild(h("label", { class: "chip" }, h("input", { type: "checkbox", name: name, value: p }), p + " 號（" + (r ? r.name : "?") + "）"));
      });
      fs.appendChild(box);
      return fs;
    }
    var day = S.log.filter(function (e) { return e.kind === "night"; }).length + 1;
    var f = h("form", { onsubmit: function (e) { e.preventDefault(); } });
    var nf = picker("nd", "第 " + day + " 晚死亡名單（可多選，平安夜就不選）");
    nf.appendChild(h("button", { class: "btn pri", type: "button", text: "登記夜晚死亡", onclick: function () {
      var p = [].slice.call(nf.querySelectorAll("input:checked")).map(function (x) { return +x.value; });
      S.log.push({ kind: "night", day: day, p: p }); save(); render(); } }));
    var vf = picker("vt", "第 " + (day - 1 || 1) + " 天白天投票出局者（無人出局就不選）");
    vf.appendChild(h("button", { class: "btn pri", type: "button", text: "登記投票結果", onclick: function () {
      var p = [].slice.call(vf.querySelectorAll("input:checked")).map(function (x) { return +x.value; }).slice(0, 1);
      S.log.push({ kind: "vote", day: Math.max(day - 1, 1), p: p }); save(); render(); } }));
    f.appendChild(nf); f.appendChild(vf);
    main.appendChild(f);

    main.appendChild(h("h3", { text: "玩家狀態（法官專用）" }));
    var all = h("div", { class: "chips" });
    S.assign.forEach(function (id, k) {
      var r = roleById(id);
      all.appendChild(h("span", { class: "chip" + (dead[k + 1] ? " dead" : "") }, (k + 1) + " 號 " + (r ? r.name : "?") + (dead[k + 1] ? "（出局）" : "")));
    });
    main.appendChild(all);

    main.appendChild(h("h3", { text: "歷史紀錄" }));
    if (!S.log.length) main.appendChild(h("p", { class: "mute", text: "尚無紀錄。" }));
    var ul = h("ul");
    S.log.forEach(function (e, k) {
      var who = e.p.length ? e.p.map(function (p) { return p + " 號"; }).join("、") : (e.kind === "night" ? "平安夜" : "無人出局");
      ul.appendChild(h("li", null, (e.kind === "night" ? "第 " + e.day + " 晚死亡：" : "第 " + e.day + " 天投票出局：") + who + " ",
        h("button", { class: "btn dan", type: "button", style: "min-height:44px;padding:2px 10px;font-size:.9rem", "aria-label": "刪除此筆紀錄", text: "刪除", onclick: function () { S.log.splice(k, 1); save(); render(); } })));
    });
    main.appendChild(ul);
  }

  // --- rules ---
  function vRules() {
    main.appendChild(h("h2", { text: "5. 規則簡介（1 分鐘看懂）" }));
    main.appendChild(h("div", { class: "card" },
      h("p", { text: "遊戲分「夜晚」與「白天」。夜晚特殊角色秘密行動；白天大家發言討論，投票放逐一人。好人要找出所有狼人，狼人要隱藏到人數佔優。" })));
    S.roles.forEach(function (r) {
      main.appendChild(h("div", { class: "card" }, h("h3", null, r.name, h("span", { class: "tag", text: TEAMS[r.team] })),
        h("p", { text: r.ability || "（尚未填寫能力說明）" }),
        h("p", { class: "mute", text: r.night > 0 ? "夜晚第 " + r.night + " 順位行動" : "夜晚不行動" })));
    });
    main.appendChild(h("div", { class: "card" }, h("h3", { text: "一局流程" }),
      h("ol", null, h("li", { text: "發牌：傳手機看身分，看完隱藏。" }), h("li", { text: "天黑：依序喊角色睜眼、行動、閉眼。" }), h("li", { text: "天亮：法官公布死亡名單，倖存者依序發言。" }),
        h("li", { text: "投票：得票最多者出局，並可留遺言。" }), h("li", { text: "重複直到一方獲勝。" }))));
  }

  // --- data ---
  function vData() {
    main.appendChild(h("h2", { text: "設定與資料" }));
    var tc = h("input", { type: "checkbox", id: "ut", checked: S.useTimer, onchange: function (e) { S.useTimer = e.target.checked; save(); } });
    var sc = h("input", { type: "checkbox", id: "sd", checked: S.sound, onchange: function (e) { S.sound = e.target.checked; save(); if (S.sound) beep(); } });
    var ts = h("input", { type: "number", id: "ts", min: "5", max: "300", value: S.timerSec, onchange: function (e) { S.timerSec = Math.min(300, Math.max(5, parseInt(e.target.value, 10) || 30)); save(); } });
    main.appendChild(h("div", { class: "card" },
      h("label", { class: "row", for: "ut" }, tc, "夜晚步驟顯示計時器"),
      h("label", { for: "ts", text: "每步計時秒數" }), ts,
      h("label", { class: "row", for: "sd" }, sc, "計時結束播放提示音（預設關閉）")));
    main.appendChild(h("div", { class: "card" },
      h("p", { text: "所有資料只存在這個瀏覽器的 localStorage，不會上傳。" }),
      h("button", { class: "btn", type: "button", text: "只清除本局（發牌與紀錄）", onclick: function () { if (confirm("清除本局發牌與紀錄？")) { S.assign = []; S.dealIdx = 0; S.log = []; save(); render(); } } }),
      h("button", { class: "btn", type: "button", text: "角色還原為預設", onclick: function () { if (confirm("角色設定還原預設？")) { S.roles = defaultRoles(); suggest(S.n, S.roles); S.assign = []; S.log = []; S.dealIdx = 0; save(); render(); } } }),
      h("button", { class: "btn dan", type: "button", text: "清除所有資料", onclick: function () { if (confirm("清除所有資料並重置？")) { localStorage.removeItem(KEY); load(); go("setup"); } } })));
    main.appendChild(h("div", { class: "card" }, h("h3", { text: "使用說明" }),
      h("ol", null, h("li", { text: "「角色設定」輸入人數、套用建議並微調。" }), h("li", { text: "「傳手機發牌」每人依序查看，按隱藏後傳下一位。" }),
        h("li", { text: "「夜晚流程」按下一步照著唸；可啟用計時器。" }), h("li", { text: "「紀錄與勝負」登記死亡與投票，查看勝負提示。" }),
        h("li", { text: "方向鍵左右可切換上方分頁。" }))));
  }

  document.getElementById("goData").addEventListener("click", function (e) { e.preventDefault(); go("data"); });
  load(); renderTabs(); render();
})();
