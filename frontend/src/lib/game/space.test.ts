/* eslint-disable @typescript-eslint/no-explicit-any -- the states are plain script values */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  spaceAutopilot, spaceBrain, spaceCrosses, spaceField, spaceFromShip, spaceHurt, spaceInHull, spaceLead, spaceLock, spaceNew, spaceSpin, spaceStep,
  spaceSteer, spaceTurn, spaceWave, SPACE_CORES, SPACE_TURRETS,
} from './space.js';

const near = (a: number[], b: number[], slack = 1e-6) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < slack, `${a} is not ${b}`));
const run = (state: any, seconds: number, input: any = {}) => { const seen: any[] = []; for (let i = 0; i < seconds * 60; i += 1) seen.push(...spaceStep(state, typeof input === 'function' ? input(state) : input, 1 / 60)); return seen; };

test('the stick pitches up, yaws right and the ship flies where its nose points', () => {
  for (const [input, axis, sign] of [[{ pitch: 1 }, 1, 1], [{ yaw: 1 }, 0, 1], [{ yaw: -1 }, 0, -1]] as const) {
    const state = spaceNew();
    run(state, 0.5, input);
    const nose = spaceTurn(state.player.q, [0, 0, -1]);
    assert.ok(nose[axis] * sign > 0.3, JSON.stringify(input));
    assert.ok(state.player.pos[axis] * sign > 0.5);
  }
  const state = spaceNew(), slow = state.player.speed;
  run(state, 1, { boost: true });
  assert.ok(state.player.speed > slow + 60 && state.player.boost < 1);
});

test('turns, steering and lead shots do their sums', () => {
  near(spaceTurn(spaceSpin([0, 1, 0], Math.PI / 2), [0, 0, -1]), [-1, 0, 0]);
  near(spaceSteer([0, 0, -1], [1, 0, 0], Math.PI / 2), [1, 0, 0]);
  assert.ok(Math.abs(Math.acos(-spaceSteer([0, 0, -1], [1, 0, 0], 0.1)[2]) - 0.1) < 1e-6);
  const aim = spaceLead([0, 0, 0], [0, 0, -100], [50, 0, 0], 100);
  assert.ok(Math.abs(Math.hypot(...aim) / 100 - aim[0] / 50) < 1e-6);
  assert.ok(spaceCrosses([0, 0, 0], [0, 0, -50], [1, 0, -25], 2));
  assert.ok(!spaceCrosses([0, 0, 0], [0, 0, -50], [1, 0, -70], 2));
});

test('the shield takes the blow first and a missile lock needs a steady second', () => {
  const who = { shield: 10, hull: 20 };
  assert.equal(spaceHurt(who, 15), false);
  assert.deepEqual([who.shield, who.hull], [0, 15]);
  assert.equal(spaceHurt(who, 15), true);
  let held = 0;
  for (let i = 0; i < 70; i += 1) held = spaceLock(held, true, 1 / 60);
  assert.ok(held >= 1);
  assert.equal(spaceLock(held, false, 1), 0);
});

test('an enemy approaches, attacks, breaks away and comes round again', () => {
  const player = { pos: [0, 0, 0], q: [0, 0, 0, 1], speed: 40 };
  const enemy = { pos: [0, 0, -600], dir: [0, 0, 1], mode: 'approach', mind: 8, struck: 0, away: [1, 0, 0], skill: 0.8 };
  assert.equal(spaceBrain(enemy, player, 0.1).shoot, false);
  enemy.pos = [0, 0, -250];
  const attack = spaceBrain(enemy, player, 0.1);
  assert.equal(enemy.mode, 'attack');
  assert.ok(attack.shoot && attack.want[2] > 0.9);
  enemy.pos = [0, 0, -30];
  spaceBrain(enemy, player, 0.1);
  assert.equal(enemy.mode, 'break');
  spaceBrain(enemy, player, 5);
  assert.equal(enemy.mode, 'approach');
});

test('waves grow and sharpen, the same seed gives the same battle', () => {
  assert.ok(spaceWave(3).length > spaceWave(1).length);
  assert.ok(spaceWave(3)[1].skill > spaceWave(1)[1].skill);
  assert.deepEqual(spaceWave(2, 5), spaceWave(2, 5));
  assert.deepEqual(spaceField(3, 40), spaceField(3, 40));
});

test('the hull is solid, its turrets and vents sit on it and no rock is inside it', () => {
  const inside = spaceFromShip([0, 0, 0]);
  assert.ok(spaceInHull(inside));
  assert.equal(spaceInHull([0, 0, 0]), null);
  for (const p of SPACE_TURRETS) assert.equal(spaceInHull(spaceFromShip([p[0], p[1] + Math.sign(p[1]) * 14, p[2]])), null);
  assert.equal(SPACE_CORES.length, 3);
  for (const rock of spaceField(7)) assert.equal(spaceInHull(rock.at, rock.size), null);
});

test('a wave arrives, a player who does nothing loses, and R starts fresh', () => {
  const state = spaceNew();
  const seen = run(state, 3);
  assert.ok(seen.some((e) => e.type === 'wave'));
  assert.ok(state.enemies.length >= 4);
  const later = run(state, 150);
  assert.equal(state.result, 'lost');
  assert.ok(later.some((e) => e.type === 'lost'));
  assert.equal(spaceNew().player.hull, 100);
});

test('clearing the waves opens the vents and breaking them wins', () => {
  const state = spaceNew({ waves: 1 });
  run(state, 3);
  for (const e of state.enemies) e.hull = 0;
  const seen = run(state, 5);
  assert.ok(state.exposed && seen.some((e) => e.type === 'exposed'));
  for (const c of state.cores) c.hull = 0;
  run(state, 0.1);
  assert.equal(state.result, 'won');
});

test('the guns and missiles of a flying pilot bring raiders down', () => {
  const state = spaceNew();
  run(state, 30, (s: any) => { s.player.hull = 100; return spaceAutopilot(s); });
  assert.ok(state.kills >= 3, `kills ${state.kills}`);
});
