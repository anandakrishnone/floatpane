import type { AdapterSession, SerializedPreset, SiteAdapter } from '../types/adapter';
import type { ActionResult, ActivePiPState, TabStatusResponse } from '../types/messages';
import {
  DEFAULT_SETTINGS,
  resolveSiteConfig,
  type FloatPaneSettings,
  type PiPMode,
  type SiteOverride,
} from '../types/settings';
import { AdapterRegistry } from '../adapters/registry';
import { universalAdapter } from '../adapters/universal';
import { getSettings, updateSiteOverride, watchSettings } from '../shared/storage';
import { describeElement } from '../shared/dom';
import { AutoPiPManager } from './auto-pip';
import { detectCapabilities } from './capabilities';
import { DocumentPiPEngine } from './document-pip';
import { ElementPicker } from './element-picker';
import { SpaWatcher } from './spa-watcher';
import { findAllVideos, findBestVideo } from './video-finder';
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
  private readonly spaWatcher: SpaWatcher;

  private settings: FloatPaneSettings = structuredClone(DEFAULT_SETTINGS);
  private unwatchSettings: (() => void) | null = null;
  private currentState: ActivePiPState = { active: false, mode: 'none' };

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
    this.autoPiP = new AutoPiPManager();
    this.spaWatcher = new SpaWatcher(win, doc, () => {
      this.syncAutoPiP();
    });
  }

  async init(): Promise<void> {
    this.settings = await getSettings();
    this.unwatchSettings = watchSettings((next) => {
      this.settings = next;
      this.syncAutoPiP();
    });
    this.spaWatcher.start();
    this.syncAutoPiP();
  }

  destroy(): void {
    this.picker.cancel();
    this.docPiP.close();
    void this.videoPiP.close();
    this.autoPiP.disable();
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
    const videos = findAllVideos(this.doc);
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
      presets.some((p) => p.available);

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
      capabilities,
      pip: { ...this.currentState },
      pickerActive: this.picker.isActive(),
      videoCount: videos.length,
      iframeVideoCount,
      canPopMedia,
      presets,
      siteConfig,
    };
  }

  async togglePiP(forcedMode?: PiPMode, presetId?: string): Promise<ActionResult> {
    if (this.docPiP.isActive() || this.videoPiP.isActive()) {
      await this.closePiP();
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
  }

  private async openSession(
    session: AdapterSession,
    preferredMode: PiPMode,
    hostname: string,
  ): Promise<ActionResult> {
    const capabilities = detectCapabilities(this.win);
    const wantsVideoOnly =
      session.presentation === 'video-pip-only' || preferredMode === 'video';

    // Tier 1: Document PiP
    if (!wantsVideoOnly && capabilities.documentPiP) {
      try {
        const opened = await this.docPiP.open({
          session,
          settings: this.settings,
          sizeKey: `${session.adapterId}:${session.presentation}`,
          onClose: () => {
            this.setState({ active: false, mode: 'none' });
          },
          onSwitchToVideoPiP: () => {
            const video = session.video ?? findBestVideo(this.doc, this.win)?.video;
            if (video) {
              void this.updateOverride(hostname, { drmSafeMode: true });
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
    try {
      const opened = await this.videoPiP.open(video, session, this.settings.seekSeconds, () => {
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
      const msg = err instanceof Error ? err.message : 'Native Video PiP failed.';
      return { ok: false, error: msg };
    }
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
      await this.togglePiP();
    });
  }

  private setState(state: ActivePiPState): void {
    this.currentState = state;
    this.hooks.onStateChange?.(state);
  }
}
