import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearRecentFiles,
  loadRecentFiles,
  MAX_RECENT_FILES,
  removeRecentFile,
  reopenRecentFileHandle,
  upsertRecentFile,
  type StoredFileHandle,
} from '../src/shared/recent-files';

describe('Recent Files local store (VLC-style last 10 media files)', () => {
  afterEach(async () => {
    await clearRecentFiles();
    window.localStorage.clear();
    vi.useRealTimers();
  });

  it('merges partial updates (duration, resume time, audio/sub labels, thumbnail) and enforces 10-file LRU cap', async () => {
    vi.useFakeTimers();
    const base = new Date('2026-12-10T11:00:00Z').getTime();

    for (let i = 1; i <= 12; i += 1) {
      vi.setSystemTime(base + i * 1000);
      await upsertRecentFile({
        name: `Episode_${i}.mkv`,
        size: 500_000 + i,
        duration: 1440,
        lastTime: i * 30,
      });
    }

    const list = await loadRecentFiles();
    expect(list).toHaveLength(MAX_RECENT_FILES);
    expect(list[0]?.name).toBe('Episode_12.mkv');
    expect(list.some((r) => r.name === 'Episode_1.mkv')).toBe(false);
    expect(list.some((r) => r.name === 'Episode_2.mkv')).toBe(false);

    // Partial update preserves duration and lastTime while adding audio/subtitle labels
    vi.setSystemTime(base + 20_000);
    const updated = await upsertRecentFile({
      name: 'Episode_12.mkv',
      size: 500_012,
      audioLabel: 'Japanese',
      subtitleLabel: 'English',
    });
    expect(updated[0]?.duration).toBe(1440);
    expect(updated[0]?.lastTime).toBe(360);
    expect(updated[0]?.audioLabel).toBe('Japanese');
    expect(updated[0]?.subtitleLabel).toBe('English');

    // Remove single item & clear all
    const afterRemove = await removeRecentFile(updated[0]!.key);
    expect(afterRemove).toHaveLength(9);
    await clearRecentFiles();
    expect(await loadRecentFiles()).toEqual([]);
  });

  it('reopens stored FileSystemFileHandle after requesting read permission', async () => {
    const mockFile = new File(['demo'], 'JJK_E02.mkv', { type: 'video/x-matroska' });
    const queryPermission = vi.fn().mockResolvedValue('prompt');
    const requestPermission = vi.fn().mockResolvedValue('granted');
    const getFile = vi.fn().mockResolvedValue(mockFile);

    const handle: StoredFileHandle = {
      kind: 'file',
      name: 'JJK_E02.mkv',
      queryPermission,
      requestPermission,
      getFile,
    };

    const reopened = await reopenRecentFileHandle({
      key: 'JJK_E02.mkv:4',
      name: 'JJK_E02.mkv',
      size: 4,
      isAudioOnly: false,
      handle,
      updatedAt: Date.now(),
    });
    expect(reopened).toBe(mockFile);
    expect(queryPermission).toHaveBeenCalledWith({ mode: 'read' });
    expect(requestPermission).toHaveBeenCalledWith({ mode: 'read' });

    // Denied permission returns null gracefully
    const deniedHandle: StoredFileHandle = {
      kind: 'file',
      name: 'JJK_E02.mkv',
      queryPermission: vi.fn().mockResolvedValue('prompt'),
      requestPermission: vi.fn().mockResolvedValue('denied'),
      getFile: vi.fn(),
    };
    const deniedResult = await reopenRecentFileHandle({
      key: 'JJK_E02.mkv:4',
      name: 'JJK_E02.mkv',
      size: 4,
      isAudioOnly: false,
      handle: deniedHandle,
      updatedAt: Date.now(),
    });
    expect(deniedResult).toBeNull();
  });

  it('strips base64 thumbnails from the localStorage mirror to avoid synchronous serialization stalls', async () => {
    const bigThumb = `data:image/jpeg;base64,${'A'.repeat(12_000)}`;
    await upsertRecentFile({
      name: 'Movie4K.mkv',
      size: 9_000_000,
      duration: 7200,
      lastTime: 300,
      thumbnail: bigThumb,
    });

    const raw = window.localStorage.getItem('floatpane:recent-files:v1') ?? '';
    expect(raw).toContain('Movie4K.mkv');
    expect(raw).not.toContain('data:image/jpeg');
    expect(raw.length).toBeLessThan(500);
  });
});
