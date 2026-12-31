/*
 * How characters get from here to there: paths around walls over any ground, and smooth steering that keeps them from
 * walking through each other. Xroga's own code, plain JavaScript, no download; it does the job of Yuka's navigation
 * and steering (MIT), with no code of theirs. Metres on the ground plane: { x, z }.
 */

/**
 * The ground as a grid. blocked(x, z) says where nobody can stand; `cell` is the step of the grid and `radius` the room a
 * walker needs from a wall. Returns { path(from, to), free(x, z), rebuild() }.
 */
function wayfinder({ minX = -50, minZ = -50, maxX = 50, maxZ = 50, cell = 1, radius = 0.4, blocked = () => false } = {}) {
  const wide = Math.max(1, Math.ceil((maxX - minX) / cell)), deep = Math.max(1, Math.ceil((maxZ - minZ) / cell));
  const shut = new Uint8Array(wide * deep);
  const middle = (i) => ({ x: minX + (i % wide + 0.5) * cell, z: minZ + (Math.floor(i / wide) + 0.5) * cell });
  const indexAt = (x, z) => Math.min(deep - 1, Math.max(0, Math.floor((z - minZ) / cell))) * wide + Math.min(wide - 1, Math.max(0, Math.floor((x - minX) / cell)));
  const inside = (x, z) => x >= minX && x <= maxX && z >= minZ && z <= maxZ;
  const standable = (x, z) => inside(x, z) && !blocked(x, z) && !(radius > 0 && (blocked(x + radius, z) || blocked(x - radius, z) || blocked(x, z + radius) || blocked(x, z - radius)));
  function rebuild() { for (let i = 0; i < shut.length; i += 1) { const at = middle(i); shut[i] = standable(at.x, at.z) ? 0 : 1; } }
  rebuild();

  /** Whether the straight line between two places stays clear of walls. */
  function clear(a, b) {
    const long = Math.hypot(b.x - a.x, b.z - a.z), steps = Math.ceil(long / (cell * 0.4));
    for (let s = 1; s < steps; s += 1) if (!standable(a.x + (b.x - a.x) * s / steps, a.z + (b.z - a.z) * s / steps)) return false;
    return true;
  }
  /** The open cell nearest to a place, for a start or a goal inside a wall. */
  function nearest(start) {
    if (!shut[start]) return start;
    const sx = start % wide, sz = Math.floor(start / wide);
    for (let ring = 1; ring < Math.max(wide, deep); ring += 1) {
      let best = -1, far = Infinity;
      for (let dz = -ring; dz <= ring; dz += 1) for (let dx = -ring; dx <= ring; dx += 1) {
        const x = sx + dx, z = sz + dz;
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring || x < 0 || z < 0 || x >= wide || z >= deep || shut[z * wide + x]) continue;
        if (dx * dx + dz * dz < far) { far = dx * dx + dz * dz; best = z * wide + x; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  /** The way from one place to another as corner points, the last one the goal; [] when there is none. */
  function path(from, to) {
    if (standable(from.x, from.z) && standable(to.x, to.z) && clear(from, to)) return [{ x: to.x, z: to.z }];
    const start = nearest(indexAt(from.x, from.z)), goal = nearest(indexAt(to.x, to.z));
    if (start < 0 || goal < 0) return [];
    const cost = new Float64Array(shut.length).fill(Infinity), came = new Int32Array(shut.length).fill(-1), done = new Uint8Array(shut.length);
    const gx = goal % wide, gz = Math.floor(goal / wide);
    const guess = (i) => { const dx = Math.abs(i % wide - gx), dz = Math.abs(Math.floor(i / wide) - gz); return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz); };
    // A heap of [estimate, cell]: the cheapest is always first.
    const heap = [[guess(start), start]];
    const push = (item) => { let i = heap.push(item) - 1; while (i > 0) { const up = (i - 1) >> 1; if (heap[up][0] <= item[0]) break; heap[i] = heap[up]; i = up; } heap[i] = item; };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let low = i * 2 + 1; if (low >= heap.length) break; if (low + 1 < heap.length && heap[low + 1][0] < heap[low][0]) low += 1; if (heap[low][0] >= last[0]) break; heap[i] = heap[low]; i = low; } heap[i] = last; } return top; };
    cost[start] = 0;
    while (heap.length) {
      const [, at] = pop();
      if (at === goal) break;
      if (done[at]) continue;
      done[at] = 1;
      const ax = at % wide, az = Math.floor(at / wide);
      for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const x = ax + dx, z = az + dz, next = z * wide + x;
        if ((!dx && !dz) || x < 0 || z < 0 || x >= wide || z >= deep || shut[next] || done[next]) continue;
        // No squeezing between two corners that touch.
        if (dx && dz && (shut[az * wide + x] || shut[z * wide + ax])) continue;
        const total = cost[at] + (dx && dz ? 1.4142 : 1);
        if (total < cost[next]) { cost[next] = total; came[next] = at; push([total + guess(next), next]); }
      }
    }
    if (goal !== start && came[goal] < 0) return [];
    const cells = [];
    for (let at = goal; at >= 0; at = came[at]) cells.push(middle(at));
    cells.reverse();
    if (standable(to.x, to.z) && indexAt(to.x, to.z) === goal) cells[cells.length - 1] = { x: to.x, z: to.z };
    // Keep only the corners: walk straight for as long as the way is clear.
    const corners = [];
    let here = { x: from.x, z: from.z };
    for (let i = 0; i < cells.length; i += 1) {
      if (i + 1 < cells.length && clear(here, cells[i + 1])) continue;
      corners.push(cells[i]); here = cells[i];
    }
    return corners;
  }
  return { path, rebuild, free: standable };
}

/**
 * One walker. step(seconds, others) moves it along its way, slowing as it arrives and keeping room from the others, and
 * returns its speed: use position { x, z } and heading (radians, facing +z at 0) to place the model and pick idle, walk
 * or run.
 */
function walker(finder, { x = 0, z = 0, speed = 3, turn = 8, room = 0.9, arrive = 1.2 } = {}) {
  const me = {
    position: { x, z }, velocity: { x: 0, z: 0 }, heading: 0, way: [], speed,
    goTo(to) { me.way = finder ? finder.path(me.position, to) : [{ x: to.x, z: to.z }]; return me.way.length > 0; },
    stop() { me.way = []; },
    get moving() { return me.way.length > 0; },
    step(seconds, others = []) {
      const dt = Math.min(seconds, 0.05), at = me.position;
      let wantX = 0, wantZ = 0;
      while (me.way.length && Math.hypot(me.way[0].x - at.x, me.way[0].z - at.z) < (me.way.length > 1 ? 0.35 : 0.08)) me.way.shift();
      if (me.way.length) {
        const dx = me.way[0].x - at.x, dz = me.way[0].z - at.z, far = Math.hypot(dx, dz);
        const pace = me.way.length > 1 ? me.speed : me.speed * Math.min(1, far / arrive);
        wantX = dx / far * pace; wantZ = dz / far * pace;
      }
      for (const other of others) {
        if (other === me) continue;
        const dx = at.x - other.position.x, dz = at.z - other.position.z, far = Math.hypot(dx, dz);
        if (far >= room || far < 1e-4) continue;
        // Away from the other, and a little to one side so that two meeting head on do not stand face to face.
        const push = (1 - far / room) * me.speed * 2;
        wantX += (dx - dz * 0.6) / far * push; wantZ += (dz + dx * 0.6) / far * push;
      }
      const ease = 1 - Math.exp(-turn * dt);
      me.velocity.x += (wantX - me.velocity.x) * ease; me.velocity.z += (wantZ - me.velocity.z) * ease;
      const nx = at.x + me.velocity.x * dt, nz = at.z + me.velocity.z * dt;
      // Along a wall rather than into it.
      if (!finder || finder.free(nx, nz)) { at.x = nx; at.z = nz; } else if (finder.free(nx, at.z)) at.x = nx; else if (finder.free(at.x, nz)) at.z = nz;
      const fast = Math.hypot(me.velocity.x, me.velocity.z);
      if (fast > 0.15) { const want = Math.atan2(me.velocity.x, me.velocity.z); me.heading += Math.atan2(Math.sin(want - me.heading), Math.cos(want - me.heading)) * ease; }
      return fast;
    },
  };
  return me;
}

export { wayfinder, walker };
