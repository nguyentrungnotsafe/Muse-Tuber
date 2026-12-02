import test from 'node:test';
import assert from 'node:assert/strict';
import type {MediaItem, Playlist, TimestampNote} from '../types/media';
import {
  addItemToPlaylist,
  addTimestampNote,
  getResumeItems,
  mergeGuestAndAccountLibraries,
  movePlaylistItem,
  sortNotesForMedia,
  toggleWatchLaterList,
  upsertHistoryEntry,
} from './libraryLogic';

const itemA: MediaItem = {
  id: 'ytA',
  youtubeId: 'AAAAAAAAAAA',
  source: 'youtube',
  mediaKind: 'video',
  title: 'Bài giảng 1',
  creator: 'Kênh A',
};

const itemB: MediaItem = {
  id: 'localB',
  source: 'local',
  mediaKind: 'audio',
  title: 'Ghi âm luyện phát âm',
  creator: 'Tệp trên thiết bị',
};

test('movePlaylistItem reorders items cleanly up and down', () => {
  const items = [itemA, itemB];
  const movedDown = movePlaylistItem(items, 0, 'down');
  assert.equal(movedDown[0].id, 'localB');
  assert.equal(movedDown[1].id, 'ytA');

  const movedUp = movePlaylistItem(movedDown, 1, 'up');
  assert.equal(movedUp[0].id, 'ytA');
  assert.equal(movedUp[1].id, 'localB');

  // Out of bounds returns unchanged
  assert.deepEqual(movePlaylistItem(items, 0, 'up'), items);
});

test('toggleWatchLaterList and addItemToPlaylist deduplicate by mediaKey', () => {
  const added = toggleWatchLaterList([], itemA);
  assert.equal(added.length, 1);
  const removed = toggleWatchLaterList(added, itemA);
  assert.equal(removed.length, 0);

  const playlists: Playlist[] = [{id: 'p1', name: 'Học tập', items: [itemA], createdAt: 1, updatedAt: 1}];
  const afterDup = addItemToPlaylist(playlists, 'p1', itemA);
  assert.equal(afterDup[0].items.length, 1);
  const afterNew = addItemToPlaylist(afterDup, 'p1', itemB);
  assert.equal(afterNew[0].items.length, 2);
});

test('upsertHistoryEntry and getResumeItems filter finished vs unfinished items', () => {
  let hist = upsertHistoryEntry([], itemA, 75, 200, 1000);
  hist = upsertHistoryEntry(hist, itemB, 98, 100, 2000); // 98% >= 95% -> finished
  const resume = getResumeItems(hist);
  assert.equal(resume.length, 1);
  assert.equal(resume[0].media.id, 'ytA');
});

test('addTimestampNote captures timestamp and sortNotesForMedia orders chronologically', () => {
  let notes: TimestampNote[] = [];
  notes = addTimestampNote(notes, {item: itemA, timestampSec: 138, text: 'Ý chính thứ hai', id: 'n1', now: 10});
  notes = addTimestampNote(notes, {item: itemA, timestampSec: 25, text: 'Giới thiệu', id: 'n2', now: 20});
  const sorted = sortNotesForMedia(notes, 'yt:AAAAAAAAAAA');
  assert.equal(sorted.length, 2);
  assert.equal(sorted[0].timestampSec, 25);
  assert.equal(sorted[1].timestampSec, 138);
});

test('mergeGuestAndAccountLibraries deduplicates watchLater & playlists while keeping distinct notes', () => {
  const merged = mergeGuestAndAccountLibraries(
    {
      watchLater: [itemA],
      playlists: [{id: 'p1', name: 'Ôn thi', items: [itemA], createdAt: 1, updatedAt: 1}],
      notes: [
        {
          id: 'n1',
          mediaKey: 'yt:AAAAAAAAAAA',
          mediaTitle: 'Bài giảng 1',
          source: 'youtube',
          mediaKind: 'video',
          timestampSec: 40,
          text: 'Ghi chú tài khoản',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    },
    {
      watchLater: [itemA, itemB],
      playlists: [{id: 'p2', name: 'Ôn thi', items: [itemA, itemB], createdAt: 2, updatedAt: 2}],
      notes: [
        {
          id: 'n2',
          mediaKey: 'yt:AAAAAAAAAAA',
          mediaTitle: 'Bài giảng 1',
          source: 'youtube',
          mediaKind: 'video',
          timestampSec: 40,
          text: 'Ghi chú tài khoản',
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'n3',
          mediaKey: 'yt:AAAAAAAAAAA',
          mediaTitle: 'Bài giảng 1',
          source: 'youtube',
          mediaKind: 'video',
          timestampSec: 138,
          text: 'Ghi chú từ khách',
          createdAt: 3,
          updatedAt: 3,
        },
      ],
    },
  );
  assert.equal(merged.watchLater.length, 2);
  assert.equal(merged.playlists.length, 1);
  assert.equal(merged.playlists[0].items.length, 2);
  assert.equal(merged.notes.length, 2);
});
