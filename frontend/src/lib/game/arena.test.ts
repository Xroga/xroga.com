/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
import assert from 'node:assert/strict';
import test from 'node:test';
import { ARENA, ARENA_SPELLS, arenaFight, arenaInside, arenaPose } from './arena.js';

const run = (fight: any, seconds: number, input: any = {}) => {
  const seen: any[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) seen.push(...fight.step(1 / 60, typeof input === 'function' ? input(fight.state) : input));
  return seen;
};

test('the warned shapes cover what they draw', () => {
  assert.ok(arenaInside({ kind: 'circle', x: 0, z: 0, r: 2 }, 1.9, 0));
  assert.ok(!arenaInside({ kind: 'circle', x: 0, z: 0, r: 2 }, 2.1, 0));
  const arc = { kind: 'arc', x: 0, z: 0, facing: 0, r: 5, angle: 2 };
  assert.ok(arenaInside(arc, 0, 4) && !arenaInside(arc, 0, -4) && !arenaInside(arc, 4, 0));
  const line = { kind: 'line', x: 0, z: 0, facing: Math.PI / 2, long: 8, wide: 2 };
  assert.ok(arenaInside(line, 6, 0.9) && !arenaInside(line, 6, 1.4) && !arenaInside(line, -2, 0));
  const ring = { kind: 'ring', x: 0, z: 0, r: 4, wide: 1 };
  assert.ok(arenaInside(ring, 4.3, 0) && !arenaInside(ring, 2, 0) && !arenaInside(ring, 6, 0));
});

test('a pose moves smoothly from one key to the next', () => {
  const keys: [number, Record<string, number>][] = [[0, {}], [1, { armR: -2 }], [2, { armR: -2, legL: 1 }]];
  assert.equal(arenaPose(keys, 0).armR, 0);
  assert.equal(arenaPose(keys, 0.5).armR, -1);
  assert.equal(arenaPose(keys, 5).legL, 1);
});

test('standing still is punished: the titan warns first, then the hero falls', () => {
  const fight = arenaFight({ seed: 3 });
  const seen = run(fight, 120);
  const warned = seen.findIndex((e) => e.type === 'telegraph'), hit = seen.findIndex((e) => e.type === 'heroHit');
  assert.ok(warned >= 0 && hit > warned);
  assert.equal(fight.state.result, 'defeat');
  assert.equal(fight.state.hero.hp, 0);
});

test('a dodge cannot be hurt for a moment, and costs stamina', () => {
  const fight = arenaFight();
  fight.step(1 / 60, { dodge: true, x: 1, z: 0 });
  assert.equal(fight.state.hero.action, 'dodge');
  assert.ok(fight.state.hero.safe > 0.3 && fight.state.hero.stamina < 80);
  run(fight, 0.6);
  assert.equal(fight.state.hero.action, 'free');
  assert.ok(fight.state.hero.x > 3);
});

test('spells cost mana, wait their turn and wound the titan', () => {
  const fight = arenaFight();
  const first = run(fight, 1.5, (s: any) => ({ spell: s.time < 0.02 ? 0 : null }));
  assert.ok(first.some((e) => e.type === 'cast' && e.id === 'sunfire'));
  assert.equal(fight.state.boss.hp, fight.state.boss.most - ARENA_SPELLS[0].damage);
  assert.ok(fight.state.waits[0] > 0);
  assert.ok(fight.step(1 / 60, { spell: 0 }).some((e) => e.type === 'refused'));
});

test('the ward takes the blow', () => {
  const fight = arenaFight({ seed: 3 });
  const seen = run(fight, 30, (s: any) => ({ spell: s.boss.state === 'windup' && s.waits[2] === 0 ? 2 : null }));
  assert.ok(seen.some((e) => e.type === 'warded'));
});

test('a swordsman who keeps at it wins, through the second phase', () => {
  const fight = arenaFight({ seed: 11 });
  let dodged = 0;
  const seen = run(fight, 400, (s: any) => {
    s.hero.hp = ARENA.hero.hp;
    const dx = s.boss.x - s.hero.x, dz = s.boss.z - s.hero.z, far = Math.hypot(dx, dz);
    dodged += 1;
    return { x: far > 3 ? dx / far : 0, z: far > 3 ? dz / far : 0, attack: dodged % 12 === 0, spell: dodged % 90 === 0 ? (dodged / 90) % 2 : null };
  });
  assert.ok(seen.some((e) => e.type === 'phase'));
  assert.equal(fight.state.result, 'victory');
  assert.ok(Math.hypot(fight.state.hero.x, fight.state.hero.z) <= ARENA.radius);
});
