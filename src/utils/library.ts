import type { FolderSummary, RepeatMode, SavedTrackMeta } from '../types/audio';

export const UNFILED_FOLDER_KEY = '__unfiled__';

const AUDIO_EXT_RE = /\.(mp3|wav|flac|ogg|m4a|aac|opus|webm|wma)$/i;

/**
 * Checks whether a File-like object is a supported audio track.
 */
export function isAudioFile(file: { name: string; type?: string }): boolean {
  if (file.type && file.type.startsWith('audio/')) {
    return true;
  }
  return AUDIO_EXT_RE.test(file.name);
}

/**
 * Strips the file extension and cleans separators to produce a readable track title.
 */
export function sanitizeTrackTitle(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, '').trim();
  const normalized = withoutExt.replace(/_+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return normalized || 'Untitled Track';
}

/**
 * Formats seconds into M:SS (or H:MM:SS for long tracks).
 */
export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Formats byte size into a compact human-readable string.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/**
 * Computes the next track index in the library, or null if playback should stop.
 */
export function getNextTrackIndex(
  currentIndex: number,
  length: number,
  repeatMode: RepeatMode,
  shuffle: boolean,
  isManualSkip: boolean,
  randomFn: () => number = Math.random
): number | null {
  if (length <= 0) return null;
  if (!isManualSkip && repeatMode === 'one') {
    return Math.max(0, Math.min(length - 1, currentIndex));
  }
  if (shuffle && length > 1) {
    const safeCurrent = Math.max(0, Math.min(length - 1, currentIndex));
    const offset = 1 + Math.floor(Math.min(0.999999, Math.max(0, randomFn())) * (length - 1));
    return (safeCurrent + offset) % length;
  }
  const next = currentIndex + 1;
  if (next < length) {
    return next;
  }
  if (repeatMode === 'all' || isManualSkip) {
    return 0;
  }
  return null;
}

/**
 * Computes the previous track index, or returns -1 to indicate restarting the current track.
 */
export function getPrevTrackIndex(
  currentIndex: number,
  length: number,
  currentTimeSec: number
): number {
  if (length <= 0) return -1;
  if (currentTimeSec > 3) return currentIndex;
  if (currentIndex <= 0) return length - 1;
  return currentIndex - 1;
}

/**
 * Cycles repeat mode: off -> all -> one -> off.
 */
export function cycleRepeatMode(mode: RepeatMode): RepeatMode {
  if (mode === 'off') return 'all';
  if (mode === 'all') return 'one';
  return 'off';
}

export interface FileWithFolderPath {
  file: { name: string; size: number; type?: string; webkitRelativePath?: string };
  folderName?: string;
  relativePath?: string;
}

/**
 * Extracts normalized folder name and relative path from a File or explicit override.
 */
export function extractFolderMeta(
  file: { name: string; webkitRelativePath?: string },
  explicitFolderName?: string,
  explicitRelativePath?: string
): { folderName?: string; relativePath?: string } {
  const rawPath = (explicitRelativePath || file.webkitRelativePath || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (rawPath && rawPath.includes('/')) {
    const parts = rawPath.split('/').filter(Boolean);
    if (parts.length >= 2) {
      return {
        folderName: explicitFolderName?.trim() || parts[0],
        relativePath: parts.join('/'),
      };
    }
  }
  const cleanFolder = explicitFolderName?.trim();
  if (cleanFolder) {
    return {
      folderName: cleanFolder,
      relativePath: `${cleanFolder}/${file.name}`,
    };
  }
  return {};
}

/**
 * Builds a deterministic signature to prevent importing duplicate tracks from the same folder/rescan.
 */
export function buildTrackSignature(item: {
  fileName: string;
  sizeBytes: number;
  relativePath?: string;
}): string {
  const normalizedPath = item.relativePath
    ? item.relativePath.replace(/\\/g, '/').toLowerCase().trim()
    : '';
  if (normalizedPath) {
    return `path:${normalizedPath}:${item.sizeBytes}`;
  }
  return `name:${item.fileName.toLowerCase().trim()}:${item.sizeBytes}`;
}

/**
 * Filters out candidate files that already exist in the saved library or appear twice in the same batch.
 */
export function dedupeCandidateFiles<T extends { name: string; size: number; type?: string; webkitRelativePath?: string }>(
  candidates: Array<{ file: T; folderName?: string; relativePath?: string }>,
  existing: Pick<SavedTrackMeta, 'fileName' | 'sizeBytes' | 'relativePath'>[]
): {
  unique: Array<{ file: T; folderName?: string; relativePath?: string }>;
  skippedCount: number;
} {
  const seen = new Set(existing.map((t) => buildTrackSignature(t)));
  const unique: Array<{ file: T; folderName?: string; relativePath?: string }> = [];
  let skippedCount = 0;

  for (const item of candidates) {
    const meta = extractFolderMeta(item.file, item.folderName, item.relativePath);
    const sig = buildTrackSignature({
      fileName: item.file.name,
      sizeBytes: item.file.size,
      relativePath: meta.relativePath,
    });
    if (seen.has(sig)) {
      skippedCount += 1;
      continue;
    }
    seen.add(sig);
    unique.push({
      file: item.file,
      folderName: meta.folderName,
      relativePath: meta.relativePath,
    });
  }

  return { unique, skippedCount };
}

/**
 * Sorts imported folder files naturally by relative path so albums stay in track order.
 */
export function sortCandidatesByPath<T extends { name: string; webkitRelativePath?: string }>(
  candidates: Array<{ file: T; folderName?: string; relativePath?: string }>
): Array<{ file: T; folderName?: string; relativePath?: string }> {
  return [...candidates].sort((a, b) => {
    const pathA = a.relativePath || a.file.webkitRelativePath || a.file.name;
    const pathB = b.relativePath || b.file.webkitRelativePath || b.file.name;
    return pathA.localeCompare(pathB, undefined, { numeric: true, sensitivity: 'base' });
  });
}

/**
 * Summarizes folders present in the library plus any linked empty folders.
 */
export function getFolderSummaries(
  tracks: Pick<SavedTrackMeta, 'folderName' | 'sizeBytes'>[],
  linkedFolderNames: string[] = []
): FolderSummary[] {
  const linkedSet = new Set(linkedFolderNames);
  const map = new Map<string, { count: number; totalBytes: number }>();
  let unfiledCount = 0;
  let unfiledBytes = 0;

  for (const name of linkedFolderNames) {
    const clean = name.trim();
    if (clean && !map.has(clean)) {
      map.set(clean, { count: 0, totalBytes: 0 });
    }
  }

  for (const track of tracks) {
    const folder = track.folderName?.trim();
    if (folder) {
      const curr = map.get(folder) ?? { count: 0, totalBytes: 0 };
      curr.count += 1;
      curr.totalBytes += track.sizeBytes || 0;
      map.set(folder, curr);
    } else {
      unfiledCount += 1;
      unfiledBytes += track.sizeBytes || 0;
    }
  }

  const summaries: FolderSummary[] = Array.from(map.entries())
    .map(([name, info]) => ({
      name,
      count: info.count,
      totalBytes: info.totalBytes,
      isLinked: linkedSet.has(name),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  if (summaries.length > 0 && unfiledCount > 0) {
    summaries.push({
      name: UNFILED_FOLDER_KEY,
      count: unfiledCount,
      totalBytes: unfiledBytes,
      isLinked: false,
      isUnfiled: true,
    });
  }

  return summaries;
}

/**
 * Filters tracks by selected folder key (null returns all tracks).
 */
export function filterTracksByFolder<T extends Pick<SavedTrackMeta, 'folderName'>>(
  tracks: T[],
  selectedFolder: string | null
): T[] {
  if (!selectedFolder) return tracks;
  if (selectedFolder === UNFILED_FOLDER_KEY) {
    return tracks.filter((t) => !t.folderName || !t.folderName.trim());
  }
  return tracks.filter((t) => (t.folderName || '').trim() === selectedFolder);
}
