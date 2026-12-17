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
import { findBestVideo, findPlayableVideos } from './video-finder';
import { VideoPiPEngine } from './video-pip';

export interface FloatPaneControllerHooks {
  onStateChange?: (state: ActivePiPState) => void;
  requestIframeVideoPiP?: () => Promise<boolean>;
  getIframeVideoCount?: () => Promise<number>;
}

export class FloatPaneController {
  private readonly registry: AdapterRegistry;
  private readonly docPiP: DocumentPiPEngine;
  private readonly videoPiP: VideoPiPEngine;
  private readonly picker: ElementPicker;
  private readonly autoPiP: AutoPiPManager;
  private readonly shortsScroller: ShortsAutoScroller;
  private readonly shortsOverlay: ShortsOverlayPill;
  private readonly spaWatcher: SpaWatcher;

  private settings: FloatPaneSettings = structuredClone(DEFAULT_SETTINGS);
  private unwatchSettings: (() => void) | null = null;
  private currentState: ActivePiPState = { active: false, mode: 'none' };
  private openedByAutoPiP = false;
  private readonly handleVisibilityChange = () => {
    if (this.doc.visibilityState !== 'visible') return;
    if (!this.openedByAutoPiP) return;
    if (this.docPiP.isActive() || this.videoPiP.isActive()) {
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
    this.docPiP = new DocumentPiPEngine(win, doc);
    this.videoPiP = new VideoPiPEngine(doc);
    this.picker = new ElementPicker(doc, win);
    this.autoPiP = new AutoPiPManager(doc, win);
    this.shortsScroller = new ShortsAutoScroller(
      doc,
      win,
      () =>
        this.videoPiP.getActiveVideo() ??
        this.docPiP.getActiveVideo() ??
        findActiveShortVideo(doc, win, detectShortsPlatform(new URL(win.location.href))),
      () => detectShortsPlatform(new URL(win.location.href)),
    );
    this.shortsOverlay = new ShortsOverlayPill(
      doc,
      {
        onTogglePiP: () => {
          void this.togglePiP();
        },
        onToggleAutoScroll: (next) => {
          const hostname = new URL(this.win.location.href).hostname;
          void this.updateOverride(hostname, { autoScroll: next });
        },
      },
      win,
    );
    this.spaWatcher = new SpaWatcher(win, doc, () => {
      this.syncAutoPiP();
      this.syncAutoScroll();
      this.syncShortsOverlay();
    });
  }

  async init(): Promise<void> {
    this.settings = await getSettings();
    this.unwatchSettings = watchSettings((next) => {
      this.settings = next;
      this.syncAutoPiP();
      this.syncAutoScroll();
      this.syncShortsOverlay();
    });
    this.spaWatcher.start();
    this.doc.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.syncAutoPiP();
    this.syncAutoScroll();
    this.syncShortsOverlay();
  }

  destroy(): void {
    this.doc.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.picker.cancel();
    this.docPiP.close();
    void this.videoPiP.close();
    this.autoPiP.disable();
    this.shortsScroller.stop();
    this.shortsOverlay.unmount();
    this.spaWatcher.stop();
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
    const videos = findPlayableVideos(this.doc, this.win);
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

    const media = this.buildMediaTelemetry(url, adapter, siteConfig, videos, iframeVideoCount);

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
      pickerActive: this.picker.isActive(),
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
    iframeVideoCount: number,
  ): MediaTelemetry {
    const brand = this.detectSiteBrand(url);
    const best = findBestVideo(this.doc, this.win);
    const previewSession = adapter.createSession({
      doc: this.doc,
      win: this.win,
      url,
      settings: this.settings,
      siteConfig,
    });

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
    if (this.docPiP.isActive() || this.videoPiP.isActive()) {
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
    if (this.docPiP.isActive() || this.videoPiP.isActive()) {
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

    if (this.docPiP.isActive()) {
      this.docPiP.close();
    }

    const picked = await this.picker.start();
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
    this.picker.cancel();
  }

  async closePiP(): Promise<void> {
    this.openedByAutoPiP = false;
    if (this.docPiP.isActive()) {
      this.docPiP.close();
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
        const opened = await this.docPiP.open({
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
    this.shortsScroller.setEnabled(active);
  }

  private syncShortsOverlay(): void {
    const url = new URL(this.win.location.href);
    const platform = detectShortsPlatform(url);
    const siteConfig = resolveSiteConfig(this.settings, url.hostname);
    this.shortsOverlay.update({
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
      if (this.docPiP.isActive() || this.videoPiP.isActive()) return;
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
