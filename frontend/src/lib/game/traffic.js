/*
 * Traffic that queues and brakes, and walkers who pass each other without bumping.
 *
 * trafficIdm is the Intelligent Driver Model as published by Treiber, Hennecke and Helbing (2000), written here from
 * the formula. No code of SUMO (EPL/GPL) is used.
 *
 * trafficAvoid is a JavaScript port of the agent-to-agent ORCA lines and linear programs in src/Agent.cc of
 * snape/RVO2, changed to plain JavaScript.
 *   Copyright 2008 University of North Carolina at Chapel Hill
 *   Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance
 *   with the License. You may obtain a copy of the License at https://www.apache.org/licenses/LICENSE-2.0
 *   Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on
 *   an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *   RVO2 authors: Jur van den Berg, Stephen J. Guy, Jamie Snape, Ming C. Lin, Dinesh Manocha.
 */
import { terraRandom } from './terraform.js';

/**
 * How hard a driver presses or brakes, in metres per second each second. speed: own, gap: clear road ahead in metres
 * (Infinity when free), ahead: speed of what is in front.
 */
function trafficIdm(speed, gap = Infinity, ahead = 0, { desired = 16, headway = 1.4, minGap = 2, accel = 1.8, brake = 2.5 } = {}) {
  const wish = minGap + Math.max(0, speed * headway + (speed * (speed - ahead)) / (2 * Math.sqrt(accel * brake)));
  const close = Number.isFinite(gap) ? wish / Math.max(0.1, gap) : 0;
  return Math.max(-9, accel * (1 - (speed / Math.max(0.1, desired)) ** 4 - close * close));
}

/**
 * Cars driving a network from roadnetPlan, keeping right. step(seconds, others) moves them; others are [{ x, z,
 * radius }] to brake for (the player). pose(car) gives { x, y, z, yaw, pitch, roll } for a model that faces +z.
 * One car at a time crosses a junction where three or more roads meet.
 */
function trafficFlow(network, { count = 24, seed = 1, speed = 15, length = 4.4 } = {}) {
  const random = terraRandom(seed + 13), roads = network.roads, lane = network.width / 4, cars = [], held = new Map();
  const total = roads.reduce((sum, r) => sum + r.length, 0);
  const room = Math.min(count, Math.floor(total / (length * 4)));
  for (let tries = 0; cars.length < room && tries < room * 30; tries += 1) {
    let pick = random() * total, road = 0;
    while (road < roads.length - 1 && pick > roads[road].length) { pick -= roads[road].length; road += 1; }
    const way = random() < 0.5 ? 1 : -1, s = random() * roads[road].length;
    if (roads[road].length < length * 6 || s < length * 2 || s > roads[road].length - length * 2) continue;
    if (cars.some((c) => c.road === road && c.way === way && Math.abs(c.s - s) < length * 3)) continue;
    cars.push({ id: cars.length, road, way, s, speed: 0, desired: speed * (0.8 + random() * 0.4), length, next: null, holds: null, waited: 0 });
  }
  /* Distance gone from where this car entered its road. */
  const gone = (car) => (car.way > 0 ? car.s : roads[car.road].length - car.s);
  const endOf = (road, way) => (way > 0 ? roads[road].to : roads[road].from);
  const choose = (car) => {
    const at = endOf(car.road, car.way), options = [];
    for (const id of network.junctions[at].roads) {
      if (roads[id].from === at) options.push({ road: id, way: 1 });
      if (roads[id].to === at) options.push({ road: id, way: -1 });
    }
    const onward = options.filter((o) => o.road !== car.road);
    const list = onward.length ? onward : options.filter((o) => o.way !== car.way);
    return list[Math.floor(random() * list.length)] || options[0];
  };
  const pose = (car) => {
    const road = roads[car.road], points = road.points;
    let lo = 0, hi = points.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (points[mid].s <= car.s) lo = mid; else hi = mid; }
    const a = points[lo], b = points[hi], t = Math.max(0, Math.min(1, (car.s - a.s) / (b.s - a.s || 1)));
    const tx = (a.tx + (b.tx - a.tx) * t) * car.way, tz = (a.tz + (b.tz - a.tz) * t) * car.way, bank = a.bank + (b.bank - a.bank) * t;
    // Right of travel is (-tz, tx); it closes up to the middle line where roads meet.
    const side = lane * Math.min(1, 0.35 + Math.min(car.s, road.length - car.s) / 12), len = Math.hypot(tx, tz) || 1;
    const rx = -tz / len, rz = tx / len, across = (rx * a.tz - rz * a.tx) * side;
    return {
      x: a.x + (b.x - a.x) * t + rx * side, y: a.y + (b.y - a.y) * t + bank * across, z: a.z + (b.z - a.z) * t + rz * side,
      yaw: Math.atan2(tx, tz), pitch: -Math.atan2(((b.y - a.y) / (b.s - a.s || 1)) * car.way, 1), roll: -Math.atan(bank * car.way),
    };
  };
  const step = (seconds, others = []) => {
    const dt = Math.min(0.1, Math.max(0, seconds));
    for (const car of cars) {
      const road = roads[car.road], left = road.length - gone(car), at = endOf(car.road, car.way), junction = network.junctions[at], busy = junction.roads.length > 2;
      car.next ||= choose(car);
      let gap = Infinity, ahead = 0;
      const see = (distance, v) => { if (distance < gap) { gap = distance; ahead = v; } };
      for (const other of cars) {
        if (other === car) continue;
        if (other.road === car.road && other.way === car.way) { const d = gone(other) - gone(car); if (d > 0 || (d === 0 && other.id < car.id)) see(d - car.length, other.speed); }
        else if (car.next && other.road === car.next.road && other.way === car.next.way) see(left + gone(other) - car.length, other.speed);
      }
      if (busy && left < 40 && car.holds !== at) {
        const holder = held.get(at);
        if (holder === undefined && left < 22 && gap > left) { held.set(at, car.id); car.holds = at; car.cleared = false; }
        else see(left - junction.radius - car.length / 2, 0);
      }
      if (others.length) {
        const p = pose(car), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
        for (const o of others) {
          const dx = o.x - p.x, dz = o.z - p.z, along = dx * fx + dz * fz;
          if (along > 0 && along < 45 && Math.abs(dx * fz - dz * fx) < 1.2 + (o.radius ?? 1.5)) see(along - car.length / 2 - (o.radius ?? 1.5), 0);
        }
      }
      car.speed = Math.max(0, car.speed + trafficIdm(car.speed, gap, ahead, { desired: car.desired }) * dt);
    }
    for (const car of cars) {
      const road = roads[car.road];
      let move = car.speed * dt;
      car.s += move * car.way;
      const over = car.way > 0 ? car.s - road.length : -car.s;
      if (over >= 0) {
        move = over;
        const next = car.next || choose(car);
        car.road = next.road; car.way = next.way; car.s = next.way > 0 ? move : roads[next.road].length - move; car.next = null; car.cleared = true;
      }
      if (car.holds !== null && car.cleared && gone(car) > network.junctions[car.holds].radius + car.length) { held.delete(car.holds); car.holds = null; }
    }
  };
  return { cars, step, pose };
}

const trafficDet = (a, b) => a[0] * b[1] - a[1] * b[0];
const trafficDot = (a, b) => a[0] * b[0] + a[1] * b[1];
const TRAFFIC_TINY = 1e-5;

/* The best velocity on one line, inside the speed circle and every earlier line. */
function trafficLine(lines, at, radius, wish, direction) {
  const line = lines[at], dot = trafficDot(line.point, line.direction), disc = dot * dot + radius * radius - trafficDot(line.point, line.point);
  if (disc < 0) return null;
  let low = -dot - Math.sqrt(disc), high = -dot + Math.sqrt(disc);
  for (let i = 0; i < at; i += 1) {
    const under = trafficDet(line.direction, lines[i].direction), over = trafficDet(lines[i].direction, [line.point[0] - lines[i].point[0], line.point[1] - lines[i].point[1]]);
    if (Math.abs(under) <= TRAFFIC_TINY) { if (over < 0) return null; continue; }
    const t = over / under;
    if (under >= 0) high = Math.min(high, t); else low = Math.max(low, t);
    if (low > high) return null;
  }
  let t;
  if (direction) t = trafficDot(wish, line.direction) > 0 ? high : low;
  else t = Math.max(low, Math.min(high, trafficDot(line.direction, [wish[0] - line.point[0], wish[1] - line.point[1]])));
  return [line.point[0] + t * line.direction[0], line.point[1] + t * line.direction[1]];
}

function trafficSolve(lines, radius, wish, direction, start) {
  let result = start ?? (direction ? [wish[0] * radius, wish[1] * radius] : wish);
  if (!direction && Math.hypot(...wish) > radius) result = [(wish[0] / Math.hypot(...wish)) * radius, (wish[1] / Math.hypot(...wish)) * radius];
  for (let i = 0; i < lines.length; i += 1) {
    if (trafficDet(lines[i].direction, [lines[i].point[0] - result[0], lines[i].point[1] - result[1]]) <= 0) continue;
    const next = trafficLine(lines, i, radius, wish, direction);
    if (!next) return { result, failed: i };
    result = next;
  }
  return { result, failed: lines.length };
}

/* Too crowded for every line: give each the same small amount. */
function trafficCrowded(lines, from, radius, result) {
  let distance = 0;
  for (let i = from; i < lines.length; i += 1) {
    if (trafficDet(lines[i].direction, [lines[i].point[0] - result[0], lines[i].point[1] - result[1]]) <= distance) continue;
    const projected = [];
    for (let j = 0; j < i; j += 1) {
      const det = trafficDet(lines[i].direction, lines[j].direction);
      let point;
      if (Math.abs(det) <= TRAFFIC_TINY) {
        if (trafficDot(lines[i].direction, lines[j].direction) > 0) continue;
        point = [(lines[i].point[0] + lines[j].point[0]) / 2, (lines[i].point[1] + lines[j].point[1]) / 2];
      } else {
        const t = trafficDet(lines[j].direction, [lines[i].point[0] - lines[j].point[0], lines[i].point[1] - lines[j].point[1]]) / det;
        point = [lines[i].point[0] + t * lines[i].direction[0], lines[i].point[1] + t * lines[i].direction[1]];
      }
      const d = [lines[j].direction[0] - lines[i].direction[0], lines[j].direction[1] - lines[i].direction[1]], len = Math.hypot(...d) || 1;
      projected.push({ point, direction: [d[0] / len, d[1] / len] });
    }
    const solved = trafficSolve(projected, radius, [-lines[i].direction[1], lines[i].direction[0]], true);
    if (solved.failed >= projected.length) result = solved.result;
    distance = trafficDet(lines[i].direction, [lines[i].point[0] - result[0], lines[i].point[1] - result[1]]);
  }
  return result;
}

/**
 * Moves walkers so they do not walk through each other. Each agent: { x, z, vx, vz, radius, maxSpeed, goalX, goalZ,
 * fixed }. fixed ones (the player) are avoided by the others and not moved here. horizon: seconds looked ahead.
 */
function trafficAvoid(agents, seconds, { horizon = 2.5, range = 8 } = {}) {
  const dt = Math.min(0.1, Math.max(1e-3, seconds));
  const next = agents.map((a, index) => {
    if (a.fixed) return null;
    const radius = a.radius ?? 0.4, top = a.maxSpeed ?? 1.4, velocity = [a.vx || 0, a.vz || 0];
    const gx = (a.goalX ?? a.x) - a.x, gz = (a.goalZ ?? a.z) - a.z, far = Math.hypot(gx, gz), pace = Math.min(top, far) / (far || 1);
    // A tiny turn of the wish, different for each, so two walking head on do not stand facing each other.
    const skew = 0.02 + (index % 5) * 0.004, wish = [(gx - gz * skew) * pace, (gz + gx * skew) * pace];
    const lines = [];
    for (const b of agents) {
      if (b === a) continue;
      const rel = [b.x - a.x, b.z - a.z], distSq = trafficDot(rel, rel);
      if (distSq > range * range) continue;
      const rv = [velocity[0] - (b.vx || 0), velocity[1] - (b.vz || 0)], both = radius + (b.radius ?? 0.4), share = b.fixed ? 1 : 0.5;
      let direction, u;
      if (distSq > both * both) {
        const w = [rv[0] - rel[0] / horizon, rv[1] - rel[1] / horizon], wLenSq = trafficDot(w, w), dot = trafficDot(w, rel);
        if (dot < 0 && dot * dot > both * both * wLenSq) {
          const len = Math.sqrt(wLenSq), unit = [w[0] / len, w[1] / len];
          direction = [unit[1], -unit[0]];
          u = [(both / horizon - len) * unit[0], (both / horizon - len) * unit[1]];
        } else {
          const leg = Math.sqrt(distSq - both * both);
          direction = trafficDet(rel, w) > 0
            ? [(rel[0] * leg - rel[1] * both) / distSq, (rel[0] * both + rel[1] * leg) / distSq]
            : [-(rel[0] * leg + rel[1] * both) / distSq, -(-rel[0] * both + rel[1] * leg) / distSq];
          const along = trafficDot(rv, direction);
          u = [along * direction[0] - rv[0], along * direction[1] - rv[1]];
        }
      } else {
        const w = [rv[0] - rel[0] / dt, rv[1] - rel[1] / dt], len = Math.hypot(...w) || 1, unit = [w[0] / len, w[1] / len];
        direction = [unit[1], -unit[0]];
        u = [(both / dt - len) * unit[0], (both / dt - len) * unit[1]];
      }
      lines.push({ point: [velocity[0] + share * u[0], velocity[1] + share * u[1]], direction });
    }
    const solved = trafficSolve(lines, top, wish, false);
    return solved.failed < lines.length ? trafficCrowded(lines, solved.failed, top, solved.result) : solved.result;
  });
  agents.forEach((a, i) => {
    if (!next[i]) return;
    [a.vx, a.vz] = next[i];
    a.x += a.vx * dt; a.z += a.vz * dt;
  });
  return agents;
}

export { trafficFlow };
export { trafficIdm, trafficAvoid };
