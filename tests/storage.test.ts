import { describe, expect, it } from 'vitest';
import {
  getSavedWindowSize,
  getSettings,
  resetSiteOverride,
  saveSettings,
  saveWindowSize,
  updateSiteOverride,
  watchSettings,
} from '../src/shared/storage';
import { DEFAULT_SETTINGS, resolveSiteConfig } from '../src/types/settings';

describe('storage', () => {
  it('returns defaults initially and persists partial updates cleanly', async () => {
    const initial = await getSettings();
    expect(initial).toEqual(DEFAULT_SETTINGS);

    const updated = await saveSettings({
      seekSeconds: 15,
      autoPiP: false,
      enabledAdapters: {
        ...DEFAULT_SETTINGS.enabledAdapters,
        ott: false,
      },
    });

    expect(updated.seekSeconds).toBe(15);
    expect(updated.autoPiP).toBe(false);
    expect(updated.enabledAdapters.ott).toBe(false);
    expect(updated.enabledAdapters.youtube).toBe(true);
  });

  it('stores, resolves, and resets per-site overrides', async () => {
    await updateSiteOverride('www.netflix.com', { drmSafeMode: true, preferredMode: 'video' });
    const settings = await getSettings();
    const resolved = resolveSiteConfig(settings, 'www.netflix.com');
    expect(resolved.drmSafeMode).toBe(true);
    expect(resolved.preferredMode).toBe('video');

    const afterReset = await resetSiteOverride('www.netflix.com');
    expect(afterReset.siteOverrides['www.netflix.com']).toBeUndefined();
  });

  it('clamps and remembers PiP window sizes including slim mini-players', async () => {
    await saveWindowSize('youtube:reparent-video', { width: 520.6, height: 80 });
    const size = await getSavedWindowSize('youtube:reparent-video');
    expect(size).toEqual({ width: 521, height: 140 });

    await saveWindowSize('music:mini-player', { width: 392, height: 84 });
    const miniSize = await getSavedWindowSize('music:mini-player');
    expect(miniSize).toEqual({ width: 392, height: 84 });
  });

  it('notifies watchSettings listeners when sync settings change and cleans up on unsubscribe', async () => {
    const seen: number[] = [];
    const unwatch = watchSettings((next) => seen.push(next.seekSeconds));

    await saveSettings({ seekSeconds: 20 });
    expect(seen).toEqual([20]);

    unwatch();
    await saveSettings({ seekSeconds: 30 });
    expect(seen).toEqual([20]);
  });
});
