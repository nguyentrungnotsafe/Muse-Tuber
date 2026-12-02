import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDuration,
  formatFileSize,
  getMediaKey,
  parseYouTubeInput,
  parseYouTubeTimestamp,
} from './youtube';

test('parseYouTubeTimestamp handles integer seconds and h/m/s notations', () => {
  assert.equal(parseYouTubeTimestamp('42'), 42);
  assert.equal(parseYouTubeTimestamp('42s'), 42);
  assert.equal(parseYouTubeTimestamp('2m18s'), 138);
  assert.equal(parseYouTubeTimestamp('1h1m5s'), 3665);
  assert.equal(parseYouTubeTimestamp('invalid'), 0);
});

test('parseYouTubeInput parses watch, youtu.be, shorts, and playlist URLs with timestamps', () => {
  const watch = parseYouTubeInput('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s');
  assert.equal(watch.kind, 'video');
  assert.equal(watch.videoId, 'dQw4w9WgXcQ');
  assert.equal(watch.startSec, 90);

  const shortLink = parseYouTubeInput('https://youtu.be/dQw4w9WgXcQ?t=42');
  assert.equal(shortLink.kind, 'video');
  assert.equal(shortLink.videoId, 'dQw4w9WgXcQ');
  assert.equal(shortLink.startSec, 42);

  const shorts = parseYouTubeInput('https://youtube.com/shorts/abcdefghijk');
  assert.equal(shorts.kind, 'video');
  assert.equal(shorts.videoId, 'abcdefghijk');

  const playlist = parseYouTubeInput('https://www.youtube.com/playlist?list=PL1234567890abcd');
  assert.equal(playlist.kind, 'playlist');
  assert.equal(playlist.playlistId, 'PL1234567890abcd');
});

test('parseYouTubeInput rejects non-YouTube URLs and malformed IDs with Vietnamese error', () => {
  const badDomain = parseYouTubeInput('https://example.com/watch?v=dQw4w9WgXcQ');
  assert.equal(badDomain.kind, 'invalid_url');
  assert.ok(badDomain.errorMessage && badDomain.errorMessage.includes('YouTube'));

  const badId = parseYouTubeInput('https://youtu.be/short');
  assert.equal(badId.kind, 'invalid_url');
  assert.ok(badId.errorMessage);
});

test('parseYouTubeInput treats Vietnamese keywords as search_query', () => {
  const q = parseYouTubeInput('Những điều thú vị về tiếng Việt');
  assert.equal(q.kind, 'search_query');
  assert.equal(q.query, 'Những điều thú vị về tiếng Việt');
});

test('formatDuration, formatFileSize, and getMediaKey produce deterministic outputs', () => {
  assert.equal(formatDuration(138), '02:18');
  assert.equal(formatDuration(3665), '1:01:05');
  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(getMediaKey({source: 'youtube', id: 'abc', youtubeId: 'dQw4w9WgXcQ'}), 'yt:dQw4w9WgXcQ');
  assert.equal(getMediaKey({source: 'demo', id: 'demo-1'}), 'demo:demo-1');
  assert.equal(getMediaKey({source: 'local', id: 'file_1'}), 'local:file_1');
});
