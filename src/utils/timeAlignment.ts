import type { TimeAlignmentSettings } from '../types/audio';

/** Speed of sound in dry air at ~20°C: 343 m/s = 34.3 cm/ms */
export const SPEED_OF_SOUND_CM_PER_MS = 34.3;
export const MIN_SPEAKER_CM = 20;
export const MAX_SPEAKER_CM = 300;
export const MAX_DELAY_MS = 15;

export const DEFAULT_TIME_ALIGNMENT: TimeAlignmentSettings = {
  enabled: false,
  leftCm: 100,
  rightCm: 100,
};

export interface TimeAlignmentPreset {
  id: string;
  label: string;
  hint: string;
  leftCm: number;
  rightCm: number;
  enabled: boolean;
}

export const TIME_ALIGNMENT_PRESETS: TimeAlignmentPreset[] = [
  { id: 'center', label: 'Merkez', hint: 'Kulaklık / simetrik', leftCm: 100, rightCm: 100, enabled: false },
  { id: 'driver', label: 'Sürücü', hint: 'Sol ön koltuk', leftCm: 80, rightCm: 140, enabled: true },
  { id: 'passenger', label: 'Yolcu', hint: 'Sağ ön koltuk', leftCm: 140, rightCm: 80, enabled: true },
  { id: 'wide', label: 'Geniş Sahne', hint: 'Hafif araç odağı', leftCm: 95, rightCm: 120, enabled: true },
];

export interface ComputedTimeAlignment {
  leftDelayMs: number;
  rightDelayMs: number;
  delayedChannel: 'left' | 'right' | 'none';
  differenceCm: number;
}

export function clampSpeakerCm(cm: number): number {
  if (!Number.isFinite(cm)) return 100;
  return Math.round(Math.max(MIN_SPEAKER_CM, Math.min(MAX_SPEAKER_CM, cm)));
}

export function normalizeTimeAlignment(value: unknown): TimeAlignmentSettings {
  if (!value || typeof value !== 'object') {
    return { ...DEFAULT_TIME_ALIGNMENT };
  }
  const obj = value as Partial<TimeAlignmentSettings>;
  return {
    enabled: Boolean(obj.enabled),
    leftCm: clampSpeakerCm(typeof obj.leftCm === 'number' ? obj.leftCm : 100),
    rightCm: clampSpeakerCm(typeof obj.rightCm === 'number' ? obj.rightCm : 100),
  };
}

/**
 * Delays the closer speaker so sound waves from Left and Right arrive simultaneously at the listener.
 */
export function computeTimeAlignment(settings: TimeAlignmentSettings): ComputedTimeAlignment {
  const leftCm = clampSpeakerCm(settings.leftCm);
  const rightCm = clampSpeakerCm(settings.rightCm);
  const differenceCm = Math.abs(leftCm - rightCm);

  if (!settings.enabled || differenceCm === 0) {
    return {
      leftDelayMs: 0,
      rightDelayMs: 0,
      delayedChannel: 'none',
      differenceCm,
    };
  }

  const maxCm = Math.max(leftCm, rightCm);
  const rawLeftMs = (maxCm - leftCm) / SPEED_OF_SOUND_CM_PER_MS;
  const rawRightMs = (maxCm - rightCm) / SPEED_OF_SOUND_CM_PER_MS;
  const leftDelayMs = Math.min(MAX_DELAY_MS, Number(rawLeftMs.toFixed(2)));
  const rightDelayMs = Math.min(MAX_DELAY_MS, Number(rawRightMs.toFixed(2)));

  return {
    leftDelayMs,
    rightDelayMs,
    delayedChannel: leftDelayMs > 0 ? 'left' : rightDelayMs > 0 ? 'right' : 'none',
    differenceCm,
  };
}

export function formatDelayMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0.005) return '0.00 ms';
  return `+${ms.toFixed(2)} ms`;
}
