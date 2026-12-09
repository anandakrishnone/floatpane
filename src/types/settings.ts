export type PiPMode = 'auto' | 'document' | 'video';

export type AdapterId =
  | 'shorts'
  | 'youtube'
  | 'ott'
  | 'meetings'
  | 'livestream'
  | 'music'
  | 'productivity'
  | 'universal';

export type ToggleableAdapterId = Exclude<AdapterId, 'universal'>;

export interface WindowSize {
  width: number;
  height: number;
}

export interface SiteOverride {
  enabled?: boolean;
  preferredMode?: PiPMode;
  autoPiP?: boolean;
  drmSafeMode?: boolean;
  autoScroll?: boolean;
}

export interface FloatPaneSettings {
  preferredMode: PiPMode;
  autoPiP: boolean;
  seekSeconds: number;
  speedPresets: number[];
  rememberWindowSize: boolean;
  copyPageStylesOnPick: boolean;
  drmSafeModeDefault: boolean;
  autoScrollDefault: boolean;
  captionFontSize: number;
  enabledAdapters: Record<ToggleableAdapterId, boolean>;
  siteOverrides: Record<string, SiteOverride>;
}

export const DEFAULT_SETTINGS: FloatPaneSettings = {
  preferredMode: 'video',
  autoPiP: true,
  seekSeconds: 10,
  speedPresets: [0.75, 1, 1.25, 1.5, 1.75, 2],
  rememberWindowSize: true,
  copyPageStylesOnPick: true,
  drmSafeModeDefault: true,
  autoScrollDefault: false,
  captionFontSize: 15,
  enabledAdapters: {
    shorts: true,
    youtube: true,
    ott: true,
    meetings: true,
    livestream: true,
    music: true,
    productivity: true,
  },
  siteOverrides: {},
};

export interface EffectiveSiteConfig {
  enabled: boolean;
  preferredMode: PiPMode;
  autoPiP: boolean;
  drmSafeMode: boolean;
  autoScroll: boolean;
}

export function resolveSiteConfig(
  settings: FloatPaneSettings,
  hostname: string,
): EffectiveSiteConfig {
  const override = settings.siteOverrides[hostname];
  return {
    enabled: override?.enabled ?? true,
    preferredMode: override?.preferredMode ?? settings.preferredMode,
    autoPiP: override?.autoPiP ?? settings.autoPiP,
    drmSafeMode: override?.drmSafeMode ?? settings.drmSafeModeDefault,
    autoScroll: override?.autoScroll ?? settings.autoScrollDefault,
  };
}
