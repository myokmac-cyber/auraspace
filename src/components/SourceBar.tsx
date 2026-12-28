import { useEffect, useRef, useState } from 'react';
import {
  FolderPlus,
  Mic,
  MicOff,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DEMO_TRACKS } from '../data/presets';
import type { DemoTrackId, RepeatMode, SourceType } from '../types/audio';
import { canUseDirectoryPicker } from '../utils/folderPicker';
import { formatTime } from '../utils/library';
import { PWAInstallButton } from './PWAInstallButton';

interface SourceBarProps {
  sourceType: SourceType;
  activeDemo: DemoTrackId;
  fileName: string | null;
  hasSavedTracks: boolean;
  repeatMode: RepeatMode;
  shuffle: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  micError: string | null;
  onSelectDemo: (id: DemoTrackId) => void;
  onTogglePlay: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onCycleRepeat: () => void;
  onToggleShuffle: () => void;
  onSeek: (time: number) => void;
  onAddFiles: (files: FileList | File[]) => void;
  onPickFolder: () => void;
  onToggleMic: () => void;
  onVolumeChange: (v: number) => void;
}

export function SourceBar({
  sourceType,
  activeDemo,
  fileName,
  hasSavedTracks,
  repeatMode,
  shuffle,
  isPlaying,
  currentTime,
  duration,
  volume,
  micError,
  onSelectDemo,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onCycleRepeat,
  onToggleShuffle,
  onSeek,
  onAddFiles,
  onPickFolder,
  onToggleMic,
  onVolumeChange,
}: SourceBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [prevVol, setPrevVol] = useState(0.82);

  useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, []);

  const handleFolderClick = () => {
    if (canUseDirectoryPicker()) {
      onPickFolder();
    } else {
      folderInputRef.current?.click();
    }
  };

  const activeTrack = DEMO_TRACKS.find((t) => t.id === activeDemo) ?? DEMO_TRACKS[0];
  const displayTitle =
    sourceType === 'file'
      ? fileName || 'Kayıtlı Ses Parçası'
      : sourceType === 'mic'
      ? 'Canlı Mikrofon Girişi'
      : activeTrack.title;
  const displayMeta =
    sourceType === 'file'
      ? 'Çevrimdışı kayıtlı · Web Audio DSP'
      : sourceType === 'mic'
      ? 'Canlı yakalama · Geri beslemeyi önlemek için kulaklık kullanın'
      : activeTrack.subtitle;

  const repeatLabel =
    repeatMode === 'one'
      ? 'Tek şarkıyı tekrarla'
      : repeatMode === 'all'
      ? 'Tüm şarkıları tekrarla'
      : 'Tekrar kapalı';

  return (
    <section
      id="source"
      className="rounded-2xl border border-white/8 bg-[#13161C] p-4 sm:p-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Transport Controls + Active Source Info */}
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex shrink-0 items-center gap-1.5">
              {hasSavedTracks && (
                <button
                  type="button"
                  onClick={onPrevTrack}
                  aria-label="Önceki şarkı"
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.05] text-[#D6DCE5] transition-colors hover:bg-white/[0.1] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1]"
                >
                  <SkipBack className="h-4 w-4 fill-current" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Oynatmayı duraklat' : 'Oynatmayı başlat'}
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
                  isPlaying
                    ? 'bg-[#38A3F1] text-[#07131E] hover:bg-[#52B2F5]'
                    : 'bg-[#F2F5F9] text-[#0A0B0E] hover:bg-white'
                }`}
              >
                {isPlaying ? (
                  <Pause className="h-5 w-5 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-5 w-5 fill-current" />
                )}
              </button>

              {hasSavedTracks && (
                <button
                  type="button"
                  onClick={onNextTrack}
                  aria-label="Sonraki şarkı"
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.05] text-[#D6DCE5] transition-colors hover:bg-white/[0.1] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1]"
                >
                  <SkipForward className="h-4 w-4 fill-current" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[#F2F5F9]">
                {displayTitle}
              </p>
              <p className="mt-0.5 truncate text-xs text-[#8A94A6]">{displayMeta}</p>
            </div>
          </div>

          {/* Full-width seek slider when playing a saved offline song */}
          {sourceType === 'file' && duration > 0 && (
            <div className="flex w-full min-w-0 items-center gap-2.5">
              <span className="shrink-0 font-mono text-[10px] tabular-nums text-[#8A94A6]">
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration}
                step={0.1}
                value={Math.min(currentTime, duration)}
                aria-label="Ses konumunu sar"
                onChange={(e) => onSeek(Number(e.target.value))}
                className="studio-slider min-w-0 flex-1"
              />
              <span className="shrink-0 font-mono text-[10px] tabular-nums text-[#8A94A6]">
                {formatTime(duration)}
              </span>
            </div>
          )}
        </div>

        {/* Right: Source Actions + Master Volume + Install */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac,.opus"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onAddFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />

          <input
            ref={folderInputRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac,.opus"
            aria-label="Ses klasörü seç"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onAddFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={handleFolderClick}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/10 bg-[#1A1E26] px-3.5 py-2 text-xs font-medium text-[#D6DCE5] transition-colors hover:bg-[#232833] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1]"
          >
            <FolderPlus className="h-3.5 w-3.5 text-[#38A3F1]" aria-hidden="true" />
            Klasör Ekle
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
              sourceType === 'file'
                ? 'border-[#38A3F1]/45 bg-[#38A3F1]/14 text-[#E8F4FF]'
                : 'border-white/10 bg-[#1A1E26] text-[#D6DCE5] hover:bg-[#232833]'
            }`}
          >
            <Upload className="h-3.5 w-3.5 text-[#38A3F1]" aria-hidden="true" />
            Şarkı Ekle
          </button>

          {hasSavedTracks && (
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={onToggleShuffle}
                aria-pressed={shuffle}
                aria-label={shuffle ? 'Karıştırmayı kapat' : 'Karıştırmayı aç'}
                title={shuffle ? 'Karışık açık' : 'Karışık kapalı'}
                className={`flex h-10 w-10 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
                  shuffle
                    ? 'border-[#38A3F1]/45 bg-[#38A3F1]/16 text-[#38A3F1]'
                    : 'border-white/10 bg-[#1A1E26] text-[#98A2B3] hover:bg-[#232833] hover:text-[#F2F5F9]'
                }`}
              >
                <Shuffle className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onCycleRepeat}
                aria-label={repeatLabel}
                title={repeatLabel}
                className={`flex h-10 w-10 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
                  repeatMode !== 'off'
                    ? 'border-[#38A3F1]/45 bg-[#38A3F1]/16 text-[#38A3F1]'
                    : 'border-white/10 bg-[#1A1E26] text-[#98A2B3] hover:bg-[#232833] hover:text-[#F2F5F9]'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Repeat className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleMic}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
              sourceType === 'mic'
                ? 'border-[#E59F3C]/50 bg-[#E59F3C]/15 text-[#FDE6C4]'
                : 'border-white/10 bg-[#1A1E26] text-[#D6DCE5] hover:bg-[#232833]'
            }`}
          >
            {sourceType === 'mic' ? (
              <MicOff className="h-3.5 w-3.5 text-[#E59F3C]" aria-hidden="true" />
            ) : (
              <Mic className="h-3.5 w-3.5 text-[#8A94A6]" aria-hidden="true" />
            )}
            {sourceType === 'mic' ? 'Mik. Kapat' : 'Mikrofon'}
          </button>

          <PWAInstallButton />

          {/* Master Volume Control */}
          <div className="ml-0 flex min-w-[132px] items-center gap-2 rounded-lg bg-[#1A1E26] px-2.5 py-1.5 sm:ml-1">
            <button
              type="button"
              onClick={() => {
                if (volume > 0.01) {
                  setPrevVol(volume);
                  onVolumeChange(0);
                } else {
                  onVolumeChange(prevVol || 0.8);
                }
              }}
              aria-label={volume === 0 ? 'Sesi aç' : 'Sesi kapat'}
              className="flex h-7 w-7 shrink-0 items-center justify-center text-[#98A2B3] transition-colors hover:text-[#F2F5F9]"
            >
              {volume <= 0.01 ? (
                <VolumeX className="h-4 w-4 text-[#8A94A6]" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#D6DCE5]" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              aria-label="Ana çıkış sesi"
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="studio-slider w-20"
            />
          </div>
        </div>
      </div>

      {/* Built-in Synthesized Demo Track Switcher */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/6 pt-3.5">
        <span className="mr-1 text-xs text-[#7C8697]">Test Döngüleri</span>
        {DEMO_TRACKS.map((track) => {
          const isSelected = sourceType === 'demo' && activeDemo === track.id;
          return (
            <button
              key={track.id}
              type="button"
              onClick={() => onSelectDemo(track.id)}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
                isSelected
                  ? 'bg-[#38A3F1]/18 text-[#E8F4FF] ring-1 ring-inset ring-[#38A3F1]/45'
                  : 'bg-white/[0.04] text-[#98A2B3] hover:bg-white/[0.08] hover:text-[#F2F5F9]'
              }`}
            >
              {track.title}
            </button>
          );
        })}
      </div>

      {micError && (
        <p className="mt-3 text-xs text-[#E59F3C]" role="alert">
          {micError}
        </p>
      )}
    </section>
  );
}
