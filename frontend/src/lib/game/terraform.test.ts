/* eslint-disable @typescript-eslint/no-explicit-any -- the module under test is a plain script */
import assert from 'node:assert/strict';
import test from 'node:test';
import { terraCarveRivers, terraChaikin, terraDrainage, terraDroplets, terraGrid, terraHeightAt, terraLand, terraRivers, terraShape, terraThermal } from './terraform.js';

const small = () => terraShape(terraGrid(65, 200), { kind: 'mountains', seed: 3 });
const steepest = (g: any) => {
  let most = 0;
  for (let j = 1; j < g.n - 1; j += 1) for (let i = 1; i < g.n - 2; i += 1) most = Math.max(most, Math.abs(g.data[j * g.n + i] - g.data[j * g.n + i + 1]) / g.cell);
  return most;
};

test('the same seed gives the same land, and height matches the samples', () => {
  const a = small(), b = small();
  assert.deepEqual(a.data, b.data);
  assert.ok(Math.abs(terraHeightAt(a, -100, -100) - a.data[0]!) < 1e-4);
});

test('rain changes the land without spikes or holes without end', () => {
  const g = small(), before = Float32Array.from(g.data);
  terraDroplets(g, { drops: 3000, seed: 3 });
  assert.ok(g.data.some((v: number, i: number) => Math.abs(v - before[i]!) > 0.5));
  assert.ok(g.data.every((v: number) => Number.isFinite(v) && v > -40 && v < 300));
});

test('slumping makes the steepest slopes gentler', () => {
  const g = small(), before = steepest(g);
  terraThermal(g, { talus: 30, passes: 40 });
  assert.ok(steepest(g) < before);
});

test('water always has a way down, and rivers never rise', () => {
  const g = small(), { filled, parent, area } = terraDrainage(g);
  parent.forEach((down: number, i: number) => { if (down >= 0) assert.ok(filled[down] <= filled[i] + 1e-4); });
  assert.ok(Math.max(...area) > 4000);
  const water = terraRivers(g, { catchment: 1500 });
  assert.ok(water.rivers.length > 0);
  for (const river of water.rivers) for (let i = 1; i < river.length; i += 1) assert.ok(river[i]![1]! <= river[i - 1]![1]!);
  const wet = terraCarveRivers(g, water);
  const [x, level, z] = water.rivers[0]![Math.floor(water.rivers[0]!.length / 2)]!;
  assert.ok(terraHeightAt(g, x!, z!) < level! + 0.5);
  assert.ok(wet.some((v: number) => !Number.isNaN(v)));
});

test('corner cutting keeps both ends', () => {
  const line = terraChaikin([[0, 0], [10, 0], [10, 10]], 3);
  assert.deepEqual(line[0], [0, 0]);
  assert.deepEqual(line[line.length - 1], [10, 10]);
});

test('every kind of land is finite and can be asked about water', () => {
  for (const kind of ['hills', 'valley', 'canyon', 'islands', 'dunes']) {
    const land = terraLand({ kind, seed: 2, size: 300, detail: 65 });
    assert.ok(land.grid.data.every(Number.isFinite), kind);
    const water = land.waterAt(0, 0);
    assert.ok(water === null || Number.isFinite(water));
  }
});
