import type { DspSettings } from '../types/audio';
import { getTodorokiParams } from './todoroki';

/**
 * Estimates the safe automatic headroom trim (in dB, <= 0) needed so heavy EQ boosts,
 * Bass Boost, Dialogue Enhancer, and Super "Todoroki" Sound stay clean and crackle-free
 * without clipping the WaveShaper, limiter, or phone/Bluetooth speakers.
 */
export function computeAutoHeadroomDb(
  settings: Pick<
    DspSettings,
    'bands' | 'bassBoost' | 'dialogueEnhancer' | 'todoroki' | 'volumeLeveler' | 'levelerAmount'
  >
): number {
  const safeBands = Array.isArray(settings.bands) ? settings.bands : [];
  let maxBoost = 0;
  let sumPos = 0;
  let countPos = 0;

  for (const raw of safeBands) {
    const g = Number.isFinite(raw) ? raw : 0;
    if (g > 0) {
      if (g > maxBoost) maxBoost = g;
      sumPos += g;
      countPos += 1;
    }
  }

  // Broad multi-band boosts stack significantly more energy than a single peaking band.
  const avgPos = countPos > 0 ? sumPos / safeBands.length : 0;
  const eqStackDb = maxBoost * 0.55 + avgPos * 0.85;

  // Bass Boost adds low-shelf + sub-punch energy where speakers distort fastest.
  const bassDb = Math.max(0, Math.min(100, settings.bassBoost || 0)) / 100 * 5.2;

  // Dialogue Enhancer boosts mid/presence range.
  const dlgDb = Math.max(0, Math.min(100, settings.dialogueEnhancer || 0)) / 100 * 2.4;

  // Todoroki already applies its own headroomTrimDb, so add only a small extra guard
  // when combined with heavy EQ/bass boosts.
  const td = getTodorokiParams(settings.todoroki);
  const tdExtraDb = td.mode === 'high' ? 1.8 : td.mode === 'low' ? 0.8 : 0;

  // Mild compensation when volume leveler makeup is active.
  const levelerDb = settings.volumeLeveler
    ? (Math.max(0, Math.min(100, settings.levelerAmount || 0)) / 100) * 1.4
    : 0;

  const totalTrim = eqStackDb + bassDb + dlgDb + tdExtraDb + levelerDb;
  if (totalTrim <= 0.1) return 0;

  // Cap at -22 dB so even extreme +12 dB-everywhere settings remain audible and distortion-free.
  return -Number(Math.min(22, totalTrim).toFixed(2));
}
