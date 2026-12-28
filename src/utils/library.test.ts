import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrackSignature,
  cycleRepeatMode,
  dedupeCandidateFiles,
  extractFolderMeta,
  filterTracksByFolder,
  formatBytes,
  formatTime,
  getFolderSummaries,
  getNextTrackIndex,
  getPrevTrackIndex,
  isAudioFile,
  sanitizeTrackTitle,
  sortCandidatesByPath,
  UNFILED_FOLDER_KEY,
} from './library';

test('isAudioFile accepts audio MIME types and common extensions', () => {
  assert.equal(isAudioFile({ name: 'song.bin', type: 'audio/mpeg' }), true);
  assert.equal(isAudioFile({ name: 'track.m4a', type: '' }), true);
  assert.equal(isAudioFile({ name: 'clip.FLAC', type: '' }), true);
  assert.equal(isAudioFile({ name: 'photo.jpg', type: 'image/jpeg' }), false);
  assert.equal(isAudioFile({ name: 'notes.pdf', type: 'application/pdf' }), false);
});

test('sanitizeTrackTitle strips extension and cleans underscores', () => {
  assert.equal(sanitizeTrackTitle('My_Favorite_Song.mp3'), 'My Favorite Song');
  assert.equal(sanitizeTrackTitle('  echo.wav  '), 'echo');
  assert.equal(sanitizeTrackTitle('.mp3'), 'Untitled Track');
});

test('formatTime formats seconds into M:SS and H:MM:SS', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(-5), '0:00');
  assert.equal(formatTime(65), '1:05');
  assert.equal(formatTime(3661), '1:01:01');
});

test('formatBytes outputs readable units', () => {
  assert.equal(formatBytes(0), '0 KB');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatBytes(1.5 * 1024 * 1024 * 1024), '1.50 GB');
});

test('getNextTrackIndex handles repeat, stop-at-end, and shuffle', () => {
  assert.equal(getNextTrackIndex(0, 0, 'all', false, true), null);
  assert.equal(getNextTrackIndex(1, 3, 'one', false, false), 1);
  assert.equal(getNextTrackIndex(1, 3, 'one', false, true), 2);
  assert.equal(getNextTrackIndex(2, 3, 'off', false, false), null);
  assert.equal(getNextTrackIndex(2, 3, 'all', false, false), 0);
  assert.equal(getNextTrackIndex(2, 3, 'off', false, true), 0);
  assert.equal(getNextTrackIndex(1, 3, 'off', true, true, () => 0), 2);
  assert.equal(getNextTrackIndex(1, 3, 'off', true, true, () => 0.99), 0);
});

test('getPrevTrackIndex restarts after 3s and wraps before 3s', () => {
  assert.equal(getPrevTrackIndex(1, 3, 5.2), 1);
  assert.equal(getPrevTrackIndex(1, 3, 1.5), 0);
  assert.equal(getPrevTrackIndex(0, 3, 0.5), 2);
  assert.equal(getPrevTrackIndex(0, 0, 0), -1);
});

test('cycleRepeatMode cycles off -> all -> one -> off', () => {
  assert.equal(cycleRepeatMode('off'), 'all');
  assert.equal(cycleRepeatMode('all'), 'one');
  assert.equal(cycleRepeatMode('one'), 'off');
});

test('extractFolderMeta reads top-level folder and normalizes slashes', () => {
  assert.deepEqual(
    extractFolderMeta({ name: 'song.mp3', webkitRelativePath: 'Road Trip/Disc 1/song.mp3' }),
    { folderName: 'Road Trip', relativePath: 'Road Trip/Disc 1/song.mp3' }
  );
  assert.deepEqual(
    extractFolderMeta({ name: 'track.wav', webkitRelativePath: 'Ambient\\track.wav' }),
    { folderName: 'Ambient', relativePath: 'Ambient/track.wav' }
  );
  assert.deepEqual(
    extractFolderMeta({ name: 'single.mp3', webkitRelativePath: '' }, 'Mix'),
    { folderName: 'Mix', relativePath: 'Mix/single.mp3' }
  );
  assert.deepEqual(extractFolderMeta({ name: 'single.mp3', webkitRelativePath: '' }), {});
});

test('dedupeCandidateFiles skips existing library songs and batch duplicates', () => {
  const existing = [
    { fileName: '01.mp3', sizeBytes: 1000, relativePath: 'Album/01.mp3' },
  ];
  const candidates = [
    { file: { name: '01.mp3', size: 1000, webkitRelativePath: 'Album/01.mp3' } },
    { file: { name: '02.mp3', size: 2000, webkitRelativePath: 'Album/02.mp3' } },
    { file: { name: '02.mp3', size: 2000, webkitRelativePath: 'Album/02.mp3' } },
  ];
  const res = dedupeCandidateFiles(candidates, existing);
  assert.equal(res.unique.length, 1);
  assert.equal(res.unique[0].file.name, '02.mp3');
  assert.equal(res.skippedCount, 2);
  assert.equal(
    buildTrackSignature({ fileName: 'A.mp3', sizeBytes: 50 }),
    buildTrackSignature({ fileName: 'a.mp3', sizeBytes: 50 })
  );
});

test('sortCandidatesByPath uses natural numeric track order', () => {
  const items = [
    { file: { name: '10.mp3', webkitRelativePath: 'Rock/10.mp3' } },
    { file: { name: '2.mp3', webkitRelativePath: 'Rock/2.mp3' } },
    { file: { name: '1.mp3', webkitRelativePath: 'Rock/1.mp3' } },
  ];
  assert.deepEqual(
    sortCandidatesByPath(items).map((i) => i.file.name),
    ['1.mp3', '2.mp3', '10.mp3']
  );
});

test('getFolderSummaries and filterTracksByFolder group folders and unfiled tracks cleanly', () => {
  const tracks = [
    { id: '1', folderName: 'Chill', sizeBytes: 1000 },
    { id: '2', folderName: 'Workout', sizeBytes: 2000 },
    { id: '3', folderName: 'Chill', sizeBytes: 500 },
    { id: '4', sizeBytes: 300 },
  ];
  const summaries = getFolderSummaries(tracks, ['Chill', 'EmptyLinked']);
  assert.equal(summaries.length, 4);
  assert.deepEqual(
    summaries.map((s) => [s.name, s.count, s.isLinked]),
    [
      ['Chill', 2, true],
      ['EmptyLinked', 0, true],
      ['Workout', 1, false],
      [UNFILED_FOLDER_KEY, 1, false],
    ]
  );
  assert.deepEqual(filterTracksByFolder(tracks, null).map((t) => t.id), ['1', '2', '3', '4']);
  assert.deepEqual(filterTracksByFolder(tracks, 'Chill').map((t) => t.id), ['1', '3']);
  assert.deepEqual(filterTracksByFolder(tracks, UNFILED_FOLDER_KEY).map((t) => t.id), ['4']);
});
