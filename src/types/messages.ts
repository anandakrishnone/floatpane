import type { AdapterCategory, SerializedPreset } from './adapter';
import type { AdapterId, EffectiveSiteConfig, PiPMode, SiteOverride } from './settings';

export interface BrowserCapabilities {
  documentPiP: boolean;
  videoPiP: boolean;
  mediaSessionAutoPiP: boolean;
}

export interface ActivePiPState {
  active: boolean;
  mode: 'none' | 'document' | 'video' | 'iframe-video';
  adapterId?: AdapterId;
  title?: string;
  drmProtected?: boolean;
}

export type SiteBrandId =
  | 'youtube'
  | 'instagram'
  | 'netflix'
  | 'prime'
  | 'hotstar'
  | 'zee5'
  | 'meet'
  | 'zoom'
  | 'teams'
  | 'twitch'
  | 'kick'
  | 'spotify'
  | 'ytmusic'
  | 'chatgpt'
  | 'claude'
  | 'gemini'
  | 'github'
  | 'generic';

export interface MediaTelemetry {
  title: string;
  subtitle: string;
  brand: SiteBrandId;
  isPlaying: boolean;
  progress: number | null;
  ctaLabel: string;
}

export interface TabStatusResponse {
  ok: true;
  hostname: string;
  url: string;
  adapter: {
    id: AdapterId;
    name: string;
    category: AdapterCategory;
    description: string;
  };
  media: MediaTelemetry;
  capabilities: BrowserCapabilities;
  pip: ActivePiPState;
  pickerActive: boolean;
  videoCount: number;
  iframeVideoCount: number;
  canPopMedia: boolean;
  presets: SerializedPreset[];
  siteConfig: EffectiveSiteConfig;
}

export interface ActionResult {
  ok: boolean;
  mode?: 'document' | 'video' | 'iframe-video' | 'closed';
  message?: string;
  error?: string;
}

export type RuntimeMessage =
  | { type: 'GET_TAB_STATUS' }
  | { type: 'TOGGLE_PIP'; mode?: PiPMode; presetId?: string }
  | { type: 'CLOSE_PIP' }
  | { type: 'START_PICKER' }
  | { type: 'STOP_PICKER' }
  | { type: 'POP_PRESET'; presetId: string }
  | { type: 'UPDATE_SITE_OVERRIDE'; hostname: string; override: Partial<SiteOverride> }
  | { type: 'FRAME_VIDEO_REPORT'; count: number; playing: boolean; score: number }
  | { type: 'FRAME_TRIGGER_VIDEO_PIP' }
  | { type: 'GET_IFRAME_VIDEO_COUNT' }
  | { type: 'REQUEST_IFRAME_VIDEO_PIP' }
  | { type: 'PIP_STATE_CHANGED'; active: boolean; mode: ActivePiPState['mode'] };
