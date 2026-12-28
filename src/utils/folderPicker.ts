import type { AudioFileInput } from '../audio/trackStore';
import { isAudioFile } from './library';

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

interface PermissionDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

interface WebkitEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (success: (file: File) => void, error?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (success: (entries: WebkitEntry[]) => void, error?: (err: unknown) => void) => void;
  };
}

/**
 * Checks synchronously whether the File System Access directory picker can be called
 * without triggering cross-origin iframe SecurityErrors or losing the user gesture.
 */
export function canUseDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.self !== window.top) return false;
  } catch {
    return false;
  }
  return typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function';
}

export async function pickDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  const fn = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (typeof fn !== 'function') return null;
  try {
    return await fn({ mode: 'read' });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }
}

export async function ensureDirectoryReadPermission(
  handle: FileSystemDirectoryHandle
): Promise<boolean> {
  const permHandle = handle as PermissionDirectoryHandle;
  if (typeof permHandle.queryPermission === 'function') {
    const state = await permHandle.queryPermission({ mode: 'read' });
    if (state === 'granted') return true;
  }
  if (typeof permHandle.requestPermission === 'function') {
    const state = await permHandle.requestPermission({ mode: 'read' });
    return state === 'granted';
  }
  return true;
}

export async function collectAudioFilesFromDirectoryHandle(
  handle: FileSystemDirectoryHandle,
  rootFolderName: string = handle.name
): Promise<AudioFileInput[]> {
  const collected: AudioFileInput[] = [];

  async function walk(dir: FileSystemDirectoryHandle, prefix: string): Promise<void> {
    const iterable = (dir as unknown as { values?: () => AsyncIterable<FileSystemHandle> }).values;
    if (typeof iterable !== 'function') return;
    for await (const entry of iterable.call(dir)) {
      const nextPath = `${prefix}/${entry.name}`;
      if (entry.kind === 'file') {
        const fileHandle = entry as FileSystemFileHandle;
        const file = await fileHandle.getFile();
        if (isAudioFile(file)) {
          collected.push({
            file,
            folderName: rootFolderName,
            relativePath: nextPath,
          });
        }
      } else if (entry.kind === 'directory') {
        await walk(entry as FileSystemDirectoryHandle, nextPath);
      }
    }
  }

  await walk(handle, rootFolderName);
  return collected;
}

function readAllDirectoryEntries(entry: WebkitEntry): Promise<WebkitEntry[]> {
  return new Promise((resolve) => {
    const reader = entry.createReader?.();
    if (!reader) {
      resolve([]);
      return;
    }
    const all: WebkitEntry[] = [];
    const readBatch = () => {
      reader.readEntries(
        (batch) => {
          if (!batch || batch.length === 0) {
            resolve(all);
            return;
          }
          all.push(...batch);
          readBatch();
        },
        () => resolve(all)
      );
    };
    readBatch();
  });
}

function readEntryFile(entry: WebkitEntry): Promise<File | null> {
  return new Promise((resolve) => {
    if (!entry.file) {
      resolve(null);
      return;
    }
    entry.file(
      (file) => resolve(file),
      () => resolve(null)
    );
  });
}

/**
 * Collects files from drag-and-drop DataTransfer, recursively traversing dropped folders.
 */
export async function collectFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<AudioFileInput[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries: WebkitEntry[] = [];
  for (const item of items) {
    const withEntry = item as unknown as { webkitGetAsEntry?: () => WebkitEntry | null };
    if (typeof withEntry.webkitGetAsEntry === 'function') {
      const entry = withEntry.webkitGetAsEntry();
      if (entry) entries.push(entry);
    }
  }

  if (entries.length === 0) {
    return Array.from(dataTransfer.files ?? []).map((file) => ({ file }));
  }

  const collected: AudioFileInput[] = [];

  async function walk(entry: WebkitEntry, rootFolder?: string, prefix = ''): Promise<void> {
    if (entry.isFile) {
      const file = await readEntryFile(entry);
      if (file) {
        collected.push({
          file,
          ...(rootFolder ? { folderName: rootFolder } : {}),
          ...(prefix ? { relativePath: `${prefix}/${entry.name}` } : {}),
        });
      }
      return;
    }
    if (entry.isDirectory) {
      const folder = rootFolder || entry.name;
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      const children = await readAllDirectoryEntries(entry);
      for (const child of children) {
        await walk(child, folder, nextPrefix);
      }
    }
  }

  for (const entry of entries) {
    await walk(entry);
  }

  return collected;
}
