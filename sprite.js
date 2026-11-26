/* R.A.D — original handheld-game pixel sprite.
   A 26 x 32 character map, painted pixel by pixel and scaled with
   image-rendering:pixelated so it stays crisp at any size.
   Hand-placed: two long bent ears, green shades with glints, broad toothy grin,
   lit cigar, spiked collar.
   The ears are separate canvases layered behind the head, so they twitch alone. */
(function () {
  "use strict";

  var W = 26, H = 32;

  var PAL = {
    ".": null,
    K: "#080808", // outline
    W: "#f7f9f5", // fur
    w: "#c6cec6", // fur shade
    G: "#37ff12", // lens
    g: "#0f6d07", // lens shade
    R: "#fffbd0", // glint
    N: "#ff8090", // nose
    T: "#ffffff", // teeth
    M: "#1c0505", // mouth
    C: "#a06a32", // cigar
    c: "#5c3a18", // cigar shade
    E: "#ff9c10", // ember
    S: "#eef2ee"  // spike
  };

  function row(s) {
    if (s.length !== W) throw new Error("sprite row is " + s.length + " wide: " + s);
    return s;
  }

  /* left ear — rises from the crown, kinks outward near the top */
  var EAR_L = [
    "..KKK.....................",
    "..KWWK....................",
    "..KWWK....................",
    ".KWWWK....................",
    ".KWWWK....................",
    "KWWWWK....................",
    "KWWWWK....................",
    ".KWWWK....................",
    ".KWWWK....................",
    "..KWWK....................",
    "..KKKK...................."
  ];

  /* right ear — rises from the crown, kinks outward the other way */
  var EAR_R = [
    ".....................KKK..",
    "....................KWWK..",
    "....................KWWK..",
    "...................KWWWK..",
    "...................KWWWK..",
    "..................KWWWWK..",
    "..................KWWWWK..",
    "...................KWWWK..",
    "...................KWWWK..",
    "....................KWWK..",
    "....................KKKK.."
  ];

  var HEAD = [
    "..........................", // 0
    "..........................",
    "..........................",
    "..........................",
    "..........................",
    "..........................",
    "..........................",
    "..........................",
    "........KKKKKKKKKK........", // 8 crown between the ears
    ".......KWWWWWWWWWWK.......", // 9
    "......KWWWWWWWWWWWWK......", // 10
    ".....KWWWWWWWWWWWWWWK.....", // 11
    "....KWWWWWWWWWWWWWWWWK....", // 12
    "...KWWWWWWWWWWWWWWWWWWK...", // 13
    "...KWWWWWWWWWWWWWWWWWWK...", // 14
    "...KWWWWWWWWWWWWWWWWWWK...", // 15
    "...KKKKKKKKKKKKKKKKKKKK...", // 16 shades
    "...KGGGGRRGGGGGGGGRRGGK...", // 17
    "...KGGGGGGGGGGGGGGGGGGK...", // 18
    "...KKKKKKKKKKKKKKKKKKKK...", // 19
    "...KWWWWWWWWWWWWWWWWWWK...", // 20
    "...KWWWWWwNNwWWWWWWWWWK...", // 21 muzzle
    "...KWWWWWWWWWWWWWWWWWWK...", // 22
    "...KWWWWKKKKKKKKKKWWWWK...", // 23 grin top
    "CCCKWWWKTTTTTTTTTTKWWWK...", // 24 teeth + cigar
    "cccKWWWKMMMMMMMMMMKWWWK...", // 25 mouth
    "...KWWWWKTTTTTTTTKWWWWK...", // 26 lower teeth
    "...KWWWWWKKKKKKKKWWWWWK...", // 27
    "....KWWWWWWWWWWWWWWWWK....", // 28
    ".....KKKKKKKKKKKKKKKK.....", // 29
    "....KSKSKSKSKSKSKSKSK.....", // 30 collar
    ".....KWWWWWWWWWWWWWK......"  // 31 chest
  ];

  function paint(canvas, rows, extra) {
    if (!canvas) return;
    var c = canvas.getContext("2d");
    if (!c) return;
    c.clearRect(0, 0, W, H);
    c.imageSmoothingEnabled = false;
    for (var y = 0; y < rows.length; y++) {
      var r = row(rows[y]);
      for (var x = 0; x < W; x++) {
        var col = PAL[r.charAt(x)];
        if (!col) continue;
        c.fillStyle = col;
        c.fillRect(x, y, 1, 1);
      }
    }
    if (extra) extra(c);
  }

  /* ember spark and smoke, drawn after the map */
  function cigarGlow(c) {
    c.fillStyle = "#ffd36b"; c.fillRect(1, 24, 1, 1);
    c.fillStyle = "#8a8a8a"; c.fillRect(5, 22, 1, 1);
    c.fillStyle = "#5e5e5e"; c.fillRect(6, 21, 1, 1);
  }

  function drawAll() {
    paint(document.getElementById("cvEarL"), EAR_L);
    paint(document.getElementById("cvEarR"), EAR_R);
    paint(document.getElementById("cvHead"), HEAD, cigarGlow);
  }

  window.RAD_SPRITE = { drawAll: drawAll, W: W, H: H };
})();
