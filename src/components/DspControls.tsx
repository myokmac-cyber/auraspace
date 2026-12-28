import { useEffect, useRef, useState } from 'react';
import { Flame } from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';
import type { DspSettings, TodorokiMode } from '../types/audio';
import { TODOROKI_CONFIG, TODOROKI_MODES } from '../utils/todoroki';

interface DspControlsProps {
  settings: DspSettings;
  isPlaying: boolean;
  onUpdate: (patch: Partial<DspSettings>) => void;
}

interface SliderRowProps {
  id: string;
  label: string;
  hint: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  formatValue?: (v: number) => string;
  powerOn: boolean;
  onChange: (value: number) => void;
}

function SliderRow({
  id,
  label,
  hint,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '%',
  formatValue,
  powerOn,
  onChange,
}: SliderRowProps) {
  const pct = ((value - min) / (max - min)) * 100;
  const display = formatValue ? formatValue(value) : `${value}${unit}`;

  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-[#F2F5F9]">
          {label}
        </label>
        <span
          className={`font-mono text-xs tabular-nums ${
            powerOn ? 'text-[#38A3F1]' : 'text-[#7C8697]'
          }`}
        >
          {display}
        </span>
      </div>
      <div className="relative flex min-h-[32px] items-center">
        {/* Progress track overlay */}
        <div className="pointer-events-none absolute left-0 right-0 h-1 rounded-full bg-white/10">
          <div
            className={`h-full rounded-full transition-colors ${
              powerOn ? 'bg-[#38A3F1]' : 'bg-[#64748B]'
            }`}
            style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
          />
        </div>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="studio-slider relative z-10 w-full"
        />
      </div>
      <p className="text-[11px] leading-snug text-[#7C8697]">{hint}</p>
    </div>
  );
}

export function DspControls({ settings, isPlaying, onUpdate }: DspControlsProps) {
  const [peakDb, setPeakDb] = useState(-60);
  const [clipping, setClipping] = useState(false);
  const [reductionDb, setReductionDb] = useState(0);
  const clipHoldRef = useRef(0);

  useEffect(() => {
    let rafId = 0;
    let lastTick = 0;
    const tick = (now: number) => {
      if (now - lastTick > 55) {
        lastTick = now;
        const m = audioEngine.getMeters();
        setPeakDb(isPlaying ? m.peakDb : -60);
        setReductionDb(isPlaying ? m.reductionDb : 0);
        if (m.clipping && isPlaying) {
          clipHoldRef.current = now + 900;
          setClipping(true);
        } else if (now > clipHoldRef.current) {
          setClipping(false);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Map -48 dB .. +3 dB onto 0 .. 100%
  const meterPct = Math.max(0, Math.min(100, ((peakDb + 48) / 51) * 100));

  return (
    <section
      id="output"
      className="rounded-2xl border border-white/8 bg-[#13161C] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight text-[#F2F5F9]">
            Ses İşleme
          </h2>
          <p className="mt-0.5 text-xs text-[#8A94A6]">
            Çevresel genişleme, vokal netliği, alt bas gücü ve seviye dengeleme
          </p>
        </div>

        {/* Intelligent Volume Leveler Toggle */}
        <button
          type="button"
          role="switch"
          aria-checked={settings.volumeLeveler}
          onClick={() => onUpdate({ volumeLeveler: !settings.volumeLeveler })}
          className={`inline-flex min-h-[40px] items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
            settings.volumeLeveler
              ? 'border-[#38A3F1]/45 bg-[#38A3F1]/14 text-[#E8F4FF]'
              : 'border-white/10 bg-[#1A1E26] text-[#98A2B3] hover:bg-[#232833] hover:text-[#F2F5F9]'
          }`}
        >
          <span>Ses Dengeleyici</span>
          <span
            className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
              settings.volumeLeveler ? 'bg-[#38A3F1]' : 'bg-white/15'
            }`}
          >
            <span
              className={`h-3 w-3 rounded-full bg-[#0A0B0E] transition-transform duration-150 ${
                settings.volumeLeveler ? 'translate-x-3.5' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>
      </div>

      {/* Super "Todoroki" Sound Control Strip */}
      <div
        className={`mt-5 flex flex-col gap-3 rounded-xl border p-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
          settings.powerOn && settings.todoroki === 'high'
            ? 'border-[#E59F3C]/40 bg-[#E59F3C]/[0.07]'
            : settings.powerOn && settings.todoroki === 'low'
            ? 'border-[#38A3F1]/35 bg-[#38A3F1]/[0.07]'
            : 'border-white/7 bg-[#0F1218]'
        }`}
      >
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
              settings.powerOn && settings.todoroki === 'high'
                ? 'bg-[#E59F3C]/20 text-[#F4BE6A]'
                : settings.powerOn && settings.todoroki === 'low'
                ? 'bg-[#38A3F1]/20 text-[#38A3F1]'
                : 'bg-white/[0.05] text-[#8A94A6]'
            }`}
          >
            <Flame className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-[family-name:var(--font-display)] text-sm font-semibold text-[#F2F5F9]">
                Super &ldquo;Todoroki&rdquo; Sound
              </span>
              {settings.todoroki !== 'off' && (
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    settings.powerOn
                      ? settings.todoroki === 'high'
                        ? 'text-[#F4BE6A]'
                        : 'text-[#6CC0FA]'
                      : 'text-[#7C8697]'
                  }`}
                >
                  +{TODOROKI_CONFIG[settings.todoroki].subShelfDb.toFixed(1)} dB bas · {TODOROKI_CONFIG[settings.todoroki].headroomTrimDb.toFixed(1)} dB denge
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-[#8A94A6]">
              Derin alt bas gümbürtüsü, vurucu kick, çamurlu orta ses kesimi, harmonik sıcaklık ve net tizler.
            </p>
          </div>
        </div>

        <div
          role="group"
          aria-label="Super Todoroki Sound seviyesi"
          className="grid shrink-0 grid-cols-3 gap-1 rounded-lg border border-white/8 bg-[#13161C] p-1"
        >
          {TODOROKI_MODES.map((mode: TodorokiMode) => {
            const active = settings.todoroki === mode;
            const label = mode === 'high' ? 'Yüksek' : mode === 'low' ? 'Düşük' : 'Kapalı';
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                aria-label={`Super Todoroki ${label}`}
                onClick={() => onUpdate({ todoroki: mode })}
                className={`min-h-[34px] min-w-[64px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
                  active
                    ? mode === 'high'
                      ? 'bg-[#E59F3C] text-[#171106]'
                      : mode === 'low'
                      ? 'bg-[#38A3F1] text-[#07131E]'
                      : 'bg-white/14 text-[#F2F5F9]'
                    : 'text-[#98A2B3] hover:bg-white/[0.06] hover:text-[#F2F5F9]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Primary 4 DSP Sliders Grid */}
      <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
        <SliderRow
          id="dsp-surround"
          label="Çevresel Sanallaştırıcı"
          hint="Stereo sahneyi mid/side ayrımı ve çapraz besleme ile genişletir."
          value={settings.surroundVirtualizer}
          powerOn={settings.powerOn}
          onChange={(surroundVirtualizer) => onUpdate({ surroundVirtualizer })}
        />

        <SliderRow
          id="dsp-dialogue"
          label="Diyalog Güçlendirici"
          hint="1.4 – 3.1 kHz arasındaki konuşma ve vokal netliğini öne çıkarır."
          value={settings.dialogueEnhancer}
          powerOn={settings.powerOn}
          onChange={(dialogueEnhancer) => onUpdate({ dialogueEnhancer })}
        />

        <SliderRow
          id="dsp-bass"
          label="Bas Güçlendirme"
          hint="90 Hz altında derin alt bas ve güçlü vurgu ekler."
          value={settings.bassBoost}
          powerOn={settings.powerOn}
          onChange={(bassBoost) => onUpdate({ bassBoost })}
        />

        <SliderRow
          id="dsp-room"
          label="Oda Ambiyansı"
          hint="Açık salon derinliği için hafif erken yansımalar ekler."
          value={settings.roomSize}
          powerOn={settings.powerOn}
          onChange={(roomSize) => onUpdate({ roomSize })}
        />
      </div>

      {/* Output Trim + Limiter Meter Hairline Section */}
      <div className="mt-7 grid grid-cols-1 items-center gap-6 border-t border-white/8 pt-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <SliderRow
            id="dsp-preamp"
            label="Ön Yükselteç (Preamp)"
            hint="Birden fazla EQ bandını yükselttiğinizde temiz ses için biraz düşürün."
            value={settings.preampDb}
            min={-12}
            max={12}
            step={0.5}
            formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`}
            powerOn={settings.powerOn}
            onChange={(preampDb) => onUpdate({ preampDb })}
          />
        </div>

        <div className="lg:col-span-3">
          <SliderRow
            id="dsp-leveler"
            label="Dengeleyici Gücü"
            hint={settings.volumeLeveler ? 'Kısık ve yüksek bölümleri dengeler.' : 'Yukarıdan Ses Dengeleyiciyi açın.'}
            value={settings.levelerAmount}
            powerOn={settings.powerOn && settings.volumeLeveler}
            onChange={(levelerAmount) => onUpdate({ levelerAmount })}
          />
        </div>

        {/* Live Output Peak Meter */}
        <div className="lg:col-span-4">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-medium text-[#D6DCE5]">Çıkış Ölçer</span>
            <span
              className={`font-mono tabular-nums ${
                clipping ? 'text-[#E59F3C]' : 'text-[#8A94A6]'
              }`}
            >
              {clipping ? 'Sınırlayıcı aktif' : peakDb <= -58 ? '-∞ dB' : `${peakDb.toFixed(1)} dB`}
            </span>
          </div>
          <div className="relative mt-2.5 h-2.5 overflow-hidden rounded-full bg-white/8">
            <div
              className={`h-full rounded-full transition-[width,background-color] duration-75 ${
                clipping ? 'bg-[#E59F3C]' : settings.powerOn ? 'bg-[#38A3F1]' : 'bg-[#64748B]'
              }`}
              style={{ width: `${meterPct}%` }}
            />
            {/* -3 dB threshold notch */}
            <div className="absolute bottom-0 top-0 left-[88%] w-px bg-white/25" />
          </div>
          <div className="mt-2 flex items-center justify-between font-mono text-[10px] tabular-nums text-[#6F798A]">
            <span>-48</span>
            <span>-12</span>
            <span>
              {reductionDb < -0.3 ? `GR ${reductionDb.toFixed(1)} dB` : '0 dB'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
