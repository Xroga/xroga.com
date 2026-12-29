import test from 'node:test';
import assert from 'node:assert/strict';
import { SKY_WEATHER, skyRadiance, skySun, skyTransmittance } from './daysky.js';

test('the sun is high at noon, low at dawn and dusk and below at midnight', () => {
  assert.ok(skySun(12)[1]! > 0.8);
  assert.ok(Math.abs(skySun(5.5)[1]!) < 0.2 && skySun(5.5)[0]! > 0.8);
  assert.ok(skySun(17.6)[0]! < -0.8);
  assert.ok(skySun(0)[1]! < -0.5);
});

test('low sunlight reddens and none passes through the planet', () => {
  const high = skyTransmittance(200, 1), low = skyTransmittance(200, 0.02);
  assert.ok(high.every((v) => v > 0.7));
  assert.ok(low[0]! > low[2]! * 4);
  assert.deepEqual(skyTransmittance(200, -0.5), [0, 0, 0]);
});

test('the noon sky is blue, the sunset sky near the sun is warm and night is dark', () => {
  const noon = skySun(12), zenith = skyRadiance([0, 1, 0], noon);
  assert.ok(zenith[2]! > zenith[0]! * 2 && zenith[2]! > 0.1 && zenith[2]! < 1.5, String(zenith));
  const dusk = skySun(18.6), glow = skyRadiance([dusk[0]!, 0.03, dusk[2]!], dusk);
  assert.ok(glow[0]! > glow[2]!, String(glow));
  assert.ok(skyRadiance([0, 1, 0], skySun(0)).every((v) => v < 0.005));
});

test('worse weather hides more of the sun', () => {
  assert.ok(SKY_WEATHER.clear!.sun > SKY_WEATHER.cloudy!.sun && SKY_WEATHER.cloudy!.sun > SKY_WEATHER.overcast!.sun);
  assert.equal(SKY_WEATHER.rain!.fall, 'rain');
  assert.equal(SKY_WEATHER.snow!.fall, 'snow');
});
