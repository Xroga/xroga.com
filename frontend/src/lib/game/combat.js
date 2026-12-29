/**
 * Fighting for games made here: Xroga's own code, plain JavaScript, no download. Weapons, hits and damage, opponents who
 * see, aim, take cover, reload and search, waves of them, and what the player reads off the screen. It works on the bodies
 * of physics.js and uses the ways, sight and dice of play.js.
 */
import { dice, route, sees } from './play.js';

/**
 * A weapon from numbers: arm({ damage: 25, rate: 8, mag: 30, spare: 90, reload: 1.8, spread: 1.5, pellets: 1, auto: true,
 * far: 80, speed: 0, blast: 0, recoil: 1 }). rate is shots a second; speed 0 hits at once, more flies (rockets, arrows).
 * Call ready(seconds) each step, then pull(held, pressed) gives true when a shot leaves; reload() starts one.
 */
function arm(o = {}) {
  const w = { name: 'Rifle', damage: 25, rate: 8, mag: 30, spare: 90, reload: 1.8, spread: 1.5, pellets: 1, auto: true, far: 80, speed: 0, blast: 0, recoil: 1, ...o };
  let wait = 0, loading = 0;
  const me = {
    ...w, ammo: w.mag, kick: 0, get loading() { return loading > 0 ? 1 - loading / w.reload : 0; },
    reload() { if (loading > 0 || me.ammo >= w.mag || me.spare <= 0) return false; loading = w.reload; return true; },
    refill(rounds) { me.spare += rounds; },
    ready(dt) {
      wait = Math.max(0, wait - dt); me.kick *= Math.exp(-dt * 9);
      if (loading > 0 && (loading -= dt) <= 0) { loading = 0; const take = Math.min(w.mag - me.ammo, me.spare); me.ammo += take; me.spare -= take; }
    },
    pull(held, pressed = held) {
      if (!(w.auto ? held : pressed) || wait > 1e-9 || loading > 0) return false;
      if (me.ammo <= 0) { me.reload(); return false; }
      me.ammo -= 1; wait = 1 / w.rate; me.kick = Math.min(3, me.kick + w.recoil); if (!me.ammo) me.reload();
      return true;
    },
  };
  return me;
}

/**
 * Who can be hurt, and what hurts them. const war = battle(world); war.join(body, { health: 100, armour: 0, regen: 0,
 * team: 'blue', height: 1.8, data }) gives a fighter. war.shoot(weapon, from, way, shooter) fires what arm() made;
 * war.step(seconds) moves what flies and heals. war.on('hit' | 'down' | 'shot' | 'blast', run). A hit in the top part of
 * a fighter counts double; a team does not hurt its own unless friendly is set.
 */
function battle(world, { friendly = false, seed = 1, head = 2 } = {}) {
  const who = new Map(), flying = [], ears = new Map(), luck = dice(seed);
  const say = (name, told) => ears.get(name)?.forEach((run) => run(told));
  const scatter = (way, degrees) => {
    const l = Math.hypot(...way) || 1, d = way.map((v) => v / l), off = Math.tan((degrees * Math.PI) / 180);
    const side = Math.abs(d[1]) < 0.99 ? [d[2], 0, -d[0]] : [1, 0, 0], s = Math.hypot(...side), a = side.map((v) => v / s), b = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
    const turn = luck.next() * Math.PI * 2, much = Math.sqrt(luck.next()) * off, out = d.map((v, i) => v + (a[i] * Math.cos(turn) + b[i] * Math.sin(turn)) * much), n = Math.hypot(...out);
    return out.map((v) => v / n);
  };
  const war = {
    world, on(name, run) { if (!ears.has(name)) ears.set(name, new Set()); ears.get(name).add(run); return () => ears.get(name).delete(run); },
    join(body, { health = 100, armour = 0, regen = 0, delay = 4, team = 'enemy', height = 1.8, data } = {}) {
      const one = { body, health, most: health, armour, regen, delay, team, height, data, down: false, calm: 0, from: undefined };
      who.set(body, one); return one;
    },
    of: (body) => who.get(body),
    all: (team) => [...who.values()].filter((one) => !one.down && (!team || one.team === team)),
    leave(one) { who.delete(one.body); },
    hurt(one, amount, by, at) {
      if (!one || one.down || amount <= 0 || (!friendly && by && by !== one && by.team === one.team)) return false;
      const soaked = Math.min(one.armour, amount * 0.6); one.armour -= soaked; one.health = Math.max(0, one.health - (amount - soaked)); one.calm = 0; one.from = by?.body.pos.slice() || at;
      say('hit', { fighter: one, by, amount, at });
      if (!one.health) { one.down = true; say('down', { fighter: one, by }); }
      return true;
    },
    heal(one, amount) { if (!one.down) one.health = Math.min(one.most, one.health + amount); },
    boom(at, radius, damage, by) {
      world.blast(at, radius, damage * 0.12);
      for (const one of war.all()) {
        const d = Math.hypot(...[0, 1, 2].map((k) => one.body.pos[k] - at[k]));
        // Behind a wall is safe from a blast.
        if (d < radius && (d < 0.6 || sees(world, { pos: at }, one.body, { far: radius + 1, wide: 360 }))) war.hurt(one, damage * (1 - d / radius), by === one ? undefined : by, at);
      }
      say('blast', { at, radius });
    },
    shoot(weapon, from, way, shooter, extra = 0) {
      const out = [];
      for (let i = 0; i < weapon.pellets; i += 1) {
        const d = scatter(way, weapon.spread + extra);
        if (weapon.speed) { flying.push({ at: from.slice(), way: d, left: weapon.far, weapon, shooter }); out.push({ from, way: d }); continue; }
        const hit = world.ray(from, d, weapon.far, shooter?.body), to = hit ? hit.at : from.map((v, k) => v + d[k] * weapon.far), one = hit && who.get(hit.body);
        let part;
        if (weapon.blast) war.boom(to, weapon.blast, weapon.damage, shooter);
        else if (one) { part = hit.at[1] > one.body.pos[1] + one.height * 0.3 ? 'head' : 'body'; war.hurt(one, weapon.damage * (part === 'head' ? head : 1), shooter, to); } else if (hit?.body.moving) hit.body.push(d.map((v) => v * weapon.damage * 0.05), to);
        out.push({ from, to, way: d, hit: hit?.body, fighter: one, part });
      }
      say('shot', { weapon, shooter, shots: out });
      return out;
    },
    flying: () => flying,
    step(dt) {
      for (const one of who.values()) if (!one.down) { one.calm += dt; if (one.regen && one.calm > one.delay) war.heal(one, one.regen * dt); }
      for (let i = flying.length - 1; i >= 0; i -= 1) {
        const m = flying[i], go = Math.min(m.weapon.speed * dt, m.left), hit = world.ray(m.at, m.way, go, m.shooter?.body);
        if (hit || (m.left -= go) <= 1e-6) {
          flying.splice(i, 1); const at = hit ? hit.at : m.at;
          if (m.weapon.blast) war.boom(at, m.weapon.blast, m.weapon.damage, m.shooter); else if (hit) war.hurt(who.get(hit.body), m.weapon.damage, m.shooter, at);
        } else m.at = m.at.map((v, k) => v + m.way[k] * go);
      }
    },
  };
  return war;
}

/**
 * An opponent who thinks. soldier(war, fighter, walker, { weapon, patrol: [[x, z]], cover: [[x, z]], grid, skill: 0.5,
 * far: 30, wide: 120, keep: 9 }). grid is { wide, high, size, x0, z0, open(col, row) } so it finds ways round walls. Call
 * think(seconds, target fighter) before world.step. state is patrol, notice, attack, cover, search or down; ahead is the
 * way it faces. skill (0 to 1) sets how soon it shoots and how straight.
 */
function soldier(war, me, walker, { weapon = arm({ rate: 3, damage: 8, spread: 3 }), patrol = [], cover = [], grid, skill = 0.5, far = 30, wide = 120, keep = 9, seed = 2 } = {}) {
  const luck = dice(seed), world = war.world, eye = (body) => ({ pos: [body.pos[0], body.pos[1] + me.height * 0.35, body.pos[2]] });
  const cell = (x, z) => [Math.floor((x - grid.x0) / grid.size), Math.floor((z - grid.z0) / grid.size)];
  const mind = { state: 'patrol', since: 0, ahead: [0, 0, -1], weapon, fighter: me, walker, seen: undefined };
  let spot = 0, way = [], aim, again = 0, side = 1, hiding;
  const go = (state) => { mind.state = state; mind.since = 0; way = []; aim = undefined; };
  const walk = (x, z, dt, run) => {
    const at = walker.body.pos;
    if (grid && (!aim || Math.hypot(aim[0] - x, aim[1] - z) > 1 || (again -= dt) <= 0)) {
      aim = [x, z]; again = 0.6;
      way = route(grid, cell(at[0], at[2]), cell(x, z)).slice(1).map(([c, r]) => [grid.x0 + (c + 0.5) * grid.size, grid.z0 + (r + 0.5) * grid.size]);
    }
    while (way.length > 1 && Math.hypot(way[0][0] - at[0], way[0][1] - at[2]) < 0.35) way.shift();
    const [tx, tz] = way.length > 1 ? way[0] : [x, z], dx = tx - at[0], dz = tz - at[2], l = Math.hypot(dx, dz);
    if (l < 0.3) { walker.walk([0, 0], dt); return true; }
    mind.ahead = [dx / l, 0, dz / l]; walker.walk([dx / l, dz / l], dt, { run });
    return false;
  };
  const stand = (dt) => walker.walk([0, 0], dt);
  const hide = (from) => cover.filter(([x, z]) => { const p = [x, walker.body.pos[1] + me.height * 0.2, z], d = [0, 1, 2].map((k) => from[k] - p[k]), hit = world.ray(p, d, Math.hypot(...d), walker.body); return hit && Math.hypot(...[0, 1, 2].map((k) => hit.at[k] - from[k])) > 1; })
    .sort((a, b) => Math.hypot(a[0] - walker.body.pos[0], a[1] - walker.body.pos[2]) - Math.hypot(b[0] - walker.body.pos[0], b[1] - walker.body.pos[2]))[0];
  mind.think = (dt, target) => {
    if (me.down) { mind.state = 'down'; return mind.state; }
    mind.since += dt; weapon.ready(dt);
    const at = walker.body.pos, visible = Boolean(target && !target.down && sees(world, eye(walker.body), target.body, { far, wide: mind.state === 'patrol' ? wide : 360, ahead: mind.ahead }));
    if (visible) mind.seen = target.body.pos.slice();
    // Being shot is noticed from any side.
    if (me.calm < dt * 1.5 && me.from && (mind.state === 'patrol' || mind.state === 'search')) { mind.seen = me.from.slice(); go(visible ? 'attack' : 'search'); }
    if (mind.state === 'patrol') {
      if (visible) go('notice'); else if (patrol.length) { if (walk(patrol[spot][0], patrol[spot][1], dt)) spot = (spot + 1) % patrol.length; } else stand(dt);
    } else if (mind.state === 'notice') {
      stand(dt); if (!visible) go('search'); else if (mind.since > 0.9 - 0.7 * skill) go('attack');
    } else if (mind.state === 'attack') {
      if (cover.length && (weapon.loading || me.health < me.most * 0.45) && (hiding = hide(mind.seen))) go('cover');
      else if (!visible) { stand(dt); if (mind.since > 0.6) go('search'); } else {
        const dx = target.body.pos[0] - at[0], dz = target.body.pos[2] - at[2], l = Math.hypot(dx, dz) || 1;
        if (luck.next() < dt * 0.7) side = -side;
        const near = l > keep * 1.3 ? 1 : l < keep * 0.7 ? -1 : 0, mx = (dx / l) * near + (-dz / l) * side * 0.6, mz = (dz / l) * near + (dx / l) * side * 0.6;
        walker.walk([mx * 0.7, mz * 0.7], dt); mind.ahead = [dx / l, 0, dz / l];
        if (weapon.pull(true)) { const from = eye(walker.body).pos; war.shoot(weapon, from, [0, 1, 2].map((k) => target.body.pos[k] - from[k] + (k === 1 ? 0.2 : 0)), me, (1 - skill) * 5); }
        mind.since = 0;
      }
    } else if (mind.state === 'cover') {
      const there = walk(hiding[0], hiding[1], dt, true);
      if (there && !weapon.loading && mind.since > 2.5) go(visible ? 'attack' : 'search'); else if (mind.since > 8) go('search');
    } else if (mind.state === 'search') {
      if (visible) go('attack'); else if (!mind.seen || (walk(mind.seen[0], mind.seen[2], dt) && mind.since > 2) || mind.since > 9) { mind.seen = undefined; go('patrol'); }
    }
    return mind.state;
  };
  return mind;
}

/** Waves of opponents, each larger: waves({ count: (n) => 2 + n, rest: 4, spawn(n, i), alive: () => number, most: 10 }). Call step(seconds); wave is the number, left how long until the next. */
function waves({ count = (n) => 2 + n, rest = 4, spawn, alive, most = 10, last = Infinity }) {
  const me = { wave: 0, left: rest, done: false, step(dt) {
    if (me.done || alive() > 0) return false;
    if (me.wave >= last) { me.done = true; return false; }
    if ((me.left -= dt) > 0) return false;
    me.wave += 1; me.left = rest;
    for (let i = 0; i < Math.min(most, count(me.wave)); i += 1) spawn(me.wave, i);
    return true;
  } };
  return me;
}

/**
 * What the player reads: const screen = hud(element). screen.show({ health, most, armour, ammo, spare, loading, score,
 * note }), screen.hit(), screen.hurt(angle from ahead in radians), screen.aim(spread), screen.say(text, seconds),
 * screen.step(seconds), screen.dispose(). Numbers are written, never colour alone, and the middle stays clear.
 */
function hud(element) {
  const page = element.ownerDocument, make = (css, parent) => { const el = page.createElement('div'); el.style.cssText = css; (parent || root).append(el); return el; };
  const root = page.createElement('div'); root.style.cssText = 'position:absolute;inset:0;pointer-events:none;color:#fff;font:600 16px system-ui,sans-serif;text-shadow:0 1px 3px #000;overflow:hidden';
  element.append(root);
  const left = make('position:absolute;left:max(16px,env(safe-area-inset-left));top:16px'), bar = make('width:160px;height:8px;background:rgba(0,0,0,.45);border-radius:4px;margin-top:4px', left), fill = make('height:100%;border-radius:4px;background:#5ee08a;width:100%', bar);
  const words = make('margin-top:4px', left), right = make('position:absolute;right:max(16px,env(safe-area-inset-right));top:16px;text-align:right'), note = make('position:absolute;left:0;right:0;top:22%;text-align:center;font-size:22px');
  const dot = make('position:absolute;left:50%;top:50%;width:14px;height:14px;margin:-9px 0 0 -9px;border:2px solid rgba(255,255,255,.85);border-radius:50%'), mark = make('position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:30px;opacity:0'), pain = make('position:absolute;inset:0;opacity:0'), arrow = make('position:absolute;left:50%;top:50%;width:0;height:0;opacity:0'), tip = make('position:absolute;left:-10px;top:-92px;border:10px solid transparent;border-bottom:18px solid #ff5a4f;border-top:0', arrow);
  mark.textContent = '✕'; pain.style.background = 'radial-gradient(transparent 55%,rgba(190,20,10,.7))';
  let marked = 0, hurting = 0, saying = 0;
  void tip;
  return {
    element: root,
    show({ health = 0, most = 100, armour, ammo, spare, loading, score, wave } = {}) {
      fill.style.width = `${Math.round((100 * Math.max(0, health)) / most)}%`; fill.style.background = health > most * 0.35 ? '#5ee08a' : '#ff5a4f';
      words.textContent = `Health ${Math.ceil(health)}${armour ? ` · Armour ${Math.ceil(armour)}` : ''}`;
      right.textContent = [ammo === undefined ? '' : loading ? `Reloading ${Math.round(loading * 100)}%` : `${ammo} / ${spare}`, wave ? `Wave ${wave}` : '', score === undefined ? '' : `Score ${score}`].filter(Boolean).join(' · ');
    },
    aim(spread = 0) { const s = 14 + spread * 5; dot.style.width = dot.style.height = `${s}px`; dot.style.margin = `${-s / 2 - 2}px 0 0 ${-s / 2 - 2}px`; },
    hit(head) { marked = 0.18; mark.textContent = head ? '✕!' : '✕'; },
    hurt(angle = 0) { hurting = 0.6; arrow.style.transform = `rotate(${angle}rad)`; },
    say(text, seconds = 2.5) { note.textContent = text; saying = seconds; },
    step(dt) {
      marked -= dt; hurting -= dt; saying -= dt;
      mark.style.opacity = marked > 0 ? '1' : '0'; pain.style.opacity = String(Math.max(0, hurting)); arrow.style.opacity = hurting > 0 ? '1' : '0';
      if (saying <= 0) note.textContent = '';
    },
    dispose() { root.remove(); },
  };
}

export { arm, battle, hud, soldier, waves };
