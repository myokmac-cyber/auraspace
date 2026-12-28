import { RotateCcw, Timer } from 'lucide-react';
import type { TimeAlignmentSettings } from '../types/audio';
import {
  computeTimeAlignment,
  DEFAULT_TIME_ALIGNMENT,
  formatDelayMs,
  MAX_SPEAKER_CM,
  MIN_SPEAKER_CM,
  TIME_ALIGNMENT_PRESETS,
} from '../utils/timeAlignment';

interface TimeAlignmentPanelProps {
  value: TimeAlignmentSettings;
  powerOn: boolean;
  onChange: (next: TimeAlignmentSettings) => void;
}

export function TimeAlignmentPanel({ value, powerOn, onChange }: TimeAlignmentPanelProps) {
  const computed = computeTimeAlignment(value);
  const active = powerOn && value.enabled;

  const leftPct = ((value.leftCm - MIN_SPEAKER_CM) / (MAX_SPEAKER_CM - MIN_SPEAKER_CM)) * 100;
  const rightPct = ((value.rightCm - MIN_SPEAKER_CM) / (MAX_SPEAKER_CM - MIN_SPEAKER_CM)) * 100;

  return (
    <section
      id="time-alignment"
      aria-label="Time Alignment zaman hizalama"
      className="rounded-2xl border border-white/8 bg-[#13161C] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
              active ? 'bg-[#38A3F1]/18 text-[#38A3F1]' : 'bg-white/[0.05] text-[#8A94A6]'
            }`}
          >
            <Timer className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight text-[#F2F5F9]">
              Time Alignment <span className="text-sm font-medium text-[#8A94A6]">· Zaman Hizalama</span>
            </h2>
            <p className="mt-0.5 text-xs text-[#8A94A6]">
              Sol ve sağ hoparlör mesafesini girin; yakındaki hoparlörü geciktirerek sesin kulağınıza aynı anda ulaşmasını sağlar.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_TIME_ALIGNMENT })}
            aria-label="Zaman hizalamayı sıfırla"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#1A1E26] px-3 py-2 text-xs font-medium text-[#D6DCE5] transition-colors hover:bg-[#232833] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#8A94A6]" aria-hidden="true" />
            Sıfırla
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={value.enabled}
            aria-label="Time Alignment aktif"
            onClick={() => onChange({ ...value, enabled: !value.enabled })}
            className={`inline-flex min-h-[38px] items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
              value.enabled
                ? 'border-[#38A3F1]/45 bg-[#38A3F1]/14 text-[#E8F4FF]'
                : 'border-white/10 bg-[#1A1E26] text-[#98A2B3] hover:bg-[#232833] hover:text-[#F2F5F9]'
            }`}
          >
            <span>{value.enabled ? 'Aktif' : 'Kapalı'}</span>
            <span
              className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                value.enabled ? 'bg-[#38A3F1]' : 'bg-white/15'
              }`}
            >
              <span
                className={`h-3 w-3 rounded-full bg-[#0A0B0E] transition-transform duration-150 ${
                  value.enabled ? 'translate-x-3.5' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>
        </div>
      </div>

      {/* Quick Seating Presets */}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <span className="text-xs text-[#7C8697] sm:mr-1">Oturma Konumu</span>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {TIME_ALIGNMENT_PRESETS.map((preset) => {
            const isSelected =
              value.enabled === preset.enabled &&
              value.leftCm === preset.leftCm &&
              value.rightCm === preset.rightCm;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onChange({
                    enabled: preset.enabled,
                    leftCm: preset.leftCm,
                    rightCm: preset.rightCm,
                  })
                }
                title={preset.hint}
                className={`min-h-[38px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] sm:min-h-[34px] ${
                  isSelected
                    ? 'bg-[#38A3F1] text-[#07131E]'
                    : 'bg-[#1A1E26] text-[#B8C1CF] hover:bg-[#232833] hover:text-[#F2F5F9]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Layout: Mini Speaker Geometry + L/R Distance Sliders */}
      <div className="mt-5 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
        {/* Visual Distance Diagram */}
        <div className="rounded-xl border border-white/7 bg-[#0F1218] p-4 lg:col-span-5">
          <div className="relative flex items-center justify-between gap-2">
            {/* Left Speaker Node */}
            <div className="flex w-[92px] flex-col items-start gap-1">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-colors ${
                  active && computed.delayedChannel === 'left'
                    ? 'border-[#38A3F1]/60 bg-[#38A3F1]/18 text-[#E8F4FF]'
                    : 'border-white/10 bg-white/[0.04] text-[#98A2B3]'
                }`}
              >
                L
              </div>
              <span className="text-[11px] font-medium text-[#D6DCE5]">Sol Hoparlör</span>
              <span className="font-mono text-[10px] tabular-nums text-[#8A94A6]">
                {value.leftCm} cm
              </span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  active && computed.leftDelayMs > 0 ? 'text-[#38A3F1]' : 'text-[#6F798A]'
                }`}
              >
                {formatDelayMs(computed.leftDelayMs)}
              </span>
            </div>

            {/* Acoustic Center Axis */}
            <div className="flex min-w-0 flex-1 flex-col items-center gap-2">
              <div className="flex w-full items-center gap-1">
                <div
                  className={`h-px flex-1 transition-colors ${
                    active && computed.delayedChannel === 'left'
                      ? 'bg-[#38A3F1]/75'
                      : 'bg-white/15'
                  }`}
                />
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold transition-colors ${
                    active
                      ? 'border-[#38A3F1]/60 bg-[#38A3F1]/12 text-[#E8F4FF]'
                      : 'border-white/15 bg-white/[0.04] text-[#8A94A6]'
                  }`}
                >
                  Siz
                </div>
                <div
                  className={`h-px flex-1 transition-colors ${
                    active && computed.delayedChannel === 'right'
                      ? 'bg-[#38A3F1]/75'
                      : 'bg-white/15'
                  }`}
                />
              </div>
              <span className="text-center font-mono text-[10px] tabular-nums text-[#7C8697]">
                {computed.differenceCm === 0
                  ? 'Eşit mesafe · 0 ms'
                  : value.enabled
                  ? `${computed.differenceCm} cm fark telafi edildi`
                  : `${computed.differenceCm} cm fark (kapalı)`}
              </span>
            </div>

            {/* Right Speaker Node */}
            <div className="flex w-[92px] flex-col items-end gap-1 text-right">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-colors ${
                  active && computed.delayedChannel === 'right'
                    ? 'border-[#38A3F1]/60 bg-[#38A3F1]/18 text-[#E8F4FF]'
                    : 'border-white/10 bg-white/[0.04] text-[#98A2B3]'
                }`}
              >
                R
              </div>
              <span className="text-[11px] font-medium text-[#D6DCE5]">Sağ Hoparlör</span>
              <span className="font-mono text-[10px] tabular-nums text-[#8A94A6]">
                {value.rightCm} cm
              </span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  active && computed.rightDelayMs > 0 ? 'text-[#38A3F1]' : 'text-[#6F798A]'
                }`}
              >
                {formatDelayMs(computed.rightDelayMs)}
              </span>
            </div>
          </div>
        </div>

        {/* Left & Right cm Sliders */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-7">
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="ta-left-cm" className="text-sm font-medium text-[#F2F5F9]">
                Sol Mesafe (L)
              </label>
              <span className={`font-mono text-xs tabular-nums ${active ? 'text-[#38A3F1]' : 'text-[#7C8697]'}`}>
                {value.leftCm} cm · {formatDelayMs(computed.leftDelayMs)}
              </span>
            </div>
            <div className="relative flex min-h-[32px] items-center">
              <div className="pointer-events-none absolute left-0 right-0 h-1 rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-colors ${active ? 'bg-[#38A3F1]' : 'bg-[#64748B]'}`}
                  style={{ width: `${Math.max(0, Math.min(100, leftPct))}%` }}
                />
              </div>
              <input
                id="ta-left-cm"
                type="range"
                min={MIN_SPEAKER_CM}
                max={MAX_SPEAKER_CM}
                step={1}
                value={value.leftCm}
                onChange={(e) =>
                  onChange({ ...value, enabled: true, leftCm: Number(e.target.value) })
                }
                className="studio-slider relative z-10 w-full"
              />
            </div>
            <p className="text-[11px] leading-snug text-[#7C8697]">
              Sol hoparlörün kulağınıza olan uzaklığı (20–300 cm).
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="ta-right-cm" className="text-sm font-medium text-[#F2F5F9]">
                Sağ Mesafe (R)
              </label>
              <span className={`font-mono text-xs tabular-nums ${active ? 'text-[#38A3F1]' : 'text-[#7C8697]'}`}>
                {value.rightCm} cm · {formatDelayMs(computed.rightDelayMs)}
              </span>
            </div>
            <div className="relative flex min-h-[32px] items-center">
              <div className="pointer-events-none absolute left-0 right-0 h-1 rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-colors ${active ? 'bg-[#38A3F1]' : 'bg-[#64748B]'}`}
                  style={{ width: `${Math.max(0, Math.min(100, rightPct))}%` }}
                />
              </div>
              <input
                id="ta-right-cm"
                type="range"
                min={MIN_SPEAKER_CM}
                max={MAX_SPEAKER_CM}
                step={1}
                value={value.rightCm}
                onChange={(e) =>
                  onChange({ ...value, enabled: true, rightCm: Number(e.target.value) })
                }
                className="studio-slider relative z-10 w-full"
              />
            </div>
            <p className="text-[11px] leading-snug text-[#7C8697]">
              Sağ hoparlörün kulağınıza olan uzaklığı (34,3 cm/ms ses hızı).
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
