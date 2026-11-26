/* R.A.D — r1 creation. The build stamp is in build-info.js.
   Two screens, one fictional demo task, one roast. No network, no external actions. */
(function () {
  "use strict";

  /* ---------------------------------------------------------------- constants */
  var CREATION_ID = "rad.gfs.demo.v1";            // stable Creation ID
  var STORE_KEY = "rad.state.v1";
  var BUILD_KEY = "rad.build.v1";
  var DEFER_MS = 15 * 60 * 1000;
  var SPLASH_MS = 1000;
  var DOUBLE_TAP_MS = 900;
  var VOICE_DEDUPE_MS = 4000;

  /* RAD's operator preferences. Applied to every roast and to any assistant call. */
  var RAD_PERSONALITY = {
    voice: "sharp, foul-mouthed, funny, best friend",
    foulMouthed: true,
    signature: "RAD",
    owner: "Justin / JayCarr",
    neverClaims: ["a connection it does not have", "work it did not do"]
  };

  /* ---------------------------------------------------------------- demo tasks
     All fictional. None of this is Justin's real work queue.                   */
  var TASKS = [
    {
      id: "task-burn",
      title: "Fix the fucked-up burn.",
      next: "Compare the badge outlines.",
      action: { label: "OPEN IN LIGHTBURN →", kind: "lightburn" },
      perform: "owner"
    },
    {
      id: "task-dupe",
      title: "Find the fake duplicate stem.",
      next: "Check the two 'kick_final' copies.",
      action: { label: "OPEN IN FILE REVIEW →", kind: "review" },
      perform: "owner"
    }
  ];

  /* ---------------------------------------------------------------- roast lines
     Index = intensity tier. Retired lines never come back.                  */
  var ROASTS = {
    "task-burn": [
      [
        "You fixed a burn by staring at two squiggles. Slow clap, genius.",
        "One outline. You found it. Try not to burn it twice on the way out.",
        "The burn was fucked before your coffee and fixed after. Legend."
      ],
      [
        "You genuinely fixed the double burn. Shame the rest of your week is still traced twice.",
        "Found the duplicate path. Now find the guy who shipped it. Spoiler: he's holding your mouse.",
        "You beat a duplicate outline with your bare hands. Somewhere a laser is quietly impressed."
      ],
      [
        "You took twenty minutes to delete one extra line and now want a parade. Sit the fuck down, hero.",
        "Two identical outlines and it still took you longer than the actual burn would have. Masterful.",
        "You are one bad refactor away from laser-engraving your own name backwards again. Great work."
      ]
    ],
    "task-dupe": [
      [
        "Two files, one job. You picked right, barely.",
        "Deleted the fake stem, kept the real one. Witness protection for audio.",
        "Duplicate gone. Your library is one file less embarrassing."
      ],
      [
        "You found the impostor stem. Honestly the most detective work you've done all month.",
        "One 'kick_final' down, four thousand to go. Pace yourself, champ.",
        "You cleared a fake file and framed it like a crime scene. Respect."
      ],
      [
        "You killed one duplicate stem and acted like you cleaned the whole drive. Delusional, but hot.",
        "Forty-seven fakes and you celebrated the second one. Monumental effort, absolutely nobody.",
        "You deleted a fake kick and left the real one sounding like a wet sock. Genius moves only."
      ]
    ]
  };

  var SOFTENED = "Okay, that was mean. You still did the thing, and the thing stayed fixed. Good work.";

  /* ---------------------------------------------------------------- state */
  var state = null;
  var view = "splash";
  var splashDone = false;
  var lastDoneTs = {};
  var seenTranscripts = {};
  var holdActive = false;
  var displayedTaskId = null; // the one task bound to touch and voice right now
  var focusIndex = 1; // 1 = DONE, matches the reference layout centre
  var bootTime = 0;
  var splashShownAt = 0;
  var transitionMs = null;

  /* ---------------------------------------------------------------- storage */
  function enc(obj) {
    var json = JSON.stringify(obj);
    try {
      return btoa(unescape(encodeURIComponent(json)));
    } catch (e) {
      return btoa(json);
    }
  }
  function dec(raw) {
    try {
      return JSON.parse(decodeURIComponent(escape(atob(raw))));
    } catch (e) {
      try { return JSON.parse(atob(raw)); } catch (e2) { return null; }
    }
  }

  function hasBridgeStorage() {
    return !!(window.creationStorage && window.creationStorage.plain);
  }

  /* A failed save is simulated for the acceptance test only. */
  var failNextWrite = false;

  function rawWrite(value) {
    if (window.__RAD_TEST && window.__RAD_TEST.failNextWrite) {
      window.__RAD_TEST.failNextWrite = false;
      return Promise.reject(new Error("simulated storage failure"));
    }
    if (hasBridgeStorage()) return window.creationStorage.plain.setItem(STORE_KEY, value);
    try {
      localStorage.setItem(STORE_KEY, value);
      return Promise.resolve();
    } catch (e) {
      return Promise.reject(e);
    }
  }
  function rawRead() {
    if (hasBridgeStorage()) return window.creationStorage.plain.getItem(STORE_KEY);
    try { return Promise.resolve(localStorage.getItem(STORE_KEY)); } catch (e) { return Promise.resolve(null); }
  }

  /* Write, then read back and compare. Never report success without the read. */
  function saveState() {
    var payload = enc(state);
    return rawWrite(payload).then(function () {
      return rawRead();
    }).then(function (back) {
      if (back !== payload) throw new Error("read-back mismatch");
      var check = dec(back);
      if (!check || check.creationId !== state.creationId) throw new Error("read-back unreadable");
      return true;
    });
  }

  /* ---------------------------------------------------------------- model */
  function freshState() {
    var t = TASKS.map(function (x) {
      return { id: x.id, status: "open", deferUntil: 0, completions: 0 };
    });
    return {
      creationId: CREATION_ID,
      schema: 1,
      mode: "demo",
      temporary: true,
      unreadablePrior: false,
      tasks: t,
      focusTaskId: TASKS[0].id,
      completions: [],
      rewards: [],
      humor: {
        retired: [],
        intensity: 1,
        softened: 0,
        ratings: [],
        preference: { foulMouthed: true, signature: "RAD" }
      },
      pendingRewardId: null,
      clockOffset: 0,
      createdAt: Date.now()
    };
  }

  function now() {
    return Date.now() + (state ? state.clockOffset || 0 : 0);
  }

  function taskMeta(id) {
    for (var i = 0; i < TASKS.length; i++) if (TASKS[i].id === id) return TASKS[i];
    return null;
  }
  function taskState(id) {
    for (var i = 0; i < state.tasks.length; i++) if (state.tasks[i].id === id) return state.tasks[i];
    return null;
  }

  /* The one task the screen should show, or null when none is eligible. */
  function eligibleTask() {
    var i, ts;
    for (i = 0; i < state.tasks.length; i++) {
      ts = state.tasks[i];
      if (ts.status === "open") return TASKS[i] ? TASKS[i] : null;
      if (ts.status === "deferred" && now() >= ts.deferUntil) {
        /* Eligible again: promote it back to open so it returns exactly once. */
        ts.status = "open";
        ts.deferUntil = 0;
        saveState().catch(function () { /* the screen still shows it; next write retries */ });
        return TASKS[i] || null;
      }
    }
    return null;
  }

  /* ---------------------------------------------------------------- render */
  function el(id) { return document.getElementById(id); }

  function show(which) {
    ["splash", "main", "help", "lb", "roast", "waiting", "review"].forEach(function (k) {
      var node = el(k);
      if (node) node.hidden = (k !== which);
    });
    view = which;
  }

  function setBuildChip() {
    var b = window.RAD_BUILD || {};
    var chip = el("buildChip");
    if (chip) chip.textContent = "r" + (b.revision || 0);
    var bb = el("buildBig");
    if (bb) bb.textContent = "BUILD " + (b.label || "");
  }

  function renderTask() {
    var t = eligibleTask();
    var main = el("main");

    if (!t) {
      displayedTaskId = null;
      show("main");
      el("taskTitle").textContent = "Nothing to do.";
      el("taskNext").textContent = "Clear. Enjoy it while it lasts.";
      var pa0 = el("primaryAction");
      pa0.textContent = "ALL CLEAR";
      pa0.disabled = true;
      pa0.classList.add("ghost");
      el("btnDone").disabled = true;
      el("btnNotNow").disabled = true;
      el("holdBar").hidden = false;
      return;
    }

    el("btnDone").disabled = false;
    el("btnNotNow").disabled = false;
    displayedTaskId = t.id;
    el("taskTitle").textContent = t.title;
    el("taskNext").textContent = t.next;
    var pa = el("primaryAction");
    pa.disabled = false;
    pa.classList.remove("ghost");
    pa.textContent = t.action.label;
    pa.dataset.kind = t.action.kind;
    pa.dataset.task = t.id;
    el("modeChip").textContent = "DEMO";
    el("demoNote").textContent = state.temporary
      ? "browser test fixture · fictional task"
      : "fictional task · no real job";
    show("main");
  }

  /* ---------------------------------------------------------------- toast */
  var toastTimer = null;
  function toast(msg, bad) {
    var t = el("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.toggle("bad", !!bad);
    t.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  /* ---------------------------------------------------------------- splash */
  function runSplash() {
    if (splashDone) { renderTask(); return; }
    show("splash");
    splashShownAt = performance.now();
    setTimeout(function () {
      splashDone = true;
      transitionMs = Math.round(performance.now() - splashShownAt);
      var st = el("splashStat");
      if (st) st.textContent = transitionMs + " ms";
      renderTask();
    }, SPLASH_MS);
  }

  /* ---------------------------------------------------------------- help */
  function renderHelp(t) {
    var body = el("helpBody");
    var fine = el("helpFine");
    if (t && t.id === "task-burn") {
      body.innerHTML =
        "<h3>WHAT</h3><p>Your badge file has two outlines sitting almost on top of each other. " +
        "The laser burns both, so every edge gets hit twice.</p>" +
        "<h3>WHY</h3><p>A double burn widens the edge, chars the thin walls, and makes the badge " +
        "look fuzzy at arm's length. It also doubles the run time for no reason.</p>" +
        "<h3>HOW</h3><p>Open the sim. In ORIGINAL the red path is the duplicate, offset about " +
        "1.6 px. In FIX there is one closed outline. COMPARE puts them side by side: " +
        "the gap between white and red is your double burn.</p>";
      fine.textContent = "Demo task. The comparison is a local simulation — no laser, no LightBurn file.";
    } else if (t && t.id === "task-dupe") {
      body.innerHTML =
        "<h3>WHAT</h3><p>Two files both claim to be the same kick. One is a copy with a " +
        "different size and a different hash.</p>" +
        "<h3>WHY</h3><p>Loading the fake one in a set is how you get a kick that sounds " +
        "fine at home and wrong at the show.</p>" +
        "<h3>HOW</h3><p>Open the review. The two rows differ on size and duration. " +
        "The real file is the one whose duration matches the track.</p>";
      fine.textContent = "Demo task. Both files are fictional; nothing on disk is touched.";
    } else {
      body.innerHTML =
        "<h3>WHAT</h3><p>Nothing is open right now.</p>" +
        "<h3>WHY</h3><p>There is no eligible task in this demo record.</p>" +
        "<h3>HOW</h3><p>Tap NOT NOW on a task, or reload to start the demo again.</p>";
      fine.textContent = "Demo mode.";
    }
    show("help");
  }

  /* ---------------------------------------------------------------- review (2nd task) */
  function renderReview() {
    var body = el("reviewBody");
    if (!body) return;
    body.innerHTML =
      "<div class='row'><b>kick_final.wav</b><span>04:12 · 3.1 MB · hash 9f2a</span></div>" +
      "<div class='row bad'><b>kick_final (1).wav</b><span>04:12 · 3.1 MB · hash 4c71 · duplicate path</span></div>" +
      "<p class='fine'>Simulated listing for the demo task. No file on this device was read or changed.</p>";
    show("review");
  }

  /* ---------------------------------------------------------------- roast */
  function poolFor(taskId) {
    return ROASTS[taskId] || ROASTS["task-burn"];
  }

  /* Deterministic line choice: same completion always resolves to the same line,
     so a relaunch cannot pick a new joke for an old reward. */
  function lineFor(reward) {
    var tiers = poolFor(reward.taskId);
    var tier = tiers[Math.min(reward.intensity, tiers.length - 1)];
    return tier[reward.lineIndex % tier.length];
  }

  function pickLineIndex(taskId, intensity) {
    var tiers = poolFor(taskId);
    var tier = tiers[Math.min(intensity, tiers.length - 1)];
    var start = Math.floor(Math.random() * tier.length);
    for (var i = 0; i < tier.length; i++) {
      var idx = (start + i) % tier.length;
      var key = taskId + ":" + intensity + ":" + idx;
      if (state.humor.retired.indexOf(key) === -1) return idx;
    }
    return start; // every line retired: reuse rather than crash
  }

  function showRoast(reward) {
    var body = el("roastBody");
    body.textContent = reward.text;
    el("roastTag").textContent = "DEMO · " + (reward.intensity > 1 ? "MEANER" : "BASE");
    document.querySelectorAll(".rateBtn").forEach(function (b) { b.classList.remove("picked"); });
    show("roast");
  }

  /* ---------------------------------------------------------------- completion */
  function uid(prefix) {
    return prefix + "-" + now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  }

  function completeTask(taskId, source) {
    var ts = taskState(taskId);
    var t = taskMeta(taskId);
    if (!ts || !t || ts.status === "done") return Promise.resolve({ ok: false, reason: "already-done" });

    var stamp = Date.now();
    if (lastDoneTs[taskId] && stamp - lastDoneTs[taskId] < DOUBLE_TAP_MS) {
      return Promise.resolve({ ok: false, reason: "debounced" });
    }
    lastDoneTs[taskId] = stamp;

    var completionId = uid("cmp");
    var rewardId = uid("rwd");
    var intensity = Math.max(1, Math.min(state.humor.intensity, 3));

    var idx = pickLineIndex(taskId, intensity);
    var reward = {
      id: rewardId,
      completionId: completionId,
      taskId: taskId,
      intensity: intensity,
      lineIndex: idx,
      text: poolFor(taskId)[intensity - 1][idx],
      createdAt: now(),
      shown: false,
      rating: null
    };
    var completion = {
      id: completionId,
      taskId: taskId,
      mode: state.mode,
      performedBy: t.perform,
      /* DONE is the owner's confirmation. It is not evidence that RAD did the work. */
      evidence: null,
      source: source,
      createdAt: now()
    };

    ts.status = "done";
    ts.completions = (ts.completions || 0) + 1;
    state.completions.push(completion);
    state.rewards.push(reward);
    state.pendingRewardId = rewardId;
    nextFocus();

    /* Completion and reward are persisted together, and read back, before any joke. */
    return saveState().then(function () {
      reward.shown = true;
      return saveState();
    }).then(function () {
      return { ok: true, reward: reward };
    }).catch(function () {
      /* Roll back so the screen never claims a save that did not happen. */
      ts.status = "open";
      ts.completions = Math.max(0, ts.completions - 1);
      state.completions.pop();
      state.rewards.pop();
      state.pendingRewardId = null;
      return { ok: false, reason: "save-failed" };
    });
  }

  function nextFocus() {
    for (var i = 0; i < state.tasks.length; i++) {
      if (state.tasks[i].status === "done") continue;
      state.focusTaskId = state.tasks[i].id;
      return;
    }
    state.focusTaskId = null;
  }

  /* ---------------------------------------------------------------- deferral */
  function deferTask(taskId) {
    var ts = taskState(taskId);
    if (!ts || ts.status === "done") return Promise.resolve({ ok: false });
    ts.status = "deferred";
    ts.deferUntil = now() + DEFER_MS;
    var prevFocus = state.focusTaskId;
    nextFocus();
    return saveState().then(function () {
      return { ok: true, until: ts.deferUntil, prevFocus: prevFocus };
    }).catch(function () {
      ts.status = "open";
      ts.deferUntil = 0;
      state.focusTaskId = prevFocus;
      return { ok: false, reason: "save-failed" };
    });
  }

  /* ---------------------------------------------------------------- rating */
  function rate(rewardId, kind) {
    var r = null;
    for (var i = 0; i < state.rewards.length; i++) if (state.rewards[i].id === rewardId) r = state.rewards[i];
    if (!r) return Promise.resolve(false);

    var key = r.taskId + ":" + r.intensity + ":" + r.lineIndex;
    var before = { intensity: state.humor.intensity, retiredLen: state.humor.retired.length, text: r.text };

    if (kind === "sucked") {
      if (state.humor.retired.indexOf(key) === -1) state.humor.retired.push(key);
      r.rating = "sucked";
    } else if (kind === "hilarious") {
      r.rating = "hilarious";                 // keep the register that worked
    } else if (kind === "meaner") {
      r.rating = "meaner";
      state.humor.intensity = Math.min(3, state.humor.intensity + 1);
      r.intensity = state.humor.intensity;
      r.lineIndex = pickLineIndex(r.taskId, r.intensity);
      r.text = poolFor(r.taskId)[r.intensity - 1][r.lineIndex];
    } else if (kind === "toofar") {
      r.rating = "toofar";
      if (state.humor.retired.indexOf(key) === -1) state.humor.retired.push(key);
      state.humor.softened = (state.humor.softened || 0) + 1;
      state.humor.intensity = 1;
      r.text = SOFTENED;
    }

    state.humor.ratings.push({ rewardId: r.id, kind: kind, at: now() });
    return saveState().then(function () {
      if (kind === "meaner" || kind === "toofar") showRoast(r);
      return true;
    }).catch(function () {
      state.humor.intensity = before.intensity;
      state.humor.retired = state.humor.retired.slice(0, before.retiredLen);
      r.text = before.text;
      r.rating = null;
      return false;
    });
  }

  /* ---------------------------------------------------------------- hardware */
  function hardwareIndicators() {
    /* The r1 bridge has no documented battery feed. Show the block only if a
       value actually arrives. Nothing is fabricated. */
    var node = el("hwInd");
    if (!node) return;
    var batt = window.__radHardware && window.__radHardware.battery;
    if (typeof batt === "number") {
      node.hidden = false;
      var pct = Math.max(0, Math.min(100, Math.round(batt * 100)));
      node.innerHTML = "<span>" + pct + "%</span><span class='batt'><i style='width:" +
        Math.max(1, Math.round(pct * 0.14)) + "px'></i></span>";
    } else {
      node.hidden = true;
      node.innerHTML = "";
    }
  }

  /* ---------------------------------------------------------------- voice */
  function voiceAvailable() {
    return typeof window.CreationVoiceHandler !== "undefined" && window.CreationVoiceHandler &&
      typeof window.CreationVoiceHandler.postMessage === "function";
  }

  function updateHoldBar(mode) {
    var bar = el("holdBar");
    var lbl = el("holdLbl");
    if (!bar || !lbl) return;
    bar.classList.toggle("listening", mode === "listening");
    if (mode === "listening") lbl.textContent = "LISTENING…";
    else if (!voiceAvailable()) lbl.textContent = "VOICE N/A · TAP BUTTONS";
    else lbl.textContent = "HOLD TO TALK";
  }

  function voiceStart() {
    if (!voiceAvailable()) { updateHoldBar("na"); return; }
    holdActive = true;
    updateHoldBar("listening");
    try { window.CreationVoiceHandler.postMessage("start"); } catch (e) { holdActive = false; updateHoldBar("na"); }
  }

  function voiceStop() {
    if (!holdActive) return;
    holdActive = false;
    updateHoldBar("idle");
    try { window.CreationVoiceHandler.postMessage("stop"); } catch (e) { /* release is best-effort */ }
  }

  function commandFrom(text) {
    var s = String(text || "").toLowerCase();
    if (/\b(done|finished|finish it)\b/.test(s)) return "done";
    if (/\b(not now|later|defer|hold)\b/.test(s)) return "notnow";
    if (/\b(help|what.?s wrong|explain)\b/.test(s)) return "help";
    if (/\b(open|lightburn|show me)\b/.test(s)) return "open";
    if (/\bsucked\b/.test(s)) return "sucked";
    if (/\b(hilarious|funny)\b/.test(s)) return "hilarious";
    if (/\bmeaner\b/.test(s)) return "meaner";
    if (/\b(too far|toofar)\b/.test(s)) return "toofar";
    if (/\b(back|close)\b/.test(s)) return "back";
    return null;
  }

  function handleTranscript(text) {
    var key = String(text || "").trim().toLowerCase();
    var stamp = Date.now();
    if (!key) return;
    if (seenTranscripts[key] && stamp - seenTranscripts[key] < VOICE_DEDUPE_MS) return;
    seenTranscripts[key] = stamp;

    var cmd = commandFrom(key);
    if (!cmd) { toast("Didn't catch a command. Try DONE or NOT NOW.", true); return; }

    /* Voice is bound to the task on screen, same path as touch. */
    if (cmd === "done") {
      if (displayedTaskId) doDone("voice", displayedTaskId);
    } else if (cmd === "notnow") {
      if (displayedTaskId) doDefer(displayedTaskId);
    } else if (cmd === "help") {
      renderHelp(eligibleTask());
    } else if (cmd === "open") {
      doAction();
    } else if (cmd === "back") {
      renderTask();
    } else if (["sucked", "hilarious", "meaner", "toofar"].indexOf(cmd) !== -1) {
      if (view === "roast" && state.pendingRewardId) rate(state.pendingRewardId, cmd).then(function (ok) {
        if (!ok) toast("Rating not saved.", true);
      });
    }
  }

  /* One handler for all bridge replies. */
  window.onPluginMessage = function (data) {
    if (!data) return;
    if (data.type === "sttEnded" && data.transcript) {
      updateHoldBar("idle");
      handleTranscript(data.transcript);
      return;
    }
    if (data.type === "speak" && data.text) return; // spoken reply already played by the device
    if (data.message) { /* assistant reply: surfaced in Help only */ }
  };

  /* ---------------------------------------------------------------- actions */
  var actionBusy = false;

  function doDone(source, taskId) {
    if (actionBusy) return;
    if (view === "roast" || view === "help" || view === "lb" || view === "review") return;
    actionBusy = true;
    var id = taskId || displayedTaskId;
    if (!id) { actionBusy = false; return; }
    completeTask(id, source).then(function (res) {
      actionBusy = false;
      if (res.ok) {
        showRoast(res.reward);
      } else if (res.reason === "save-failed") {
        toast("Not saved. Task still open.", true);
        renderTask();
      } else if (res.reason === "debounced" || res.reason === "already-done") {
        /* Duplicate tap or repeated voice callback: ignored, one roast only. */
      }
    });
  }

  function doDefer(taskId) {
    var wasEligible = !!(eligibleTask() && eligibleTask().id === taskId);
    deferTask(taskId).then(function (res) {
      if (!res.ok) { toast("Not saved. Task still here.", true); renderTask(); return; }
      if (!eligibleTask()) {
        el("waitBig").textContent = "NOT NOW";
        var mins = Math.max(1, Math.round((res.until - now()) / 60000));
        el("waitSmall").textContent = "Same task back in " + mins + " min. It survives a relaunch.";
        show("waiting");
        setTimeout(function () { if (view === "waiting") renderTask(); }, 1200);
      } else {
        renderTask();
      }
    });
    return wasEligible;
  }

  function doAction() {
    var t = eligibleTask();
    if (!t) { toast("Nothing open."); return; }
    if (t.action.kind === "lightburn") {
      /* Local simulation only. No window.open, no fetch, no machine call. */
      el("lbCaption").textContent = "";
      show("lb");
      if (window.RAD_LIGHTBURN) {
        window.RAD_LIGHTBURN.setView("original");
      }
    } else if (t.action.kind === "review") {
      renderReview();
    }
  }

  /* ---------------------------------------------------------------- keys + bridge */
  function focusables() {
    return [el("btnHelp"), el("btnDone"), el("btnNotNow")];
  }
  function paintFocus() {
    focusables().forEach(function (b, i) {
      if (!b) return;
      b.style.outline = i === focusIndex ? "2px solid #39FF14" : "none";
      b.style.outlineOffset = "-2px";
    });
  }

  function bind() {
    el("btnHelp").addEventListener("click", function () { renderHelp(eligibleTask()); });
    el("btnDone").addEventListener("click", function () { doDone("touch"); });
    el("btnNotNow").addEventListener("click", function () {
      if (displayedTaskId) doDefer(displayedTaskId);
    });
    el("primaryAction").addEventListener("click", doAction);

    el("helpBack").addEventListener("click", renderTask);
    el("helpClose").addEventListener("click", renderTask);
    el("lbBack").addEventListener("click", renderTask);
    el("roastBack").addEventListener("click", renderTask);
    el("waitBack").addEventListener("click", renderTask);
    var rev = el("reviewBack"); if (rev) rev.addEventListener("click", renderTask);

    el("lbOriginal").addEventListener("click", function () { window.RAD_LIGHTBURN.setView("original"); });
    el("lbFix").addEventListener("click", function () { window.RAD_LIGHTBURN.setView("fix"); });
    el("lbCompare").addEventListener("click", function () { window.RAD_LIGHTBURN.setView("compare"); });

    document.querySelectorAll(".rateBtn").forEach(function (b) {
      b.addEventListener("click", function () {
        var kind = b.dataset.rate;
        if (!state.pendingRewardId) { renderTask(); return; }
        rate(state.pendingRewardId, kind).then(function (ok) {
          if (!ok) { toast("Rating not saved.", true); return; }
          b.classList.add("picked");
          setTimeout(renderTask, 420);
        });
      });
    });

    /* r1 hardware events */
    window.addEventListener("longPressStart", function () {
      document.body.classList.add("perk");
      voiceStart();
    });
    window.addEventListener("longPressEnd", function () {
      document.body.classList.remove("perk");
      voiceStop();
    });
    window.addEventListener("sideClick", function () {
      var b = focusables()[focusIndex];
      if (b && !b.disabled) b.click();
    });
    window.addEventListener("scrollUp", function () {
      focusIndex = (focusIndex + 2) % 3;
      paintFocus();
    });
    window.addEventListener("scrollDown", function () {
      focusIndex = (focusIndex + 1) % 3;
      paintFocus();
    });

    document.addEventListener("keydown", function (e) {
      if (e.code === "Space") { e.preventDefault(); document.body.classList.add("perk"); voiceStart(); }
      if (e.key === "ArrowDown") { focusIndex = (focusIndex + 1) % 3; paintFocus(); }
      if (e.key === "ArrowUp") { focusIndex = (focusIndex + 2) % 3; paintFocus(); }
    });
    document.addEventListener("keyup", function (e) {
      if (e.code === "Space") { document.body.classList.remove("perk"); voiceStop(); }
    });

    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.body.classList.add("reduced");
    }
    window.addEventListener("battery", function (e) {
      if (e && e.detail && typeof e.detail.level === "number") {
        window.__radHardware = window.__radHardware || {};
        window.__radHardware.battery = e.detail.level;
        hardwareIndicators();
      }
    });
  }

  /* ---------------------------------------------------------------- boot */
  function boot() {
    bind();
    if (window.RAD_SPRITE) window.RAD_SPRITE.drawAll();
    setBuildChip();

    rawRead().then(function (raw) {
      if (!raw) { state = freshState(); return null; }
      var parsed = dec(raw);
      if (!parsed || parsed.creationId !== CREATION_ID) {
        /* Unreadable or foreign data is preserved, not overwritten. */
        state = freshState();
        state.unreadablePrior = true;
        return null;
      }
      state = parsed;
      state.temporary = !hasBridgeStorage(); // browser simulator = labelled test fixture
      return null;
    }).catch(function () {
      state = freshState();
      state.unreadablePrior = true;
    }).then(function () {
      updateHoldBar("idle");
      paintFocus();
      hardwareIndicators();
      runSplash();
    });
  }

  /* ---------------------------------------------------------------- test hooks */
  window.__RAD = {
    getState: function () { return state; },
    getView: function () { return view; },
    build: function () { return window.RAD_BUILD || null; },
    personality: function () { return RAD_PERSONALITY; },
    transitionMs: function () { return transitionMs; },
    advanceClock: function (ms) {
      state.clockOffset = (state.clockOffset || 0) + ms;
      return saveState().then(function () { return true; }).catch(function () { return false; });
    },
    voice: function (text) { handleTranscript(text); },
    transcript: function (text) { updateHoldBar("idle"); handleTranscript(text); },
    voiceSupported: voiceAvailable,
    savePreference: function (pref) {
      state.humor.preference = pref;
      return saveState();
    },
    rateAs: function (kind) {
      if (!state.pendingRewardId) return Promise.resolve(false);
      return rate(state.pendingRewardId, kind);
    },
    integrations: function () {
      return {
        creationToAssistant: "partial: documented text-only message via PluginMessageHandler with useLLM and wantsR1Response; it cannot host the assistant's push-to-talk path, and whether it triggers connected-computer actions is undocumented",
        windowsReadOnly: "blocked: no authorized scoped route from a running Creation to JayCarrs-PC",
        sharedTaskState: "local only: single authoritative record in creation storage",
        cockpitSession: "not connected: separate session, never claimed as linked"
      };
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
