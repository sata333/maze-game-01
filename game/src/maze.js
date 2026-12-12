// Maze generation and pathfinding for The Lantern Cartographer.
//
// A maze is a grid of cells; each cell carries a wall bitmask
// (N=1, E=2, S=4, W=8). Generation is an iterative recursive-backtracker
// carve followed by "braiding" — knocking through a few extra walls so
// the labyrinth has loops to escape the shade through. All randomness
// comes from the caller's seeded RNG, so a seed fully determines a maze.
(function () {
  'use strict';

  var N = 1, E = 2, S = 4, W = 8;
  var DIRS = [
    { dx: 0, dy: -1, bit: N, opp: S, name: 'north' },
    { dx: 1, dy: 0, bit: E, opp: W, name: 'east' },
    { dx: 0, dy: 1, bit: S, opp: N, name: 'south' },
    { dx: -1, dy: 0, bit: W, opp: E, name: 'west' },
  ];

  function generate(cols, rows, rng, braidChance) {
    var cells = new Uint8Array(cols * rows).fill(N | E | S | W);
    var visited = new Uint8Array(cols * rows);
    var stack = [0];
    visited[0] = 1;
    while (stack.length) {
      var cur = stack[stack.length - 1];
      var cx = cur % cols, cy = (cur / cols) | 0;
      var options = [];
      for (var i = 0; i < 4; i++) {
        var d = DIRS[i];
        var nx = cx + d.dx, ny = cy + d.dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        if (!visited[ny * cols + nx]) options.push(d);
      }
      if (!options.length) { stack.pop(); continue; }
      var dir = options[(rng() * options.length) | 0];
      var next = (cy + dir.dy) * cols + (cx + dir.dx);
      cells[cur] &= ~dir.bit;
      cells[next] &= ~dir.opp;
      visited[next] = 1;
      stack.push(next);
    }
    // Braid: remove some interior walls to create loops.
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var idx = y * cols + x;
        if (x + 1 < cols && (cells[idx] & E) && rng() < braidChance) {
          cells[idx] &= ~E; cells[idx + 1] &= ~W;
        }
        if (y + 1 < rows && (cells[idx] & S) && rng() < braidChance) {
          cells[idx] &= ~S; cells[idx + cols] &= ~N;
        }
      }
    }
    return { cols: cols, rows: rows, cells: cells };
  }

  function open(maze, x, y, dir) {
    return !(maze.cells[y * maze.cols + x] & dir.bit);
  }

  function neighbors(maze, x, y) {
    var out = [];
    for (var i = 0; i < 4; i++) {
      var d = DIRS[i];
      var nx = x + d.dx, ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
      if (open(maze, x, y, d)) out.push({ x: nx, y: ny, dir: d });
    }
    return out;
  }

  // Breadth-first distances from (sx, sy). `passable(x, y)` may veto cells
  // (used to restrict auto-walk to already-charted tiles). Returns an
  // Int32Array of distances, -1 for unreachable.
  function distances(maze, sx, sy, passable) {
    var dist = new Int32Array(maze.cols * maze.rows).fill(-1);
    var queue = [sy * maze.cols + sx];
    dist[queue[0]] = 0;
    for (var head = 0; head < queue.length; head++) {
      var cur = queue[head];
      var cx = cur % maze.cols, cy = (cur / maze.cols) | 0;
      var ns = neighbors(maze, cx, cy);
      for (var i = 0; i < ns.length; i++) {
        var n = ns[i], ni = n.y * maze.cols + n.x;
        if (dist[ni] !== -1) continue;
        if (passable && !passable(n.x, n.y)) continue;
        dist[ni] = dist[cur] + 1;
        queue.push(ni);
      }
    }
    return dist;
  }

  // Shortest path as a list of {x, y} from start (exclusive) to goal
  // (inclusive), or null when unreachable.
  function path(maze, sx, sy, gx, gy, passable) {
    if (sx === gx && sy === gy) return [];
    var dist = distances(maze, gx, gy, passable);
    if (dist[sy * maze.cols + sx] === -1) return null;
    var out = [];
    var x = sx, y = sy;
    while (!(x === gx && y === gy)) {
      var here = dist[y * maze.cols + x];
      var ns = neighbors(maze, x, y);
      var stepped = false;
      for (var i = 0; i < ns.length; i++) {
        if (dist[ns[i].y * maze.cols + ns[i].x] === here - 1) {
          x = ns[i].x; y = ns[i].y;
          out.push({ x: x, y: y });
          stepped = true;
          break;
        }
      }
      if (!stepped) return null;
    }
    return out;
  }

  window.LC = window.LC || {};
  window.LC.maze = {
    N: N, E: E, S: S, W: W, DIRS: DIRS,
    generate: generate, open: open, neighbors: neighbors,
    distances: distances, path: path,
  };
})();
