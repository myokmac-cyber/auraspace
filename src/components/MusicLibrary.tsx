import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Folder,
  FolderPlus,
  HardDrive,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { FolderSummary, ImportProgress, SavedTrackMeta } from '../types/audio';
import { canUseDirectoryPicker } from '../utils/folderPicker';
import { formatBytes, formatTime, UNFILED_FOLDER_KEY } from '../utils/library';

const LIBRARY_COLLAPSED_KEY = 'auraspace.libraryCollapsed.v1';

interface MusicLibraryProps {
  tracks: SavedTrackMeta[];
  allTrackCount: number;
  folders: FolderSummary[];
  selectedFolder: string | null;
  activeTrackId: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  isSaving: boolean;
  importProgress: ImportProgress | null;
  storageError: string | null;
  libraryNotice: string | null;
  onAddFiles: (files: FileList | File[]) => void;
  onPickFolder: () => void;
  onSelectFolder: (folder: string | null) => void;
  onSyncFolder: (folderName: string) => void;
  onDeleteFolder: (folderName: string) => void;
  onSelectTrack: (track: SavedTrackMeta) => void;
  onDeleteTrack: (id: string) => void;
  onClearAll: () => void;
}

export function MusicLibrary({
  tracks,
  allTrackCount,
  folders,
  selectedFolder,
  activeTrackId,
  isPlaying,
  isLoading,
  isSaving,
  importProgress,
  storageError,
  libraryNotice,
  onAddFiles,
  onPickFolder,
  onSelectFolder,
  onSyncFolder,
  onDeleteFolder,
  onSelectTrack,
  onDeleteTrack,
  onClearAll,
}: MusicLibraryProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LIBRARY_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const totalBytes = tracks.reduce((sum, t) => sum + (t.sizeBytes || 0), 0);

  useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, []);

  const toggleCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(LIBRARY_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleFolderClick = () => {
    if (canUseDirectoryPicker()) {
      onPickFolder();
    } else {
      folderInputRef.current?.click();
    }
  };

  const selectedFolderMeta =
    selectedFolder && selectedFolder !== UNFILED_FOLDER_KEY
      ? folders.find((f) => f.name === selectedFolder) ?? null
      : null;

  const savingLabel = importProgress
    ? `Kaydediliyor ${importProgress.done}/${importProgress.total}…`
    : 'Kaydediliyor…';

  return (
    <section
      id="library"
      aria-label="Kayıtlı çevrimdışı şarkılar"
      className="rounded-2xl border border-white/8 bg-[#13161C] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:items-start">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!isCollapsed}
            aria-controls="music-library-body"
            aria-label={isCollapsed ? 'Şarkı listesini genişlet' : 'Şarkı listesini daralt'}
            data-testid="library-collapse-toggle"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#1A1E26] text-[#B8C1CF] transition-colors hover:bg-[#232833] hover:text-[#F2F5F9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] sm:mt-0.5"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${
                isCollapsed ? '-rotate-90' : 'rotate-0'
              }`}
              aria-hidden="true"
            />
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleCollapsed}
                className="text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1]"
              >
                <h2 className="font-[family-name:var(--font-display)] text-base font-semibold text-[#F2F5F9]">
                  Kayıtlı Şarkılar
                </h2>
              </button>
              {allTrackCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#98A2B3]">
                  <HardDrive className="h-3 w-3 text-[#38A3F1]" aria-hidden="true" />
                  {tracks.length} şarkı · {formatBytes(totalBytes)}
                </span>
              )}
            </div>
            {!isCollapsed && (
              <p className="mt-0.5 text-xs text-[#8A94A6]">
                Tek bir klasör veya tek tek şarkı ekleyin — çevrimdışı dinlemek için cihazınızda saklanır.
              </p>
            )}
          </div>
        </div>

        {/* Compact upload buttons shown on mobile when collapsed */}
        {isCollapsed && (
          <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
            <button
              type="button"
              disabled={isSaving}
              onClick={handleFolderClick}
              aria-label="Klasör Ekle"
              title="Klasör Ekle"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#38A3F1] text-[#07131E] transition-colors hover:bg-[#52B2F5] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1]"
            >
              <FolderPlus className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => inputRef.current?.click()}
              aria-label="Şarkı Ekle"
              title="Şarkı Ekle"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#1A1E26] text-[#D6DCE5] transition-colors hover:bg-[#232833] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1]"
            >
              <Plus className="h-4 w-4 text-[#38A3F1]" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className={`flex flex-wrap items-center gap-2 ${isCollapsed ? 'hidden sm:flex' : ''}`}>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac,.opus"
            aria-label="Çevrimdışı kütüphaneye şarkı ekle"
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
            aria-label="Çevrimdışı kütüphaneye klasör ekle"
            data-testid="folder-file-input"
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
            disabled={isSaving}
            onClick={handleFolderClick}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#38A3F1] px-3.5 py-2 text-xs font-semibold text-[#07131E] transition-colors hover:bg-[#52B2F5] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] whitespace-nowrap shrink-0"
          >
            <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            {isSaving ? savingLabel : 'Klasör Ekle'}
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => inputRef.current?.click()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#1A1E26] px-3 py-2 text-xs font-medium text-[#D6DCE5] transition-colors hover:bg-[#232833] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 text-[#38A3F1]" aria-hidden="true" />
            Şarkı Ekle
          </button>

          {allTrackCount > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#1A1E26] px-3 py-2 text-xs font-medium text-[#98A2B3] transition-colors hover:border-red-400/35 hover:bg-red-500/10 hover:text-red-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Tümünü Temizle
            </button>
          )}
        </div>
      </div>

      {!isCollapsed && (
      <div id="music-library-body">

      {/* Folder Tabs / Filter Bar (shown when at least one folder is defined) */}
      {folders.length > 0 && (
        <div
          className="mt-3.5 flex flex-col gap-2.5 border-t border-white/6 pt-3 sm:flex-row sm:items-center sm:justify-between"
          data-testid="folder-filter-bar"
        >
          <div className="scrollbar-none flex w-full min-w-0 items-center gap-1.5 overflow-x-auto pb-0.5 sm:w-auto sm:flex-1">
            <button
              type="button"
              onClick={() => onSelectFolder(null)}
              aria-pressed={selectedFolder === null}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
                selectedFolder === null
                  ? 'bg-[#38A3F1]/18 text-[#E8F4FF] ring-1 ring-inset ring-[#38A3F1]/45'
                  : 'bg-white/[0.04] text-[#98A2B3] hover:bg-white/[0.08] hover:text-[#F2F5F9]'
              }`}
            >
              Tüm Şarkılar
              <span className="font-mono text-[10px] tabular-nums opacity-80">{allTrackCount}</span>
            </button>

            {folders.map((folder) => {
              const isSelected = selectedFolder === folder.name;
              const label = folder.isUnfiled ? 'Sınıflandırılmamış' : folder.name;
              return (
                <button
                  key={folder.name}
                  type="button"
                  onClick={() => onSelectFolder(folder.name)}
                  aria-pressed={isSelected}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
                    isSelected
                      ? 'bg-[#38A3F1]/18 text-[#E8F4FF] ring-1 ring-inset ring-[#38A3F1]/45'
                      : 'bg-white/[0.04] text-[#98A2B3] hover:bg-white/[0.08] hover:text-[#F2F5F9]'
                  }`}
                >
                  <Folder
                    className={`h-3.5 w-3.5 ${isSelected ? 'text-[#38A3F1]' : 'text-[#7C8697]'}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                  <span className="font-mono text-[10px] tabular-nums opacity-80">{folder.count}</span>
                </button>
              );
            })}
          </div>

          {selectedFolderMeta && (
            <div className="flex shrink-0 items-center gap-1.5">
              {selectedFolderMeta.isLinked && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => onSyncFolder(selectedFolderMeta.name)}
                  aria-label={`${selectedFolderMeta.name} klasörünü yeniden tara`}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#1A1E26] px-2.5 text-xs font-medium text-[#D6DCE5] transition-colors hover:bg-[#232833] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-[#38A3F1] ${isSaving ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Eşitle
                </button>
              )}

              <button
                type="button"
                disabled={isSaving}
                onClick={() => onDeleteFolder(selectedFolderMeta.name)}
                aria-label={`${selectedFolderMeta.name} klasörünü kaldır`}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#1A1E26] px-2.5 text-xs font-medium text-[#98A2B3] transition-colors hover:border-red-400/35 hover:bg-red-500/10 hover:text-red-200 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Klasörü Kaldır
              </button>
            </div>
          )}
        </div>
      )}

      {storageError && (
        <p className="mt-3 rounded-lg border border-[#E59F3C]/35 bg-[#E59F3C]/10 px-3 py-2 text-xs text-[#FDE6C4]" role="alert">
          {storageError}
        </p>
      )}

      {libraryNotice && !storageError && (
        <p className="mt-3 rounded-lg border border-[#38A3F1]/25 bg-[#38A3F1]/8 px-3 py-2 text-xs text-[#CDE8FF]" role="status">
          {libraryNotice}
        </p>
      )}

      {isLoading ? (
        <p className="mt-4 text-xs text-[#8A94A6]">Kayıtlı şarkılar cihaz hafızasından yükleniyor…</p>
      ) : allTrackCount === 0 && folders.length === 0 ? (
        <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-white/12 bg-[#0F1218] p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#38A3F1]/12 text-[#38A3F1]">
              <Music2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-[#E5E9F0]">Henüz kayıtlı şarkı yok</p>
              <p className="mt-0.5 text-xs text-[#8A94A6]">
                Alt klasörlerle birlikte tüm müzik klasörünüzü tek seferde eklemek için Klasör Ekle&apos;ye tıklayın ya da tek tek MP3, M4A, WAV veya FLAC dosyaları seçin.
              </p>
            </div>
          </div>
          <p className="shrink-0 text-[11px] text-[#6F798A] sm:max-w-[210px] sm:text-right">
            Web uygulamaları yalnızca bu uygulama içinde çalan şarkılara EQ uygulayabilir; Spotify veya YouTube&apos;a etki etmez.
          </p>
        </div>
      ) : tracks.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-white/10 bg-[#0F1218] px-4 py-5 text-center">
          <p className="text-xs text-[#8A94A6]">
            Bu klasörde henüz ses dosyası bulunamadı.
            {selectedFolderMeta?.isLinked ? ' Yeni eklenen şarkıları kontrol etmek için Eşitle\'ye tıklayın.' : ''}
          </p>
        </div>
      ) : (
        <ul
          className="mt-4 divide-y divide-white/6 overflow-hidden rounded-xl border border-white/7 bg-[#0F1218]"
          data-testid="saved-track-list"
        >
          {tracks.map((track, idx) => {
            const isCurrent = track.id === activeTrackId;
            return (
              <li
                key={track.id}
                className={`flex items-center gap-3 px-3 py-2.5 transition-colors sm:px-4 ${
                  isCurrent ? 'bg-[#38A3F1]/10' : 'hover:bg-white/[0.03]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTrack(track)}
                  aria-label={
                    isCurrent && isPlaying
                      ? `${track.title} şarkısını duraklat`
                      : `${track.title} şarkısını çal`
                  }
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1]"
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-xs transition-colors ${
                      isCurrent
                        ? 'bg-[#38A3F1] text-[#07131E]'
                        : 'bg-white/[0.05] text-[#98A2B3]'
                    }`}
                  >
                    {isCurrent && isPlaying ? (
                      <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                    ) : isCurrent ? (
                      <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
                    ) : (
                      idx + 1
                    )}
                  </span>

                  <span className="min-w-0 flex-1">
                    <span
                      className={`block truncate text-sm font-medium ${
                        isCurrent ? 'text-[#E8F4FF]' : 'text-[#E5E9F0]'
                      }`}
                    >
                      {track.title}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#7C8697]">
                      {selectedFolder === null && track.folderName && (
                        <>
                          <span className="inline-flex max-w-[160px] items-center gap-1 truncate text-[#98A2B3]">
                            <Folder className="h-3 w-3 shrink-0 text-[#38A3F1]/80" aria-hidden="true" />
                            <span className="truncate">{track.folderName}</span>
                          </span>
                          <span>·</span>
                        </>
                      )}
                      <span className="font-mono tabular-nums">
                        {formatBytes(track.sizeBytes)}
                      </span>
                      {track.durationSec >= 1 && (
                        <>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {formatTime(track.durationSec)}
                          </span>
                        </>
                      )}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onDeleteTrack(track.id)}
                  aria-label={`${track.title} şarkısını kaldır`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#7C8697] transition-colors hover:bg-red-500/12 hover:text-red-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      </div>
      )}
    </section>
  );
}
