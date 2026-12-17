import { browser } from 'wxt/browser';
import {
  DEFAULT_SETTINGS,
  type FloatPaneSettings,
  type SiteOverride,
  type WindowSize,
} from '../types/settings';

const SETTINGS_KEY = 'floatpane:settings';
const WINDOW_SIZES_KEY = 'floatpane:windowSizes';

async function readArea<T>(area: 'sync' | 'local', key: string, fallback: T): Promise<T> {
  const store = browser.storage?.[area];
  if (!store) return fallback;
  const result = await store.get(key);
  const value = result?.[key] as T | undefined;
  return value === undefined || value === null ? fallback : value;
}

async function writeArea<T>(area: 'sync' | 'local', key: string, value: T): Promise<void> {
  const store = browser.storage?.[area];
  if (!store) return;
  await store.set({ [key]: value });
}

export function mergeSettings(
  partial: Partial<FloatPaneSettings> | null | undefined,
): FloatPaneSettings {
  if (!partial) return structuredClone(DEFAULT_SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...partial,
    speedPresets:
      Array.isArray(partial.speedPresets) && partial.speedPresets.length > 0
        ? partial.speedPresets
        : [...DEFAULT_SETTINGS.speedPresets],
    enabledAdapters: {
      ...DEFAULT_SETTINGS.enabledAdapters,
      ...(partial.enabledAdapters ?? {}),
    },
    siteOverrides: {
      ...(partial.siteOverrides ?? {}),
    },
  };
}

export async function getSettings(): Promise<FloatPaneSettings> {
  const stored = await readArea<Partial<FloatPaneSettings> | null>('sync', SETTINGS_KEY, null);
  return mergeSettings(stored);
}

export async function saveSettings(
  patch: Partial<FloatPaneSettings>,
): Promise<FloatPaneSettings> {
  const current = await getSettings();
  const next = mergeSettings({
    ...current,
    ...patch,
    enabledAdapters: {
      ...current.enabledAdapters,
      ...(patch.enabledAdapters ?? {}),
    },
    siteOverrides: {
      ...current.siteOverrides,
      ...(patch.siteOverrides ?? {}),
    },
  });
  await writeArea('sync', SETTINGS_KEY, next);
  return next;
}

export async function updateSiteOverride(
  hostname: string,
  override: Partial<SiteOverride>,
): Promise<FloatPaneSettings> {
  const current = await getSettings();
  const existing = current.siteOverrides[hostname] ?? {};
  const merged: SiteOverride = { ...existing, ...override };
  return saveSettings({
    siteOverrides: {
      ...current.siteOverrides,
      [hostname]: merged,
    },
  });
}

export async function resetSiteOverride(hostname: string): Promise<FloatPaneSettings> {
  const current = await getSettings();
  const nextOverrides = { ...current.siteOverrides };
  delete nextOverrides[hostname];
  const next: FloatPaneSettings = {
    ...current,
    siteOverrides: nextOverrides,
  };
  await writeArea('sync', SETTINGS_KEY, next);
  return next;
}

export async function getSavedWindowSize(key: string): Promise<WindowSize | null> {
  const map = await readArea<Record<string, WindowSize>>('local', WINDOW_SIZES_KEY, {});
  const entry = map[key];
  const minHeight = key.endsWith(':mini-player') ? 64 : 120;
  if (!entry || entry.width < 200 || entry.height < minHeight) return null;
  return entry;
}

export async function saveWindowSize(key: string, size: WindowSize): Promise<void> {
  const minHeight = key.endsWith(':mini-player') ? 64 : 140;
  const clamped: WindowSize = {
    width: Math.max(240, Math.min(1600, Math.round(size.width))),
    height: Math.max(minHeight, Math.min(1200, Math.round(size.height))),
  };
  const map = await readArea<Record<string, WindowSize>>('local', WINDOW_SIZES_KEY, {});
  await writeArea('local', WINDOW_SIZES_KEY, {
    ...map,
    [key]: clamped,
  });
}

export function watchSettings(callback: (settings: FloatPaneSettings) => void): () => void {
  const onChanged = browser.storage?.onChanged;
  if (!onChanged) return () => undefined;
  const listener = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
    if (areaName !== 'sync' || !(SETTINGS_KEY in changes)) return;
    const next = changes[SETTINGS_KEY]?.newValue as Partial<FloatPaneSettings> | undefined;
    callback(mergeSettings(next));
  };
  onChanged.addListener(listener);
  return () => {
    onChanged.removeListener(listener);
  };
}
