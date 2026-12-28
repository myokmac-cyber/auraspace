import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Film,
  Gamepad2,
  Layers,
  Mic,
  Music,
  Power,
  Sliders,
  SlidersHorizontal,
  Volume2,
  Waves,
} from 'lucide-react';
import { audioEngine } from './audio/AudioEngine';
import {
  clearSavedTracks,
  deleteSavedTrack,
  deleteTracksByFolder,
  getTrackBlob,
  listLinkedFolders,
  listSavedTracks,
  saveAudioFiles,
  saveLinkedFolder,
  type AudioFileInput,
  type StoredFolderRecord,
} from './audio/trackStore';
import { DspControls } from './components/DspControls';
import { GraphicEqualizer } from './components/GraphicEqualizer';
import { MusicLibrary } from './components/MusicLibrary';
import { SavePresetModal } from './components/SavePresetModal';
import { SourceBar } from './components/SourceBar';
import { SpatialRadar } from './components/SpatialRadar';
import { TimeAlignmentPanel } from './components/TimeAlignmentPanel';
import {
  BUILTIN_EQ_PRESETS,
  DEFAULT_CUSTOM_PRESETS_KEY,
  DEFAULT_SETTINGS_KEY,
  SOUND_PROFILES,
} from './data/presets';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type {
  DemoTrackId,
  DspSettings,
  GraphicPreset,
  ImportProgress,
  ProfileId,
  RepeatMode,
  SavedTrackMeta,
  SourceType,
  SpatialPosition,
  TimeAlignmentSettings,
} from './types/audio';
import {
  collectAudioFilesFromDirectoryHandle,
  collectFilesFromDataTransfer,
  ensureDirectoryReadPermission,
  pickDirectoryHandle,
} from './utils/folderPicker';
import {
  cycleRepeatMode,
  dedupeCandidateFiles,
  filterTracksByFolder,
  getFolderSummaries,
  getNextTrackIndex,
  getPrevTrackIndex,
  isAudioFile,
  sortCandidatesByPath,
} from './utils/library';
import { normalizeTimeAlignment } from './utils/timeAlignment';
import { normalizeTodorokiMode } from './utils/todoroki';

const PLAYBACK_PREFS_KEY = 'auraspace_playback_prefs_v1';

function getInitialPlaybackPrefs(): { repeatMode: RepeatMode; shuffle: boolean; lastTrackId: string | null } {
  try {
    const raw = localStorage.getItem(PLAYBACK_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<{ repeatMode: RepeatMode; shuffle: boolean; lastTrackId: string | null }>;
      return {
        repeatMode:
          parsed.repeatMode === 'off' || parsed.repeatMode === 'all' || parsed.repeatMode === 'one'
            ? parsed.repeatMode
            : 'all',
        shuffle: Boolean(parsed.shuffle),
        lastTrackId: typeof parsed.lastTrackId === 'string' ? parsed.lastTrackId : null,
      };
    }
  } catch {
    // Ignore storage read issues
  }
  return { repeatMode: 'all', shuffle: false, lastTrackId: null };
}

type MobileTab = 'modes' | 'eq' | 'spatial' | 'output';

const PROFILE_ICONS: Record<ProfileId, typeof Waves> = {
  dynamic: Waves,
  movie: Film,
  music: Music,
  game: Gamepad2,
  voice: Mic,
  custom: SlidersHorizontal,
};

function getInitialSettings(): DspSettings {
  const fallback = SOUND_PROFILES[0];
  try {
    const raw = localStorage.getItem(DEFAULT_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DspSettings>;
      if (Array.isArray(parsed.bands) && parsed.bands.length === 10) {
        return {
          powerOn: typeof parsed.powerOn === 'boolean' ? parsed.powerOn : true,
          profile: parsed.profile ?? fallback.id,
          bands: parsed.bands.map((n) => (Number.isFinite(n) ? Math.max(-12, Math.min(12, n)) : 0)),
          preampDb: typeof parsed.preampDb === 'number' ? parsed.preampDb : fallback.settings.preampDb,
          surroundVirtualizer:
            typeof parsed.surroundVirtualizer === 'number'
              ? parsed.surroundVirtualizer
              : fallback.settings.surroundVirtualizer,
          dialogueEnhancer:
            typeof parsed.dialogueEnhancer === 'number'
              ? parsed.dialogueEnhancer
              : fallback.settings.dialogueEnhancer,
          bassBoost:
            typeof parsed.bassBoost === 'number' ? parsed.bassBoost : fallback.settings.bassBoost,
          volumeLeveler:
            typeof parsed.volumeLeveler === 'boolean'
              ? parsed.volumeLeveler
              : fallback.settings.volumeLeveler,
          levelerAmount:
            typeof parsed.levelerAmount === 'number'
              ? parsed.levelerAmount
              : fallback.settings.levelerAmount,
          roomSize:
            typeof parsed.roomSize === 'number' ? parsed.roomSize : fallback.settings.roomSize,
          todoroki: normalizeTodorokiMode(parsed.todoroki),
          timeAlignment: normalizeTimeAlignment(parsed.timeAlignment),
          spatial: parsed.spatial ?? fallback.settings.spatial,
          eqPresetName: parsed.eqPresetName ?? fallback.settings.eqPresetName,
        };
      }
    }
  } catch {
    // Ignore storage parse issues and fall back cleanly
  }
  return {
    powerOn: true,
    profile: fallback.id,
    ...fallback.settings,
    bands: [...fallback.settings.bands],
    spatial: { ...fallback.settings.spatial },
    timeAlignment: { ...fallback.settings.timeAlignment },
  };
}

function getInitialCustomPresets(): GraphicPreset[] {
  try {
    const raw = localStorage.getItem(DEFAULT_CUSTOM_PRESETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as GraphicPreset[];
      if (Array.isArray(parsed)) {
        return parsed.filter((p) => p && typeof p.name === 'string' && Array.isArray(p.bands) && p.bands.length === 10);
      }
    }
  } catch {
    // Ignore malformed storage
  }
  return [];
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [settings, setSettings] = useState<DspSettings>(getInitialSettings);
  const [customPresets, setCustomPresets] = useState<GraphicPreset[]>(getInitialCustomPresets);
  const [mobileTab, setMobileTab] = useState<MobileTab>('modes');
  const [saveModalOpen, setSaveModalOpen] = useState(false);

  // Audio source, persistent offline library & transport state
  const initialPrefs = useMemo(() => getInitialPlaybackPrefs(), []);
  const [sourceType, setSourceType] = useState<SourceType>('demo');
  const [activeDemo, setActiveDemo] = useState<DemoTrackId>('cinema');
  const [savedTracks, setSavedTracks] = useState<SavedTrackMeta[]>([]);
  const [linkedFolders, setLinkedFolders] = useState<StoredFolderRecord[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(initialPrefs.lastTrackId);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [librarySaving, setLibrarySaving] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [libraryNotice, setLibraryNotice] = useState<string | null>(null);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(initialPrefs.repeatMode);
  const [shuffle, setShuffle] = useState(initialPrefs.shuffle);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.82);
  const [micError, setMicError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const fileListenerBound = useRef(false);
  const savedTracksRef = useRef<SavedTrackMeta[]>(savedTracks);
  const playbackRef = useRef({
    savedTracks,
    queueTracks: savedTracks,
    activeTrackId,
    repeatMode,
    shuffle,
  });
  const handleTrackEndedRef = useRef<() => void>(() => {});

  const folderSummaries = useMemo(
    () =>
      getFolderSummaries(
        savedTracks,
        linkedFolders.filter((f) => Boolean(f.handle)).map((f) => f.name)
      ),
    [savedTracks, linkedFolders]
  );

  const visibleTracks = useMemo(
    () => filterTracksByFolder(savedTracks, selectedFolder),
    [savedTracks, selectedFolder]
  );

  const allPresets = useMemo(
    () => [...BUILTIN_EQ_PRESETS, ...customPresets],
    [customPresets]
  );

  const activeProfileMeta = useMemo(
    () => SOUND_PROFILES.find((p) => p.id === settings.profile) ?? SOUND_PROFILES[0],
    [settings.profile]
  );

  // Push DSP settings into Web Audio engine & persist locally
  useEffect(() => {
    audioEngine.applySettings(settings);
    try {
      localStorage.setItem(DEFAULT_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(DEFAULT_CUSTOM_PRESETS_KEY, JSON.stringify(customPresets));
    } catch {
      // Ignore quota errors
    }
  }, [customPresets]);

  useEffect(() => {
    audioEngine.setMasterVolume(volume);
  }, [volume]);

  useEffect(() => {
    savedTracksRef.current = savedTracks;
    const inSelected = selectedFolder
      ? visibleTracks.some((t) => t.id === activeTrackId)
      : true;
    const queueTracks = selectedFolder && inSelected && visibleTracks.length > 0
      ? visibleTracks
      : savedTracks;
    playbackRef.current = { savedTracks, queueTracks, activeTrackId, repeatMode, shuffle };
  }, [savedTracks, visibleTracks, selectedFolder, activeTrackId, repeatMode, shuffle]);

  useEffect(() => {
    try {
      localStorage.setItem(
        PLAYBACK_PREFS_KEY,
        JSON.stringify({ repeatMode, shuffle, lastTrackId: activeTrackId })
      );
    } catch {
      // Ignore quota errors
    }
  }, [repeatMode, shuffle, activeTrackId]);

  // Load saved offline songs and linked folders from IndexedDB on boot
  useEffect(() => {
    let active = true;
    Promise.all([listSavedTracks(), listLinkedFolders().catch(() => [])])
      .then(([tracks, folders]) => {
        if (!active) return;
        setSavedTracks(tracks);
        setLinkedFolders(folders);
        if (tracks.length > 0) {
          const preferred =
            tracks.find((t) => t.id === initialPrefs.lastTrackId) ?? tracks[0];
          setActiveTrackId(preferred.id);
          setFileName(preferred.title);
          setDuration(preferred.durationSec);
          setSourceType('file');
        } else {
          setActiveTrackId(null);
        }
      })
      .catch(() => {
        if (!active) return;
        setStorageError('Bu tarayıcı modunda çevrimdışı şarkı depolama kullanılamıyor.');
      })
      .finally(() => {
        if (active) setLibraryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialPrefs.lastTrackId]);

  // Clean up audio engine on unmount
  useEffect(() => {
    return () => {
      audioEngine.dispose();
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<DspSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...patch,
      profile: patch.profile ?? (patch.powerOn !== undefined && Object.keys(patch).length === 1 ? prev.profile : 'custom'),
    }));
  }, []);

  const handleTogglePower = useCallback(() => {
    audioEngine.ensureContext();
    setSettings((prev) => ({ ...prev, powerOn: !prev.powerOn }));
  }, []);

  const handleSelectProfile = useCallback((profileId: ProfileId) => {
    const def = SOUND_PROFILES.find((p) => p.id === profileId);
    if (!def) return;
    setSettings((prev) => ({
      ...prev,
      profile: def.id,
      bands: [...def.settings.bands],
      preampDb: def.settings.preampDb,
      surroundVirtualizer: def.settings.surroundVirtualizer,
      dialogueEnhancer: def.settings.dialogueEnhancer,
      bassBoost: def.settings.bassBoost,
      volumeLeveler: def.settings.volumeLeveler,
      levelerAmount: def.settings.levelerAmount,
      roomSize: def.settings.roomSize,
      todoroki: def.settings.todoroki,
      timeAlignment: { ...def.settings.timeAlignment },
      spatial: { ...def.settings.spatial },
      eqPresetName: def.settings.eqPresetName,
    }));
  }, []);

  const handleBandChange = useCallback((index: number, gainDb: number) => {
    setSettings((prev) => {
      const nextBands = [...prev.bands];
      nextBands[index] = gainDb;
      return {
        ...prev,
        profile: 'custom',
        eqPresetName: 'Düzenlendi',
        bands: nextBands,
      };
    });
  }, []);

  const handleSelectPreset = useCallback((preset: GraphicPreset) => {
    setSettings((prev) => ({
      ...prev,
      profile: 'custom',
      eqPresetName: preset.name,
      bands: [...preset.bands],
      surroundVirtualizer: preset.surroundVirtualizer ?? prev.surroundVirtualizer,
      dialogueEnhancer: preset.dialogueEnhancer ?? prev.dialogueEnhancer,
      bassBoost: preset.bassBoost ?? prev.bassBoost,
      volumeLeveler: preset.volumeLeveler ?? prev.volumeLeveler,
      roomSize: preset.roomSize ?? prev.roomSize,
      preampDb: preset.preampDb ?? prev.preampDb,
      todoroki: preset.todoroki ?? prev.todoroki,
      timeAlignment: preset.timeAlignment ? normalizeTimeAlignment(preset.timeAlignment) : prev.timeAlignment,
    }));
  }, []);

  const handleResetFlat = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      profile: 'custom',
      eqPresetName: 'Düz',
      bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    }));
  }, []);

  const handleSaveCustomPreset = useCallback(
    (name: string) => {
      const newPreset: GraphicPreset = {
        id: `custom-${Date.now()}`,
        name,
        bands: [...settings.bands],
        surroundVirtualizer: settings.surroundVirtualizer,
        dialogueEnhancer: settings.dialogueEnhancer,
        bassBoost: settings.bassBoost,
        volumeLeveler: settings.volumeLeveler,
        roomSize: settings.roomSize,
        preampDb: settings.preampDb,
        todoroki: settings.todoroki,
        timeAlignment: { ...settings.timeAlignment },
        isCustom: true,
      };
      setCustomPresets((prev) => [...prev.filter((p) => p.name.toLowerCase() !== name.toLowerCase()), newPreset]);
      setSettings((prev) => ({ ...prev, eqPresetName: name, profile: 'custom' }));
    },
    [settings]
  );

  const handleDeleteCustomPreset = useCallback((id: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleSpatialChange = useCallback((spatial: SpatialPosition) => {
    setSettings((prev) => ({ ...prev, spatial, profile: 'custom' }));
  }, []);

  const handleTimeAlignmentChange = useCallback((timeAlignment: TimeAlignmentSettings) => {
    setSettings((prev) => ({ ...prev, timeAlignment, profile: 'custom' }));
  }, []);

  const handleSelectDemo = useCallback((id: DemoTrackId) => {
    setMicError(null);
    setSourceType('demo');
    setActiveDemo(id);
    audioEngine.startDemo(id);
    setIsPlaying(true);
  }, []);

  const bindAudioElementEvents = useCallback((el: HTMLAudioElement) => {
    if (fileListenerBound.current) return;
    el.addEventListener('timeupdate', () => setCurrentTime(el.currentTime));
    el.addEventListener('loadedmetadata', () => setDuration(el.duration || 0));
    el.addEventListener('ended', () => handleTrackEndedRef.current());
    fileListenerBound.current = true;
  }, []);

  const loadAndPlaySavedTrack = useCallback(
    async (track: SavedTrackMeta, autoPlay = true) => {
      setMicError(null);
      setStorageError(null);
      const blob = await getTrackBlob(track.id);
      if (!blob) {
        setStorageError(`"${track.title}" cihaz hafızasından okunamadı.`);
        return;
      }
      setActiveTrackId(track.id);
      setFileName(track.title);
      setDuration(track.durationSec);
      setCurrentTime(0);
      setSourceType('file');
      const el = audioEngine.loadAudioFile(blob);
      bindAudioElementEvents(el);
      if (autoPlay) {
        try {
          await audioEngine.playFile();
          setIsPlaying(true);
        } catch {
          setIsPlaying(false);
        }
      }
    },
    [bindAudioElementEvents]
  );

  const handleNextTrack = useCallback(
    async (isManualSkip = true) => {
      const { queueTracks: tracks, activeTrackId: currId, repeatMode: mode, shuffle: shuf } =
        playbackRef.current;
      if (tracks.length === 0) return;
      const currIdx = tracks.findIndex((t) => t.id === currId);
      const nextIdx = getNextTrackIndex(currIdx, tracks.length, mode, shuf, isManualSkip);
      if (nextIdx === null) {
        setIsPlaying(false);
        return;
      }
      if (!isManualSkip && mode === 'one' && tracks[nextIdx]?.id === currId) {
        const el = audioEngine.getAudioElement();
        if (el) {
          el.currentTime = 0;
          try {
            await audioEngine.playFile();
            setIsPlaying(true);
            return;
          } catch {
            setIsPlaying(false);
            return;
          }
        }
      }
      await loadAndPlaySavedTrack(tracks[nextIdx], true);
    },
    [loadAndPlaySavedTrack]
  );

  const handlePrevTrack = useCallback(async () => {
    const { queueTracks: tracks, activeTrackId: currId } = playbackRef.current;
    if (tracks.length === 0) return;
    const el = audioEngine.getAudioElement();
    const pos = el?.currentTime ?? 0;
    const currIdx = tracks.findIndex((t) => t.id === currId);
    const prevIdx = getPrevTrackIndex(currIdx, tracks.length, pos);
    if (prevIdx < 0) return;
    if (prevIdx === currIdx && el && pos > 3) {
      el.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    await loadAndPlaySavedTrack(tracks[prevIdx], true);
  }, [loadAndPlaySavedTrack]);

  useEffect(() => {
    handleTrackEndedRef.current = () => {
      void handleNextTrack(false);
    };
  }, [handleNextTrack]);

  const handleTogglePlay = useCallback(async () => {
    setMicError(null);
    if (sourceType === 'demo') {
      if (isPlaying) {
        audioEngine.stopDemo();
        setIsPlaying(false);
      } else {
        audioEngine.startDemo(activeDemo);
        setIsPlaying(true);
      }
      return;
    }
    if (sourceType === 'file') {
      if (isPlaying) {
        audioEngine.pauseFile();
        setIsPlaying(false);
      } else {
        const el = audioEngine.getAudioElement();
        if (el && el.src) {
          try {
            await audioEngine.playFile();
            setIsPlaying(true);
          } catch {
            setIsPlaying(false);
          }
        } else {
          const target =
            savedTracks.find((t) => t.id === activeTrackId) ?? savedTracks[0];
          if (target) {
            await loadAndPlaySavedTrack(target, true);
          }
        }
      }
      return;
    }
    if (sourceType === 'mic') {
      if (isPlaying) {
        audioEngine.stopMic();
        setIsPlaying(false);
      } else {
        try {
          await audioEngine.startMicrophone();
          setIsPlaying(true);
        } catch {
          setMicError('Mikrofon izni reddedildi. Canlı giriş işlemek için tarayıcıdan mikrofon erişimine izin verin.');
          setIsPlaying(false);
        }
      }
    }
  }, [activeDemo, activeTrackId, isPlaying, loadAndPlaySavedTrack, savedTracks, sourceType]);

  const importAudioInputs = useCallback(
    async (rawInputs: AudioFileInput[], folderLabel?: string) => {
      const audioOnly = rawInputs.filter((item) => isAudioFile(item.file));
      if (audioOnly.length === 0) {
        setStorageError(
          folderLabel
            ? `"${folderLabel}" içinde ses dosyası bulunamadı. Desteklenenler: MP3, M4A, WAV, FLAC, OGG veya AAC.`
            : 'Lütfen ses dosyaları seçin (MP3, M4A, WAV, FLAC, OGG veya AAC).'
        );
        return;
      }

      const sorted = sortCandidatesByPath(audioOnly);
      const { unique, skippedCount } = dedupeCandidateFiles(sorted, savedTracksRef.current);

      setMicError(null);
      setStorageError(null);

      if (unique.length === 0) {
        setLibraryNotice(
          folderLabel
            ? `"${folderLabel}" güncel (${skippedCount} şarkı zaten kayıtlı).`
            : `Seçilen tüm şarkılar (${skippedCount}) zaten kütüphanenizde.`
        );
        if (folderLabel) setSelectedFolder(folderLabel);
        return;
      }

      setLibrarySaving(true);
      setImportProgress({ done: 0, total: unique.length, folderName: folderLabel });
      try {
        const added = await saveAudioFiles(unique, (done, total) => {
          setImportProgress({ done, total, folderName: folderLabel });
        });
        setSavedTracks((prev) => [...prev, ...added]);

        const importedFolders = Array.from(
          new Set(added.map((t) => t.folderName).filter((name): name is string => Boolean(name)))
        );
        const focusFolder = folderLabel || (importedFolders.length === 1 ? importedFolders[0] : null);
        if (focusFolder) {
          setSelectedFolder(focusFolder);
        }

        const skipSuffix =
          skippedCount > 0 ? ` (${skippedCount} tanesi zaten kayıtlıydı)` : '';
        setLibraryNotice(
          focusFolder
            ? `"${focusFolder}" klasöründen ${added.length} şarkı eklendi${skipSuffix}.`
            : `${added.length} şarkı eklendi${skipSuffix}.`
        );

        if (added.length > 0) {
          const first = added[0];
          setActiveTrackId(first.id);
          setFileName(first.title);
          setDuration(first.durationSec);
          setCurrentTime(0);
          setSourceType('file');
          const el = audioEngine.loadAudioFile(unique[0].file);
          bindAudioElementEvents(el);
          try {
            await audioEngine.playFile();
            setIsPlaying(true);
          } catch {
            setIsPlaying(false);
          }
        }
      } catch (err) {
        setStorageError(
          err instanceof Error
            ? err.message
            : 'Şarkılar kaydedilemedi. Cihaz hafızanız dolu olabilir.'
        );
      } finally {
        setLibrarySaving(false);
        setImportProgress(null);
      }
    },
    [bindAudioElementEvents]
  );

  const handleAddFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const inputs: AudioFileInput[] = Array.from(fileList).map((file) => ({ file }));
      await importAudioInputs(inputs);
    },
    [importAudioInputs]
  );

  const handlePickLinkedFolder = useCallback(async () => {
    setStorageError(null);
    setLibraryNotice(null);
    try {
      const handle = await pickDirectoryHandle();
      if (!handle) return;
      const files = await collectAudioFilesFromDirectoryHandle(handle, handle.name);
      await saveLinkedFolder(handle.name, handle);
      setLinkedFolders((prev) => {
        const rest = prev.filter((f) => f.name !== handle.name);
        return [...rest, { name: handle.name, addedAt: Date.now(), handle }];
      });
      setSelectedFolder(handle.name);
      await importAudioInputs(files, handle.name);
    } catch (err) {
      setStorageError(
        err instanceof Error
          ? err.message
          : 'Bu klasör açılamadı. Klasörü doğrudan uygulama içine sürüklemeyi deneyin.'
      );
    }
  }, [importAudioInputs]);

  const handleSyncFolder = useCallback(
    async (folderName: string) => {
      const record = linkedFolders.find((f) => f.name === folderName);
      if (!record?.handle) return;
      setStorageError(null);
      try {
        const allowed = await ensureDirectoryReadPermission(record.handle);
        if (!allowed) {
          setStorageError(`"${folderName}" klasörünü okuma izni reddedildi.`);
          return;
        }
        const files = await collectAudioFilesFromDirectoryHandle(record.handle, folderName);
        await importAudioInputs(files, folderName);
      } catch {
        setStorageError(`"${folderName}" yeniden taranamadı. Klasör taşındıysa tekrar ekleyin.`);
      }
    },
    [importAudioInputs, linkedFolders]
  );

  const handleDeleteFolder = useCallback(
    async (folderName: string) => {
      setStorageError(null);
      setLibraryNotice(null);
      try {
        await deleteTracksByFolder(folderName);
        const remaining = savedTracks.filter((t) => (t.folderName || '').trim() !== folderName);
        setSavedTracks(remaining);
        setLinkedFolders((prev) => prev.filter((f) => f.name !== folderName));
        if (selectedFolder === folderName) {
          setSelectedFolder(null);
        }
        const removedActive = savedTracks.some(
          (t) => t.id === activeTrackId && (t.folderName || '').trim() === folderName
        );
        if (removedActive) {
          audioEngine.pauseFile();
          setIsPlaying(false);
          setCurrentTime(0);
          if (remaining.length > 0) {
            const next = remaining[0];
            setActiveTrackId(next.id);
            setFileName(next.title);
            setDuration(next.durationSec);
          } else {
            setActiveTrackId(null);
            setFileName(null);
            setDuration(0);
            setSourceType('demo');
          }
        }
        setLibraryNotice(`"${folderName}" klasörü kaldırıldı.`);
      } catch {
        setStorageError(`"${folderName}" klasörü kaldırılamadı.`);
      }
    },
    [activeTrackId, savedTracks, selectedFolder]
  );

  const handleSelectSavedTrack = useCallback(
    async (track: SavedTrackMeta) => {
      if (sourceType === 'file' && activeTrackId === track.id) {
        await handleTogglePlay();
        return;
      }
      await loadAndPlaySavedTrack(track, true);
    },
    [activeTrackId, handleTogglePlay, loadAndPlaySavedTrack, sourceType]
  );

  const handleDeleteSavedTrack = useCallback(
    async (id: string) => {
      setStorageError(null);
      setLibraryNotice(null);
      try {
        await deleteSavedTrack(id);
        const remaining = savedTracks.filter((t) => t.id !== id);
        setSavedTracks(remaining);
        if (activeTrackId === id) {
          audioEngine.pauseFile();
          setIsPlaying(false);
          setCurrentTime(0);
          if (remaining.length > 0) {
            const next = remaining[0];
            setActiveTrackId(next.id);
            setFileName(next.title);
            setDuration(next.durationSec);
          } else {
            setActiveTrackId(null);
            setFileName(null);
            setDuration(0);
            setSourceType('demo');
          }
        }
      } catch {
        setStorageError('Şarkı cihaz hafızasından kaldırılamadı.');
      }
    },
    [activeTrackId, savedTracks]
  );

  const handleClearLibrary = useCallback(async () => {
    setStorageError(null);
    setLibraryNotice(null);
    try {
      await clearSavedTracks();
      audioEngine.pauseFile();
      setSavedTracks([]);
      setLinkedFolders([]);
      setSelectedFolder(null);
      setActiveTrackId(null);
      setFileName(null);
      setDuration(0);
      setCurrentTime(0);
      setIsPlaying(false);
      setSourceType('demo');
    } catch {
      setStorageError('Kayıtlı şarkılar temizlenemedi.');
    }
  }, []);

  // Lock-screen & notification controls on phones (Media Session API)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      if (sourceType === 'file' && fileName) {
        ms.metadata = new MediaMetadata({
          title: fileName,
          artist: 'AuraSpace Çevrimdışı Kütüphane',
          album: activeProfileMeta.name,
        });
      }
      ms.playbackState = isPlaying ? 'playing' : 'paused';
      ms.setActionHandler('play', () => {
        if (!isPlaying) void handleTogglePlay();
      });
      ms.setActionHandler('pause', () => {
        if (isPlaying) void handleTogglePlay();
      });
      ms.setActionHandler('previoustrack', () => void handlePrevTrack());
      ms.setActionHandler('nexttrack', () => void handleNextTrack(true));
    } catch {
      // Ignore browsers that partially implement MediaSession
    }
  }, [activeProfileMeta.name, fileName, handleNextTrack, handlePrevTrack, handleTogglePlay, isPlaying, sourceType]);

  const handleSeek = useCallback((time: number) => {
    const el = audioEngine.getAudioElement();
    if (el) {
      el.currentTime = time;
      setCurrentTime(time);
    }
  }, []);

  const handleToggleMic = useCallback(async () => {
    setMicError(null);
    if (sourceType === 'mic' && isPlaying) {
      audioEngine.stopMic();
      setIsPlaying(false);
      setSourceType('demo');
      return;
    }
    try {
      await audioEngine.startMicrophone();
      setSourceType('mic');
      setIsPlaying(true);
    } catch {
      setMicError('Mikrofon erişimi kullanılamıyor veya reddedildi. Canlı giriş açarken kulaklık kullanın.');
      setIsPlaying(false);
    }
  }, [isPlaying, sourceType]);

  // Keyboard shortcuts: Space to play/pause, P to bypass A/B
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (inEditable) return;

      if (e.code === 'Space') {
        e.preventDefault();
        void handleTogglePlay();
      } else if (e.key.toLowerCase() === 'p' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        handleTogglePower();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleTogglePower]);

  // Global drag-and-drop audio files and folders
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer?.types.includes('Files')) {
        setIsDraggingFile(true);
      }
    };
    const onDragLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) {
        setIsDraggingFile(false);
      }
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      setIsDraggingFile(false);
      if (e.dataTransfer) {
        void collectFilesFromDataTransfer(e.dataTransfer).then((items) => {
          if (items.length > 0) {
            void importAudioInputs(items);
          }
        });
      }
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [importAudioInputs]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-[#F2F5F9]">
      {/* Drag-and-drop overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#0A0B0E]/85 backdrop-blur-sm">
          <div className="rounded-2xl border border-dashed border-[#38A3F1] bg-[#13161C] px-10 py-8 text-center">
            <p className="font-[family-name:var(--font-display)] text-xl font-semibold text-[#F2F5F9]">
              Çevrimdışı kaydetmek için şarkı veya klasör bırakın
            </p>
            <p className="mt-1 text-sm text-[#8A94A6]">MP3, WAV, FLAC, OGG veya M4A — alt klasörler dahil</p>
          </div>
        </div>
      )}

      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#0A0B0E]/92 backdrop-blur-md">
        <div className="mx-auto flex h-[54px] max-w-[1360px] items-center justify-between gap-8 px-4 sm:h-16 sm:px-6">
          {/* Zone 1: Single text wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[#F2F5F9] whitespace-nowrap shrink-0 sm:text-xl"
          >
            AuraSpace
          </a>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav className="hidden items-center gap-7 text-sm font-medium text-[#98A2B3] md:flex">
            <button
              type="button"
              onClick={() => scrollToSection('profiles')}
              className="transition-colors hover:text-[#F2F5F9] whitespace-nowrap shrink-0"
            >
              Profiller
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('equalizer')}
              className="transition-colors hover:text-[#F2F5F9] whitespace-nowrap shrink-0"
            >
              Ekolayzer
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('spatial')}
              className="transition-colors hover:text-[#F2F5F9] whitespace-nowrap shrink-0"
            >
              Uzamsal
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('time-alignment')}
              className="transition-colors hover:text-[#F2F5F9] whitespace-nowrap shrink-0"
            >
              Zaman Hizalama
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('output')}
              className="transition-colors hover:text-[#F2F5F9] whitespace-nowrap shrink-0"
            >
              Çıkış
            </button>
          </nav>

          {/* Zone 3: Primary action — Master DSP Power / Bypass */}
          <button
            type="button"
            onClick={handleTogglePower}
            aria-pressed={settings.powerOn}
            className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] sm:min-h-[40px] sm:px-4 ${
              settings.powerOn
                ? 'bg-[#38A3F1] text-[#07131E] hover:bg-[#52B2F5]'
                : 'border border-white/15 bg-[#1A1E26] text-[#D6DCE5] hover:bg-[#232833]'
            }`}
          >
            <Power className="h-3.5 w-3.5" aria-hidden="true" />
            {settings.powerOn ? 'Açık' : 'Devre Dışı'}
          </button>
        </div>
      </header>

      {/* Main Studio Console */}
      <main
        id="top"
        className="mx-auto max-w-[1360px] space-y-5 px-4 pb-24 pt-5 sm:space-y-6 sm:px-6 sm:pb-12 sm:pt-6"
      >
        {/* Source & Playback Transport */}
        <SourceBar
          sourceType={sourceType}
          activeDemo={activeDemo}
          fileName={fileName}
          hasSavedTracks={savedTracks.length > 0}
          repeatMode={repeatMode}
          shuffle={shuffle}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          volume={volume}
          micError={micError}
          onSelectDemo={handleSelectDemo}
          onTogglePlay={() => void handleTogglePlay()}
          onPrevTrack={() => void handlePrevTrack()}
          onNextTrack={() => void handleNextTrack(true)}
          onCycleRepeat={() => setRepeatMode((m) => cycleRepeatMode(m))}
          onToggleShuffle={() => setShuffle((s) => !s)}
          onSeek={handleSeek}
          onAddFiles={(files) => void handleAddFiles(files)}
          onPickFolder={() => void handlePickLinkedFolder()}
          onToggleMic={() => void handleToggleMic()}
          onVolumeChange={setVolume}
        />

        {/* Persistent Offline Music Library */}
        <div className={`${mobileTab === 'modes' ? 'block' : 'hidden'} md:block`}>
          <MusicLibrary
            tracks={visibleTracks}
            allTrackCount={savedTracks.length}
            folders={folderSummaries}
            selectedFolder={selectedFolder}
            activeTrackId={sourceType === 'file' ? activeTrackId : null}
            isPlaying={isPlaying}
            isLoading={libraryLoading}
            isSaving={librarySaving}
            importProgress={importProgress}
            storageError={storageError}
            libraryNotice={libraryNotice}
            onAddFiles={(files) => void handleAddFiles(files)}
            onPickFolder={() => void handlePickLinkedFolder()}
            onSelectFolder={setSelectedFolder}
            onSyncFolder={(name) => void handleSyncFolder(name)}
            onDeleteFolder={(name) => void handleDeleteFolder(name)}
            onSelectTrack={(track) => void handleSelectSavedTrack(track)}
            onDeleteTrack={(id) => void handleDeleteSavedTrack(id)}
            onClearAll={() => void handleClearLibrary()}
          />
        </div>

        {/* Sound Profiles Section (Visible on Desktop always, and on 'modes' tab on Mobile) */}
        <section
          id="profiles"
          className={`${mobileTab === 'modes' ? 'block' : 'hidden'} md:block`}
        >
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[#F2F5F9] [text-wrap:balance] sm:text-[26px]">
                {activeProfileMeta.name} Ses Profili
              </h1>
              <p className="mt-0.5 text-sm text-[#8A94A6]">
                {activeProfileMeta.description}
              </p>
            </div>
            <p className="hidden text-xs text-[#6F798A] lg:block">
              Boşluk: çal/duraklat · P: işlem öncesi/sonrası karşılaştır
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 lg:gap-3">
            {SOUND_PROFILES.map((profile) => {
              const Icon = PROFILE_ICONS[profile.id];
              const isActive = settings.profile === profile.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => handleSelectProfile(profile.id)}
                  aria-pressed={isActive}
                  className={`flex min-h-[96px] flex-col items-start justify-between rounded-2xl border p-4 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38A3F1] ${
                    isActive
                      ? settings.powerOn
                        ? 'border-[#38A3F1]/70 bg-[#38A3F1]/12 text-[#F2F5F9]'
                        : 'border-white/25 bg-[#1A1E26] text-[#F2F5F9]'
                      : 'border-white/7 bg-[#13161C] text-[#D6DCE5] hover:border-white/15 hover:bg-[#181C24]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <Icon
                      className={`h-5 w-5 ${
                        isActive && settings.powerOn ? 'text-[#38A3F1]' : 'text-[#8A94A6]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="font-mono text-[10px] tabular-nums text-[#7C8697]">
                      {profile.settings.surroundVirtualizer}%
                    </span>
                  </div>
                  <div className="mt-3">
                    <div className="font-[family-name:var(--font-display)] text-sm font-semibold">
                      {profile.name}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-tight text-[#8A94A6]">
                      {profile.tagline}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Primary Workstation Row: 10-Band EQ + 3D Spatial Radar */}
        <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12 lg:gap-6">
          <div
            className={`${
              mobileTab === 'eq' ? 'block' : 'hidden'
            } md:block lg:col-span-8`}
          >
            <GraphicEqualizer
              bands={settings.bands}
              bassBoost={settings.bassBoost}
              dialogueEnhancer={settings.dialogueEnhancer}
              todoroki={settings.todoroki}
              powerOn={settings.powerOn}
              isPlaying={isPlaying}
              activePresetName={settings.eqPresetName}
              presets={allPresets}
              onBandChange={handleBandChange}
              onSelectPreset={handleSelectPreset}
              onResetFlat={handleResetFlat}
              onOpenSaveModal={() => setSaveModalOpen(true)}
              onDeleteCustomPreset={handleDeleteCustomPreset}
            />
          </div>

          <div
            className={`${
              mobileTab === 'spatial' ? 'block' : 'hidden'
            } md:block lg:col-span-4`}
          >
            <SpatialRadar
              spatial={settings.spatial}
              virtualizer={settings.surroundVirtualizer}
              roomSize={settings.roomSize}
              powerOn={settings.powerOn}
              isPlaying={isPlaying}
              onChange={handleSpatialChange}
            />
          </div>
        </div>

        {/* DSP Processing & Limiter Meter Row */}
        <div className={`${mobileTab === 'output' || mobileTab === 'modes' ? 'block' : 'hidden'} md:block`}>
          <DspControls
            settings={settings}
            isPlaying={isPlaying}
            onUpdate={updateSettings}
          />
        </div>

        {/* Time Alignment Studio Panel */}
        <div className={`${mobileTab === 'spatial' || mobileTab === 'output' ? 'block' : 'hidden'} md:block`}>
          <TimeAlignmentPanel
            value={settings.timeAlignment}
            powerOn={settings.powerOn}
            onChange={handleTimeAlignmentChange}
          />
        </div>

        {/* Clean Minimal Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/6 pt-5 text-xs text-[#6F798A]">
          <span>AuraSpace Uzamsal Ekolayzer · Gerçek zamanlı Web Audio DSP</span>
          <span>
            Yerleşik test döngülerini, cihazınızdaki ses dosyalarını veya mikrofon girişini doğrudan tarayıcınızda işler.
          </span>
        </footer>
      </main>

      {/* Mobile Native-App Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Ekolayzer bölümleri"
        className="pb-safe fixed bottom-0 left-0 right-0 z-40 grid h-[60px] grid-cols-4 border-t border-white/10 bg-[#0A0B0E]/94 backdrop-blur-md md:hidden"
      >
        {(
          [
            { id: 'modes', label: 'Modlar', icon: Layers },
            { id: 'eq', label: 'Ekolayzer', icon: Sliders },
            { id: 'spatial', label: 'Uzamsal', icon: Compass },
            { id: 'output', label: 'Çıkış', icon: Volume2 },
          ] as const
        ).map(({ id, label, icon: TabIcon }) => {
          const active = mobileTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setMobileTab(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-[#38A3F1]' : 'text-[#8A94A6]'
              }`}
            >
              <TabIcon className="h-5 w-5" aria-hidden="true" />
              <span className="text-[10px] font-medium tracking-tight">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Offline Connectivity Notice */}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-20 left-4 z-50 rounded-lg border border-[#E59F3C]/40 bg-[#1F1A12] px-3 py-2 text-xs font-medium text-[#FDE6C4] shadow-xl md:bottom-4"
        >
          Çevrimdışı mod · Ekolayzer ve yerel sesler aktif kalmaya devam ediyor
        </div>
      )}

      {/* Save Custom Preset Modal */}
      <SavePresetModal
        open={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        onSave={handleSaveCustomPreset}
      />
    </div>
  );
}
