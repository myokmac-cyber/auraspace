import type { SavedTrackMeta } from '../types/audio';
import { sanitizeTrackTitle } from '../utils/library';

const DB_NAME = 'auraspace_library_v1';
const DB_VERSION = 2;
const STORE_NAME = 'tracks';
const FOLDERS_STORE = 'folders';

interface StoredTrackRecord extends SavedTrackMeta {
  blob: Blob;
}

export interface StoredFolderRecord {
  name: string;
  addedAt: number;
  handle?: FileSystemDirectoryHandle;
}

export interface AudioFileInput {
  file: File;
  folderName?: string;
  relativePath?: string;
}

function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Offline storage is not available in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('addedAt', 'addedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(FOLDERS_STORE)) {
        db.createObjectStore(FOLDERS_STORE, { keyPath: 'name' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open music library.'));
  });
}

function probeDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const el = new Audio();
    el.preload = 'metadata';
    const done = (val: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(val) && val > 0 ? val : 0);
    };
    const timer = window.setTimeout(() => done(0), 2500);
    el.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(el.duration);
    };
    el.onerror = () => {
      window.clearTimeout(timer);
      done(0);
    };
    el.src = url;
  });
}

export async function listSavedTracks(): Promise<SavedTrackMeta[]> {
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (req.result as StoredTrackRecord[]) ?? [];
      const metas: SavedTrackMeta[] = rows
        .map(({ id, title, fileName, mimeType, sizeBytes, durationSec, addedAt, folderName, relativePath }) => ({
          id,
          title,
          fileName,
          mimeType,
          sizeBytes,
          durationSec,
          addedAt,
          ...(folderName ? { folderName } : {}),
          ...(relativePath ? { relativePath } : {}),
        }))
        .sort((a, b) => a.addedAt - b.addedAt);
      resolve(metas);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not read saved songs.'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveAudioFiles(
  items: Array<File | AudioFileInput>,
  onProgress?: (done: number, total: number) => void
): Promise<SavedTrackMeta[]> {
  const saved: SavedTrackMeta[] = [];
  const db = await openLibraryDb();
  try {
    for (let i = 0; i < items.length; i++) {
      const raw = items[i];
      const file = raw instanceof File ? raw : raw.file;
      const folderName = raw instanceof File ? undefined : raw.folderName;
      const relativePath = raw instanceof File ? undefined : raw.relativePath;
      const durationSec = await probeDuration(file);
      const record: StoredTrackRecord = {
        id: `trk-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
        title: sanitizeTrackTitle(file.name),
        fileName: file.name,
        mimeType: file.type || 'audio/mpeg',
        sizeBytes: file.size,
        durationSec,
        addedAt: Date.now() + i,
        ...(folderName ? { folderName } : {}),
        ...(relativePath ? { relativePath } : {}),
        blob: file,
      };
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Could not save song to device storage.'));
        tx.onabort = () => reject(tx.error ?? new Error('Storage full or write blocked.'));
      });
      saved.push({
        id: record.id,
        title: record.title,
        fileName: record.fileName,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        durationSec: record.durationSec,
        addedAt: record.addedAt,
        ...(record.folderName ? { folderName: record.folderName } : {}),
        ...(record.relativePath ? { relativePath: record.relativePath } : {}),
      });
      onProgress?.(i + 1, items.length);
    }
  } finally {
    db.close();
  }
  return saved;
}

export async function getTrackBlob(id: string): Promise<Blob | null> {
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => {
      const rec = req.result as StoredTrackRecord | undefined;
      resolve(rec?.blob ?? null);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not load saved song.'));
    tx.oncomplete = () => db.close();
  });
}

export async function deleteSavedTrack(id: string): Promise<void> {
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error('Could not delete song.'));
  });
}

export async function deleteTracksByFolder(folderName: string): Promise<void> {
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_NAME, FOLDERS_STORE], 'readwrite');
    const trackStore = tx.objectStore(STORE_NAME);
    const req = trackStore.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      const rec = cursor.value as StoredTrackRecord;
      if ((rec.folderName || '').trim() === folderName) {
        cursor.delete();
      }
      cursor.continue();
    };
    tx.objectStore(FOLDERS_STORE).delete(folderName);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error('Could not remove folder songs.'));
  });
}

export async function saveLinkedFolder(name: string, handle?: FileSystemDirectoryHandle): Promise<void> {
  const cleanName = name.trim();
  if (!cleanName) return;
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FOLDERS_STORE, 'readwrite');
    const record: StoredFolderRecord = {
      name: cleanName,
      addedAt: Date.now(),
      ...(handle ? { handle } : {}),
    };
    tx.objectStore(FOLDERS_STORE).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error('Could not save folder link.'));
  });
}

export async function listLinkedFolders(): Promise<StoredFolderRecord[]> {
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FOLDERS_STORE, 'readonly');
    const req = tx.objectStore(FOLDERS_STORE).getAll();
    req.onsuccess = () => {
      const rows = (req.result as StoredFolderRecord[]) ?? [];
      resolve(rows.sort((a, b) => a.addedAt - b.addedAt));
    };
    req.onerror = () => reject(req.error ?? new Error('Could not read saved folders.'));
    tx.oncomplete = () => db.close();
  });
}

export async function clearSavedTracks(): Promise<void> {
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_NAME, FOLDERS_STORE], 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.objectStore(FOLDERS_STORE).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error('Could not clear saved library.'));
  });
}
