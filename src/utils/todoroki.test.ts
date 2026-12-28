import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSoftClipCurve,
  getTodorokiGainAtFreq,
  getTodorokiParams,
  normalizeTodorokiMode,
} from './todoroki';

test('normalizeTodorokiMode validates modes safely', () => {
  assert.equal(normalizeTodorokiMode('off'), 'off');
  assert.equal(normalizeTodorokiMode('low'), 'low');
  assert.equal(normalizeTodorokiMode('high'), 'high');
  assert.equal(normalizeTodorokiMode('turbo'), 'off');
  assert.equal(normalizeTodorokiMode(undefined), 'off');
});

test('getTodorokiParams scales bass, mud cut, clarity, and headroom trim from off -> low -> high', () => {
  const off = getTodorokiParams('off');
  const low = getTodorokiParams('low');
  const high = getTodorokiParams('high');

  assert.equal(off.subShelfDb, 0);
  assert.ok(low.subShelfDb > off.subShelfDb && high.subShelfDb > low.subShelfDb);
  assert.ok(low.punchPeakDb > 0 && high.punchPeakDb > low.punchPeakDb);
  assert.ok(low.mudCutDb < 0 && high.mudCutDb < low.mudCutDb);
  assert.ok(low.presenceDb > 0 && high.presenceDb > low.presenceDb);
  assert.ok(low.headroomTrimDb < 0 && high.headroomTrimDb < low.headroomTrimDb);
});

test('getTodorokiGainAtFreq produces a clear V-contour (sub boost, mid dip, presence & air lift)', () => {
  assert.equal(getTodorokiGainAtFreq(60, 'off'), 0);

  const subHigh = getTodorokiGainAtFreq(45, 'high');
  const punchHigh = getTodorokiGainAtFreq(110, 'high');
  const midDipHigh = getTodorokiGainAtFreq(320, 'high');
  const presHigh = getTodorokiGainAtFreq(3100, 'high');
  const airHigh = getTodorokiGainAtFreq(14000, 'high');

  assert.ok(subHigh > 5);
  assert.ok(punchHigh > 4);
  assert.ok(midDipHigh < -1.5);
  assert.ok(presHigh > 2.5);
  assert.ok(airHigh > 3);
  assert.ok(getTodorokiGainAtFreq(45, 'high') > getTodorokiGainAtFreq(45, 'low'));
});

test('buildSoftClipCurve produces a monotonic bounded odd-symmetric transfer curve', () => {
  const curve = buildSoftClipCurve(2.4, 257);
  assert.equal(curve.length, 257);
  assert.ok(Math.abs(curve[0] + 1) < 1e-4);
  assert.ok(Math.abs(curve[128]) < 1e-4);
  assert.ok(Math.abs(curve[256] - 1) < 1e-4);
  assert.ok(curve[200] > curve[160] && curve[160] > curve[128]);
});
