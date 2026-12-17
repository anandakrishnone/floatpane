import type { AdapterSession, SerializedPreset, SiteAdapter } from '../types/adapter';
import type {
  ActionResult,
  ActivePiPState,
  MediaTelemetry,
  SiteBrandId,
  TabStatusResponse,
} from '../types/messages';
import { formatTime } from '../shared/time';
import {
  DEFAULT_SETTINGS,
  resolveSiteConfig,
  type FloatPaneSettings,
  type PiPMode,
  type SiteOverride,
} from '../types/settings';
import { AdapterRegistry } from '../adapters/registry';
import { getOttProviderLabel } from '../adapters/ott';
import {
  detectShortsPlatform,
  findActiveShortVideo,
  ShortsAutoScroller,
} from '../adapters/shorts';
import { universalAdapter } from '../adapters/universal';
import { getSettings, updateSiteOverride, watchSettings } from '../shared/storage';
import { describeElement } from '../shared/dom';
import { AutoPiPManager } from './auto-pip';
import { detectCapabilities } from './capabilities';
import { DocumentPiPEngine } from './document-pip';
import { ElementPicker } from './element-picker';
import { ShortsOverlayPill } from './shorts-overlay';
import { SpaWatcher } from './spa-watcher';
import { findBestVideo, scanVideos, type ScoredVideo } from './video-finder';
import { VideoPiPEngine } from './video-pip';

export interface FloatPaneControllerHooks {
  onStateChange?: (state: ActivePiPState) => void;
  requestIframeVideoPiP?: () => Promise<boolean>;
  getIframeVideoCount?: () => Promise<number>;
}

function needsSpaRouteWatcher(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return (
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'instagram.com' ||
    host.endsWith('.instagram.com')
  );
}

export class FloatPaneController {
  private readonly registry: AdapterRegistry;
  private docPiP: DocumentPiPEngine | null = null;
  private readonly videoPiP: VideoPiPEngine;
  private picker: ElementPicker | null = null;
  private readonly autoPiP: AutoPiPManager;
  private shortsScroller: ShortsAutoScroller | null = null;
  private shortsOverlay: ShortsOverlayPill | null = null;
  private spaWatcher: SpaWatcher | null = null;

  private settings: FloatPaneSettings = DEFAULT_SETTINGS;
  private unwatchSettings: (() => void) | null = null;
  private currentState: ActivePiPState = { active: false, mode: 'none' };
  private openedByAutoPiP = false;
  private readonly handleVisibilityChange = () => {
    if (this.doc.visibilityState !== 'visible') return;
    if (!this.openedByAutoPiP) return;
    if (this.isDocPiPActive() || this.videoPiP.isActive()) {
      this.openedByAutoPiP = false;
      void this.closePiP();
    }
  };

  constructor(
    private readonly win: Window = window,
    private readonly doc: Document = document,
    private readonly hooks: FloatPaneControllerHooks = {},
    registry?: AdapterRegistry,
  ) {
    this.registry = registry ?? new AdapterRegistry();
    this.videoPiP = new VideoPiPEngine(doc);
    this.autoPiP = new AutoPiPManager(doc, win);
  }

  private isDocPiPActive(): boolean {
    return Boolean(this.docPiP?.isActive());
  }

  private getDocPiP(): DocumentPiPEngine {
    if (!this.docPiP) {
      this.docPiP = new DocumentPiPEngine(this.win, this.doc);
    }
    return this.docPiP;
  }

  private getPicker(): ElementPicker {
    if (!this.picker) {
      this.picker = new ElementPicker(this.doc, this.win);
    }
    return this.picker;
  }

  private getShortsScroller(): ShortsAutoScroller {
    if (!this.shortsScroller) {
      this.shortsScroller = new ShortsAutoScroller(
        this.doc,
        this.win,
        () =>
          this.videoPiP.getActiveVideo() ??
          this.docPiP?.getActiveVideo() ??
          findActiveShortVideo(this.doc, this.win, detectShortsPlatform(new URL(this.win.location.href))),
        () => detectShortsPlatform(new URL(this.win.location.href)),
      );
    }
    return this.shortsScroller;
  }

  private getShortsOverlay(): ShortsOverlayPill {
    if (!this.shortsOverlay) {
      this.shortsOverlay = new ShortsOverlayPill(
        this.doc,
        {
          onTogglePiP: () => {
            void this.togglePiP();
          },
          onToggleAutoScroll: (next) => {
            const hostname = new URL(this.win.location.href).hostname;
            void this.updateOverride(hostname, { autoScroll: next });
          },
        },
        this.win,
      );
    }
    return this.shortsOverlay;
  }

  async init(): Promise<void> {
    this.settings = await getSettings();
    this.unwatchSettings = watchSettings((next) => {
      this.settings = next;
      this.syncAutoPiP();
      this.syncAutoScroll();
      this.syncShortsOverlay();
    });

    const initialUrl = new URL(this.win.location.href);
    if (needsSpaRouteWatcher(initialUrl)) {
      this.spaWatcher = new SpaWatcher(this.win, this.doc, (nextUrl, prevUrl) => {
        if (nextUrl.hostname !== prevUrl.hostname) {
          this.syncAutoPiP();
        }
        this.syncAutoScroll();
        this.syncShortsOverlay();
      });
      this.spaWatcher.start();
    }

    this.doc.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.syncAutoPiP();
    this.syncAutoScroll();
    this.syncShortsOverlay();
  }

  destroy(): void {
    this.doc.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.picker?.cancel();
    this.docPiP?.close();
    void this.videoPiP.close();
    this.autoPiP.disable();
    this.shortsScroller?.stop();
    this.shortsOverlay?.unmount();
    this.spaWatcher?.stop();
    this.spaWatcher = null;
    this.unwatchSettings?.();
    this.unwatchSettings = null;
  }

  getActiveAdapter(): SiteAdapter {
    const url = new URL(this.win.location.href);
    return this.registry.resolve(url, this.doc, this.settings);
  }

  async getStatus(): Promise<TabStatusResponse> {
    const url = new URL(this.win.location.href);
    const hostname = url.hostname;
    const siteConfig = resolveSiteConfig(this.settings, hostname);
    const adapter = this.getActiveAdapter();
    const capabilities = detectCapabilities(this.win);
    const { playable: videos, best } = scanVideos(this.doc, this.win);
    const iframeVideoCount = (await this.hooks.getIframeVideoCount?.()) ?? 0;

    const rawPresets = adapter.getPresets?.(this.doc, url) ?? [];
    const presets: SerializedPreset[] = rawPresets.map((preset) => ({
      id: preset.id,
      label: preset.label,
      description: preset.description,
      available: Boolean(preset.resolve(this.doc)),
    }));

    const canPopMedia =
      videos.length > 0 ||
      iframeVideoCount > 0 ||
      adapter.id === 'music' ||
      adapter.id === 'meetings' ||
      (adapter.id === 'productivity' && presets.some((p) => p.available));

    // Sync live native Video PiP state if PiP was entered externally (e.g. browser Auto-PiP)
    const nativePiPActive = Boolean(this.doc.pictureInPictureElement);
    const livePip: ActivePiPState =
      !this.currentState.active && nativePiPActive
        ? { active: true, mode: 'video', adapterId: adapter.id }
        : this.currentState.active &&
            this.currentState.mode === 'video' &&
            !nativePiPActive &&
            !this.videoPiP.isActive()
          ? { active: false, mode: 'none' }
          : { ...this.currentState };

    const media = this.buildMediaTelemetry(url, adapter, siteConfig, videos, best, iframeVideoCount);

    return {
      ok: true,
      hostname,
      url: url.href,
      adapter: {
        id: adapter.id,
        name: adapter.name,
        category: adapter.category,
        description: adapter.description,
      },
      media,
      capabilities,
      pip: livePip,
      pickerActive: Boolean(this.picker?.isActive()),
      videoCount: videos.length,
      iframeVideoCount,
      canPopMedia,
      presets,
      siteConfig,
    };
  }

  private detectSiteBrand(url: URL): SiteBrandId {
    const host = url.hostname.toLowerCase();
    if (host === 'music.youtube.com') return 'ytmusic';
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') return 'youtube';
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) return 'instagram';
    if (host === 'netflix.com' || host.endsWith('.netflix.com')) return 'netflix';
    if (host === 'primevideo.com' || host.endsWith('.primevideo.com') || host.includes('amazon.')) return 'prime';
    if (
      host === 'jiohotstar.com' ||
      host.endsWith('.jiohotstar.com') ||
      host === 'hotstar.com' ||
      host.endsWith('.hotstar.com') ||
      host.includes('jiocinema.')
    ) {
      return 'hotstar';
    }
    if (host === 'zee5.com' || host.endsWith('.zee5.com')) return 'zee5';
    if (host === 'meet.google.com') return 'meet';
    if (host === 'zoom.us' || host.endsWith('.zoom.us')) return 'zoom';
    if (host === 'teams.microsoft.com' || host === 'teams.live.com') return 'teams';
    if (host === 'twitch.tv' || host.endsWith('.twitch.tv')) return 'twitch';
    if (host === 'kick.com' || host.endsWith('.kick.com')) return 'kick';
    if (host === 'open.spotify.com') return 'spotify';
    if (host === 'chatgpt.com' || host === 'chat.openai.com') return 'chatgpt';
    if (host === 'claude.ai') return 'claude';
    if (host === 'gemini.google.com') return 'gemini';
    if (host === 'github.com') return 'github';
    return 'generic';
  }

  private buildMediaTelemetry(
    url: URL,
    adapter: SiteAdapter,
    siteConfig: ReturnType<typeof resolveSiteConfig>,
    videos: HTMLVideoElement[],
    best: ScoredVideo | null,
    iframeVideoCount: number,
  ): MediaTelemetry {
    const brand = this.detectSiteBrand(url);
    const needsPreviewSession =
      adapter.id === 'music' ||
      adapter.id === 'meetings' ||
      adapter.id === 'productivity' ||
      videos.length > 0;
    const previewSession = needsPreviewSession
      ? adapter.createSession({
          doc: this.doc,
          win: this.win,
          url,
          settings: this.settings,
          siteConfig,
          bestVideo: best,
        })
      : null;

    const cleanTitle = (
      this.currentState.title ||
      previewSession?.title ||
      this.doc.title ||
      url.hostname
    )
      .replace(/\s*[-|·]\s*(YouTube|Netflix|Prime Video|JioHotstar|Hotstar|ZEE5|Twitch|Spotify|Google Meet)$/i, '')
      .trim();

    const activeVideo = previewSession?.video ?? best?.video ?? null;
    let isPlaying = activeVideo
      ? !activeVideo.paused && !activeVideo.ended && activeVideo.readyState >= 2
      : Boolean(best?.playing);
    let progress: number | null = null;
    let timePart = '';

    if (previewSession?.presentation === 'mini-player') {
      const snap = previewSession.trackSnapshot?.();
      if (snap) {
        isPlaying = snap.isPlaying;
        if (typeof snap.duration === 'number' && snap.duration > 0) {
          progress = Math.max(0, Math.min(1, (snap.currentTime ?? 0) / snap.duration));
          timePart = `${formatTime(snap.currentTime)} / ${formatTime(snap.duration)}`;
        }
        return {
          title: snap.subtitle ? `${snap.title} — ${snap.subtitle}` : snap.title || cleanTitle,
          subtitle: this.currentState.active
            ? 'Floating · Mini-Player'
            : [previewSession.title, timePart || (isPlaying ? 'Playing' : 'Paused')]
                .filter(Boolean)
                .join(' · '),
          brand,
          isPlaying,
          progress,
          ctaLabel: 'Mini-Player',
        };
      }
    }

    if (activeVideo) {
      const finiteDur =
        Number.isFinite(activeVideo.duration) &&
        activeVideo.duration > 0 &&
        activeVideo.duration < 86400 * 7;
      if (finiteDur) {
        progress = Math.max(0, Math.min(1, activeVideo.currentTime / activeVideo.duration));
        timePart = formatTime(activeVideo.currentTime);
      } else if (isPlaying) {
        timePart = 'Live';
      }
    }

    const totalVideos = videos.length + iframeVideoCount;
    const shortsPlatform = adapter.id === 'shorts' ? detectShortsPlatform(url) : null;
    const siteLabel =
      adapter.id === 'universal'
        ? url.hostname
        : adapter.id === 'ott'
          ? (getOttProviderLabel(url) ?? adapter.name)
          : shortsPlatform === 'youtube-shorts'
            ? 'YouTube Shorts'
            : shortsPlatform === 'instagram-reels'
              ? 'Instagram Reels'
              : adapter.name;
    let subtitle = '';
    if (this.currentState.active) {
      subtitle = `Floating · ${this.currentState.mode === 'document' ? 'Enhanced' : 'Video PiP'}`;
    } else if (activeVideo) {
      const stateWord = isPlaying ? 'Playing' : 'Paused';
      subtitle = [siteLabel, timePart, stateWord].filter(Boolean).join(' · ');
    } else if (iframeVideoCount > 0) {
      subtitle = `${url.hostname} · ${iframeVideoCount} embedded video${iframeVideoCount === 1 ? '' : 's'}`;
    } else if (adapter.id === 'meetings') {
      subtitle = `${siteLabel} · Call ready`;
    } else if (adapter.id === 'productivity') {
      subtitle = `${url.hostname} · Panel ready`;
    } else if (totalVideos === 0) {
      subtitle = `${url.hostname} · No video`;
    }

    let ctaLabel = 'Float Video';
    if (shortsPlatform === 'youtube-shorts') ctaLabel = 'Float Short';
    else if (shortsPlatform === 'instagram-reels') ctaLabel = 'Float Reel';
    else if (adapter.id === 'meetings') ctaLabel = 'Float Call';
    else if (adapter.id === 'music') ctaLabel = 'Mini-Player';
    else if (adapter.id === 'productivity') ctaLabel = 'Float Panel';
    else if (totalVideos === 0) ctaLabel = 'No Video';

    return {
      title: cleanTitle || url.hostname,
      subtitle,
      brand,
      isPlaying,
      progress,
      ctaLabel,
    };
  }

  async togglePiP(forcedMode?: PiPMode, presetId?: string): Promise<ActionResult> {
    if (this.isDocPiPActive() || this.videoPiP.isActive()) {
      await this.closePiP();
      return { ok: true, mode: 'closed', message: 'Returned to tab.' };
    }
    if (this.currentState.active && this.currentState.mode === 'iframe-video') {
      await this.hooks.requestIframeVideoPiP?.();
      this.setState({ active: false, mode: 'none' });
      return { ok: true, mode: 'closed', message: 'Returned to tab.' };
    }

    const url = new URL(this.win.location.href);
    const siteConfig = resolveSiteConfig(this.settings, url.hostname);
    if (!siteConfig.enabled) {
      return { ok: false, error: `FloatPane is paused on ${url.hostname}.` };
    }

    const effectiveSiteConfig = forcedMode
      ? { ...siteConfig, preferredMode: forcedMode }
      : siteConfig;

    const adapter = this.getActiveAdapter();
    let session = adapter.createSession({
      doc: this.doc,
      win: this.win,
      url,
      settings: this.settings,
      siteConfig: effectiveSiteConfig,
      presetId,
      getSiteConfig: () => resolveSiteConfig(this.settings, url.hostname),
      onUpdateSiteOverride: (patch) => this.updateOverride(url.hostname, patch),
    });

    // Fallback to universal adapter if a site adapter had no matched session (e.g. embedded video on GitHub)
    if (!session && adapter.id !== 'universal') {
      session = universalAdapter.createSession({
        doc: this.doc,
        win: this.win,
        url,
        settings: this.settings,
        siteConfig: effectiveSiteConfig,
        presetId,
      });
    }

    if (!session) {
      // Last check: maybe the video lives inside a cross-origin iframe
      const iframeOk = await this.hooks.requestIframeVideoPiP?.();
      if (iframeOk) {
        this.setState({ active: true, mode: 'iframe-video', adapterId: adapter.id });
        return { ok: true, mode: 'iframe-video', message: 'Opened video from embedded frame.' };
      }
      return {
        ok: false,
        error: 'No playable video or preset found here. Try "Pick Element" to float any part of this page.',
      };
    }

    return this.openSession(session, effectiveSiteConfig.preferredMode, url.hostname);
  }

  async openPreset(presetId: string): Promise<ActionResult> {
    if (this.isDocPiPActive() || this.videoPiP.isActive()) {
      await this.closePiP();
    }
    return this.togglePiP('document', presetId);
  }

  async startElementPicker(): Promise<ActionResult> {
    const capabilities = detectCapabilities(this.win);
    if (!capabilities.documentPiP) {
      return {
        ok: false,
        error:
          'Element Picker requires Document Picture-in-Picture (available in Chrome/Edge 116+ and modern Firefox).',
      };
    }

    if (this.isDocPiPActive()) {
      this.docPiP?.close();
    }

    const picked = await this.getPicker().start();
    if (!picked) {
      return { ok: true, mode: 'closed', message: 'Element selection cancelled.' };
    }

    const url = new URL(this.win.location.href);
    const session: AdapterSession = {
      adapterId: 'universal',
      presentation: 'reparent-element',
      title: `${url.hostname} · ${describeElement(picked)}`,
      targetElement: picked,
      preservePageStyles: this.settings.copyPageStylesOnPick,
    };

    return this.openSession(session, 'document', url.hostname);
  }

  stopElementPicker(): void {
    this.picker?.cancel();
  }

  async closePiP(): Promise<void> {
    this.openedByAutoPiP = false;
    if (this.isDocPiPActive()) {
      this.docPiP?.close();
    }
    if (this.videoPiP.isActive()) {
      await this.videoPiP.close();
    }
    this.setState({ active: false, mode: 'none' });
  }

  async updateOverride(hostname: string, override: Partial<SiteOverride>): Promise<void> {
    this.settings = await updateSiteOverride(hostname, override);
    this.syncAutoPiP();
    this.syncAutoScroll();
    this.syncShortsOverlay();
  }

  private async openSession(
    session: AdapterSession,
    preferredMode: PiPMode,
    hostname: string,
  ): Promise<ActionResult> {
    const capabilities = detectCapabilities(this.win);
    const wantsVideoOnly =
      session.presentation === 'video-pip-only' ||
      (preferredMode === 'video' &&
        session.adapterId !== 'ott' &&
        session.adapterId !== 'youtube' &&
        session.adapterId !== 'shorts' &&
        session.presentation === 'reparent-video' &&
        Boolean(session.video));

    // Tier 1: Document PiP
    if (!wantsVideoOnly && capabilities.documentPiP) {
      try {
        const opened = await this.getDocPiP().open({
          session,
          settings: this.settings,
          sizeKey: `${session.adapterId}:${session.presentation}`,
          onClose: () => {
            this.openedByAutoPiP = false;
            this.setState({ active: false, mode: 'none' });
          },
          onSwitchToVideoPiP: () => {
            const video = session.video ?? findBestVideo(this.doc, this.win)?.video;
            if (video) {
              if (session.drmProtected) {
                void this.updateOverride(hostname, { drmSafeMode: true });
              }
              void this.openVideoPiP(video, session);
            }
          },
        });
        if (opened) {
          this.setState({
            active: true,
            mode: 'document',
            adapterId: session.adapterId,
            title: session.title,
            drmProtected: session.drmProtected,
          });
          return { ok: true, mode: 'document' };
        }
      } catch (err) {
        // Fall through to classic Video PiP if available
        if (!session.video || !capabilities.videoPiP) {
          const msg = err instanceof Error ? err.message : 'Unable to open Document PiP window.';
          return { ok: false, error: msg };
        }
      }
    }

    // Tier 2: Classic Native Video PiP fallback
    if (session.video && capabilities.videoPiP) {
      return this.openVideoPiP(session.video, session);
    }

    return {
      ok: false,
      error: capabilities.documentPiP
        ? 'This site does not expose a native video for Video-only mode.'
        : 'Your browser does not support Document Picture-in-Picture for custom widgets.',
    };
  }

  private async openVideoPiP(
    video: HTMLVideoElement,
    session: AdapterSession,
  ): Promise<ActionResult> {
    if (video.readyState < 1 && !video.srcObject) {
      return {
        ok: false,
        error: 'Video has not loaded yet. Start playing it first, then try again.',
      };
    }
    try {
      const opened = await this.videoPiP.open(video, session, this.settings.seekSeconds, () => {
        this.openedByAutoPiP = false;
        this.setState({ active: false, mode: 'none' });
      });
      if (opened) {
        this.setState({
          active: true,
          mode: 'video',
          adapterId: session.adapterId,
          title: session.title,
          drmProtected: session.drmProtected,
        });
        return { ok: true, mode: 'video' };
      }
      return { ok: false, error: 'Browser refused native Picture-in-Picture for this video.' };
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Native Video PiP failed.';
      const msg = /metadata for the video element are not loaded/i.test(raw)
        ? 'Video has not loaded yet. Start playing it first, then try again.'
        : raw;
      return { ok: false, error: msg };
    }
  }

  private syncAutoScroll(): void {
    const url = new URL(this.win.location.href);
    const platform = detectShortsPlatform(url);
    const siteConfig = resolveSiteConfig(this.settings, url.hostname);
    const active = Boolean(platform && siteConfig.enabled && siteConfig.autoScroll);
    if (!active && !this.shortsScroller) return;
    this.getShortsScroller().setEnabled(active);
  }

  private syncShortsOverlay(): void {
    const url = new URL(this.win.location.href);
    const platform = detectShortsPlatform(url);
    const siteConfig = resolveSiteConfig(this.settings, url.hostname);
    if ((!platform || !siteConfig.enabled) && !this.shortsOverlay) return;
    this.getShortsOverlay().update({
      platform,
      enabled: siteConfig.enabled,
      autoScroll: siteConfig.autoScroll,
      pipActive: this.currentState.active,
    });
  }

  private syncAutoPiP(): void {
    const url = new URL(this.win.location.href);
    const siteConfig = resolveSiteConfig(this.settings, url.hostname);
    if (!siteConfig.enabled || !siteConfig.autoPiP) {
      this.autoPiP.disable();
      return;
    }

    this.autoPiP.enable(async () => {
      if (this.isDocPiPActive() || this.videoPiP.isActive()) return;
      const adapter = this.getActiveAdapter();
      const eligible = adapter.canAutoPiP ? adapter.canAutoPiP(this.doc, new URL(this.win.location.href)) : true;
      if (!eligible) return;
      const res = await this.togglePiP();
      if (res.ok) {
        this.openedByAutoPiP = true;
      }
    });
  }

  private setState(state: ActivePiPState): void {
    this.currentState = state;
    this.syncShortsOverlay();
    this.hooks.onStateChange?.(state);
  }
}
