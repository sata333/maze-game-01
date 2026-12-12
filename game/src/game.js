// The Lantern Cartographer — main game.
//
// A moth with a lantern charts a flooded paper labyrinth across three
// procedurally generated depths. The lantern reveals corridors as you
// walk; everything seen is inked onto the parchment map. Collect three
// ink-stars per depth to unlock the Dawn Gate, and keep clear of the
// shade patrolling the corridors. All art is drawn on canvas and all
// sound is generated with WebAudio — no external assets, no network.
(function () {
  'use strict';

  var LC = window.LC;
  var MZ = LC.maze;
  var VIEW_W = 880, VIEW_H = 800;

  var LEVELS = [
    { name: 'Depth I · The Indigo Flood', short: 'The Indigo Flood', cols: 15, rows: 11, tile: 60,
      deep: '#0a1130', floorA: '#27396f', floorB: '#1f2f60', water: '#5b8fe0',
      wall: '#42539c', wallTop: '#8298e2', wallSide: '#232f5e', fog: '#0d1330' },
    { name: 'Depth II · The Moss Archive', short: 'The Moss Archive', cols: 19, rows: 13, tile: 56,
      deep: '#081c12', floorA: '#24503a', floorB: '#1c4230', water: '#4cb58a',
      wall: '#33684a', wallTop: '#7fbc7d', wallSide: '#173826', fog: '#0a1f14' },
    { name: 'Depth III · The Ember Deep', short: 'The Ember Deep', cols: 23, rows: 15, tile: 52,
      deep: '#200a10', floorA: '#552737', floorB: '#47202e', water: '#d96f47',
      wall: '#7a3a4a', wallTop: '#d98a63', wallSide: '#3c1a26', fog: '#220c12' },
  ];

  var params = new URLSearchParams(location.search);
  var shot = params.get('shot');
  var seedParam = params.get('seed');

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var mapCanvas = document.getElementById('map');
  var mapCtx = mapCanvas.getContext('2d');
  var el = {};
  ['depth-name', 'hud-time', 'hud-steps', 'hud-stars', 'hud-hints', 'stamina-fill',
   'map-pct', 'toast', 'overlay-title', 'overlay-pause', 'overlay-level',
   'overlay-win', 'level-done-eyebrow', 'level-done-title', 'level-done-stats',
   'win-rating', 'win-stats'].forEach(function (id) { el[id] = document.getElementById(id); });

  var G = {
    mode: 'title', // title | play | pause | level | win
    seedBase: seedParam !== null ? seedParam : String((Math.random() * 1e9) | 0),
    levelIdx: 0, maze: null, theme: LEVELS[0], tile: 60,
    explored: null, seenGate: false,
    stars: [], gate: { x: 0, y: 0 }, start: { x: 0, y: 0 },
    player: { x: 0, y: 0, px: 0.5, py: 0.5, fx: 1, fy: 0, target: null, queue: [] },
    shade: { x: 0, y: 0, px: 0.5, py: 0.5, target: null, spawn: { x: 0, y: 0 } },
    checkpoint: { x: 0, y: 0 },
    steps: 0, starsTotal: 0, elapsed: 0, stamina: 100, hints: 3,
    hintPath: null, hintUntil: 0, crumbs: new Set(),
    particles: [], floaters: [], fireflies: [],
    flash: 0, shake: 0, invulnUntil: 0, bumpAt: 0, lockedAt: 0,
    keys: [], camX: 0, camY: 0, toastTimer: 0, animT: 0,
  };

  function idx(x, y) { return y * G.maze.cols + x; }
  function starsGot() { return G.stars.filter(function (s) { return s.got; }).length; }
  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = sec - m * 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }
  function toast(msg, ms) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(G.toastTimer);
    G.toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, ms || 2600);
  }
  function floater(x, y, text, color) {
    G.floaters.push({ x: x, y: y, text: text, color: color || '#ffe6ae', born: G.animT });
  }
  function burst(x, y, color, n) {
    for (var i = 0; i < (n || 22); i++) {
      var a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 2.2;
      G.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.7,
        born: G.animT, life: 0.7 + Math.random() * 0.7, color: color, r: 1.6 + Math.random() * 2.6 });
    }
  }

  // Mark every corridor cell within `depth` steps of (cx, cy) as charted.
  function revealAround(cx, cy, depth) {
    var dist = MZ.distances(G.maze, cx, cy);
    for (var i = 0; i < dist.length; i++) {
      if (dist[i] !== -1 && dist[i] <= depth) G.explored[i] = 1;
    }
    if (G.explored[idx(G.gate.x, G.gate.y)]) G.seenGate = true;
  }
  // Chart a band of cells around a path (used to stage screenshots by
  // simulating a route the moth has already flown).
  function revealBand(cells, radius) {
    cells.forEach(function (c) {
      for (var y = Math.max(0, c.y - radius); y <= Math.min(G.maze.rows - 1, c.y + radius); y++) {
        for (var x = Math.max(0, c.x - radius); x <= Math.min(G.maze.cols - 1, c.x + radius); x++) {
          if (Math.hypot(x - c.x, y - c.y) <= radius + 0.4) G.explored[idx(x, y)] = 1;
        }
      }
    });
    if (G.explored[idx(G.gate.x, G.gate.y)]) G.seenGate = true;
  }

  function setupLevel(levelIdx) {
    var cfg = LEVELS[levelIdx];
    G.levelIdx = levelIdx;
    G.theme = cfg;
    G.tile = cfg.tile;
    var rng = LC.mulberry32(LC.hashSeed(G.seedBase + ':depth:' + levelIdx));
    G.maze = MZ.generate(cfg.cols, cfg.rows, rng, 0.09);
    G.start = { x: 0, y: cfg.rows - 1 };
    var dist = MZ.distances(G.maze, G.start.x, G.start.y);
    var maxDist = 0, gateIdx = 0;
    for (var i = 0; i < dist.length; i++) if (dist[i] > maxDist) { maxDist = dist[i]; gateIdx = i; }
    G.gate = { x: gateIdx % cfg.cols, y: (gateIdx / cfg.cols) | 0 };

    // Three ink-stars: far from the start and spread away from each other
    // and from the gate, with a little seeded jitter.
    var candidates = [];
    for (var j = 0; j < dist.length; j++) {
      var cx = j % cfg.cols, cy = (j / cfg.cols) | 0;
      if (dist[j] >= maxDist * 0.32 && j !== gateIdx && dist[j] > 4) {
        candidates.push({ x: cx, y: cy, d: dist[j], jitter: rng() * 6 });
      }
    }
    G.stars = [];
    var anchors = [G.start, G.gate];
    while (G.stars.length < 3 && candidates.length) {
      var best = null, bestScore = -1;
      candidates.forEach(function (c) {
        var spread = Math.min.apply(null, anchors.map(function (a) {
          return Math.hypot(c.x - a.x, c.y - a.y);
        }));
        var score = spread * 2 + c.d * 0.35 + c.jitter;
        if (score > bestScore) { bestScore = score; best = c; }
      });
      G.stars.push({ x: best.x, y: best.y, got: false });
      anchors.push(best);
      candidates = candidates.filter(function (c) { return c !== best; });
    }

    // The shade spawns deep in the maze, well away from the start.
    var shadeCell = G.gate, shadeScore = -1;
    for (var k = 0; k < dist.length; k++) {
      var sx = k % cfg.cols, sy = (k / cfg.cols) | 0;
      if (dist[k] < maxDist * 0.45 || k === gateIdx) continue;
      if (G.stars.some(function (s) { return s.x === sx && s.y === sy; })) continue;
      var score2 = dist[k] + rng() * 8;
      if (score2 > shadeScore) { shadeScore = score2; shadeCell = { x: sx, y: sy }; }
    }
    G.shade = { x: shadeCell.x, y: shadeCell.y, px: shadeCell.x + 0.5, py: shadeCell.y + 0.5,
                target: null, spawn: { x: shadeCell.x, y: shadeCell.y } };

    G.explored = new Uint8Array(cfg.cols * cfg.rows);
    G.seenGate = false;
    G.crumbs = new Set();
    G.hintPath = null;
    G.hints = 3;
    G.stamina = 100;
    G.checkpoint = { x: G.start.x, y: G.start.y };
    G.player = { x: G.start.x, y: G.start.y, px: G.start.x + 0.5, py: G.start.y + 0.5,
                 fx: 1, fy: 0, target: null, queue: [] };
    G.particles = []; G.floaters = [];
    G.fireflies = [];
    for (var f = 0; f < 46; f++) {
      G.fireflies.push({ x: rng() * cfg.cols, y: rng() * cfg.rows,
        phase: rng() * Math.PI * 2, speed: 0.25 + rng() * 0.6 });
    }
    revealAround(G.start.x, G.start.y, 3);
    el['depth-name'].textContent = cfg.name;
  }

  function resetRun() {
    G.steps = 0; G.starsTotal = 0; G.elapsed = 0;
    setupLevel(0);
  }

  // ---------- screenshot staging (?shot=title|play|gate|win) ----------
  // Stages a rich, honest game state through the same state the real game
  // uses: a flown route charted on the map, stars collected, the shade
  // mid-patrol, a hint thread lit. Gameplay then holds still for the shot.
  function stageShot(kind) {
    if (kind === 'title') {
      setupLevel(0);
      var route = [{ x: G.start.x, y: G.start.y }].concat(
        MZ.path(G.maze, G.start.x, G.start.y, G.gate.x, G.gate.y) || []);
      revealBand(route, 2);
      G.stars.forEach(function (s) { revealAround(s.x, s.y, 2); });
      var at = route[Math.min(5, route.length - 1)];
      placePlayer(at.x, at.y);
      revealAround(at.x, at.y, 3);
      G.mode = 'title';
    } else if (kind === 'play') {
      setupLevel(1);
      var route2 = [{ x: G.start.x, y: G.start.y }].concat(
        MZ.path(G.maze, G.start.x, G.start.y, G.gate.x, G.gate.y) || []);
      var at2 = pickRouteCell(route2, 0.52);
      revealBand(route2.slice(0, Math.floor(route2.length * 0.7)), 2);
      G.stars[0].got = true; G.stars[1].got = true; G.starsTotal = 2;
      G.stars.forEach(function (s) { revealAround(s.x, s.y, 2); });
      placePlayer(at2.x, at2.y);
      revealAround(at2.x, at2.y, 3);
      route2.forEach(function (c, i) { if (i % 6 === 3) G.crumbs.add(idx(c.x, c.y)); });
      placeShadeNear(at2, 3);
      lightHint();
      G.elapsed = 107.3; G.steps = 86; G.stamina = 68; G.hints = 2;
      G.mode = 'play';
      toast('Two ink-stars charted — one remains. The shade is near…', 60000);
    } else if (kind === 'gate') {
      setupLevel(2);
      var route3 = [{ x: G.start.x, y: G.start.y }].concat(
        MZ.path(G.maze, G.start.x, G.start.y, G.gate.x, G.gate.y) || []);
      revealBand(route3, 2);
      G.stars.forEach(function (s) { s.got = true; revealAround(s.x, s.y, 2); });
      G.starsTotal = 8;
      var at3 = route3[Math.max(0, route3.length - 3)];
      placePlayer(at3.x, at3.y);
      revealAround(at3.x, at3.y, 3);
      G.seenGate = true;
      route3.forEach(function (c, i) { if (i % 7 === 2) G.crumbs.add(idx(c.x, c.y)); });
      placeShadeNear(at3, 5);
      lightHint();
      G.elapsed = 238.6; G.steps = 214; G.stamina = 82; G.hints = 1;
      G.mode = 'play';
      toast('The Dawn Gate is unlocked ✦', 60000);
    } else if (kind === 'win') {
      setupLevel(2);
      var route4 = [{ x: G.start.x, y: G.start.y }].concat(
        MZ.path(G.maze, G.start.x, G.start.y, G.gate.x, G.gate.y) || []);
      revealBand(route4, 2);
      G.stars.forEach(function (s) { s.got = true; revealAround(s.x, s.y, 2); });
      G.starsTotal = 9;
      placePlayer(G.gate.x, G.gate.y);
      revealAround(G.gate.x, G.gate.y, 3);
      G.seenGate = true;
      G.elapsed = 204.8; G.steps = 231; G.stamina = 100; G.hints = 2;
      showWin();
    }
    hideOverlays();
    if (kind === 'title') el['overlay-title'].classList.remove('hidden');
    if (kind === 'win') el['overlay-win'].classList.remove('hidden');
  }

  // A route cell near the given fraction that also sits mid-maze, so the
  // staged camera frames corridors on every side.
  function pickRouteCell(route, frac) {
    var target = route.length * frac, best = route[0], bestScore = Infinity;
    route.forEach(function (c, i) {
      var score = Math.abs(i - target) * 0.7 +
        Math.abs(c.y - G.maze.rows / 2) * 7 + Math.abs(c.x - G.maze.cols / 2) * 2;
      if (score < bestScore) { bestScore = score; best = c; }
    });
    return best;
  }
  function placePlayer(x, y) {
    G.player.x = x; G.player.y = y;
    G.player.px = x + 0.5; G.player.py = y + 0.5;
    G.player.target = null; G.player.queue = [];
    G.checkpoint = { x: x, y: y };
  }
  function placeShadeNear(cell, stepsAway) {
    var dist = MZ.distances(G.maze, cell.x, cell.y);
    for (var i = 0; i < dist.length; i++) {
      if (dist[i] === stepsAway && G.explored[i]) {
        G.shade.x = i % G.maze.cols; G.shade.y = (i / G.maze.cols) | 0;
        G.shade.px = G.shade.x + 0.5; G.shade.py = G.shade.y + 0.5;
        G.shade.target = null;
        return;
      }
    }
  }
  function lightHint() {
    var target = nearestObjective();
    if (!target) return;
    var p = MZ.path(G.maze, G.player.x, G.player.y, target.x, target.y);
    if (p) {
      G.hintPath = [{ x: G.player.x, y: G.player.y }].concat(p);
      G.hintUntil = Infinity;
    }
  }
  function nearestObjective() {
    var open = G.stars.filter(function (s) { return !s.got; });
    if (!open.length) return G.gate;
    var dist = MZ.distances(G.maze, G.player.x, G.player.y);
    open.sort(function (a, b) { return dist[idx(a.x, a.y)] - dist[idx(b.x, b.y)]; });
    return open[0];
  }
  function hideOverlays() {
    ['overlay-title', 'overlay-pause', 'overlay-level', 'overlay-win'].forEach(function (id) {
      el[id].classList.add('hidden');
    });
  }

  // ---------- flow ----------
  function startRun() {
    LC.audio.unlock();
    if (G.mode === 'win') G.seedBase = String((Math.random() * 1e9) | 0);
    resetRun();
    hideOverlays();
    G.mode = 'play';
    toast('Chart the ' + G.theme.short + ' — find 3 ink-stars ✦');
  }
  function completeLevel() {
    LC.audio.play('descend');
    burst(G.gate.x + 0.5, G.gate.y + 0.5, '#7fe3c0', 40);
    if (G.levelIdx >= LEVELS.length - 1) { showWin(); return; }
    G.mode = 'level';
    el['level-done-eyebrow'].textContent = 'Depth charted · ' + starsGot() + ' ink-stars';
    el['level-done-title'].textContent = G.theme.short;
    el['level-done-stats'].textContent =
      'Time ' + fmtTime(G.elapsed) + ' · ' + G.steps + ' steps · ' + G.starsTotal + ' ink-stars so far';
    hideOverlays();
    el['overlay-level'].classList.remove('hidden');
    setTimeout(function () {
      if (G.mode !== 'level') return;
      setupLevel(G.levelIdx + 1);
      hideOverlays();
      G.mode = 'play';
      toast(G.theme.name + ' — the shade is faster here');
    }, 1900);
  }
  function rating() {
    if (G.elapsed <= 215) return 'S';
    if (G.elapsed <= 300) return 'A';
    if (G.elapsed <= 430) return 'B';
    return 'C';
  }
  function showWin() {
    G.mode = 'win';
    LC.audio.play('win');
    el['win-rating'].textContent = rating();
    el['win-stats'].innerHTML =
      '<div><b>' + fmtTime(G.elapsed) + '</b><span>total time</span></div>' +
      '<div><b>' + G.steps + '</b><span>steps</span></div>' +
      '<div><b>' + G.starsTotal + ' ✦</b><span>ink-stars</span></div>';
    hideOverlays();
    el['overlay-win'].classList.remove('hidden');
  }
  function togglePause() {
    if (G.mode === 'play') {
      G.mode = 'pause';
      el['overlay-pause'].classList.remove('hidden');
    } else if (G.mode === 'pause') {
      G.mode = 'play';
      el['overlay-pause'].classList.add('hidden');
    }
  }
  function restartLevel() {
    G.starsTotal -= starsGot();
    setupLevel(G.levelIdx);
    toast('Depth redrawn — the parchment is blank again');
  }

  // ---------- input ----------
  var KEY_DIRS = {
    ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
    ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
  };
  document.addEventListener('keydown', function (e) {
    if (KEY_DIRS[e.code] || e.code === 'Space') e.preventDefault();
    LC.audio.unlock();
    if (e.repeat) return;
    if (KEY_DIRS[e.code]) {
      G.keys = G.keys.filter(function (k) { return k !== e.code; });
      G.keys.push(e.code);
      G.player.queue = [];
    } else if (e.code === 'Enter' || e.code === 'Space') {
      if (G.mode === 'title' || G.mode === 'win') startRun();
    } else if (e.code === 'KeyP' || e.code === 'Escape') {
      if (G.mode === 'play' || G.mode === 'pause') togglePause();
    } else if (e.code === 'KeyM') {
      toast(LC.audio.toggleMute() ? 'Sound off' : 'Sound on', 1400);
    } else if (G.mode === 'play' && e.code === 'KeyH') {
      spendHint();
    } else if (G.mode === 'play' && e.code === 'KeyB') {
      toggleCrumb(G.player.x, G.player.y);
    } else if (G.mode === 'play' && e.code === 'KeyR') {
      restartLevel();
    }
  });
  document.addEventListener('keyup', function (e) {
    G.keys = G.keys.filter(function (k) { return k !== e.code; });
  });
  var sprintHeld = false;
  document.addEventListener('keydown', function (e) {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') sprintHeld = true;
  });
  document.addEventListener('keyup', function (e) {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') sprintHeld = false;
  });

  function screenToCell(ev) {
    var rect = canvas.getBoundingClientRect();
    var sx = (ev.clientX - rect.left) * (VIEW_W / rect.width);
    var sy = (ev.clientY - rect.top) * (VIEW_H / rect.height);
    return {
      x: Math.floor((sx + G.camX) / G.tile),
      y: Math.floor((sy + G.camY) / G.tile),
    };
  }
  canvas.addEventListener('click', function (ev) {
    LC.audio.unlock();
    if (G.mode === 'title' || G.mode === 'win') { startRun(); return; }
    if (G.mode !== 'play') return;
    var cell = screenToCell(ev);
    if (cell.x < 0 || cell.y < 0 || cell.x >= G.maze.cols || cell.y >= G.maze.rows) return;
    if (!G.explored[idx(cell.x, cell.y)]) {
      toast('That parchment is still blank — chart it on foot first');
      return;
    }
    var p = MZ.path(G.maze, G.player.x, G.player.y, cell.x, cell.y, function (x, y) {
      return !!G.explored[idx(x, y)];
    });
    if (p && p.length) {
      G.player.queue = p;
      G.player.target = null;
      // Snap back to the current cell centre so the path starts cleanly.
      G.player.px = G.player.x + 0.5; G.player.py = G.player.y + 0.5;
    }
  });
  canvas.addEventListener('contextmenu', function (ev) {
    ev.preventDefault();
    if (G.mode !== 'play') return;
    var cell = screenToCell(ev);
    if (cell.x >= 0 && cell.y >= 0 && cell.x < G.maze.cols && cell.y < G.maze.rows &&
        G.explored[idx(cell.x, cell.y)]) {
      toggleCrumb(cell.x, cell.y);
    } else {
      toggleCrumb(G.player.x, G.player.y);
    }
  });
  ['overlay-title', 'overlay-win'].forEach(function (id) {
    el[id].addEventListener('click', function () {
      if (G.mode === 'title' || G.mode === 'win') startRun();
    });
  });

  function toggleCrumb(x, y) {
    var i = idx(x, y);
    if (G.crumbs.has(i)) { G.crumbs.delete(i); toast('Breadcrumb picked up', 1400); }
    else { G.crumbs.add(i); LC.audio.play('crumb'); toast('Breadcrumb dropped', 1400); }
  }
  function spendHint() {
    if (G.hints <= 0) { toast('No hint threads left in this depth'); return; }
    var target = nearestObjective();
    var p = MZ.path(G.maze, G.player.x, G.player.y, target.x, target.y);
    if (!p) return;
    G.hints--;
    G.hintPath = [{ x: G.player.x, y: G.player.y }].concat(p);
    G.hintUntil = performance.now() + 4500;
    LC.audio.play('hint');
    toast(starsGot() >= 3 ? 'The thread pulls toward the Dawn Gate'
                          : 'The thread pulls toward an ink-star ✦');
  }

  // ---------- update ----------
  function dirBetween(x, y, nx, ny) {
    for (var i = 0; i < 4; i++) {
      var d = MZ.DIRS[i];
      if (x + d.dx === nx && y + d.dy === ny) return d;
    }
    return null;
  }
  function canStep(x, y, dx, dy) {
    var d = dirBetween(x, y, x + dx, y + dy);
    if (!d) return false;
    var nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= G.maze.cols || ny >= G.maze.rows) return false;
    return MZ.open(G.maze, x, y, d);
  }

  function onEnterCell(x, y) {
    G.steps++;
    revealAround(x, y, 3);
    LC.audio.play('step');
    G.stars.forEach(function (s) {
      if (!s.got && s.x === x && s.y === y) {
        s.got = true;
        G.starsTotal++;
        G.checkpoint = { x: x, y: y };
        burst(x + 0.5, y + 0.5, '#ffd968', 30);
        floater(x + 0.5, y + 0.1, 'ink-star ' + starsGot() + ' / 3 ✦', '#ffd968');
        if (starsGot() >= 3) {
          G.seenGate = true;
          LC.audio.play('unlock');
          toast('The Dawn Gate is unlocked ✦ — its marker is on your map');
        } else {
          LC.audio.play('star');
          toast('Ink-star charted (' + starsGot() + ' / 3)');
        }
      }
    });
    if (x === G.gate.x && y === G.gate.y) {
      if (starsGot() >= 3) {
        completeLevel();
      } else if (performance.now() - G.lockedAt > 1500) {
        G.lockedAt = performance.now();
        LC.audio.play('locked');
        toast('The Dawn Gate is sealed — ' + (3 - starsGot()) + ' ink-star(s) still missing');
      }
    }
  }

  function updatePlayer(dt) {
    var p = G.player;
    var sprinting = sprintHeld && G.stamina > 1 && (p.target || G.keys.length || p.queue.length);
    var speed = sprinting ? 6.9 : 4.4;
    if (sprinting) G.stamina = Math.max(0, G.stamina - 27 * dt);
    else G.stamina = Math.min(100, G.stamina + 17 * dt);

    var budget = speed * dt;
    var guard = 0;
    while (budget > 0 && guard++ < 8 && G.mode === 'play') {
      if (!p.target) {
        var next = null;
        if (p.queue.length) {
          var q = p.queue[0];
          if (canStep(p.x, p.y, q.x - p.x, q.y - p.y)) { next = q; p.queue.shift(); }
          else p.queue = [];
        }
        if (!next && G.keys.length) {
          var d = KEY_DIRS[G.keys[G.keys.length - 1]];
          p.fx = d[0]; p.fy = d[1];
          if (canStep(p.x, p.y, d[0], d[1])) next = { x: p.x + d[0], y: p.y + d[1] };
          else if (performance.now() - G.bumpAt > 260) {
            G.bumpAt = performance.now();
            LC.audio.play('bump');
          }
        }
        if (!next) break;
        p.target = next;
        p.fx = next.x - p.x; p.fy = next.y - p.y;
      }
      var tx = p.target.x + 0.5, ty = p.target.y + 0.5;
      var dx = tx - p.px, dy = ty - p.py;
      var distLeft = Math.hypot(dx, dy);
      if (distLeft <= budget) {
        p.px = tx; p.py = ty;
        p.x = p.target.x; p.y = p.target.y;
        p.target = null;
        budget -= distLeft;
        onEnterCell(p.x, p.y);
      } else {
        p.px += (dx / distLeft) * budget;
        p.py += (dy / distLeft) * budget;
        budget = 0;
      }
    }
  }

  function updateShade(dt) {
    var s = G.shade;
    var speed = 2.05 + G.levelIdx * 0.38;
    var budget = speed * dt;
    var guard = 0;
    while (budget > 0 && guard++ < 6) {
      if (!s.target) {
        var distToPlayer = MZ.distances(G.maze, s.x, s.y)[idx(G.player.x, G.player.y)];
        var next = null;
        if (distToPlayer !== -1 && distToPlayer <= 7) {
          var p = MZ.path(G.maze, s.x, s.y, G.player.x, G.player.y);
          if (p && p.length) next = p[0];
        }
        if (!next) {
          var ns = MZ.neighbors(G.maze, s.x, s.y);
          if (ns.length) {
            var pick = ns[(Math.random() * ns.length) | 0];
            next = { x: pick.x, y: pick.y };
          }
        }
        if (!next) break;
        s.target = next;
      }
      var tx = s.target.x + 0.5, ty = s.target.y + 0.5;
      var dx = tx - s.px, dy = ty - s.py;
      var distLeft = Math.hypot(dx, dy);
      if (distLeft <= budget) {
        s.px = tx; s.py = ty; s.x = s.target.x; s.y = s.target.y;
        s.target = null; budget -= distLeft;
      } else {
        s.px += (dx / distLeft) * budget;
        s.py += (dy / distLeft) * budget;
        budget = 0;
      }
    }
    // Caught?
    var gap = Math.hypot(s.px - G.player.px, s.py - G.player.py);
    if (gap < 0.42 && performance.now() > G.invulnUntil && G.mode === 'play') {
      G.elapsed += 10;
      G.flash = 1; G.shake = 1;
      G.invulnUntil = performance.now() + 2600;
      LC.audio.play('shade');
      floater(G.player.px, G.player.py - 0.5, '+10s — the shade!', '#c9b8ff');
      toast('The shade caught you — 10 seconds stolen, back to your checkpoint');
      placePlayer(G.checkpoint.x, G.checkpoint.y);
      revealAround(G.player.x, G.player.y, 3);
      s.x = s.spawn.x; s.y = s.spawn.y;
      s.px = s.x + 0.5; s.py = s.y + 0.5; s.target = null;
    }
  }

  function update(dt) {
    G.animT += dt;
    G.flash = Math.max(0, G.flash - dt * 1.6);
    G.shake = Math.max(0, G.shake - dt * 2.2);
    G.particles = G.particles.filter(function (pt) { return G.animT - pt.born < pt.life; });
    G.particles.forEach(function (pt) {
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy -= 0.6 * dt;
    });
    G.floaters = G.floaters.filter(function (f) { return G.animT - f.born < 1.6; });
    if (shot) return; // staged screenshot: hold the state, keep animating
    if (G.mode !== 'play') return;
    G.elapsed += dt;
    updatePlayer(dt);
    if (G.mode === 'play') updateShade(dt);
    if (G.hintPath && performance.now() > G.hintUntil) G.hintPath = null;
  }

  // ---------- rendering ----------
  function cellHash(x, y) {
    var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return h - Math.floor(h);
  }
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function star4(cx, cy, r, rot) {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var rad = i % 2 === 0 ? r : r * 0.34;
      var a = rot + (i * Math.PI) / 4;
      var px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function render() {
    var t = G.theme, tile = G.tile, maze = G.maze;
    var mazeW = maze.cols * tile, mazeH = maze.rows * tile;
    // Camera follows the moth, clamped to the maze (centred if smaller).
    var wantX = G.player.px * tile - VIEW_W / 2;
    var wantY = G.player.py * tile - VIEW_H / 2;
    G.camX += (wantX - G.camX) * 0.16;
    G.camY += (wantY - G.camY) * 0.16;
    if (shot || Math.abs(wantX - G.camX) > tile * 6) { G.camX = wantX; G.camY = wantY; }
    G.camX = mazeW <= VIEW_W ? (mazeW - VIEW_W) / 2
      : Math.max(0, Math.min(mazeW - VIEW_W, G.camX));
    G.camY = mazeH <= VIEW_H ? (mazeH - VIEW_H) / 2
      : Math.max(0, Math.min(mazeH - VIEW_H, G.camY));
    var shakeX = G.shake ? (Math.random() - 0.5) * 14 * G.shake : 0;
    var shakeY = G.shake ? (Math.random() - 0.5) * 14 * G.shake : 0;

    var bg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 80, VIEW_W / 2, VIEW_H / 2, 720);
    bg.addColorStop(0, t.deep);
    bg.addColorStop(1, '#04060f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.save();
    ctx.translate(-G.camX + shakeX, -G.camY + shakeY);

    var visDist = MZ.distances(maze, G.player.x, G.player.y);
    var now = G.animT;

    // Floor: charted corridors glow with floodwater; the rest is fog.
    for (var y = 0; y < maze.rows; y++) {
      for (var x = 0; x < maze.cols; x++) {
        var i = idx(x, y), px = x * tile, py = y * tile;
        if (!G.explored[i]) {
          ctx.fillStyle = t.fog;
          ctx.fillRect(px, py, tile, tile);
          if (cellHash(x, y) > 0.55) {
            ctx.fillStyle = 'rgba(200,210,255,0.05)';
            ctx.beginPath();
            ctx.arc(px + tile * (0.25 + cellHash(y, x) * 0.5),
                    py + tile * (0.25 + cellHash(x * 3, y) * 0.5), 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
          continue;
        }
        ctx.fillStyle = (x + y) % 2 === 0 ? t.floorA : t.floorB;
        rr(px + 1.5, py + 1.5, tile - 3, tile - 3, 9);
        ctx.fill();
        // Water shimmer: two drifting arcs per tile.
        ctx.strokeStyle = t.water;
        ctx.globalAlpha = 0.16 + 0.1 * Math.sin(now * 1.7 + cellHash(x, y) * 9);
        ctx.lineWidth = 2;
        for (var wv = 0; wv < 2; wv++) {
          var wy = py + tile * (0.34 + wv * 0.3) + Math.sin(now * 1.3 + x + wv * 2) * 2.5;
          ctx.beginPath();
          ctx.moveTo(px + tile * 0.18, wy);
          ctx.quadraticCurveTo(px + tile * 0.5, wy - 5, px + tile * 0.82, wy);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        // Lantern falloff: charted-but-distant tiles sit in dim memory.
        var vd = visDist[i];
        var dim = vd === -1 || vd > 4 ? 0.29 : vd * 0.058;
        if (dim > 0.01) {
          ctx.fillStyle = 'rgba(3,5,16,' + dim.toFixed(3) + ')';
          rr(px + 1.5, py + 1.5, tile - 3, tile - 3, 9);
          ctx.fill();
        }
      }
    }

    drawHint(tile, now);
    G.crumbs.forEach(function (i) {
      var cx = (i % maze.cols + 0.5) * tile, cy = (((i / maze.cols) | 0) + 0.5) * tile;
      ctx.fillStyle = '#ff9d6e';
      ctx.strokeStyle = 'rgba(255,190,140,0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(90,40,10,0.9)';
      ctx.beginPath(); ctx.arc(cx, cy, 2.2, 0, Math.PI * 2); ctx.fill();
    });
    G.stars.forEach(function (s) {
      if (!s.got && G.explored[idx(s.x, s.y)]) drawStar(s, tile, now);
    });
    if (G.explored[idx(G.gate.x, G.gate.y)]) drawGate(tile, now);

    drawWalls(tile);

    // Fireflies drifting over the floodwater.
    G.fireflies.forEach(function (f) {
      var fx = (f.x + Math.sin(now * f.speed + f.phase) * 0.45) * tile;
      var fy = (f.y + Math.cos(now * f.speed * 0.8 + f.phase) * 0.35) * tile;
      var tw = 0.35 + 0.65 * Math.abs(Math.sin(now * 1.4 + f.phase * 3));
      ctx.fillStyle = 'rgba(255,224,150,' + (0.5 * tw).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(fx, fy, 2.4, 0, Math.PI * 2); ctx.fill();
    });

    if (G.explored[idx(G.shade.x, G.shade.y)]) drawShade(tile, now);
    drawMoth(tile, now);

    // Sparkle particles and floating labels.
    G.particles.forEach(function (pt) {
      var age = (now - pt.born) / pt.life;
      ctx.globalAlpha = Math.max(0, 1 - age);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x * tile, pt.y * tile, pt.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    G.floaters.forEach(function (f) {
      var age = now - f.born;
      ctx.globalAlpha = Math.max(0, 1 - age / 1.6);
      ctx.font = '700 19px Georgia, serif';
      ctx.fillStyle = f.color;
      ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 6;
      ctx.fillText(f.text, f.x * tile, (f.y - age * 0.45) * tile);
      ctx.shadowBlur = 0;
    });
    ctx.globalAlpha = 1;
    ctx.restore();

    // Lantern light: warm pool around the moth, darkness at the edges.
    var lx = G.player.px * tile - G.camX + G.player.fx * 16;
    var ly = G.player.py * tile - G.camY + G.player.fy * 10;
    var glow = ctx.createRadialGradient(lx, ly, 10, lx, ly, 330);
    glow.addColorStop(0, 'rgba(255,196,96,0.20)');
    glow.addColorStop(0.45, 'rgba(255,176,80,0.07)');
    glow.addColorStop(1, 'rgba(255,176,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    var dark = ctx.createRadialGradient(lx, ly, 250, lx, ly, 760);
    dark.addColorStop(0, 'rgba(2,3,10,0)');
    dark.addColorStop(1, 'rgba(2,3,10,0.40)');
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    if (G.flash > 0) {
      ctx.fillStyle = 'rgba(150,90,255,' + (G.flash * 0.34).toFixed(3) + ')';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  function drawWalls(tile) {
    var t = G.theme, maze = G.maze, thick = 15;
    function segment(x1, y1, x2, y2, lit) {
      ctx.globalAlpha = lit ? 1 : 0.24;
      ctx.lineCap = 'round';
      ctx.strokeStyle = t.wallSide;
      ctx.lineWidth = thick;
      ctx.beginPath(); ctx.moveTo(x1, y1 + 6); ctx.lineTo(x2, y2 + 6); ctx.stroke();
      ctx.strokeStyle = t.wall;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = t.wallTop;
      ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(x1, y1 - 4.5); ctx.lineTo(x2, y2 - 4.5); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (var y = 0; y < maze.rows; y++) {
      for (var x = 0; x < maze.cols; x++) {
        var cell = maze.cells[idx(x, y)];
        var here = !!G.explored[idx(x, y)];
        var px = x * tile, py = y * tile;
        if (cell & MZ.N) {
          segment(px, py, px + tile, py, here || (y > 0 && !!G.explored[idx(x, y - 1)]));
        }
        if (cell & MZ.W) {
          segment(px, py, px, py + tile, here || (x > 0 && !!G.explored[idx(x - 1, y)]));
        }
        if (x === maze.cols - 1 && (cell & MZ.E)) segment(px + tile, py, px + tile, py + tile, here);
        if (y === maze.rows - 1 && (cell & MZ.S)) segment(px, py + tile, px + tile, py + tile, here);
      }
    }
  }

  function drawHint(tile, now) {
    if (!G.hintPath || G.hintPath.length < 2) return;
    var fade = G.hintUntil === Infinity ? 1
      : Math.min(1, (G.hintUntil - performance.now()) / 900);
    if (fade <= 0) return;
    ctx.save();
    ctx.globalAlpha = 0.9 * fade;
    ctx.strokeStyle = '#ffd968';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.setLineDash([2, 11]);
    ctx.lineDashOffset = -now * 46;
    ctx.shadowColor = 'rgba(255,200,80,0.95)';
    ctx.shadowBlur = 11;
    ctx.beginPath();
    G.hintPath.forEach(function (c, i) {
      var px = (c.x + 0.5) * tile, py = (c.y + 0.5) * tile;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  function drawStar(s, tile, now) {
    var cx = (s.x + 0.5) * tile;
    var cy = (s.y + 0.5) * tile + Math.sin(now * 2.2 + s.x) * 3.5;
    var glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, tile * 0.62);
    glow.addColorStop(0, 'rgba(255,215,110,0.55)');
    glow.addColorStop(1, 'rgba(255,215,110,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, tile * 0.62, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd968';
    ctx.shadowColor = 'rgba(255,200,70,0.9)';
    ctx.shadowBlur = 16;
    star4(cx, cy, tile * 0.3, now * 0.9 + s.x);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff6da';
    star4(cx, cy, tile * 0.15, now * 0.9 + s.x);
    ctx.fill();
  }

  function drawGate(tile, now) {
    var unlocked = starsGot() >= 3;
    var cx = (G.gate.x + 0.5) * tile, base = (G.gate.y + 0.94) * tile;
    var w = tile * 0.72, h = tile * 0.8;
    if (unlocked) {
      var glow = ctx.createRadialGradient(cx, base - h / 2, 4, cx, base - h / 2, tile * 1.5);
      glow.addColorStop(0, 'rgba(127,227,192,0.5)');
      glow.addColorStop(1, 'rgba(127,227,192,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(cx, base - h / 2, tile * 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.save();
      ctx.strokeStyle = 'rgba(180,255,225,0.5)';
      ctx.lineWidth = 2.4;
      for (var r = 0; r < 8; r++) {
        var a = now * 0.5 + (r * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * w * 0.62, base - h / 2 + Math.sin(a) * h * 0.55);
        ctx.lineTo(cx + Math.cos(a) * w * 0.95, base - h / 2 + Math.sin(a) * h * 0.85);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Arch: pillars, lintel, and the door itself.
    ctx.fillStyle = '#4a4478';
    rr(cx - w / 2 - 7, base - h, 12, h, 5); ctx.fill();
    rr(cx + w / 2 - 5, base - h, 12, h, 5); ctx.fill();
    ctx.fillStyle = '#6a5f9e';
    rr(cx - w / 2 - 11, base - h - 8, w + 22, 12, 6); ctx.fill();
    var door = ctx.createLinearGradient(cx, base - h, cx, base);
    if (unlocked) { door.addColorStop(0, '#8ff0cd'); door.addColorStop(0.55, '#35bd92'); door.addColorStop(1, '#177a5c'); }
    else { door.addColorStop(0, '#4a4a72'); door.addColorStop(1, '#26264a'); }
    ctx.fillStyle = door;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, base);
    ctx.lineTo(cx - w / 2, base - h + w / 2);
    ctx.arc(cx, base - h + w / 2, w / 2, Math.PI, 0);
    ctx.lineTo(cx + w / 2, base);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = unlocked ? '#e6fff4' : '#8a86b8';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    // Inner arch line so the doorway reads at a glance.
    ctx.strokeStyle = unlocked ? 'rgba(230,255,244,0.75)' : 'rgba(160,155,205,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2 + 7, base - 2);
    ctx.lineTo(cx - w / 2 + 7, base - h + w / 2);
    ctx.arc(cx, base - h + w / 2, w / 2 - 7, Math.PI, 0);
    ctx.lineTo(cx + w / 2 - 7, base - 2);
    ctx.stroke();
    if (unlocked) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      star4(cx, base - h * 0.52, 11 + Math.sin(now * 3) * 2, now * 1.4);
      ctx.fill();
    } else {
      // Chains and a padlock.
      ctx.strokeStyle = '#c8c4e8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - w / 2, base - h * 0.78); ctx.lineTo(cx + w / 2, base - h * 0.3);
      ctx.moveTo(cx + w / 2, base - h * 0.78); ctx.lineTo(cx - w / 2, base - h * 0.3);
      ctx.stroke();
      ctx.fillStyle = '#ffd968';
      rr(cx - 9, base - h * 0.58, 18, 15, 4); ctx.fill();
      ctx.strokeStyle = '#ffd968';
      ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.arc(cx, base - h * 0.58, 7, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = '#5d4a12';
      ctx.beginPath(); ctx.arc(cx, base - h * 0.58 + 7, 3, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawShade(tile, now) {
    var cx = G.shade.px * tile;
    var cy = G.shade.py * tile + Math.sin(now * 2.6) * 3;
    var r = tile * 0.34;
    var glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, r * 2.1);
    glow.addColorStop(0, 'rgba(90,70,190,0.42)');
    glow.addColorStop(1, 'rgba(90,70,190,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, r * 2.1, 0, Math.PI * 2); ctx.fill();
    // Wispy body with a ragged hem.
    ctx.fillStyle = '#14102b';
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.18, r, Math.PI, 0);
    var teeth = 6;
    for (var i = 0; i <= teeth; i++) {
      var tx = cx + r - (2 * r * i) / teeth;
      var ty = cy + r * 0.92 + Math.sin(now * 5 + i * 1.7) * 4 - (i % 2 ? 7 : 0);
      ctx.lineTo(tx, ty);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,130,255,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Eyes track the moth.
    var look = Math.atan2(G.player.py - G.shade.py, G.player.px - G.shade.px);
    var ex = Math.cos(look) * 3.4, ey = Math.sin(look) * 2.4;
    [-0.36, 0.36].forEach(function (off) {
      ctx.fillStyle = '#c9b8ff';
      ctx.shadowColor = 'rgba(170,140,255,0.95)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.ellipse(cx + off * r + ex, cy - r * 0.28 + ey, 4.6, 6.4, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.shadowBlur = 0;
  }

  function drawMoth(tile, now) {
    var p = G.player;
    if (performance.now() < G.invulnUntil && Math.floor(now * 9) % 2 === 0 && !shot) {
      ctx.globalAlpha = 0.45;
    }
    var cx = p.px * tile, cy = p.py * tile + Math.sin(now * 3.2) * 2.6;
    var flip = p.fx < 0 ? -1 : 1;
    var flap = Math.sin(now * 17) * 0.55;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(flip, 1);
    // Wings.
    [-1, 1].forEach(function (side) {
      ctx.save();
      ctx.rotate(side * (0.5 + flap * 0.5));
      var wing = ctx.createRadialGradient(0, 0, 2, -14, side * 10, 30);
      wing.addColorStop(0, 'rgba(255,243,214,0.96)');
      wing.addColorStop(1, 'rgba(240,196,130,0.75)');
      ctx.fillStyle = wing;
      ctx.beginPath();
      ctx.ellipse(-12, side * 10, 16, 8.6, side * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(190,140,80,0.6)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(190,120,60,0.55)';
      ctx.beginPath(); ctx.arc(-18, side * 13, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
    // Body and head.
    ctx.fillStyle = '#f7e3bc';
    ctx.beginPath(); ctx.ellipse(0, 2, 9.5, 12.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath(); ctx.arc(3, -11, 8.6, 0, Math.PI * 2); ctx.fill();
    // Antennae with feathery tips.
    ctx.strokeStyle = '#caa06a';
    ctx.lineWidth = 2;
    [-1, 1].forEach(function (side) {
      ctx.beginPath();
      ctx.moveTo(4, -18);
      ctx.quadraticCurveTo(10 + side * 5, -27, 15 + side * 8, -25 + Math.sin(now * 4 + side) * 1.6);
      ctx.stroke();
      ctx.fillStyle = '#ffd968';
      ctx.beginPath(); ctx.arc(15 + side * 8, -25 + Math.sin(now * 4 + side) * 1.6, 2.6, 0, Math.PI * 2); ctx.fill();
    });
    // Eyes and blush.
    ctx.fillStyle = '#33241a';
    ctx.beginPath(); ctx.arc(7.5, -11, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,150,130,0.65)';
    ctx.beginPath(); ctx.arc(9.5, -6.5, 3.2, 0, Math.PI * 2); ctx.fill();
    // The lantern, swinging ahead.
    var swing = Math.sin(now * 3.2) * 3;
    var lx = 19 + swing * 0.4, ly = 4 + Math.abs(swing) * 0.5;
    ctx.strokeStyle = '#8a6a3a';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(7, -2); ctx.quadraticCurveTo(15, -4, lx, ly - 9); ctx.stroke();
    var lampGlow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 42);
    lampGlow.addColorStop(0, 'rgba(255,220,140,0.85)');
    lampGlow.addColorStop(1, 'rgba(255,190,80,0)');
    ctx.fillStyle = lampGlow;
    ctx.beginPath(); ctx.arc(lx, ly, 42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5d4a22';
    rr(lx - 6.5, ly - 9, 13, 4.5, 2); ctx.fill();
    rr(lx - 6.5, ly + 5, 13, 4.5, 2); ctx.fill();
    ctx.fillStyle = '#ffdf94';
    ctx.shadowColor = 'rgba(255,205,100,1)';
    ctx.shadowBlur = 18;
    rr(lx - 5, ly - 5, 10, 10.5, 3); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff8e2';
    ctx.beginPath(); ctx.arc(lx, ly, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // ---------- parchment map ----------
  function renderMap() {
    var maze = G.maze;
    var W = mapCanvas.width, H = mapCanvas.height;
    mapCtx.clearRect(0, 0, W, H);
    var cell = Math.min(W / maze.cols, H / maze.rows);
    var ox = (W - cell * maze.cols) / 2, oy = (H - cell * maze.rows) / 2;
    var charted = 0;
    for (var y = 0; y < maze.rows; y++) {
      for (var x = 0; x < maze.cols; x++) {
        var i = idx(x, y);
        if (!G.explored[i]) {
          mapCtx.fillStyle = 'rgba(120,92,45,0.13)';
          mapCtx.beginPath();
          mapCtx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, 1.3, 0, Math.PI * 2);
          mapCtx.fill();
          continue;
        }
        charted++;
        mapCtx.fillStyle = (x + y) % 2 === 0 ? 'rgba(146,110,52,0.20)' : 'rgba(146,110,52,0.12)';
        mapCtx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
      }
    }
    // Ink walls around charted cells.
    mapCtx.strokeStyle = '#5d4a22';
    mapCtx.lineWidth = 2;
    mapCtx.lineCap = 'round';
    for (var y2 = 0; y2 < maze.rows; y2++) {
      for (var x2 = 0; x2 < maze.cols; x2++) {
        if (!G.explored[idx(x2, y2)]) continue;
        var walls = maze.cells[idx(x2, y2)];
        var px = ox + x2 * cell, py = oy + y2 * cell;
        mapCtx.beginPath();
        if (walls & MZ.N) { mapCtx.moveTo(px, py); mapCtx.lineTo(px + cell, py); }
        if (walls & MZ.S) { mapCtx.moveTo(px, py + cell); mapCtx.lineTo(px + cell, py + cell); }
        if (walls & MZ.W) { mapCtx.moveTo(px, py); mapCtx.lineTo(px, py + cell); }
        if (walls & MZ.E) { mapCtx.moveTo(px + cell, py); mapCtx.lineTo(px + cell, py + cell); }
        mapCtx.stroke();
      }
    }
    function dot(cx, cy, r, fill, ring) {
      mapCtx.fillStyle = fill;
      mapCtx.beginPath(); mapCtx.arc(cx, cy, r, 0, Math.PI * 2); mapCtx.fill();
      if (ring) {
        mapCtx.strokeStyle = ring; mapCtx.lineWidth = 1.8;
        mapCtx.beginPath(); mapCtx.arc(cx, cy, r + 2.2, 0, Math.PI * 2); mapCtx.stroke();
      }
    }
    G.crumbs.forEach(function (i) {
      dot(ox + ((i % maze.cols) + 0.5) * cell, oy + (((i / maze.cols) | 0) + 0.5) * cell,
          3, '#e06a2e');
    });
    G.stars.forEach(function (s) {
      if (!s.got && G.explored[idx(s.x, s.y)]) {
        mapCtx.fillStyle = '#c98f12';
        mapCtx.font = '700 ' + Math.max(11, cell) + 'px Georgia, serif';
        mapCtx.textAlign = 'center';
        mapCtx.textBaseline = 'middle';
        mapCtx.fillText('✦', ox + (s.x + 0.5) * cell, oy + (s.y + 0.56) * cell);
      }
    });
    if (G.seenGate || starsGot() >= 3) {
      var gx = ox + (G.gate.x + 0.5) * cell, gy = oy + (G.gate.y + 0.5) * cell;
      mapCtx.fillStyle = starsGot() >= 3 ? '#1d9e76' : '#7a6a45';
      mapCtx.beginPath();
      mapCtx.moveTo(gx, gy - cell * 0.42);
      mapCtx.lineTo(gx + cell * 0.36, gy);
      mapCtx.lineTo(gx, gy + cell * 0.42);
      mapCtx.lineTo(gx - cell * 0.36, gy);
      mapCtx.closePath(); mapCtx.fill();
    }
    if (G.explored[idx(G.shade.x, G.shade.y)]) {
      dot(ox + G.shade.px * cell, oy + G.shade.py * cell, 4.4, '#241d45', 'rgba(90,70,160,0.7)');
    }
    var pulse = 1 + Math.sin(G.animT * 4) * 0.18;
    dot(ox + G.player.px * cell, oy + G.player.py * cell, 4.6 * pulse, '#fff8e2', '#c98f12');
    el['map-pct'].textContent =
      Math.round((charted / (maze.cols * maze.rows)) * 100) + '% charted';
  }

  // ---------- HUD ----------
  function renderHud() {
    el['hud-time'].textContent = fmtTime(G.elapsed);
    el['hud-steps'].textContent = String(G.steps);
    var got = starsGot();
    el['hud-stars'].innerHTML = [0, 1, 2].map(function (i) {
      return '<span class="' + (i < got ? 'got' : '') + '">✦</span>';
    }).join(' ');
    el['hud-hints'].textContent = '🧵 × ' + G.hints;
    el['stamina-fill'].style.width = G.stamina.toFixed(1) + '%';
  }

  // ---------- main loop ----------
  var lastTs = performance.now();
  function frame(ts) {
    var dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    render();
    renderMap();
    renderHud();
    requestAnimationFrame(frame);
  }

  if (shot) stageShot(shot);
  else { resetRun(); G.mode = 'title'; }
  // Start the camera already framed on the moth.
  G.camX = G.player.px * G.tile - VIEW_W / 2;
  G.camY = G.player.py * G.tile - VIEW_H / 2;
  requestAnimationFrame(frame);
})();
