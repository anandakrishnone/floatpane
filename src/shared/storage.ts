import { storage } from 'wxt/utils/storage';
import {
  DEFAULT_SETTINGS,
  type FloatPaneSettings,
  type SiteOverride,
  type WindowSize,
} from '../types/settings';

const SETTINGS_KEY = 'sync:floatpane:settings' as const;
const WINDOW_SIZES_KEY = 'local:floatpane:windowSizes' as const;

export const settingsStorage = storage.defineItem<FloatPaneSettings>(SETTINGS_KEY, {
  fallback: DEFAULT_SETTINGS,
});

export const windowSizesStorage = storage.defineItem<Record<string, WindowSize>>(WINDOW_SIZES_KEY, {
  fallback: {},
});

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
  const stored = await settingsStorage.getValue();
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
  await settingsStorage.setValue(next);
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
  await settingsStorage.setValue(next);
  return next;
}

export async function getSavedWindowSize(key: string): Promise<WindowSize | null> {
  const map = await windowSizesStorage.getValue();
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
  const map = await windowSizesStorage.getValue();
  await windowSizesStorage.setValue({
    ...map,
    [key]: clamped,
  });
}

export function watchSettings(callback: (settings: FloatPaneSettings) => void): () => void {
  return settingsStorage.watch((value) => {
    callback(mergeSettings(value));
  });
}
