import type { AdapterId, EffectiveSiteConfig, FloatPaneSettings, WindowSize } from './settings';

export type AdapterCategory =
  | 'video'
  | 'ott'
  | 'meetings'
  | 'livestream'
  | 'music'
  | 'productivity'
  | 'universal';

export type PiPPresentation =
  | 'reparent-video'
  | 'reparent-element'
  | 'mini-player'
  | 'video-pip-only';

export interface PiPAction {
  id: string;
  label: string;
  icon: string;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  title?: string;
  run: () => void | Promise<void>;
}

export interface ChapterItem {
  title: string;
  startSeconds: number;
}

export interface SubtitleTrackOption {
  id: string;
  label: string;
  lang?: string;
  active: boolean;
}

export interface AudioTrackOption {
  id: string;
  label: string;
  lang?: string;
  active: boolean;
}

export interface WidgetPreset {
  id: string;
  label: string;
  description: string;
  resolve: (doc: Document) => HTMLElement | null;
}

export interface SerializedPreset {
  id: string;
  label: string;
  description: string;
  available: boolean;
}

export interface TrackSnapshot {
  title: string;
  subtitle?: string;
  artwork?: string;
  currentTime?: number;
  duration?: number;
  isPlaying: boolean;
  muted?: boolean;
  volume?: number;
}

export interface SidePanelSpec {
  id: string;
  label: string;
  element: HTMLElement;
  defaultOpen?: boolean;
  width?: number;
}

export interface AdapterContext {
  doc: Document;
  win: Window;
  url: URL;
  settings: FloatPaneSettings;
  siteConfig: EffectiveSiteConfig;
  presetId?: string;
  bestVideo?: { video: HTMLVideoElement; score: number; playing: boolean; area: number } | null;
  getSiteConfig?: () => EffectiveSiteConfig;
  onUpdateSiteOverride?: (patch: Partial<import('./settings').SiteOverride>) => void | Promise<void>;
}

export interface AdapterSession {
  adapterId: AdapterId;
  presentation: PiPPresentation;
  title: string;
  subtitle?: string;
  targetElement?: HTMLElement;
  video?: HTMLVideoElement | null;
  sidePanel?: SidePanelSpec;
  captionObserver?: (onChange: (text: string) => void) => () => void;
  chapters?: () => ChapterItem[];
  actions?: () => PiPAction[];
  trackSnapshot?: () => TrackSnapshot | null;
  seek?: (deltaSeconds: number) => void;
  seekTo?: (seconds: number) => void;
  setPlaybackRate?: (rate: number) => void;
  togglePlay?: () => void;
  toggleMute?: () => void;
  setVolume?: (volume: number) => void;
  getVolume?: () => number;
  maxVolume?: number;
  subtitleTracks?: () => SubtitleTrackOption[];
  selectSubtitleTrack?: (trackId: string | null) => void;
  audioTracks?: () => AudioTrackOption[];
  selectAudioTrack?: (trackId: string) => void;
  observeActiveVideo?: (onVideoChange: (video: HTMLVideoElement) => void) => () => void;
  defaultSize?: WindowSize;
  drmProtected?: boolean;
  preservePageStyles?: boolean;
  onCleanup?: () => void;
}

export interface SiteAdapter {
  readonly id: AdapterId;
  readonly name: string;
  readonly category: AdapterCategory;
  readonly description: string;
  readonly priority: number;
  matches(url: URL, doc: Document): boolean;
  getPresets?(doc: Document, url: URL): WidgetPreset[];
  createSession(ctx: AdapterContext): AdapterSession | null;
  canAutoPiP?(doc: Document, url: URL): boolean;
}
