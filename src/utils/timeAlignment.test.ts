import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSpeakerCm,
  computeTimeAlignment,
  formatDelayMs,
  normalizeTimeAlignment,
} from './timeAlignment';

test('clampSpeakerCm restricts values safely between 20 and 300 cm', () => {
  assert.equal(clampSpeakerCm(10), 20);
  assert.equal(clampSpeakerCm(500), 300);
  assert.equal(clampSpeakerCm(125.6), 126);
  assert.equal(clampSpeakerCm(NaN), 100);
});

test('normalizeTimeAlignment handles missing or invalid inputs', () => {
  assert.deepEqual(normalizeTimeAlignment(undefined), { enabled: false, leftCm: 100, rightCm: 100 });
  assert.deepEqual(normalizeTimeAlignment({ enabled: true, leftCm: 80, rightCm: 140 }), {
    enabled: true,
    leftCm: 80,
    rightCm: 140,
  });
});

test('computeTimeAlignment delays the closer speaker accurately at 34.3 cm/ms', () => {
  const driver = computeTimeAlignment({ enabled: true, leftCm: 80, rightCm: 140 });
  assert.equal(driver.delayedChannel, 'left');
  assert.equal(driver.differenceCm, 60);
  assert.ok(Math.abs(driver.leftDelayMs - 1.75) <= 0.01);
  assert.equal(driver.rightDelayMs, 0);

  const passenger = computeTimeAlignment({ enabled: true, leftCm: 140, rightCm: 80 });
  assert.equal(passenger.delayedChannel, 'right');
  assert.equal(passenger.leftDelayMs, 0);
  assert.ok(Math.abs(passenger.rightDelayMs - 1.75) <= 0.01);

  const disabled = computeTimeAlignment({ enabled: false, leftCm: 80, rightCm: 140 });
  assert.equal(disabled.leftDelayMs, 0);
  assert.equal(disabled.rightDelayMs, 0);
  assert.equal(disabled.delayedChannel, 'none');

  const symmetric = computeTimeAlignment({ enabled: true, leftCm: 110, rightCm: 110 });
  assert.equal(symmetric.leftDelayMs, 0);
  assert.equal(symmetric.rightDelayMs, 0);
  assert.equal(symmetric.delayedChannel, 'none');
});

test('formatDelayMs formats zero and positive ms cleanly', () => {
  assert.equal(formatDelayMs(0), '0.00 ms');
  assert.equal(formatDelayMs(1.75), '+1.75 ms');
});
