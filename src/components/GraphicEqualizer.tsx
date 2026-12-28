import { RotateCcw, Save, Trash2 } from 'lucide-react';
import { EQ_FREQUENCIES, EQ_LABELS, type GraphicPreset, type TodorokiMode } from '../types/audio';
import { EqCurveCanvas } from './EqCurveCanvas';

interface GraphicEqualizerProps {
  bands: number[];
  bassBoost: number;
  dialogueEnhancer: number;
  todoroki: TodorokiMode;
  powerOn: boolean;
  isPlaying: boolean;
  activePresetName: string;
  presets: GraphicPreset[];
  onBandChange: (index: number, gainDb: number) => void;
  onSelectPreset: (preset: GraphicPreset) => void;
  onResetFlat: () => void;
  onOpenSaveModal: () => void;
  onDeleteCustomPreset: (id: string) => void;
}

export function GraphicEqualizer({
  bands,
  bassBoost,
  dialogueEnhancer,
  todoroki,
  powerOn,
  isPlaying,
  activePresetName,
  presets,
  onBandChange,
  onSelectPreset,
  onResetFlat,
  onOpenSaveModal,
  onDeleteCustomPreset,
}: GraphicEqualizerProps) {
  const handleFaderPointer = (
    index: number,
    trackEl: HTMLDivElement,
    clientY: number
  ) => {
    const rect = trackEl.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const db = Math.round((12 - ratio * 24) * 2) / 2;
    onBandChange(index, db);
  };

  return (
    <section
      id="equalizer"
      className="rounded-2xl border border-white/8 bg-[#13161C] p-5 sm:p-6"
    >
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight text-[#F2F5F9]">
            Grafik Ekolayzer
          </h2>
          <p className="mt-0.5 text-xs text-[#8A94A6]">
            10 bant stüdyo eğrisi · Noktaları veya sürgüleri kaydırın · Sıfırlamak için çift tıklayın
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onResetFlat}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#1A1E26] px-3 py-2 text-xs font-medium text-[#D6DCE5] transition-colors hover:bg-[#232833] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#8A94A6]" aria-hidden="true" />
            Düz
          </button>
          <button
            type="button"
            onClick={onOpenSaveModal}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#38A3F1]/35 bg-[#38A3F1]/12 px-3 py-2 text-xs font-medium text-[#E8F4FF] transition-colors hover:bg-[#38A3F1]/22 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] whitespace-nowrap shrink-0"
          >
            <Save className="h-3.5 w-3.5 text-[#38A3F1]" aria-hidden="true" />
            Kaydet
          </button>
        </div>
      </div>

      {/* Preset Selector Strip */}
      <div className="scrollbar-none mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
        {presets.map((preset) => {
          const active = activePresetName === preset.name;
          return (
            <div key={preset.id} className="group flex shrink-0 items-center">
              <button
                type="button"
                onClick={() => onSelectPreset(preset)}
                className={`min-h-[36px] px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
                  preset.isCustom ? 'rounded-l-lg' : 'rounded-lg'
                } ${
                  active
                    ? 'bg-[#38A3F1] text-[#07131E]'
                    : 'bg-[#1A1E26] text-[#B8C1CF] hover:bg-[#232833] hover:text-[#F2F5F9]'
                }`}
              >
                {preset.name}
              </button>
              {preset.isCustom && (
                <button
                  type="button"
                  onClick={() => onDeleteCustomPreset(preset.id)}
                  aria-label={`${preset.name} özel ön ayarını sil`}
                  className={`flex min-h-[36px] w-7 items-center justify-center rounded-r-lg border-l border-[#0A0B0E]/40 transition-colors ${
                    active
                      ? 'bg-[#38A3F1]/90 text-[#07131E] hover:bg-[#2C8CD3]'
                      : 'bg-[#1A1E26] text-[#8A94A6] hover:bg-[#3A1E24] hover:text-[#FCA5A5]'
                  }`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Live Spectrum + Draggable EQ Curve */}
      <div className="mt-4">
        <EqCurveCanvas
          bands={bands}
          bassBoost={bassBoost}
          dialogueEnhancer={dialogueEnhancer}
          todoroki={todoroki}
          powerOn={powerOn}
          isPlaying={isPlaying}
          onBandChange={onBandChange}
        />
      </div>

      {/* 10 Vertical Precision Touch Faders */}
      <div className="mt-5 grid grid-cols-10 gap-1 sm:gap-2.5">
        {EQ_FREQUENCIES.map((freq, idx) => {
          const val = bands[idx] ?? 0;
          const pct = ((12 - val) / 24) * 100;
          const isPositive = val > 0;
          const isZero = Math.abs(val) < 0.05;
          const fillTop = isPositive ? pct : 50;
          const fillHeight = Math.abs(pct - 50);

          return (
            <div key={freq} className="flex flex-col items-center">
              {/* dB readout */}
              <span
                className={`mb-2 font-mono text-[10px] tabular-nums sm:text-[11px] ${
                  isZero
                    ? 'text-[#6F798A]'
                    : powerOn
                    ? 'text-[#E8F4FF]'
                    : 'text-[#8A94A6]'
                }`}
              >
                {val > 0 ? `+${val.toFixed(val % 1 === 0 ? 0 : 1)}` : val.toFixed(val % 1 === 0 ? 0 : 1)}
              </span>

              {/* Touch-friendly vertical fader track */}
              <div
                role="slider"
                tabIndex={0}
                aria-label={`${freq} Hz bandı kazancı`}
                aria-valuemin={-12}
                aria-valuemax={12}
                aria-valuenow={val}
                aria-valuetext={`${val > 0 ? '+' : ''}${val.toFixed(1)} desibel`}
                onDoubleClick={() => onBandChange(idx, 0)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
                    e.preventDefault();
                    onBandChange(idx, Math.min(12, Math.round((val + (e.shiftKey ? 1 : 0.5)) * 2) / 2));
                  } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
                    e.preventDefault();
                    onBandChange(idx, Math.max(-12, Math.round((val - (e.shiftKey ? 1 : 0.5)) * 2) / 2));
                  } else if (e.key === 'Home') {
                    e.preventDefault();
                    onBandChange(idx, 0);
                  }
                }}
                onPointerDown={(e) => {
                  const el = e.currentTarget;
                  el.setPointerCapture(e.pointerId);
                  handleFaderPointer(idx, el, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (e.buttons !== 1 && e.pointerType === 'mouse') return;
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    handleFaderPointer(idx, e.currentTarget, e.clientY);
                  }
                }}
                className="group relative flex h-[156px] w-full max-w-[44px] cursor-ns-resize touch-none items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] sm:h-[172px]"
              >
                {/* Center groove */}
                <div className="relative h-full w-1.5 overflow-hidden rounded-full bg-white/10">
                  {/* 0 dB center notch */}
                  <div className="absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 bg-white/30" />
                  {/* Active gain fill */}
                  {!isZero && (
                    <div
                      className={`absolute left-0 right-0 transition-colors ${
                        powerOn ? 'bg-[#38A3F1]' : 'bg-[#64748B]'
                      }`}
                      style={{
                        top: `${fillTop}%`,
                        height: `${fillHeight}%`,
                      }}
                    />
                  )}
                </div>

                {/* Tactile thumb knob */}
                <div
                  className={`pointer-events-none absolute left-1/2 h-3.5 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0A0B0E] transition-transform duration-100 group-hover:scale-110 sm:w-7 ${
                    powerOn
                      ? isZero
                        ? 'bg-[#D6DCE5]'
                        : 'bg-[#F2F5F9] shadow-[0_0_0_1px_rgba(56,163,241,0.55),0_2px_8px_rgba(0,0,0,0.6)]'
                      : 'bg-[#64748B]'
                  }`}
                  style={{ top: `${pct}%` }}
                />
              </div>

              {/* Frequency label */}
              <span className="mt-2 font-mono text-[10px] text-[#8A94A6] sm:text-[11px]">
                {EQ_LABELS[idx]}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
