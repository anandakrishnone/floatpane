import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  loadTrackPrefsMap,
  matchSavedTrack,
  MAX_TRACK_PREF_FILES,
  mediaFileKey,
  readFileTrackPreference,
  saveFileTrackPreference,
} from '../src/shared/player-prefs';

describe('Local Player track preference memory (last 10 files)', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.useRealTimers();
  });

  it('persists per-file audio choice and subtitle decision (track or explicit Off)', () => {
    const fileA = { name: 'Jujutsu.Kaisen.E02.mkv', size: 783_000_000 };
    const fileB = { name: 'Movie.mkv', size: 1_200_000_000 };

    saveFileTrackPreference(fileA, {
      audio: { id: 'mkv-audio-4', lang: 'jpn', label: 'Japanese' },
    });
    saveFileTrackPreference(fileA, {
      subtitle: { id: 'mkv-sub-7', lang: 'eng', label: 'English' },
    });
    saveFileTrackPreference(fileB, {
      audio: { id: 'mkv-audio-2', lang: 'tam', label: 'Tamil' },
      subtitle: null,
    });

    const prefA = readFileTrackPreference(fileA);
    expect(prefA?.audio).toEqual({ id: 'mkv-audio-4', lang: 'jpn', label: 'Japanese' });
    expect(prefA?.subtitle).toEqual({ id: 'mkv-sub-7', lang: 'eng', label: 'English' });

    const prefB = readFileTrackPreference(fileB);
    expect(prefB?.audio).toEqual({ id: 'mkv-audio-2', lang: 'tam', label: 'Tamil' });
    expect(prefB?.subtitle).toBeNull();
  });

  it('retains strictly the last 10 files using LRU eviction and refreshes touched entries', () => {
    vi.useFakeTimers();
    const baseTime = new Date('2026-12-10T10:00:00Z').getTime();
    vi.setSystemTime(baseTime);

    for (let i = 1; i <= 12; i += 1) {
      vi.setSystemTime(baseTime + i * 1000);
      saveFileTrackPreference(
        { name: `Episode_${i}.mkv`, size: 1000 + i },
        { audio: { id: `mkv-audio-${i}`, lang: 'jpn', label: `Track ${i}` } },
      );
    }

    const mapAfter12 = loadTrackPrefsMap();
    expect(Object.keys(mapAfter12)).toHaveLength(MAX_TRACK_PREF_FILES);
    expect(mapAfter12[mediaFileKey({ name: 'Episode_1.mkv', size: 1001 })]).toBeUndefined();
    expect(mapAfter12[mediaFileKey({ name: 'Episode_2.mkv', size: 1002 })]).toBeUndefined();
    expect(mapAfter12[mediaFileKey({ name: 'Episode_3.mkv', size: 1003 })]).toBeDefined();
    expect(mapAfter12[mediaFileKey({ name: 'Episode_12.mkv', size: 1012 })]).toBeDefined();

    // Touch Episode_3 so it becomes most recent, then add Episode_13 -> Episode_4 should be evicted instead
    vi.setSystemTime(baseTime + 20_000);
    expect(readFileTrackPreference({ name: 'Episode_3.mkv', size: 1003 }, true)).not.toBeNull();

    vi.setSystemTime(baseTime + 21_000);
    saveFileTrackPreference(
      { name: 'Episode_13.mkv', size: 1013 },
      { audio: { id: 'mkv-audio-13', lang: 'eng', label: 'Track 13' } },
    );

    const finalMap = loadTrackPrefsMap();
    expect(Object.keys(finalMap)).toHaveLength(10);
    expect(finalMap[mediaFileKey({ name: 'Episode_3.mkv', size: 1003 })]).toBeDefined();
    expect(finalMap[mediaFileKey({ name: 'Episode_4.mkv', size: 1004 })]).toBeUndefined();
    expect(finalMap[mediaFileKey({ name: 'Episode_13.mkv', size: 1013 })]).toBeDefined();
  });

  it('matches saved tracks by exact id first, then label, then language code', () => {
    const tracks = [
      { id: 'mkv-audio-2', lang: 'eng', label: 'English' },
      { id: 'mkv-audio-4', lang: 'jpn', label: 'Japanese' },
      { id: 'mkv-audio-5', lang: 'tam', label: 'Tamil' },
    ];

    expect(matchSavedTrack(tracks, { id: 'mkv-audio-5', lang: 'eng' }, (t) => t)?.id).toBe(
      'mkv-audio-5',
    );
    expect(
      matchSavedTrack(tracks, { id: 'mkv-audio-99', label: 'japanese' }, (t) => t)?.id,
    ).toBe('mkv-audio-4');
    expect(matchSavedTrack(tracks, { id: 'mkv-audio-99', lang: 'TAM' }, (t) => t)?.id).toBe(
      'mkv-audio-5',
    );
    expect(matchSavedTrack(tracks, { id: 'mkv-audio-99', lang: 'und' }, (t) => t)).toBeNull();
  });
});
