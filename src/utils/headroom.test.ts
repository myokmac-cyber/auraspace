import assert from 'node:assert/strict';
import test from 'node:test';
import { computeAutoHeadroomDb } from './headroom';

test('computeAutoHeadroomDb returns 0 dB when all processing is flat/off', () => {
  const trim = computeAutoHeadroomDb({
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bassBoost: 0,
    dialogueEnhancer: 0,
    todoroki: 'off',
    volumeLeveler: false,
    levelerAmount: 0,
  });
  assert.equal(trim, 0);
});

test('computeAutoHeadroomDb applies mild trim for typical listening boosts', () => {
  const trim = computeAutoHeadroomDb({
    bands: [2.5, 3, 1.5, 0, -0.5, 0.5, 1.5, 2.5, 2, 1.5],
    bassBoost: 24,
    dialogueEnhancer: 28,
    todoroki: 'off',
    volumeLeveler: true,
    levelerAmount: 35,
  });
  assert.ok(trim < -3 && trim > -8, `Expected mild trim between -8 and -3 dB, got ${trim}`);
});

test('computeAutoHeadroomDb strongly protects headroom when all 10 bands are +12 dB', () => {
  const allPlus12 = computeAutoHeadroomDb({
    bands: [12, 12, 12, 12, 12, 12, 12, 12, 12, 12],
    bassBoost: 0,
    dialogueEnhancer: 0,
    todoroki: 'off',
    volumeLeveler: false,
    levelerAmount: 0,
  });
  assert.ok(allPlus12 <= -15 && allPlus12 >= -22, `Expected strong trim for all +12 dB, got ${allPlus12}`);
});

test('computeAutoHeadroomDb caps trim safely at -22 dB under extreme combined boosts', () => {
  const extreme = computeAutoHeadroomDb({
    bands: [12, 12, 12, 12, 12, 12, 12, 12, 12, 12],
    bassBoost: 100,
    dialogueEnhancer: 100,
    todoroki: 'high',
    volumeLeveler: true,
    levelerAmount: 100,
  });
  assert.equal(extreme, -22);
});
