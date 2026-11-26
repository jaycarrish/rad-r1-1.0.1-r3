/* R.A.D — LightBurn local simulation.
   Original artwork: a shield badge outline. The ORIGINAL view draws the path
   twice (a duplicate offset ~1.6px), which is what a double-burn looks like.
   The FIX view draws the single corrected outline. Nothing here talks to
   LightBurn, a laser, or any machine on the network. */
(function () {
  "use strict";

  var W = 216, H = 130;
  var view = "original";

  function badgePath(ctx, dx, dy) {
    // A badge: rounded top, notched shoulders, pointed base.
    ctx.beginPath();
    ctx.moveTo(58 + dx, 34 + dy);
    ctx.quadraticCurveTo(58 + dx, 20 + dy, 74 + dx, 20 + dy);
    ctx.lineTo(142 + dx, 20 + dy);
    ctx.quadraticCurveTo(158 + dx, 20 + dy, 158 + dx, 34 + dy);
    ctx.lineTo(158 + dx, 74 + dy);
    ctx.lineTo(128 + dx, 74 + dy);
    ctx.lineTo(108 + dx, 108 + dy);
    ctx.lineTo(88 + dx, 74 + dy);
    ctx.lineTo(58 + dx, 74 + dy);
    ctx.closePath();
    ctx.stroke();
  }

  function innerStar(ctx, dx, dy) {
    ctx.beginPath();
    ctx.moveTo(108 + dx, 40 + dy);
    ctx.lineTo(114 + dx, 54 + dy);
    ctx.lineTo(129 + dx, 56 + dy);
    ctx.lineTo(118 + dx, 66 + dy);
    ctx.lineTo(121 + dx, 80 + dy);
    ctx.lineTo(108 + dx, 72 + dy);
    ctx.lineTo(95 + dx, 80 + dy);
    ctx.lineTo(98 + dx, 66 + dy);
    ctx.lineTo(87 + dx, 56 + dy);
    ctx.lineTo(102 + dx, 54 + dy);
    ctx.closePath();
    ctx.stroke();
  }

  function grid(ctx) {
    ctx.save();
    ctx.strokeStyle = "rgba(57,255,20,0.08)";
    ctx.lineWidth = 1;
    for (var x = 0; x <= W; x += 18) {
      ctx.beginPath(); ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, H); ctx.stroke();
    }
    for (var y = 0; y <= H; y += 18) {
      ctx.beginPath(); ctx.moveTo(0, y + .5); ctx.lineTo(W, y + .5); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPanel(ctx, ox, dxDupe, label, showDupe) {
    ctx.save();
    ctx.translate(ox, 0);
    ctx.strokeStyle = "rgba(120,160,110,0.55)";
    ctx.lineWidth = 1.4;
    ctx.lineJoin = "round";
    // single true path
    badgePath(ctx, 0, 0);
    innerStar(ctx, 0, 0);
    if (showDupe) {
      ctx.strokeStyle = "#ff4d3d";
      ctx.lineWidth = 1.2;
      badgePath(ctx, dxDupe, dxDupe * 0.7);
      innerStar(ctx, dxDupe, dxDupe * 0.7);
    }
    ctx.fillStyle = "#9fb79a";
    ctx.font = "700 8px system-ui,sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, W / 2, H - 6);
    ctx.restore();
  }

  var CAPTIONS = {
    original: "ORIGINAL — two near-identical outlines. The red one is the duplicate path: the burn doubles on that edge.",
    fix: "FIX — one closed outline, node count down to 18. Same shape, half the passes.",
    compare: "COMPARE — left: what you have. Right: what you want. The gap between white and red is the double burn."
  };

  function render() {
    var cv = document.getElementById("lbCanvas");
    if (!cv) return;
    var ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#050705";
    ctx.fillRect(0, 0, W, H);
    grid(ctx);

    if (view === "original") {
      drawPanel(ctx, 0, 1.7, "ORIGINAL", true);
    } else if (view === "fix") {
      drawPanel(ctx, 0, 0, "FIX", false);
    } else {
      ctx.save();
      ctx.scale(0.5, 1);
      drawPanel(ctx, 0, 1.7, "NOW", true);
      drawPanel(ctx, 216, 0, "FIX", false);
      ctx.restore();
      ctx.fillStyle = "rgba(57,255,20,0.35)";
      ctx.fillRect(W / 2 - 0.5, 6, 1, H - 12);
    }

    var cap = document.getElementById("lbCaption");
    if (cap) cap.textContent = CAPTIONS[view] || "";
  }

  function setView(v) {
    view = v;
    var ids = { original: "lbOriginal", fix: "lbFix", compare: "lbCompare" };
    Object.keys(ids).forEach(function (k) {
      var el = document.getElementById(ids[k]);
      if (el) el.classList.toggle("on", k === view);
    });
    render();
  }

  function nextView() {
    var order = ["original", "fix", "compare"];
    setView(order[(order.indexOf(view) + 1) % order.length]);
  }

  window.RAD_LIGHTBURN = { render: render, setView: setView, nextView: nextView, getView: function () { return view; } };
})();
