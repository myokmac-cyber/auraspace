import type { TodorokiMode } from '../types/audio';

export interface TodorokiParams {
  mode: TodorokiMode;
  label: string;
  /** Deep subwoofer extension shelf (~55 Hz) in dB */
  subShelfDb: number;
  /** Physical kick-drum punch peak (~110 Hz) in dB */
  punchPeakDb: number;
  /** Low-mid mud reduction (~320 Hz) in dB (negative) */
  mudCutDb: number;
  /** Vocal/instrument presence boost (~3.1 kHz) in dB */
  presenceDb: number;
  /** High-frequency air sparkle shelf (~10.5 kHz) in dB */
  airShelfDb: number;
  /** Parallel low-end harmonic warmth blend (0..0.4) */
  warmthMix: number;
  /** Soft-clip saturation drive amount (1..4) */
  drive: number;
  /** Stereo side widening bonus */
  widthBonus: number;
  /** Automatic headroom trim in dB (negative) to keep limiter clean */
  headroomTrimDb: number;
}

export const TODOROKI_MODES: readonly TodorokiMode[] = ['off', 'low', 'high'] as const;

export const TODOROKI_CONFIG: Record<TodorokiMode, TodorokiParams> = {
  off: {
    mode: 'off',
    label: 'Off',
    subShelfDb: 0,
    punchPeakDb: 0,
    mudCutDb: 0,
    presenceDb: 0,
    airShelfDb: 0,
    warmthMix: 0,
    drive: 1,
    widthBonus: 0,
    headroomTrimDb: 0,
  },
  low: {
    mode: 'low',
    label: 'Low',
    subShelfDb: 4.5,
    punchPeakDb: 3.2,
    mudCutDb: -1.8,
    presenceDb: 2.2,
    airShelfDb: 2.5,
    warmthMix: 0.08,
    drive: 1.35,
    widthBonus: 0.08,
    headroomTrimDb: -3.0,
  },
  high: {
    mode: 'high',
    label: 'High',
    subShelfDb: 8.0,
    punchPeakDb: 5.5,
    mudCutDb: -3.2,
    presenceDb: 3.8,
    airShelfDb: 4.5,
    warmthMix: 0.14,
    drive: 1.65,
    widthBonus: 0.14,
    headroomTrimDb: -5.0,
  },
};

export function normalizeTodorokiMode(value: unknown): TodorokiMode {
  if (value === 'low' || value === 'high' || value === 'off') {
    return value;
  }
  return 'off';
}

export function getTodorokiParams(mode: TodorokiMode): TodorokiParams {
  return TODOROKI_CONFIG[mode] ?? TODOROKI_CONFIG.off;
}

/**
 * Analytic frequency-response contribution (in dB) of the Super "Todoroki" Sound contour
 * for canvas preview before AudioContext initialization.
 */
export function getTodorokiGainAtFreq(freqHz: number, mode: TodorokiMode): number {
  const p = getTodorokiParams(mode);
  if (p.mode === 'off' || freqHz <= 0) return 0;

  const logF = Math.log2(freqHz);
  const subShelf = p.subShelfDb / (1 + Math.exp((logF - Math.log2(62)) * 2.4));
  const punchPeak = p.punchPeakDb * Math.exp(-Math.pow(logF - Math.log2(110), 2) / (2 * 0.45 * 0.45));
  const mudCut = p.mudCutDb * Math.exp(-Math.pow(logF - Math.log2(320), 2) / (2 * 0.52 * 0.52));
  const presence = p.presenceDb * Math.exp(-Math.pow(logF - Math.log2(3100), 2) / (2 * 0.58 * 0.58));
  const airShelf = p.airShelfDb / (1 + Math.exp(-(logF - Math.log2(9500)) * 2.2));

  return subShelf + punchPeak + mudCut + presence + airShelf;
}

/**
 * Builds a normalized tanh soft-clipping transfer curve for low-end harmonic warmth.
 */
export function buildSoftClipCurve(drive: number, samples = 512): Float32Array<ArrayBuffer> {
  const safeSamples = Math.max(16, Math.floor(samples));
  const safeDrive = Math.max(0.5, drive);
  const curve = new Float32Array(new ArrayBuffer(safeSamples * 4));
  const norm = Math.tanh(safeDrive);
  for (let i = 0; i < safeSamples; i++) {
    const x = (i * 2) / (safeSamples - 1) - 1;
    curve[i] = Math.tanh(x * safeDrive) / norm;
  }
  return curve;
}
