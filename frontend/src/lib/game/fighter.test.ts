/* eslint-disable @typescript-eslint/no-explicit-any -- the match is a plain script value */
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIGHT_MOVES, fightFlip, fightMatch, fightPose, fightSolve, fightStep, fightThink } from './fighter.js';

const run = (match: any, seconds: number, inputs: any[] = []) => {
  for (let i = 0; i < Math.round(seconds * 120); i += 1) fightStep(match, inputs);
  return match;
};
const ready = (gap = 1) => {
  const match = run(fightMatch(), 2.5);
  match.fighters[0].x = -gap / 2;
  match.fighters[1].x = gap / 2;
  match.events.length = 0;
  return match;
};
const press = (match: any, mine: any, theirs: any = {}, seconds = 0.4) => run(match, seconds, [mine, theirs]);

test('the bell rings after the introduction and the fighters face each other', () => {
  const match = fightMatch();
  assert.equal(match.phase, 'intro');
  run(match, 2.5);
  assert.equal(match.phase, 'fight');
  assert.deepEqual(match.fighters.map((f: any) => f.face), [1, -1]);
});

test('a punch in reach hurts, stuns and builds energy; out of reach it misses', () => {
  const near = press(ready(1), { punch: true });
  assert.ok(near.fighters[1].hp < 100);
  assert.ok(near.fighters[0].energy > 0);
  assert.ok(near.events.some((e: any) => e.type === 'hit'));
  assert.equal(press(ready(2.5), { punch: true }).fighters[1].hp, 100);
});

test('a standing block takes only a chip, and a low kick passes under it', () => {
  const blocked = press(ready(1), { kick: true }, { block: true });
  assert.ok(blocked.fighters[1].hp > 97);
  const swept = press(ready(1), { down: true, kick: true }, { block: true }, 0.35);
  assert.ok(swept.fighters[1].hp < 95);
  const low = press(ready(1), { down: true, kick: true }, { block: true, down: true });
  assert.ok(low.fighters[1].hp > 97);
});

test('a high blow passes over a crouching fighter', () => {
  const match = ready(1);
  press(match, {}, { down: true }, 0.1);
  press(match, { punch: true }, { down: true });
  assert.equal(match.fighters[1].hp, 100);
});

test('presses in succession chain jab, cross and hook into one combo', () => {
  const match = ready(1);
  const seen: string[] = [];
  for (let i = 0; i < 110; i += 1) {
    fightStep(match, [{ punch: i % 24 < 6 }, {}]);
    const act = match.fighters[0].act;
    if (seen.at(-1) !== act) seen.push(act);
  }
  assert.deepEqual(seen.filter((a) => a !== 'idle').slice(0, 3), ['jab', 'cross', 'hook']);
  assert.ok(match.fighters[0].combo >= 2);
});

test('a special costs energy and its shot flies to the rival', () => {
  const poor = press(ready(3), { special: true });
  assert.equal(poor.shots.length, 0);
  const match = ready(3);
  match.fighters[0].energy = 60;
  press(match, { special: true }, {}, 1);
  assert.ok(match.fighters[0].energy < 30);
  assert.ok(match.fighters[1].hp < 90);
});

test('jumping leaves the ground and comes back to it', () => {
  const match = ready(2);
  press(match, { up: true }, {}, 0.3);
  assert.ok(match.fighters[0].y > 0.6);
  press(match, {}, {}, 0.8);
  assert.equal(match.fighters[0].y, 0);
  assert.equal(match.fighters[0].act, 'idle');
});

test('fighters never pass through each other or leave the arena', () => {
  const match = ready(1);
  run(match, 6, [{ right: true }, { left: true }]);
  const [a, b] = match.fighters;
  assert.ok(b.x - a.x >= 0.61);
  run(match, 6, [{ right: true }, { right: true }]);
  assert.ok(Math.abs(match.fighters[1].x) <= 4.2 + 1e-9);
});

test('a knockout wins the round, two rounds win the match', () => {
  const match = ready(1);
  for (let round = 0; round < 2; round += 1) {
    match.fighters[0].x = -0.5;
    match.fighters[1].x = 0.5;
    match.fighters[1].hp = 1;
    press(match, { punch: true }, {}, 0.6);
    assert.equal(match.wins[0], round + 1);
    run(match, round === 0 ? 7 : 5);
  }
  assert.equal(match.phase, 'over');
});

test('the computer opponent closes in and lands blows', () => {
  let seed = 5;
  const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const match = fightMatch(['kestrel', 'mireya'], { rounds: 1 });
  const minds = [{}, {}];
  for (let i = 0; i < 120 * 90 && match.phase !== 'over'; i += 1) fightStep(match, [fightThink(match, 0, minds[0], 'hard', luck), fightThink(match, 1, minds[1], 'easy', luck)]);
  assert.equal(match.phase, 'over');
  assert.ok(match.events.filter((e: any) => e.type === 'hit').length > 8);
});

test('the poses reach out with the striking limb and stay finite for every move', () => {
  const match = fightMatch();
  const f = match.fighters[0];
  const stance = fightPose(f, 0);
  for (const [name, move] of Object.entries<any>(FIGHT_MOVES)) {
    f.act = name;
    for (const t of [0, move.wind * 0.3, move.wind, move.wind + move.live, move.wind + move.live + move.rest]) {
      f.t = t;
      assert.ok(Object.values(fightPose(f, 1)).flat().every(Number.isFinite), `${name} at ${t}`);
    }
  }
  f.act = 'cross'; f.t = 0.1;
  assert.ok(fightPose(f, 0).hr[0] > stance.hr[0] + 0.5);
  f.act = 'roundhouse'; f.t = 0.2;
  assert.ok(fightPose(f, 0).fr[1] > 1.4);
});

test('the mirrored pose swaps the sides and returns when mirrored again', () => {
  const pose = fightPose(fightMatch().fighters[0], 0);
  const flipped = fightFlip(pose);
  assert.equal(flipped.hl[2], -pose.hr[2]);
  assert.deepEqual(fightFlip(flipped), { ...pose });
});

test('the limb solver keeps both bone lengths and bends towards the pole', () => {
  const long = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));
  const { mid, end } = fightSolve([0, 0, 0], [0.4, 0, 0], [0, -1, 0], 0.3, 0.3);
  assert.ok(Math.abs(long([0, 0, 0], mid) - 0.3) < 1e-6);
  assert.ok(Math.abs(long(mid, end) - 0.3) < 1e-6);
  assert.ok(mid[1] < 0);
  const far = fightSolve([0, 0, 0], [2, 0, 0], [0, -1, 0], 0.3, 0.3);
  assert.ok(long([0, 0, 0], far.end) <= 0.6);
});
