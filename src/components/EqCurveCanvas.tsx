import { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../audio/AudioEngine';
import { EQ_FREQUENCIES, EQ_LABELS, type TodorokiMode } from '../types/audio';
import { getTodorokiGainAtFreq } from '../utils/todoroki';

interface EqCurveCanvasProps {
  bands: number[];
  bassBoost: number;
  dialogueEnhancer: number;
  todoroki: TodorokiMode;
  powerOn: boolean;
  isPlaying: boolean;
  onBandChange: (index: number, gainDb: number) => void;
  onBandCommit?: () => void;
}

const MIN_FREQ = 20;
const MAX_FREQ = 20000;
const MIN_DB = -12;
const MAX_DB = 12;

function freqToX(freq: number, width: number, padX: number): number {
  const usable = width - padX * 2;
  const t = Math.log10(freq / MIN_FREQ) / Math.log10(MAX_FREQ / MIN_FREQ);
  return padX + Math.max(0, Math.min(1, t)) * usable;
}

function dbToY(db: number, height: number, padY: number): number {
  const usable = height - padY * 2;
  const clamped = Math.max(MIN_DB, Math.min(MAX_DB, db));
  const t = (MAX_DB - clamped) / (MAX_DB - MIN_DB);
  return padY + t * usable;
}

function yToDb(y: number, height: number, padY: number): number {
  const usable = height - padY * 2;
  const t = (y - padY) / usable;
  const raw = MAX_DB - t * (MAX_DB - MIN_DB);
  return Math.round(Math.max(MIN_DB, Math.min(MAX_DB, raw)) * 2) / 2;
}

/** Smooth analytic approximation when AudioContext is not yet initialized */
function computeApproxCurve(
  freqs: Float32Array<ArrayBuffer>,
  bands: number[],
  bassBoost: number,
  dialogueEnhancer: number,
  todoroki: TodorokiMode
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(new ArrayBuffer(freqs.length * 4));
  const bassDb = (bassBoost / 100) * 8.5;
  const dlgMidDb = (dialogueEnhancer / 100) * 4.8;
  const dlgPresDb = (dialogueEnhancer / 100) * 6.2;

  for (let i = 0; i < freqs.length; i++) {
    const logF = Math.log2(freqs[i]);
    let sum = 0;
    for (let b = 0; b < EQ_FREQUENCIES.length; b++) {
      if (b === 0) {
        const shelf = 1 / (1 + Math.exp((logF - Math.log2(48)) * 4.8));
        sum += bands[b] * shelf;
      } else if (b === EQ_FREQUENCIES.length - 1) {
        const shelf = 1 / (1 + Math.exp(-(logF - Math.log2(10600)) * 4.8));
        sum += bands[b] * shelf;
      } else {
        const dist = logF - Math.log2(EQ_FREQUENCIES[b]);
        sum += bands[b] * Math.exp(-(dist * dist) / (2 * 0.42 * 0.42));
      }
    }
    const bassShelf = bassDb / (1 + Math.exp((logF - Math.log2(95)) * 2.2));
    const dlgMid = dlgMidDb * Math.exp(-Math.pow(logF - Math.log2(1450), 2) / (2 * 0.55 * 0.55));
    const dlgPres = dlgPresDb * Math.exp(-Math.pow(logF - Math.log2(3100), 2) / (2 * 0.5 * 0.5));
    const tdGain = getTodorokiGainAtFreq(freqs[i], todoroki);
    out[i] = sum + bassShelf + dlgMid + dlgPres + tdGain;
  }
  return out;
}

export function EqCurveCanvas({
  bands,
  bassBoost,
  dialogueEnhancer,
  todoroki,
  powerOn,
  isPlaying,
  onBandChange,
  onBandCommit,
}: EqCurveCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef<number | null>(null);
  const [activeBand, setActiveBand] = useState<number | null>(null);
  const [hoverBand, setHoverBand] = useState<number | null>(null);

  const propsRef = useRef({ bands, bassBoost, dialogueEnhancer, todoroki, powerOn, isPlaying });
  propsRef.current = { bands, bassBoost, dialogueEnhancer, todoroki, powerOn, isPlaying };

  const activeBandRef = useRef<number | null>(null);
  activeBandRef.current = activeBand ?? hoverBand;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const numCurvePoints = 180;
    const curveFreqs = new Float32Array(new ArrayBuffer(numCurvePoints * 4));
    for (let i = 0; i < numCurvePoints; i++) {
      const t = i / (numCurvePoints - 1);
      curveFreqs[i] = MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, t);
    }

    let rafId = 0;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const smoothBars = new Float32Array(64);

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(240, Math.floor(rect.width));
      const height = Math.max(150, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const padX = 24;
      const padY = 22;
      const bottomY = height - padY;
      const {
        bands: curBands,
        bassBoost: curBass,
        dialogueEnhancer: curDlg,
        todoroki: curTodoroki,
        powerOn: curPower,
        isPlaying: curPlay,
      } = propsRef.current;

      // Subtle atmospheric backdrop
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, '#0D1016');
      bgGrad.addColorStop(1, '#090B0F');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Horizontal dB grid lines
      const dbLines = [12, 6, 0, -6, -12];
      ctx.lineWidth = 1;
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';

      for (const db of dbLines) {
        const y = Math.round(dbToY(db, height, padY)) + 0.5;
        ctx.strokeStyle = db === 0 ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.045)';
        ctx.beginPath();
        ctx.moveTo(padX, y);
        ctx.lineTo(width - padX, y);
        ctx.stroke();

        if (db !== 12 && db !== -12) {
          ctx.fillStyle = db === 0 ? 'rgba(232, 244, 255, 0.42)' : 'rgba(152, 162, 179, 0.35)';
          ctx.textAlign = 'left';
          ctx.fillText(`${db > 0 ? '+' : ''}${db}`, 4, y);
        }
      }

      // Vertical frequency guide lines
      for (let i = 0; i < EQ_FREQUENCIES.length; i++) {
        const x = Math.round(freqToX(EQ_FREQUENCIES[i], width, padX)) + 0.5;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
        ctx.beginPath();
        ctx.moveTo(x, padY);
        ctx.lineTo(x, bottomY);
        ctx.stroke();

        ctx.fillStyle = 'rgba(152, 162, 179, 0.45)';
        ctx.textAlign = 'center';
        ctx.fillText(EQ_LABELS[i], x, height - 9);
      }

      // Real-time FFT Spectrum analyzer behind the curve
      const { post, pre } = audioEngine.getSpectrumData();
      const sampleRate = audioEngine.getSampleRate();
      const nyquist = sampleRate / 2;
      const numBars = 64;
      const barWidth = Math.max(2, (width - padX * 2) / numBars - 2);

      for (let i = 0; i < numBars; i++) {
        const t = i / (numBars - 1);
        const fLow = MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, t);
        const bin = Math.min(post.length - 1, Math.max(1, Math.round((fLow / nyquist) * post.length)));
        const rawPost = curPlay ? post[bin] / 255 : 0;
        const rawPre = curPlay ? pre[bin] / 255 : 0;

        const target = Math.max(0, rawPost);
        const decay = prefersReducedMotion ? 0.4 : 0.16;
        smoothBars[i] = target > smoothBars[i] ? smoothBars[i] * 0.45 + target * 0.55 : smoothBars[i] * (1 - decay);

        if (smoothBars[i] > 0.006) {
          const x = freqToX(fLow, width, padX) - barWidth / 2;
          const barH = Math.pow(smoothBars[i], 1.15) * (bottomY - padY) * 0.92;
          const y = bottomY - barH;
          const barGrad = ctx.createLinearGradient(0, y, 0, bottomY);
          if (curPower) {
            barGrad.addColorStop(0, 'rgba(56, 163, 241, 0.34)');
            barGrad.addColorStop(1, 'rgba(56, 163, 241, 0.03)');
          } else {
            barGrad.addColorStop(0, 'rgba(148, 163, 184, 0.22)');
            barGrad.addColorStop(1, 'rgba(148, 163, 184, 0.02)');
          }
          ctx.fillStyle = barGrad;
          ctx.fillRect(x, y, barWidth, barH);
        }

        // Subtle dry input cap tick for visual A/B feedback when power is on
        if (curPower && rawPre > 0.04 && curPlay) {
          const x = freqToX(fLow, width, padX) - barWidth / 2;
          const preH = Math.pow(rawPre, 1.15) * (bottomY - padY) * 0.92;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.fillRect(x, bottomY - preH, barWidth, 1.5);
        }
      }

      // Compute exact EQ response curve (real Biquad math when initialized, analytic fallback prior)
      const response = audioEngine.isInitialized()
        ? audioEngine.getFrequencyResponse(curveFreqs)
        : computeApproxCurve(curveFreqs, curBands, curBass, curDlg, curTodoroki);

      const zeroY = dbToY(0, height, padY);

      // Filled area relative to 0 dB center line
      ctx.beginPath();
      ctx.moveTo(freqToX(curveFreqs[0], width, padX), zeroY);
      for (let i = 0; i < numCurvePoints; i++) {
        const x = freqToX(curveFreqs[i], width, padX);
        const y = dbToY(response[i], height, padY);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(freqToX(curveFreqs[numCurvePoints - 1], width, padX), zeroY);
      ctx.closePath();

      const areaGrad = ctx.createLinearGradient(0, padY, 0, bottomY);
      if (curPower) {
        areaGrad.addColorStop(0, 'rgba(56, 163, 241, 0.24)');
        areaGrad.addColorStop(0.5, 'rgba(56, 163, 241, 0.08)');
        areaGrad.addColorStop(1, 'rgba(56, 163, 241, 0.2)');
      } else {
        areaGrad.addColorStop(0, 'rgba(148, 163, 184, 0.08)');
        areaGrad.addColorStop(1, 'rgba(148, 163, 184, 0.05)');
      }
      ctx.fillStyle = areaGrad;
      ctx.fill();

      // Main EQ response stroke
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < numCurvePoints; i++) {
        const x = freqToX(curveFreqs[i], width, padX);
        const y = dbToY(response[i], height, padY);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineWidth = curPower ? 2.5 : 1.5;
      ctx.strokeStyle = curPower ? '#38A3F1' : 'rgba(148, 163, 184, 0.45)';
      if (curPower) {
        ctx.shadowColor = 'rgba(56, 163, 241, 0.45)';
        ctx.shadowBlur = 10;
      }
      ctx.stroke();
      ctx.restore();

      // Interactive control nodes for all 10 EQ bands
      const hiBand = activeBandRef.current;
      for (let i = 0; i < EQ_FREQUENCIES.length; i++) {
        const nx = freqToX(EQ_FREQUENCIES[i], width, padX);
        const ny = dbToY(curBands[i], height, padY);
        const isHi = hiBand === i;

        if (isHi) {
          ctx.beginPath();
          ctx.arc(nx, ny, 12, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(56, 163, 241, 0.18)';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(nx, ny, isHi ? 6.5 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = curPower ? (isHi ? '#E8F4FF' : '#38A3F1') : '#64748B';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#0A0B0E';
        ctx.stroke();

        // Value readout badge while hovering/dragging a node
        if (isHi) {
          const label = `${EQ_LABELS[i]}Hz  ${curBands[i] > 0 ? '+' : ''}${curBands[i].toFixed(1)} dB`;
          ctx.font = '500 11px "JetBrains Mono", monospace';
          const tw = ctx.measureText(label).width + 14;
          const bx = Math.max(8, Math.min(width - tw - 8, nx - tw / 2));
          const by = ny > 44 ? ny - 32 : ny + 18;
          ctx.fillStyle = '#1A1E26';
          ctx.strokeStyle = 'rgba(56, 163, 241, 0.5)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, 22, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#E8F4FF';
          ctx.textAlign = 'center';
          ctx.fillText(label, bx + tw / 2, by + 11.5);
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const findNearestBand = (clientX: number): { index: number; rect: DOMRect } | null => {
    const container = containerRef.current;
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    const x = clientX - rect.left;
    const padX = 24;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < EQ_FREQUENCIES.length; i++) {
      const bx = freqToX(EQ_FREQUENCIES[i], rect.width, padX);
      const d = Math.abs(x - bx);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return { index: bestIdx, rect };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const hit = findNearestBand(e.clientX);
    if (!hit) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = hit.index;
    setActiveBand(hit.index);
    const db = yToDb(e.clientY - hit.rect.top, hit.rect.height, 22);
    onBandChange(hit.index, db);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingRef.current !== null) {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const db = yToDb(e.clientY - rect.top, rect.height, 22);
      onBandChange(draggingRef.current, db);
      return;
    }
    const hit = findNearestBand(e.clientX);
    if (hit) setHoverBand(hit.index);
  };

  const handlePointerUp = () => {
    if (draggingRef.current !== null) {
      draggingRef.current = null;
      setActiveBand(null);
      onBandCommit?.();
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative h-[200px] w-full overflow-hidden rounded-xl border border-white/8 bg-[#090B0F] sm:h-[228px]"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => setHoverBand(null)}
        className="h-full w-full cursor-ns-resize touch-none"
        aria-label="Etkileşimli frekans yanıt eğrisi ve gerçek zamanlı ses spektrum analizörü. 10 EQ bandından herhangi birini ayarlamak için dikey sürükleyin."
      />
      {!powerOn ? (
        <div className="pointer-events-none absolute right-3 top-3 rounded-md border border-white/10 bg-[#13161C]/90 px-2.5 py-1 text-[11px] font-medium text-[#98A2B3]">
          Devre Dışı
        </div>
      ) : todoroki !== 'off' ? (
        <div
          className={`pointer-events-none absolute right-3 top-3 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
            todoroki === 'high'
              ? 'border-[#E59F3C]/45 bg-[#2A2011]/90 text-[#FDE6C4]'
              : 'border-[#38A3F1]/40 bg-[#102133]/90 text-[#CDE8FF]'
          }`}
        >
          Todoroki {todoroki === 'high' ? 'Yüksek' : 'Düşük'}
        </div>
      ) : null}
    </div>
  );
}
