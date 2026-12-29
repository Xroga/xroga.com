/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
import assert from 'node:assert/strict';
import test from 'node:test';
import { P2D_FEEL, P2D_THEMES, P2D_TILE, p2dLevel, p2dParse, p2dRevive, p2dStep, p2dWorld } from './platform2d.js';

const T = P2D_TILE;
const flat = (top: string[] = []) => [...Array(10).fill(''), ...top, 'S'.padEnd(30, '.'), '#'.repeat(30)];
const run = (world: any, input: any, seconds: number, each?: (w: any) => void) => {
  for (let i = 0; i < seconds / P2D_FEEL.step; i += 1) { world.events = []; p2dStep(world, input); each?.(world); }
};
// How high above the floor the hero gets while the controls are held this way.
const height = (hold: number, options = {}) => {
  const world = p2dWorld(flat(), options), floor = world.hero.y;
  run(world, {}, 0.1);
  let best = 0;
  const note = (w: any) => { best = Math.max(best, floor - w.hero.y); };
  run(world, { jump: true }, hold, note);
  run(world, {}, 1, note);
  return best;
};

test('a level is read from rows, a string, or rough input, and always has a start and a goal', () => {
  const level = p2dParse({ theme: 'cave', rows: ['..o.+J', 'S.w.^~G', '#######'] });
  assert.equal(level.theme, 'cave');
  assert.equal(level.coins.length, 1);
  assert.deepEqual(level.items.map((i: any) => i.kind), ['heart', 'double']);
  assert.equal(level.enemies.length, 1);
  assert.ok(level.start && level.goal && level.h >= 12);
  const bare = p2dParse('\n###?###\n');
  assert.ok(bare.start && bare.goal && bare.goal.x > bare.start.x);
  assert.equal(p2dParse({}).theme, 'forest');
  assert.equal(p2dParse({ rows: ['MV', '##'] }).movers.length, 2);
});

test('gravity settles the hero on the floor', () => {
  const world = p2dWorld(flat()), floor = world.hero.y;
  world.hero.y -= 200;
  run(world, {}, 1);
  assert.equal(world.hero.y, floor);
  assert.ok(world.hero.ground);
});

test('holding jump goes higher than tapping it, and the double jump higher still', () => {
  const tap = height(0.03), full = height(0.6);
  assert.ok(full > T * 3 && full < T * 4, `full ${full}`);
  assert.ok(tap < full * 0.6, `tap ${tap}`);
  const world = p2dWorld(flat(), { doubleJump: true }), floor = world.hero.y;
  run(world, {}, 0.1);
  let best = 0;
  const note = (w: any) => { best = Math.max(best, floor - w.hero.y); };
  run(world, { jump: true }, 0.35, note); run(world, {}, 0.02, note); run(world, { jump: true }, 0.8, note);
  assert.ok(best > full + T, `double ${best}`);
});

test('coyote time allows a late jump and buffering keeps an early one', () => {
  const rows = [...Array(9).fill(''), 'S', '####', '', '##############'];
  const late = p2dWorld(rows);
  run(late, {}, 0.1);
  run(late, { right: true }, 2, (w) => { if (w.hero.ground) w.held.mark = true; });
  const edge = p2dWorld(rows);
  run(edge, {}, 0.1);
  while (edge.hero.ground) run(edge, { right: true }, P2D_FEEL.step);
  run(edge, { right: true }, 0.05);
  run(edge, { right: true, jump: true }, P2D_FEEL.step * 2);
  assert.ok(edge.hero.vy < 0, 'jumped just after leaving the ledge');
  const early = p2dWorld(flat());
  run(early, {}, 0.1);
  early.hero.y -= 20; early.hero.ground = false; early.hero.coyote = 0; early.hero.vy = 300;
  let jumped = false;
  run(early, { jump: true }, 0.12, (w) => { jumped ||= w.events.some((e: any) => e.type === 'jump'); });
  assert.ok(jumped, 'the early press was remembered');
});

test('a wall slows the fall and can be jumped from', () => {
  const rows = ['G....#', ...Array(11).fill('.....#'), 'S....#', '######'];
  const world = p2dWorld(rows);
  run(world, {}, 0.1);
  run(world, { right: true }, 0.5);
  run(world, { right: true, jump: true }, 0.45);
  run(world, { right: true }, 0.05);
  assert.equal(world.hero.wall, 1);
  assert.ok(world.hero.vy <= P2D_FEEL.slide + 1);
  run(world, { right: true, jump: true }, P2D_FEEL.step * 3);
  assert.ok(world.hero.vy < 0 && world.hero.vx < 0);
});

test('dash crosses level air once until landing', () => {
  const world = p2dWorld(flat());
  run(world, {}, 0.1);
  run(world, { jump: true }, 0.3);
  const y = world.hero.y, x = world.hero.x;
  run(world, { dash: true }, P2D_FEEL.dashTime);
  assert.ok(world.hero.x - x > T * 2 && Math.abs(world.hero.y - y) < 2);
  run(world, {}, 0.05);
  const again = world.hero.x;
  run(world, { dash: true }, 0.1);
  assert.ok(world.hero.x - again < T, 'no second air dash');
});

test('spikes cost a heart and return the hero to safe ground; no hearts means lost, then revive', () => {
  const world = p2dWorld([...Array(10).fill(''), 'S....^^^', '##########'], { hearts: 2 });
  run(world, {}, 0.1);
  run(world, { right: true }, 1.2);
  assert.ok(world.hero.hearts < 2);
  run(world, { right: true }, 3);
  assert.equal(world.state, 'lost');
  p2dRevive(world);
  assert.equal(world.state, 'playing');
  assert.equal(world.hero.hearts, 2);
});

test('coins, checkpoints and the goal', () => {
  const world = p2dWorld([...Array(10).fill(''), 'S.o.C.o.G', '#########']);
  run(world, {}, 0.1);
  run(world, { right: true }, 2);
  assert.equal(world.coins, 2);
  assert.ok(world.level.checkpoints[0].on);
  assert.equal(world.state, 'won');
});

test('a stomp beats a beetle and a slash does too', () => {
  const stomp = p2dWorld([...Array(10).fill(''), 'S...w', '#########']);
  const e = stomp.enemies[0];
  Object.assign(stomp.hero, { x: e.x, y: e.y - 60, vy: 200 });
  run(stomp, {}, 0.3);
  assert.ok(e.dead > 0 && stomp.hero.hearts === stomp.maxHearts);
  const slash = p2dWorld([...Array(10).fill(''), 'S.w', '#########']);
  run(slash, {}, 0.05);
  run(slash, { slash: true }, 0.2);
  assert.ok(!slash.enemies.length || slash.enemies[0].dead > 0);
});

test('the boss wakes, attacks, can be beaten, and the goal stays shut until then', () => {
  const world = p2dWorld([...Array(10).fill(''), 'S.....B......G', '##############']);
  const seen = new Set<string>();
  run(world, {}, 12, (w) => { w.hero.hurt = 1; w.hero.hearts = 5; seen.add(w.boss.mode); });
  for (const mode of ['roar', 'walk', 'windCharge', 'windLeap', 'windSpit']) assert.ok(seen.has(mode), mode);
  world.hero.x = world.level.goal.x; world.hero.y = world.level.goal.y;
  run(world, {}, 0.02);
  assert.equal(world.state, 'playing');
  world.boss.hp = 1; world.boss.flash = 0;
  Object.assign(world.hero, { x: world.boss.x, y: world.boss.y - 130, vy: 400 });
  run(world, {}, 0.3, (w) => { if (!w.boss.dead) w.hero.x = w.boss.x; });
  assert.ok(world.boss.dead > 0);
  Object.assign(world.hero, { x: world.level.goal.x, y: world.level.goal.y, vy: 0, vx: 0 });
  run(world, {}, 0.05);
  assert.equal(world.state, 'won');
});

test('moving platforms carry the hero', () => {
  const world = p2dWorld({ rows: [...Array(10).fill(''), '.S', '##...........'], movers: [{ x: 3, y: 11, w: 3, dx: 5, dy: 0, seconds: 4 }] });
  Object.assign(world.hero, { x: 4.5 * T, y: 11 * T });
  run(world, {}, 2);
  assert.ok(world.hero.on && world.hero.x > 8 * T);
});

test('made levels are repeatable, complete and within what the hero can cross', () => {
  for (const theme of Object.keys(P2D_THEMES)) for (let seed = 1; seed <= 25; seed += 1) {
    const data = p2dLevel(seed, theme), level = p2dParse(data);
    assert.deepEqual(data, p2dLevel(seed, theme));
    assert.ok(level.boss && level.coins.length > 20 && level.checkpoints.length >= 3 && level.enemies.length > 4);
    // Columns with nothing to stand on, not bridged by a moving platform, stay jumpable.
    let gap = 0;
    for (let x = 0; x < level.w; x += 1) {
      const floor = level.grid.some((row: string[]) => '#=X'.includes(row[x])) && level.grid[level.h - 2][x] !== '~' && level.grid[level.h - 2][x] !== '^';
      const carried = level.movers.some((m: any) => x >= m.x - 1 && x <= m.x + m.w + Math.abs(m.dx));
      gap = floor || carried ? 0 : gap + 1;
      assert.ok(gap <= 4, `${theme} ${seed} gap at ${x}`);
    }
  }
});
