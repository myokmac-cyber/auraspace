import { useEffect, useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';
import type { SpatialPosition } from '../types/audio';

interface SpatialRadarProps {
  spatial: SpatialPosition;
  virtualizer: number;
  roomSize: number;
  powerOn: boolean;
  isPlaying: boolean;
  onChange: (next: SpatialPosition) => void;
}

const QUICK_SPOTS: Array<{ label: string; pos: SpatialPosition }> = [
  { label: 'Ön', pos: { azimuth: 0, elevation: 12, distance: 0.56 } },
  { label: 'Tavan', pos: { azimuth: 0, elevation: 68, distance: 0.65 } },
  { label: 'Sol', pos: { azimuth: -62, elevation: 18, distance: 0.72 } },
  { label: 'Sağ', pos: { azimuth: 62, elevation: 18, distance: 0.72 } },
];

export function SpatialRadar({
  spatial,
  virtualizer,
  roomSize,
  powerOn,
  isPlaying,
  onChange,
}: SpatialRadarProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  const stateRef = useRef({ spatial, virtualizer, roomSize, powerOn, isPlaying });
  stateRef.current = { spatial, virtualizer, roomSize, powerOn, isPlaying };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let rafId = 0;
    let phase = 0;
    let smoothLevel = 0;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const size = Math.max(200, Math.min(rect.width, rect.height));
      const w = rect.width;
      const h = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2 + 4;
      const R = size * 0.41;
      const { spatial: sp, virtualizer: virt, roomSize: room, powerOn: pwr, isPlaying: playing } = stateRef.current;

      const meters = audioEngine.getMeters();
      const targetLvl = playing ? Math.max(0, Math.min(1, (meters.rmsDb + 48) / 42)) : 0;
      smoothLevel = smoothLevel * 0.85 + targetLvl * 0.15;
      phase += 0.025 + smoothLevel * 0.04;

      // Subtle atmospheric dome glow
      const domeGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, R * 1.15);
      if (pwr) {
        domeGrad.addColorStop(0, `rgba(56, 163, 241, ${0.14 + smoothLevel * 0.1})`);
        domeGrad.addColorStop(0.55, 'rgba(56, 163, 241, 0.04)');
        domeGrad.addColorStop(1, 'rgba(10, 11, 14, 0)');
      } else {
        domeGrad.addColorStop(0, 'rgba(148, 163, 184, 0.06)');
        domeGrad.addColorStop(1, 'rgba(10, 11, 14, 0)');
      }
      ctx.fillStyle = domeGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.15, 0, Math.PI * 2);
      ctx.fill();

      // Concentric acoustic distance rings
      [0.35, 0.68, 1.0].forEach((frac, i) => {
        ctx.beginPath();
        ctx.arc(cx, cy, R * frac, 0, Math.PI * 2);
        ctx.lineWidth = i === 2 ? 1.25 : 1;
        ctx.strokeStyle = i === 2 ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.06)';
        ctx.stroke();
      });

      // Crosshair axes
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - R, cy);
      ctx.lineTo(cx + R, cy);
      ctx.moveTo(cx, cy - R);
      ctx.lineTo(cx, cy + R);
      ctx.stroke();

      // Virtualizer stereo field arc (opens wide as virtualizer increases)
      const spreadDeg = 28 + (virt / 100) * 125;
      const spreadRad = (spreadDeg * Math.PI) / 180;
      const arcR = R * (0.58 + (room / 100) * 0.36);

      ctx.beginPath();
      ctx.arc(cx, cy, arcR, -Math.PI / 2 - spreadRad, -Math.PI / 2 + spreadRad);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = pwr ? 'rgba(56, 163, 241, 0.55)' : 'rgba(148, 163, 184, 0.25)';
      ctx.stroke();

      // Direction ticks
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(152, 162, 179, 0.55)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ÖN', cx, cy - R - 11);
      ctx.fillText('AR', cx, cy + R + 12);
      ctx.fillText('L', cx - R - 12, cy);
      ctx.fillText('R', cx + R + 12, cy);

      // Animated live acoustic wave pulse when playing
      if (pwr && playing && smoothLevel > 0.03) {
        const wave1 = (phase * 0.45) % 1;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(8, wave1 * R), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(56, 163, 241, ${(1 - wave1) * (0.18 + smoothLevel * 0.24)})`;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // Compute draggable source marker in polar 2D projection
      const azRad = (sp.azimuth * Math.PI) / 180;
      const distNorm = Math.max(0.18, Math.min(0.95, 1 - sp.elevation / 110));
      const px = cx + Math.sin(azRad) * distNorm * R;
      const py = cy - Math.cos(azRad) * distNorm * R;

      // Connecting beam from listener center to soundstage focus
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(px, py);
      ctx.strokeStyle = pwr ? 'rgba(56, 163, 241, 0.45)' : 'rgba(148, 163, 184, 0.2)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.setLineDash([]);

      // Listener head marker at center
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#E8F4FF';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(232, 244, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Draggable 3D sound focus puck
      const puckRadius = 11 + smoothLevel * 4;
      ctx.beginPath();
      ctx.arc(px, py, puckRadius + 7, 0, Math.PI * 2);
      ctx.fillStyle = pwr ? 'rgba(56, 163, 241, 0.16)' : 'rgba(148, 163, 184, 0.12)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px, py, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = pwr ? '#38A3F1' : '#64748B';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#0A0B0E';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#F2F5F9';
      ctx.fill();

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const size = Math.max(200, Math.min(rect.width, rect.height));
    const cx = rect.width / 2;
    const cy = rect.height / 2 + 4;
    const R = size * 0.41;

    const dx = clientX - rect.left - cx;
    const dy = clientY - rect.top - cy;

    const angleRad = Math.atan2(dx, -dy);
    const azimuth = Math.round((angleRad * 180) / Math.PI);
    const rNorm = Math.min(0.95, Math.max(0.08, Math.hypot(dx, dy) / R));
    const elevation = Math.round(Math.max(0, Math.min(90, (1 - rNorm) * 110)));
    const distance = Number(Math.max(0.4, Math.min(1.0, 0.4 + rNorm * 0.6)).toFixed(2));

    onChange({ azimuth, elevation, distance });
  };

  return (
    <section
      id="spatial"
      className="flex h-full flex-col rounded-2xl border border-white/8 bg-[#13161C] p-5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight text-[#F2F5F9]">
            Uzamsal Sahne
          </h2>
          <p className="mt-0.5 text-xs text-[#8A94A6]">
            3B ses konumunu yönlendirmek için odak noktasını sürükleyin
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange({ azimuth: 0, elevation: 18, distance: 0.62 })}
          aria-label="Uzamsal konumu ortala"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#1A1E26] text-[#98A2B3] transition-colors hover:bg-[#232833] hover:text-[#F2F5F9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Interactive Acoustic Dome Canvas */}
      <div
        ref={containerRef}
        className="relative mt-4 min-h-[250px] flex-1 overflow-hidden rounded-xl border border-white/8 bg-[#090B0F]"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            draggingRef.current = true;
            updateFromPointer(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            updateFromPointer(e.clientX, e.clientY);
          }}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
          onPointerCancel={() => {
            draggingRef.current = false;
          }}
          className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
          aria-label="3B uzamsal ses sahnesi radarı. Sesin yön açısını ve yüksekliğini ayarlamak için sürükleyin."
        />

        {/* Quiet inline telemetry anchored at bottom of dome */}
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between font-mono text-[11px] tabular-nums text-[#8A94A6]">
          <span>AZ {spatial.azimuth > 0 ? `+${spatial.azimuth}` : spatial.azimuth}°</span>
          <span>EL {spatial.elevation}°</span>
          <span>W {virtualizer}%</span>
        </div>
      </div>

      {/* Quick Soundstage Focus Buttons */}
      <div className="mt-4 grid grid-cols-4 gap-1.5">
        {QUICK_SPOTS.map((spot) => {
          const isMatch =
            Math.abs(spatial.azimuth - spot.pos.azimuth) < 12 &&
            Math.abs(spatial.elevation - spot.pos.elevation) < 14;
          return (
            <button
              key={spot.label}
              type="button"
              onClick={() => onChange(spot.pos)}
              className={`min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
                isMatch
                  ? 'bg-[#38A3F1] text-[#07131E]'
                  : 'bg-[#1A1E26] text-[#B8C1CF] hover:bg-[#232833] hover:text-[#F2F5F9]'
              }`}
            >
              {spot.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
