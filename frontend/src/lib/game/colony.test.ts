/* eslint-disable @typescript-eslint/no-explicit-any -- these describe plain script values of any shape */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COLONY_UNITS, colonyBuild, colonyCellOf, colonyClear, colonyFlow, colonyGame, colonyGrid, colonyMap, colonyNext,
  colonyOrder, colonyPopulation, colonySlots, colonyStep, colonyTrain, colonyUnit,
} from './colony.js';

const run = (state: any, seconds: number, until?: () => boolean) => {
  for (let t = 0; t < seconds; t += 0.05) { colonyStep(state, 0.05); if (until?.()) return true; }
  return false;
};
/* A war with nobody thinking and nobody in the field, to set up a case by hand. */
const quiet = (seed = 3) => { const state = colonyGame({ seed }); state.teams[1].ai = false; state.units.length = 0; return state; };

test('the land is the same for a seed and even for both sides', () => {
  const a = colonyMap(5), b = colonyMap(5);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.obstacles, colonyMap(6).obstacles);
  for (const o of a.obstacles) assert.ok(a.obstacles.some((p: any) => p.kind === o.kind && p.x === -o.x && p.z === -o.z && p.r === o.r));
  assert.equal(a.resources.filter((r: any) => r.kind === 'food').length % 2, 0);
});

test('a flow field leads round a wall and a straight line knows it is blocked', () => {
  const wall = Array.from({ length: 9 }, (_, i) => ({ x: 0, z: -16 + i * 4, r: 2.5 }));
  const blocked = colonyGrid(wall), cost = colonyFlow(blocked, 20, 0);
  assert.equal(colonyClear(blocked, -20, 0, 20, 0), false);
  let x = -20, z = 0, furthest = 0;
  for (let i = 0; i < 80 && Math.hypot(x - 20, z) > 3; i += 1) {
    const next = colonyNext(blocked, cost, x, z);
    assert.ok(next, 'there is a next step');
    [x, z] = next;
    assert.equal(blocked[colonyCellOf(x, z)], 0);
    furthest = Math.max(furthest, Math.abs(z));
  }
  assert.ok(Math.hypot(x - 20, z) <= 3 && furthest > 16, `arrived going round (${x}, ${z}, ${furthest})`);
});

test('slots for a group do not sit on each other', () => {
  const slots = colonySlots(30, 0, 0, 2);
  for (let i = 0; i < 30; i += 1) for (let j = i + 1; j < 30; j += 1) assert.ok(Math.hypot(slots[i][0] - slots[j][0], slots[i][1] - slots[j][1]) > 1.2);
});

test('an ordered group crosses the map, stays out of obstacles and does not pile up', () => {
  const state = quiet();
  const ids = Array.from({ length: 20 }, (_, i) => colonyUnit(state, 'soldier', 0, -46 + (i % 5) * 2, 22 + Math.floor(i / 5) * 2).id);
  colonyOrder(state, ids, { x: 30, z: -6, force: true });
  let inside = 0;
  for (let t = 0; t < 700; t += 1) { colonyStep(state, 0.05); inside += state.units.filter((u: any) => state.blocked[colonyCellOf(u.x, u.z)]).length; }
  assert.equal(inside, 0);
  for (const u of state.units) assert.ok(Math.hypot(u.x - 30, u.z + 6) < 14, `arrived, at ${u.x.toFixed(0)},${u.z.toFixed(0)}`);
  let close = 0;
  for (const a of state.units) for (const b of state.units) if (a.id < b.id && Math.hypot(a.x - b.x, a.z - b.z) < 0.9) close += 1;
  assert.ok(close <= 2, `${close} pairs overlap`);
});

test('workers bring home food and resin', () => {
  const state = colonyGame({ seed: 2 });
  state.teams[1].ai = false;
  const before = { food: state.teams[0].food, resin: state.teams[0].resin };
  run(state, 40);
  assert.ok(state.teams[0].food > before.food + 30, `food ${state.teams[0].food}`);
  assert.ok(state.teams[0].resin > before.resin, `resin ${state.teams[0].resin}`);
});

test('building and training cost resources and respect the population', () => {
  const state = colonyGame({ seed: 2 });
  state.teams[1].ai = false;
  const nest = state.buildings.find((b: any) => b.team === 0);
  Object.assign(state.teams[0], { food: 1000, resin: 500 });
  assert.equal(colonyTrain(state, nest.id, 'soldier'), false, 'a nest makes workers only');
  const hands = state.units.filter((u: any) => u.team === 0 && u.type === 'worker').map((u: any) => u.id);
  assert.equal(colonyBuild(state, 0, 'barracks', nest.x, nest.z, hands), null, 'not on top of the nest');
  const barracks = colonyBuild(state, 0, 'barracks', nest.x + 11, nest.z - 2, hands);
  assert.ok(barracks);
  assert.equal(state.teams[0].food, 880);
  assert.equal(colonyTrain(state, barracks.id, 'soldier'), false, 'not before it is built');
  assert.ok(run(state, 40, () => barracks.built >= 1), 'the workers build it');
  assert.equal(colonyTrain(state, barracks.id, 'soldier'), true);
  const soldiers = () => state.units.filter((u: any) => u.team === 0 && u.type === 'soldier').length, had = soldiers();
  run(state, COLONY_UNITS.soldier.time + 1);
  assert.equal(soldiers(), had + 1);
  for (let i = 0; i < 20; i += 1) colonyTrain(state, nest.id, 'worker');
  const pop = colonyPopulation(state, 0);
  assert.ok(pop.used <= pop.cap && nest.queue.length <= 5);
});

test('soldiers, spitters and towers fight, and the last nest decides it', () => {
  const state = quiet();
  const enemy = state.buildings.find((b: any) => b.team === 1);
  const ids = Array.from({ length: 16 }, (_, i) => colonyUnit(state, i % 2 ? 'spitter' : 'beetle', 0, enemy.x - 16 + (i % 4), enemy.z + 6 + Math.floor(i / 4) * 2).id);
  colonyOrder(state, ids, { target: enemy.id });
  assert.ok(run(state, 120, () => state.winner !== null));
  assert.equal(state.winner, 0);
});

test('the computer gathers, builds an army, attacks and beats a player who does nothing', () => {
  const state = colonyGame({ seed: 4, difficulty: 'normal' });
  for (const u of state.units) if (u.team === 0 && u.type === 'soldier') u.hp = 0;
  let waves = false;
  const over = run(state, 900, () => { waves ||= state.events.some((e: any) => e.type === 'wave'); state.events.length = 0; return state.winner !== null; });
  assert.ok(waves, 'it sends an attack');
  assert.ok(state.buildings.some((b: any) => b.team === 1 && b.type === 'barracks'), 'it builds');
  assert.ok(over && state.winner === 1, `winner ${state.winner} at ${state.time.toFixed(0)}s`);
});

test('two computer colonies play a whole war without breaking', () => {
  for (const seed of [1, 8]) {
    const state = colonyGame({ seed, difficulty: 'hard', duel: true });
    run(state, 600, () => { state.events.length = 0; return state.winner !== null; });
    for (const u of state.units) assert.ok(Number.isFinite(u.x) && Number.isFinite(u.z) && u.hp > 0);
    for (const t of state.teams) assert.ok(t.food >= 0 && t.resin >= 0);
    assert.ok(state.teams[0].kills + state.teams[1].kills > 10, 'they fought');
  }
});
