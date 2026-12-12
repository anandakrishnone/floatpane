import type { AdapterSession, ChapterItem, PiPAction } from '../types/adapter';
import type { FloatPaneSettings, WindowSize } from '../types/settings';
import { syncDocumentStyles } from '../shared/dom';
import { getSavedWindowSize, saveWindowSize } from '../shared/storage';
import { clampRate, formatTime, nextSpeedPreset } from '../shared/time';
import { createMusicBrandIcon, createPiPIcon, type PiPIconName } from './pip-icons';
import { getDocumentPiPBaseStyles, HOST_PLACEHOLDER_STYLES } from './pip-styles';

interface ReparentHandle {
  restore: () => void;
}

interface ChapterSegment {
  title: string;
  start: number;
  end: number;
  el: HTMLDivElement;
  fillEl: HTMLDivElement;
}

export interface DocumentPiPOpenOptions {
  session: AdapterSession;
  settings: FloatPaneSettings;
  sizeKey: string;
  onClose?: () => void;
  onSwitchToVideoPiP?: () => void;
}

function getDefaultWindowSize(session: AdapterSession): WindowSize {
  if (session.defaultSize) return session.defaultSize;
  switch (session.presentation) {
    case 'mini-player':
      return { width: 380, height: 80 };
    case 'reparent-element':
      return { width: 460, height: 540 };
    default: {
      const video = session.video;
      let width = 480;
      let height = 270;

      if (video && video.videoWidth > 0 && video.videoHeight > 0) {
        const ratio = Math.max(0.5, Math.min(2.4, video.videoWidth / video.videoHeight));
        width = ratio < 1 ? 320 : 480;
        height = Math.max(180, Math.min(560, Math.round(width / ratio)));
      }

      if (session.sidePanel?.defaultOpen) {
        width += session.sidePanel.width ?? 280;
      }

      return { width, height };
    }
  }
}

function setButtonIcon(doc: Document, btn: HTMLButtonElement, icon: PiPIconName, label?: string): void {
  btn.textContent = '';
  btn.appendChild(createPiPIcon(doc, icon, 14));
  if (label) {
    const span = doc.createElement('span');
    span.textContent = label;
    btn.appendChild(span);
  }
}

function resolveActionIcon(action: PiPAction): { icon?: PiPIconName; showLabel: boolean; pill?: boolean } {
  switch (action.id) {
    case 'skip-ad':
    case 'skip-intro':
    case 'next-episode':
      return { showLabel: true, pill: true };
    case 'captions':
      return { icon: 'cc', showLabel: false };
    case 'prev':
      return { icon: 'prev', showLabel: false };
    case 'next':
      return { icon: 'next', showLabel: false };
    case 'mic':
      return { icon: action.danger ? 'micOff' : 'mic', showLabel: false };
    case 'camera':
      return { icon: action.active === false ? 'camOff' : 'cam', showLabel: false };
    case 'hand':
      return { icon: 'hand', showLabel: false };
    case 'leave':
      return { icon: 'leave', showLabel: false };
    case 'clip':
      return { icon: 'clip', showLabel: false };
    case 'play-pause':
      return { icon: action.icon === '▶' ? 'play' : 'pause', showLabel: false };
    case 'like':
      return { icon: action.active ? 'heartFilled' : 'heart', showLabel: false };
    case 'mute':
      return { icon: 'volume', showLabel: false };
    case 'auto-scroll':
      return { icon: 'autoScroll', showLabel: true };
    case 'prev-short':
      return { icon: 'up', showLabel: false };
    case 'next-short':
      return { icon: 'down', showLabel: false };
    default:
      return { showLabel: true };
  }
}

export class DocumentPiPEngine {
  private pipWindow: Window | null = null;
  private activeSession: AdapterSession | null = null;
  private cleanupFns: Array<() => void> = [];
  private closing = false;
  private lastNonZeroVolume = 1;

  constructor(
    private readonly hostWin: Window = window,
    private readonly hostDoc: Document = document,
  ) {}

  isActive(): boolean {
    return Boolean(this.pipWindow && !this.pipWindow.closed);
  }

  getActiveVideo(): HTMLVideoElement | null {
    return this.isActive() ? (this.activeSession?.video ?? null) : null;
  }

  getActiveSession(): AdapterSession | null {
    return this.isActive() ? this.activeSession : null;
  }

  getWindow(): Window | null {
    return this.isActive() ? this.pipWindow : null;
  }

  async open(options: DocumentPiPOpenOptions): Promise<boolean> {
    const api = this.hostWin.documentPictureInPicture;
    if (!api || typeof api.requestWindow !== 'function') {
      return false;
    }

    if (this.isActive()) {
      this.close();
    }

    const { session, settings, sizeKey, onClose, onSwitchToVideoPiP } = options;
    const defaultSize = getDefaultWindowSize(session);
    const savedSize = settings.rememberWindowSize ? await getSavedWindowSize(sizeKey) : null;
    const requestedSize = savedSize ?? defaultSize;

    const pipWin = await api.requestWindow({
      width: requestedSize.width,
      height: requestedSize.height,
    });

    this.pipWindow = pipWin;
    this.activeSession = session;
    this.closing = false;
    this.cleanupFns = [];

    const pipDoc = pipWin.document;
    pipDoc.title = `${session.title} · FloatPane`;

    // Sync host page styles first when reparenting arbitrary elements or live chat panels
    const shouldSyncStyles =
      (session.presentation === 'reparent-element' && settings.copyPageStylesOnPick) ||
      Boolean(session.preservePageStyles) ||
      Boolean(session.sidePanel);

    if (shouldSyncStyles) {
      syncDocumentStyles(this.hostDoc, pipDoc);
    }

    // Inject FloatPane's own scoped shell styles last so chrome controls always stay crisp
    const baseStyle = pipDoc.createElement('style');
    baseStyle.dataset.floatpaneBase = 'true';
    baseStyle.textContent = getDocumentPiPBaseStyles(settings.captionFontSize);
    pipDoc.head.appendChild(baseStyle);

    if (session.presentation === 'mini-player') {
      this.renderMiniPlayer(pipDoc, pipWin, session);
    } else {
      this.renderShell(pipDoc, pipWin, session, settings, onSwitchToVideoPiP);
    }

    // Persist window size on user resize
    if (settings.rememberWindowSize) {
      let resizeTimer: number | null = null;
      const handleResize = () => {
        if (resizeTimer !== null) {
          this.hostWin.clearTimeout(resizeTimer);
        }
        resizeTimer = this.hostWin.setTimeout(() => {
          resizeTimer = null;
          if (!pipWin.closed && pipWin.innerWidth >= 200 && pipWin.innerHeight >= 120) {
            void saveWindowSize(sizeKey, {
              width: pipWin.innerWidth,
              height: pipWin.innerHeight,
            });
          }
        }, 300);
      };
      pipWin.addEventListener('resize', handleResize);
      this.cleanupFns.push(() => {
        pipWin.removeEventListener('resize', handleResize);
        if (resizeTimer !== null) this.hostWin.clearTimeout(resizeTimer);
      });
    }

    const handleTeardown = () => {
      this.teardown(onClose);
    };

    pipWin.addEventListener('pagehide', handleTeardown, { once: true });
    this.hostWin.addEventListener('beforeunload', handleTeardown, { once: true });
    this.cleanupFns.push(() => {
      pipWin.removeEventListener('pagehide', handleTeardown);
      this.hostWin.removeEventListener('beforeunload', handleTeardown);
    });

    return true;
  }

  close(): void {
    const win = this.pipWindow;
    this.teardown();
    try {
      if (win && !win.closed) {
        win.close();
      }
    } catch {
      // Ignore already-closed window
    }
  }

  private teardown(onClose?: () => void): void {
    if (this.closing) return;
    this.closing = true;

    const cleanups = [...this.cleanupFns].reverse();
    this.cleanupFns = [];
    for (const fn of cleanups) {
      try {
        fn();
      } catch {
        // Ensure every remaining cleanup runs even if one throws
      }
    }

    try {
      this.activeSession?.onCleanup?.();
    } catch {
      // Ignore adapter cleanup error
    }

    this.pipWindow = null;
    this.activeSession = null;
    this.closing = false;
    onClose?.();
  }

  private reparentNode(
    node: HTMLElement,
    destination: HTMLElement,
    placeholderText: string,
  ): ReparentHandle {
    const originalParent = node.parentNode;
    const originalNextSibling = node.nextSibling;
    const rect = node.getBoundingClientRect();

    const placeholder = this.hostDoc.createElement('div');
    placeholder.dataset.floatpanePlaceholder = 'true';
    placeholder.setAttribute('style', HOST_PLACEHOLDER_STYLES);
    if (rect.width > 40) {
      placeholder.style.width = `${Math.round(rect.width)}px`;
    }
    if (rect.height > 40) {
      placeholder.style.minHeight = `${Math.round(rect.height)}px`;
    }

    const labelEl = this.hostDoc.createElement('strong');
    labelEl.textContent = placeholderText;
    const subEl = this.hostDoc.createElement('span');
    subEl.style.fontSize = '11.5px';
    subEl.style.opacity = '0.72';
    subEl.textContent = 'Click here to return it to this tab';
    placeholder.append(labelEl, subEl);
    placeholder.addEventListener('click', () => this.close());

    if (originalParent) {
      originalParent.insertBefore(placeholder, node);
    }

    destination.appendChild(node);

    let restored = false;
    return {
      restore: () => {
        if (restored) return;
        restored = true;
        try {
          if (placeholder.parentNode) {
            placeholder.parentNode.insertBefore(node, placeholder);
            placeholder.remove();
          } else if (originalParent && originalParent.isConnected) {
            if (originalNextSibling && originalNextSibling.parentNode === originalParent) {
              originalParent.insertBefore(node, originalNextSibling);
            } else {
              originalParent.appendChild(node);
            }
          }
        } catch {
          // Host DOM mutated away; safe no-op
        }
      },
    };
  }

  private renderShell(
    pipDoc: Document,
    pipWin: Window,
    session: AdapterSession,
    settings: FloatPaneSettings,
    onSwitchToVideoPiP?: () => void,
  ): void {
    const shell = pipDoc.createElement('div');
    shell.className = 'fp-shell';
    shell.dataset.presentation = session.presentation;
    shell.dataset.adapter = session.adapterId;
    shell.dataset.controlsVisible = 'false';
    shell.dataset.idle = 'false';
    const isShorts = session.adapterId === 'shorts';

    const main = pipDoc.createElement('div');
    main.className = 'fp-main';

    let sidePanelEl: HTMLElement | null = null;
    let sidePanelHandle: ReparentHandle | null = null;
    const sidePanelToggleBtns: HTMLButtonElement[] = [];

    const syncSidePanelToggleState = (open: boolean) => {
      for (const btn of sidePanelToggleBtns) {
        btn.dataset.active = String(open);
        btn.setAttribute('aria-pressed', String(open));
      }
    };

    const toggleSidePanel = () => {
      if (!session.sidePanel || !sidePanelEl) return;
      if (sidePanelEl.hidden) {
        if (!sidePanelHandle) {
          const panelBody = sidePanelEl.querySelector<HTMLElement>('.fp-side-panel-body');
          if (panelBody) {
            sidePanelHandle = this.reparentNode(
              session.sidePanel.element,
              panelBody,
              `${session.sidePanel.label} floating in FloatPane`,
            );
            this.cleanupFns.push(() => {
              sidePanelHandle?.restore();
              sidePanelHandle = null;
            });
          }
        }
        sidePanelEl.hidden = false;
        syncSidePanelToggleState(true);
      } else {
        sidePanelHandle?.restore();
        sidePanelHandle = null;
        sidePanelEl.hidden = true;
        syncSidePanelToggleState(false);
      }
    };

    // Slim topbar ONLY for reparent-element (picked DOM widgets) — ZERO topbar on video sessions!
    if (session.presentation === 'reparent-element') {
      const topbar = pipDoc.createElement('header');
      topbar.className = 'fp-topbar';

      const titleWrap = pipDoc.createElement('div');
      titleWrap.className = 'fp-title-wrap';
      const titleEl = pipDoc.createElement('span');
      titleEl.className = 'fp-title';
      titleEl.textContent = session.title;
      titleWrap.appendChild(titleEl);

      const topActions = pipDoc.createElement('div');
      topActions.className = 'fp-top-actions';

      if (session.sidePanel) {
        const chatTopBtn = pipDoc.createElement('button');
        chatTopBtn.type = 'button';
        chatTopBtn.className = 'fp-btn';
        chatTopBtn.title = session.sidePanel.label;
        setButtonIcon(pipDoc, chatTopBtn, 'chat');
        chatTopBtn.addEventListener('click', toggleSidePanel);
        sidePanelToggleBtns.push(chatTopBtn);
        topActions.appendChild(chatTopBtn);
      }

      const returnBtn = pipDoc.createElement('button');
      returnBtn.type = 'button';
      returnBtn.className = 'fp-btn';
      returnBtn.title = 'Return to tab (Esc)';
      setButtonIcon(pipDoc, returnBtn, 'return');
      returnBtn.addEventListener('click', () => this.close());
      topActions.appendChild(returnBtn);

      topbar.append(titleWrap, topActions);
      main.appendChild(topbar);
    }

    // Edge-to-edge stage for target element / video
    const stage = pipDoc.createElement('div');
    stage.className = 'fp-stage';

    const stageTrack =
      session.presentation === 'reparent-video' ? pipDoc.createElement('div') : null;
    if (stageTrack) {
      stageTrack.className = 'fp-stage-track';
      stage.appendChild(stageTrack);
    }
    const mountContainer = stageTrack ?? stage;

    const reparentTarget = session.targetElement ?? session.video ?? null;
    let currentHandle: ReparentHandle | null = null;
    if (reparentTarget) {
      currentHandle = this.reparentNode(
        reparentTarget,
        mountContainer,
        `Floating in FloatPane (${session.title})`,
      );
      this.cleanupFns.push(() => {
        currentHandle?.restore();
        currentHandle = null;
      });
    }

    // Dual-layer ghost-frame carousel push for Shorts & Reels (zero black flash, single 60fps pass)
    let swipeToken = 0;
    let activeSwipeDir: 'next' | 'prev' | null = null;
    let swipeGhost: HTMLCanvasElement | null = null;
    let swipeCleanupFns: Array<() => void> = [];

    const clearActiveSwipe = (keepTrackClean = true) => {
      swipeToken += 1;
      activeSwipeDir = null;
      for (const fn of swipeCleanupFns) {
        try {
          fn();
        } catch {
          // Ignore cleanup errors
        }
      }
      swipeCleanupFns = [];
      if (swipeGhost) {
        swipeGhost.remove();
        swipeGhost = null;
      }
      if (keepTrackClean && stageTrack) {
        delete stageTrack.dataset.swipe;
      }
    };

    const scheduleFrame = (fn: () => void) => {
      if (typeof pipWin.requestAnimationFrame === 'function') {
        const id = pipWin.requestAnimationFrame(() => fn());
        swipeCleanupFns.push(() => pipWin.cancelAnimationFrame?.(id));
      } else {
        const id = this.hostWin.setTimeout(fn, 16);
        swipeCleanupFns.push(() => this.hostWin.clearTimeout(id));
      }
    };

    const captureOutgoingGhost = (vid: HTMLVideoElement | null): HTMLCanvasElement | null => {
      if (!vid || vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) return null;
      const maxDim = 720;
      const scale = Math.min(1, maxDim / Math.max(vid.videoWidth, vid.videoHeight));
      const w = Math.max(1, Math.round(vid.videoWidth * scale));
      const h = Math.max(1, Math.round(vid.videoHeight * scale));
      const canvas = pipDoc.createElement('canvas');
      canvas.className = 'fp-swipe-ghost';
      canvas.width = w;
      canvas.height = h;
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(vid, 0, 0, w, h);
        return canvas;
      } catch {
        return null;
      }
    };

    const runCarouselPush = (dir: 'next' | 'prev', token: number) => {
      if (!stageTrack || this.closing || token !== swipeToken) return;
      activeSwipeDir = null;

      // Detach pre-push readiness listeners while preserving the ghost element for the exit slide
      const pendingCleanups = swipeCleanupFns;
      swipeCleanupFns = [];
      for (const fn of pendingCleanups) {
        try {
          fn();
        } catch {
          // Ignore
        }
      }

      const ghost = swipeGhost;
      stageTrack.dataset.swipe = dir === 'next' ? 'prep-next' : 'prep-prev';
      // Force layout reflow so the incoming video snaps to ±100% before animating synchronously with the ghost
      void stageTrack.offsetHeight;

      scheduleFrame(() => {
        if (!stageTrack || this.closing || token !== swipeToken) return;
        stageTrack.dataset.swipe = 'in';
        if (ghost) {
          ghost.dataset.state = dir === 'next' ? 'exit-next' : 'exit-prev';
        }
        const doneTimer = this.hostWin.setTimeout(() => {
          if (token !== swipeToken) return;
          if (swipeGhost === ghost && ghost) {
            ghost.remove();
            swipeGhost = null;
          }
          if (stageTrack.dataset.swipe === 'in') {
            delete stageTrack.dataset.swipe;
          }
        }, 350);
        swipeCleanupFns.push(() => this.hostWin.clearTimeout(doneTimer));
      });
    };

    const waitForDecodedFrameAndPush = (
      vid: HTMLVideoElement | null,
      dir: 'next' | 'prev',
      token: number,
    ) => {
      if (token !== swipeToken || this.closing) return;
      if (vid && typeof vid.requestVideoFrameCallback === 'function' && !vid.paused) {
        let pushed = false;
        const finish = () => {
          if (pushed || token !== swipeToken) return;
          pushed = true;
          runCarouselPush(dir, token);
        };
        const cbId = vid.requestVideoFrameCallback(finish);
        const capTimer = this.hostWin.setTimeout(finish, 90);
        swipeCleanupFns.push(() => {
          vid.cancelVideoFrameCallback?.(cbId);
          this.hostWin.clearTimeout(capTimer);
        });
      } else {
        runCarouselPush(dir, token);
      }
    };

    const bounceGhostBack = (token: number) => {
      if (token !== swipeToken || this.closing) return;
      activeSwipeDir = null;
      const ghost = swipeGhost;
      if (!ghost) {
        clearActiveSwipe();
        return;
      }
      ghost.dataset.state = 'bounce';
      const doneTimer = this.hostWin.setTimeout(() => {
        if (token !== swipeToken) return;
        clearActiveSwipe();
      }, 240);
      swipeCleanupFns.push(() => this.hostWin.clearTimeout(doneTimer));
    };

    const beginShortSwipe = (dir: 'next' | 'prev') => {
      if (!isShorts || !stageTrack) return;
      clearActiveSwipe();

      const token = swipeToken;
      activeSwipeDir = dir;
      const startPath = this.hostWin.location?.pathname ?? '';
      const startVideo = session.video ?? null;
      const startSrc = startVideo ? startVideo.currentSrc || startVideo.src || '' : '';
      let sawMediaReset = false;
      let triggered = false;

      // Capture outgoing frame immediately at t=0ms so YouTube's emptied/loadstart never flashes black
      const ghost = captureOutgoingGhost(startVideo);
      if (ghost) {
        swipeGhost = ghost;
        stage.appendChild(ghost);
        void ghost.offsetHeight;
        scheduleFrame(() => {
          if (token === swipeToken && swipeGhost === ghost && activeSwipeDir === dir) {
            ghost.dataset.state = dir === 'next' ? 'anticipate-next' : 'anticipate-prev';
          }
        });
      }

      const tryCommit = (targetVideo: HTMLVideoElement | null, allowWhenUnchanged = false) => {
        if (triggered || token !== swipeToken) return;
        const curPath = this.hostWin.location?.pathname ?? '';
        const curSrc = targetVideo ? targetVideo.currentSrc || targetVideo.src || '' : '';
        const changed =
          allowWhenUnchanged ||
          sawMediaReset ||
          (Boolean(curPath) && curPath !== startPath) ||
          (Boolean(curSrc) && curSrc !== startSrc);
        if (!changed) return;
        if (targetVideo && targetVideo.readyState < 2) return;
        triggered = true;
        waitForDecodedFrameAndPush(targetVideo, dir, token);
      };

      const onMediaReset = () => {
        sawMediaReset = true;
      };
      const onFrameReady = () => {
        tryCommit(session.video ?? startVideo);
      };

      if (startVideo) {
        startVideo.addEventListener('emptied', onMediaReset);
        startVideo.addEventListener('loadstart', onMediaReset);
        startVideo.addEventListener('loadeddata', onFrameReady);
        startVideo.addEventListener('canplay', onFrameReady);
        swipeCleanupFns.push(() => {
          startVideo.removeEventListener('emptied', onMediaReset);
          startVideo.removeEventListener('loadstart', onMediaReset);
          startVideo.removeEventListener('loadeddata', onFrameReady);
          startVideo.removeEventListener('canplay', onFrameReady);
        });
      }

      const onNavFinish = () => {
        if (triggered || token !== swipeToken) return;
        const checkTimer = this.hostWin.setTimeout(() => {
          tryCommit(session.video ?? startVideo);
        }, 80);
        swipeCleanupFns.push(() => this.hostWin.clearTimeout(checkTimer));
      };
      this.hostWin.addEventListener('yt-navigate-finish', onNavFinish);
      swipeCleanupFns.push(() => this.hostWin.removeEventListener('yt-navigate-finish', onNavFinish));

      // Generous fallback: YouTube's scroll takes ~550ms + ~200ms load; bounce cleanly if no next/prev exists
      const fallbackTimer = this.hostWin.setTimeout(() => {
        if (triggered || token !== swipeToken) return;
        const curVideo = session.video ?? startVideo;
        const curPath = this.hostWin.location?.pathname ?? '';
        const curSrc = curVideo ? curVideo.currentSrc || curVideo.src || '' : '';
        const changed =
          sawMediaReset ||
          (Boolean(curPath) && curPath !== startPath) ||
          (Boolean(curSrc) && curSrc !== startSrc);
        if (changed) {
          triggered = true;
          runCarouselPush(dir, token);
        } else {
          bounceGhostBack(token);
        }
      }, 1500);
      swipeCleanupFns.push(() => this.hostWin.clearTimeout(fallbackTimer));
    };

    if (isShorts && stageTrack) {
      const onAutoShortNav = (ev: Event) => {
        const detail = (ev as CustomEvent<{ direction?: 'next' | 'prev' }>).detail;
        beginShortSwipe(detail?.direction === 'prev' ? 'prev' : 'next');
      };
      this.hostDoc.addEventListener('floatpane:short-nav', onAutoShortNav);
      this.cleanupFns.push(() => {
        clearActiveSwipe();
        this.hostDoc.removeEventListener('floatpane:short-nav', onAutoShortNav);
      });
    }

    let onVideoSwapped: ((nextVideo: HTMLVideoElement) => void) | null = null;
    if (session.observeActiveVideo) {
      const stopObserving = session.observeActiveVideo((nextVideo) => {
        if (this.closing || !this.pipWindow || this.pipWindow.closed) return;
        if (nextVideo === session.video) return;
        const prevVideo = session.video;
        if (prevVideo && !prevVideo.paused) {
          prevVideo.pause();
        }
        currentHandle?.restore();
        session.video = nextVideo;
        session.targetElement = nextVideo;
        currentHandle = this.reparentNode(
          nextVideo,
          mountContainer,
          `Floating in FloatPane (${session.title})`,
        );
        onVideoSwapped?.(nextVideo);

        // Instagram Reels swaps to a brand-new <video> node: trigger the carousel push once its frame is ready
        if (isShorts && stageTrack && activeSwipeDir) {
          const dir = activeSwipeDir;
          const token = swipeToken;
          if (nextVideo.readyState >= 2) {
            waitForDecodedFrameAndPush(nextVideo, dir, token);
          } else {
            const onReady = () => {
              if (token !== swipeToken) return;
              waitForDecodedFrameAndPush(nextVideo, dir, token);
            };
            nextVideo.addEventListener('loadeddata', onReady, { once: true });
            nextVideo.addEventListener('canplay', onReady, { once: true });
            swipeCleanupFns.push(() => {
              nextVideo.removeEventListener('loadeddata', onReady);
              nextVideo.removeEventListener('canplay', onReady);
            });
          }
        }
      });
      this.cleanupFns.push(stopObserving);
    }

    // Single-click video stage to play/pause; mouse wheel navigates Shorts/Reels
    if (session.presentation === 'reparent-video' && (session.video || session.togglePlay)) {
      stage.addEventListener('click', () => {
        this.performTogglePlay(session);
      });
    }

    if (isShorts) {
      let lastWheelAt = 0;
      const onWheel = (ev: WheelEvent) => {
        if (Math.abs(ev.deltaY) < 14) return;
        const now = Date.now();
        if (now - lastWheelAt < 450) return;
        lastWheelAt = now;
        ev.preventDefault();
        const dir: 'next' | 'prev' = ev.deltaY > 0 ? 'next' : 'prev';
        const targetId = dir === 'next' ? 'next-short' : 'prev-short';
        const act = session.actions?.().find((a) => a.id === targetId);
        if (act) {
          beginShortSwipe(dir);
          void act.run();
        }
      };
      stage.addEventListener('wheel', onWheel, { passive: false });
      this.cleanupFns.push(() => stage.removeEventListener('wheel', onWheel));
    }

    main.appendChild(stage);

    // Live Caption Overlay (glides above hover controls smoothly)
    if (session.captionObserver) {
      const captionWrap = pipDoc.createElement('div');
      captionWrap.className = 'fp-captions';
      captionWrap.setAttribute('aria-live', 'polite');

      const captionText = pipDoc.createElement('span');
      captionText.className = 'fp-captions-text';

      const unsubscribe = session.captionObserver((text) => {
        const clean = text.trim();
        if (!clean) {
          captionWrap.textContent = '';
          return;
        }
        captionText.textContent = clean;
        if (!captionText.parentNode) {
          captionWrap.appendChild(captionText);
        }
      });

      this.cleanupFns.push(unsubscribe);
      main.appendChild(captionWrap);
    }

    // D · Pure Edge + Chapter Scrubber hover dock
    const hasCustomActions = Boolean(session.actions && session.actions().length > 0);
    const showDock =
      session.presentation === 'reparent-video' || Boolean(session.video) || hasCustomActions;

    let dockEl: HTMLElement | null = null;
    let refreshDockActions: (() => void) | null = null;
    if (showDock) {
      const builtDock = this.buildControlDock(
        pipDoc,
        pipWin,
        session,
        settings,
        onSwitchToVideoPiP,
        session.sidePanel ? toggleSidePanel : undefined,
        sidePanelToggleBtns,
        isShorts
          ? (action) => {
              if (action.id === 'prev-short') beginShortSwipe('prev');
              else if (action.id === 'next-short') beginShortSwipe('next');
            }
          : undefined,
      );
      dockEl = builtDock.dock;
      onVideoSwapped = builtDock.onVideoSwapped;
      refreshDockActions = builtDock.refreshActions;
      main.appendChild(dockEl);
    }

    // Pure idle + hover reveal with 2.2s inactivity auto-hide (never hides while pointer rests on dock)
    if (showDock && session.presentation === 'reparent-video') {
      let idleTimer: number | null = null;
      let overDock = false;

      const clearIdleTimer = () => {
        if (idleTimer !== null) {
          this.hostWin.clearTimeout(idleTimer);
          idleTimer = null;
        }
      };

      const scheduleAutoHide = () => {
        clearIdleTimer();
        if (overDock) return;
        idleTimer = this.hostWin.setTimeout(() => {
          idleTimer = null;
          shell.dataset.controlsVisible = 'false';
          shell.dataset.idle = 'true';
        }, 2200);
      };

      const showControls = () => {
        shell.dataset.controlsVisible = 'true';
        shell.dataset.idle = 'false';
        scheduleAutoHide();
      };

      const hideControls = () => {
        clearIdleTimer();
        overDock = false;
        shell.dataset.controlsVisible = 'false';
        shell.dataset.idle = 'false';
      };

      main.addEventListener('pointerenter', showControls);
      main.addEventListener('pointermove', showControls);
      main.addEventListener('pointerleave', hideControls);

      if (dockEl) {
        dockEl.addEventListener('pointerenter', () => {
          overDock = true;
          clearIdleTimer();
          shell.dataset.controlsVisible = 'true';
          shell.dataset.idle = 'false';
        });
        dockEl.addEventListener('pointerleave', () => {
          overDock = false;
          scheduleAutoHide();
        });
      }

      this.cleanupFns.push(() => {
        clearIdleTimer();
        main.removeEventListener('pointerenter', showControls);
        main.removeEventListener('pointermove', showControls);
        main.removeEventListener('pointerleave', hideControls);
      });
    }

    shell.appendChild(main);

    // Optional collapsible Side Panel (Twitch / YouTube Live Chat)
    if (session.sidePanel) {
      const spec = session.sidePanel;
      sidePanelEl = pipDoc.createElement('aside');
      sidePanelEl.className = 'fp-side-panel';
      if (spec.width) {
        sidePanelEl.style.width = `${spec.width}px`;
      }

      const panelHeader = pipDoc.createElement('div');
      panelHeader.className = 'fp-side-panel-header';
      const panelTitle = pipDoc.createElement('span');
      panelTitle.textContent = spec.label;
      panelHeader.appendChild(panelTitle);

      const panelBody = pipDoc.createElement('div');
      panelBody.className = 'fp-side-panel-body';
      sidePanelEl.append(panelHeader, panelBody);
      sidePanelEl.hidden = true;

      if (spec.defaultOpen) {
        toggleSidePanel();
      } else {
        syncSidePanelToggleState(false);
      }

      shell.appendChild(sidePanelEl);
    }

    // Keyboard shortcuts inside Document PiP
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        this.close();
        return;
      }

      if (session.presentation === 'reparent-element') return;

      if (event.key === ' ' || event.key.toLowerCase() === 'k') {
        event.preventDefault();
        this.performTogglePlay(session);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        this.performSeek(session, isShorts ? -5 : -settings.seekSeconds);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        this.performSeek(session, isShorts ? 5 : settings.seekSeconds);
      } else if (event.key.toLowerCase() === 'm') {
        event.preventDefault();
        this.performToggleMute(session);
      } else if (isShorts && event.shiftKey && event.key === 'ArrowUp') {
        event.preventDefault();
        this.performVolumeDelta(session, 0.05);
      } else if (isShorts && event.shiftKey && event.key === 'ArrowDown') {
        event.preventDefault();
        this.performVolumeDelta(session, -0.05);
      } else if (isShorts && event.key === 'ArrowUp') {
        event.preventDefault();
        const prevAct = session.actions?.().find((a) => a.id === 'prev-short');
        if (prevAct) {
          beginShortSwipe('prev');
          void prevAct.run();
        }
      } else if (isShorts && event.key === 'ArrowDown') {
        event.preventDefault();
        const nextAct = session.actions?.().find((a) => a.id === 'next-short');
        if (nextAct) {
          beginShortSwipe('next');
          void nextAct.run();
        }
      } else if (isShorts && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        const autoAct = session.actions?.().find((a) => a.id === 'auto-scroll');
        if (autoAct) {
          void Promise.resolve(autoAct.run()).then(() => refreshDockActions?.());
        }
      } else if (event.key.toLowerCase() === 'c') {
        const ccAct = session.actions?.().find((a) => a.id === 'captions');
        if (ccAct && !ccAct.disabled) {
          event.preventDefault();
          void Promise.resolve(ccAct.run()).then(() => refreshDockActions?.());
        }
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.performVolumeDelta(session, 0.05);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        this.performVolumeDelta(session, -0.05);
      }
    };

    pipWin.addEventListener('keydown', onKeyDown);
    this.cleanupFns.push(() => pipWin.removeEventListener('keydown', onKeyDown));

    pipDoc.body.appendChild(shell);
  }

  private buildControlDock(
    pipDoc: Document,
    pipWin: Window,
    session: AdapterSession,
    settings: FloatPaneSettings,
    onSwitchToVideoPiP?: () => void,
    onToggleSidePanel?: () => void,
    sidePanelToggleBtns?: HTMLButtonElement[],
    onBeforeAction?: (action: PiPAction) => void,
  ): {
    dock: HTMLElement;
    onVideoSwapped: (nextVideo: HTMLVideoElement) => void;
    refreshActions: () => void;
  } {
    const dock = pipDoc.createElement('div');
    const isShorts = session.adapterId === 'shorts';
    dock.className = isShorts ? 'fp-dock fp-dock-shorts' : 'fp-dock';
    dock.addEventListener('click', (e) => e.stopPropagation());

    const getVideo = (): HTMLVideoElement | null => session.video ?? null;
    const video = getVideo();

    // 1. Subtle chapter title + monospace timecode row + segmented chapter scrubber
    let chapterLabelEl: HTMLSpanElement | null = null;
    let timeEl: HTMLSpanElement | null = null;
    let scrubberEl: HTMLDivElement | null = null;
    let segments: ChapterSegment[] = [];
    let lastSegmentSignature = '';
    let hoveredChapterText: string | null = null;

    const seekToSeconds = (sec: number) => {
      if (!Number.isFinite(sec)) return;
      const curVideo = getVideo();
      const clamped = Math.max(
        0,
        curVideo && Number.isFinite(curVideo.duration) && curVideo.duration > 0
          ? Math.min(sec, curVideo.duration)
          : sec,
      );
      if (session.seekTo) {
        session.seekTo(clamped);
      } else if (curVideo) {
        curVideo.currentTime = clamped;
      }
    };

    const rebuildSegments = (chapters: ChapterItem[], duration: number) => {
      if (!scrubberEl) return;
      const finiteDur = Number.isFinite(duration) && duration > 0 ? duration : 0;
      const sig = `${Math.round(finiteDur)}|${chapters.map((c) => `${c.startSeconds}:${c.title}`).join(';')}`;
      if (sig === lastSegmentSignature && segments.length > 0) return;
      lastSegmentSignature = sig;

      scrubberEl.textContent = '';
      segments = [];

      if (chapters.length > 0) {
        const sorted = [...chapters].sort((a, b) => a.startSeconds - b.startSeconds);
        const normalized: ChapterItem[] =
          sorted[0] && sorted[0].startSeconds > 2
            ? [{ title: session.title, startSeconds: 0 }, ...sorted]
            : sorted;

        const maxEnd = finiteDur > 0 ? finiteDur : (normalized[normalized.length - 1]?.startSeconds ?? 0) + 60;

        for (let i = 0; i < normalized.length; i += 1) {
          const ch = normalized[i]!;
          const next = normalized[i + 1];
          const start = ch.startSeconds;
          const end = next ? Math.max(start + 1, next.startSeconds) : Math.max(start + 1, maxEnd);
          const span = Math.max(1, end - start);

          const segEl = pipDoc.createElement('div');
          segEl.className = 'fp-chapter-seg';
          segEl.style.flexGrow = String(span);
          segEl.style.flexBasis = '0';
          segEl.dataset.chapterStart = String(start);
          segEl.dataset.chapterTitle = ch.title;
          segEl.title = `${formatTime(start)} · ${ch.title}`;

          const fillEl = pipDoc.createElement('div');
          fillEl.className = 'fp-chapter-fill';
          segEl.appendChild(fillEl);

          segEl.addEventListener('pointerenter', () => {
            hoveredChapterText = `${formatTime(start)} · ${ch.title}`;
            if (chapterLabelEl) chapterLabelEl.textContent = hoveredChapterText;
          });
          segEl.addEventListener('pointerleave', () => {
            hoveredChapterText = null;
          });
          segEl.addEventListener('click', (ev) => {
            const rect = scrubberEl?.getBoundingClientRect();
            if (!rect || rect.width <= 0 || finiteDur <= 0) {
              ev.stopPropagation();
              seekToSeconds(start);
            }
          });

          scrubberEl.appendChild(segEl);
          segments.push({ title: ch.title, start, end, el: segEl, fillEl });
        }
      } else {
        const segEl = pipDoc.createElement('div');
        segEl.className = 'fp-chapter-seg';
        segEl.style.flex = '1 1 auto';
        const fillEl = pipDoc.createElement('div');
        fillEl.className = 'fp-chapter-fill';
        segEl.appendChild(fillEl);
        scrubberEl.appendChild(segEl);
        segments.push({
          title: '',
          start: 0,
          end: finiteDur > 0 ? finiteDur : 100,
          el: segEl,
          fillEl,
        });
      }
    };

    if (video) {
      const metaRow = pipDoc.createElement('div');
      metaRow.className = 'fp-meta-row';

      chapterLabelEl = pipDoc.createElement('span');
      chapterLabelEl.className = 'fp-chapter-label';
      chapterLabelEl.textContent = '';

      timeEl = pipDoc.createElement('span');
      timeEl.className = 'fp-time';
      timeEl.textContent = '0:00 / 0:00';

      metaRow.append(chapterLabelEl, timeEl);
      dock.appendChild(metaRow);

      scrubberEl = pipDoc.createElement('div');
      scrubberEl.className = 'fp-scrubber';
      scrubberEl.setAttribute('role', 'slider');
      scrubberEl.setAttribute('aria-label', 'Seek timeline');
      scrubberEl.setAttribute('aria-valuemin', '0');

      let dragging = false;
      const seekFromClientX = (clientX: number) => {
        const curVid = getVideo();
        if (!scrubberEl || !curVid || !Number.isFinite(curVid.duration) || curVid.duration <= 0) return;
        const rect = scrubberEl.getBoundingClientRect();
        if (rect.width <= 0) return;
        const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        seekToSeconds(pct * curVid.duration);
      };

      scrubberEl.addEventListener('pointerdown', (ev) => {
        const curVid = getVideo();
        if (!curVid || !Number.isFinite(curVid.duration) || curVid.duration <= 0) return;
        const rect = scrubberEl?.getBoundingClientRect();
        if (!rect || rect.width <= 0) return;
        dragging = true;
        try {
          scrubberEl?.setPointerCapture(ev.pointerId);
        } catch {
          // Ignore pointer capture error in synthetic environments
        }
        seekFromClientX(ev.clientX);
      });

      scrubberEl.addEventListener('pointermove', (ev) => {
        if (dragging) {
          seekFromClientX(ev.clientX);
        }
      });

      const endDrag = (ev: PointerEvent) => {
        if (!dragging) return;
        dragging = false;
        try {
          scrubberEl?.releasePointerCapture(ev.pointerId);
        } catch {
          // Ignore
        }
      };
      scrubberEl.addEventListener('pointerup', endDrag);
      scrubberEl.addEventListener('pointercancel', endDrag);

      dock.appendChild(scrubberEl);
    }

    // 2. Bottom Controls Row (Crisp 1.5px SVG icons)
    const controlsRow = pipDoc.createElement('div');
    controlsRow.className = 'fp-controls-row';

    const leftGroup = pipDoc.createElement('div');
    leftGroup.className = 'fp-controls-group';

    const rightGroup = pipDoc.createElement('div');
    rightGroup.className = 'fp-controls-group';

    let playBtn: HTMLButtonElement | null = null;
    let speedBtn: HTMLButtonElement | null = null;
    let muteBtn: HTMLButtonElement | null = null;
    let volSlider: HTMLInputElement | null = null;
    let volPctEl: HTMLSpanElement | null = null;
    let ccWrap: HTMLDivElement | null = null;
    let ccBtn: HTMLButtonElement | null = null;
    let ccMenu: HTMLDivElement | null = null;
    let audioWrap: HTMLDivElement | null = null;
    let audioBtn: HTMLButtonElement | null = null;
    let audioMenu: HTMLDivElement | null = null;

    const getEffectiveVolume = (): number => {
      if (session.getVolume) return session.getVolume();
      const curVid = getVideo();
      if (!curVid) return 1;
      return curVid.muted ? 0 : curVid.volume;
    };

    const maxVol = session.maxVolume ?? 1;

    if (video || session.togglePlay) {
      playBtn = pipDoc.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'fp-btn';
      playBtn.setAttribute('aria-label', video && !video.paused ? 'Pause' : 'Play');
      playBtn.title = 'Play / Pause (Space)';
      setButtonIcon(pipDoc, playBtn, video && !video.paused ? 'pause' : 'play');
      playBtn.addEventListener('click', () => this.performTogglePlay(session));

      if (isShorts) {
        leftGroup.appendChild(playBtn);
      } else {
        const backBtn = pipDoc.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'fp-btn fp-btn-seek';
        backBtn.setAttribute('aria-label', `Back ${settings.seekSeconds}s`);
        backBtn.title = `Back ${settings.seekSeconds}s (←)`;
        setButtonIcon(pipDoc, backBtn, 'back10');
        backBtn.addEventListener('click', () => this.performSeek(session, -settings.seekSeconds));

        const fwdBtn = pipDoc.createElement('button');
        fwdBtn.type = 'button';
        fwdBtn.className = 'fp-btn fp-btn-seek';
        fwdBtn.setAttribute('aria-label', `Forward ${settings.seekSeconds}s`);
        fwdBtn.title = `Forward ${settings.seekSeconds}s (→)`;
        setButtonIcon(pipDoc, fwdBtn, 'fwd10');
        fwdBtn.addEventListener('click', () => this.performSeek(session, settings.seekSeconds));

        leftGroup.append(playBtn, backBtn, fwdBtn);
      }
    }

    if (video) {
      const syncVolumeUI = () => {
        const curVid = getVideo();
        const level = Math.max(0, Math.min(maxVol, getEffectiveVolume()));
        const muted = session.getVolume
          ? level <= 0.001
          : Boolean(curVid?.muted) || level <= 0.001;
        if (muteBtn) {
          setButtonIcon(pipDoc, muteBtn, muted ? 'muted' : 'volume');
          muteBtn.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
        }
        if (volSlider) {
          volSlider.value = String(muted ? 0 : level);
          volSlider.dataset.boost = level > 1.001 ? 'true' : 'false';
          volSlider.title = `Volume ${Math.round((muted ? 0 : level) * 100)}%`;
        }
        if (volPctEl) {
          volPctEl.textContent = `${Math.round((muted ? 0 : level) * 100)}%`;
          volPctEl.dataset.boost = level > 1.001 ? 'true' : 'false';
        }
      };

      muteBtn = pipDoc.createElement('button');
      muteBtn.type = 'button';
      muteBtn.className = 'fp-btn';
      muteBtn.setAttribute('aria-label', video.muted ? 'Unmute' : 'Mute');
      muteBtn.title = isShorts
        ? 'Mute / Unmute (M) · Drag slider or scroll here for volume'
        : 'Mute / Unmute (M) · Drag slider or ↑/↓ for volume';
      setButtonIcon(pipDoc, muteBtn, video.muted ? 'muted' : 'volume');
      muteBtn.addEventListener('click', () => {
        this.performToggleMute(session);
        syncVolumeUI();
      });

      const volWrap = pipDoc.createElement('div');
      volWrap.className = 'fp-vol-wrap';

      volSlider = pipDoc.createElement('input');
      volSlider.type = 'range';
      volSlider.className = 'fp-vol-slider';
      volSlider.min = '0';
      volSlider.max = String(maxVol);
      volSlider.step = '0.05';
      volSlider.value = String(getEffectiveVolume());
      volSlider.setAttribute('aria-label', 'Volume');

      volPctEl = pipDoc.createElement('span');
      volPctEl.className = 'fp-vol-pct';

      const onSliderChange = () => {
        const next = Number(volSlider?.value ?? 1);
        this.performSetVolume(session, next);
        syncVolumeUI();
      };
      volSlider.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      volSlider.addEventListener('input', onSliderChange);
      volSlider.addEventListener('change', onSliderChange);

      volWrap.addEventListener(
        'wheel',
        (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const delta = ev.deltaY < 0 ? 0.05 : -0.05;
          this.performVolumeDelta(session, delta);
          syncVolumeUI();
        },
        { passive: false },
      );

      syncVolumeUI();
      volWrap.append(muteBtn, volSlider, volPctEl);
      leftGroup.appendChild(volWrap);
    }

    // Adapter-specific action buttons (diffed so hover/focus never flickers)
    const actionsHost = pipDoc.createElement('div');
    actionsHost.className = 'fp-controls-group';
    rightGroup.appendChild(actionsHost);

    // Built-in Subtitle Track Switcher (hidden on Shorts & Reels — zero caption clutter)
    const resolveTrackOptions = () => {
      if (isShorts) return [];
      if (session.subtitleTracks) return session.subtitleTracks();
      if (!video?.textTracks || video.textTracks.length === 0) return [];
      const hasAdapterCc = (session.actions?.() ?? []).some((a) => a.id === 'captions');
      if (hasAdapterCc) return [];
      const tracks: Array<{ id: string; label: string; lang?: string; active: boolean }> = [];
      for (let i = 0; i < video.textTracks.length; i += 1) {
        const t = video.textTracks[i];
        if (!t || (t.kind !== 'subtitles' && t.kind !== 'captions')) continue;
        tracks.push({
          id: `native-${i}`,
          label: t.label || t.language || `Track ${i + 1}`,
          lang: t.language || undefined,
          active: t.mode === 'showing',
        });
      }
      return tracks;
    };

    const selectTrackOption = (trackId: string | null) => {
      if (session.selectSubtitleTrack) {
        session.selectSubtitleTrack(trackId);
      } else if (video?.textTracks) {
        for (let i = 0; i < video.textTracks.length; i += 1) {
          const t = video.textTracks[i];
          if (!t || (t.kind !== 'subtitles' && t.kind !== 'captions')) continue;
          t.mode = trackId === `native-${i}` ? 'showing' : 'disabled';
        }
      }
      renderTrackPicker();
    };

    ccWrap = pipDoc.createElement('div');
    ccWrap.className = 'fp-cc-wrap';
    ccWrap.hidden = true;

    ccBtn = pipDoc.createElement('button');
    ccBtn.type = 'button';
    ccBtn.className = 'fp-btn';
    ccBtn.setAttribute('aria-label', 'Subtitle track');
    ccBtn.title = 'Switch subtitle track';
    setButtonIcon(pipDoc, ccBtn, 'cc');

    ccMenu = pipDoc.createElement('div');
    ccMenu.className = 'fp-track-menu';
    ccMenu.hidden = true;

    ccBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const tracks = resolveTrackOptions();
      if (tracks.length === 1 && tracks[0]) {
        selectTrackOption(tracks[0].active ? null : tracks[0].id);
        if (ccMenu) ccMenu.hidden = true;
        return;
      }
      if (ccMenu) ccMenu.hidden = !ccMenu.hidden;
    });

    const onDocCloseMenu = () => {
      if (ccMenu && !ccMenu.hidden) ccMenu.hidden = true;
      if (audioMenu && !audioMenu.hidden) audioMenu.hidden = true;
    };
    pipDoc.addEventListener('click', onDocCloseMenu);
    this.cleanupFns.push(() => pipDoc.removeEventListener('click', onDocCloseMenu));

    // Built-in Audio Track Switcher (when 2+ embedded or external audio tracks exist)
    interface ExtendedAudioVideo extends HTMLVideoElement {
      audioTracks?: ArrayLike<{ label?: string; language?: string; enabled: boolean }>;
    }
    const resolveAudioOptions = () => {
      if (isShorts) return [];
      if (session.audioTracks) return session.audioTracks();
      const extVid = video as ExtendedAudioVideo | null;
      if (!extVid?.audioTracks || extVid.audioTracks.length < 2) return [];
      const tracks: Array<{ id: string; label: string; lang?: string; active: boolean }> = [];
      for (let i = 0; i < extVid.audioTracks.length; i += 1) {
        const t = extVid.audioTracks[i];
        if (!t) continue;
        tracks.push({
          id: `native-audio-${i}`,
          label: t.label || t.language || `Audio ${i + 1}`,
          lang: t.language || undefined,
          active: Boolean(t.enabled),
        });
      }
      return tracks;
    };

    const selectAudioOption = (trackId: string) => {
      if (session.selectAudioTrack) {
        session.selectAudioTrack(trackId);
      } else {
        const extVid = video as ExtendedAudioVideo | null;
        if (extVid?.audioTracks) {
          for (let i = 0; i < extVid.audioTracks.length; i += 1) {
            const t = extVid.audioTracks[i];
            if (t) t.enabled = `native-audio-${i}` === trackId;
          }
        }
      }
      renderAudioPicker();
    };

    audioWrap = pipDoc.createElement('div');
    audioWrap.className = 'fp-cc-wrap';
    audioWrap.hidden = true;

    audioBtn = pipDoc.createElement('button');
    audioBtn.type = 'button';
    audioBtn.className = 'fp-btn';
    audioBtn.setAttribute('aria-label', 'Audio track');
    audioBtn.title = 'Switch audio track';
    setButtonIcon(pipDoc, audioBtn, 'audioTrack');

    audioMenu = pipDoc.createElement('div');
    audioMenu.className = 'fp-track-menu';
    audioMenu.hidden = true;

    audioBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (ccMenu) ccMenu.hidden = true;
      if (audioMenu) audioMenu.hidden = !audioMenu.hidden;
    });

    audioWrap.append(audioBtn, audioMenu);
    rightGroup.appendChild(audioWrap);

    let lastAudioSig = '';
    const renderAudioPicker = () => {
      if (!audioWrap || !audioBtn || !audioMenu) return;
      const tracks = resolveAudioOptions();
      if (tracks.length < 2) {
        audioWrap.hidden = true;
        return;
      }
      audioWrap.hidden = false;
      const sig = tracks.map((t) => `${t.id}:${t.label}:${t.active ? 1 : 0}`).join('|');
      if (sig === lastAudioSig) return;
      lastAudioSig = sig;

      audioMenu.textContent = '';
      for (const track of tracks) {
        const item = pipDoc.createElement('button');
        item.type = 'button';
        item.className = 'fp-track-item';
        item.dataset.active = track.active ? 'true' : 'false';
        const text = pipDoc.createElement('span');
        text.textContent = track.label;
        item.appendChild(text);
        if (track.active) {
          const check = pipDoc.createElement('span');
          check.className = 'fp-track-check';
          check.textContent = '✓';
          item.appendChild(check);
        }
        item.addEventListener('click', (ev) => {
          ev.stopPropagation();
          selectAudioOption(track.id);
          if (audioMenu) audioMenu.hidden = true;
        });
        audioMenu.appendChild(item);
      }
    };
    renderAudioPicker();

    ccWrap.append(ccBtn, ccMenu);
    rightGroup.appendChild(ccWrap);

    let lastTrackSig = '';
    const renderTrackPicker = () => {
      if (!ccWrap || !ccBtn || !ccMenu) return;
      const tracks = resolveTrackOptions();
      if (tracks.length === 0) {
        ccWrap.hidden = true;
        return;
      }
      ccWrap.hidden = false;
      const anyActive = tracks.some((t) => t.active);
      ccBtn.dataset.active = anyActive ? 'true' : 'false';

      const sig = tracks.map((t) => `${t.id}:${t.label}:${t.active ? 1 : 0}`).join('|');
      if (sig === lastTrackSig) return;
      lastTrackSig = sig;

      ccMenu.textContent = '';
      const appendOption = (id: string | null, label: string, active: boolean) => {
        const item = pipDoc.createElement('button');
        item.type = 'button';
        item.className = 'fp-track-item';
        item.dataset.active = active ? 'true' : 'false';
        const text = pipDoc.createElement('span');
        text.textContent = label;
        item.appendChild(text);
        if (active) {
          const check = pipDoc.createElement('span');
          check.className = 'fp-track-check';
          check.textContent = '✓';
          item.appendChild(check);
        }
        item.addEventListener('click', (ev) => {
          ev.stopPropagation();
          selectTrackOption(id);
          if (ccMenu) ccMenu.hidden = true;
        });
        ccMenu?.appendChild(item);
      };

      appendOption(null, 'Off', !anyActive);
      for (const track of tracks) {
        appendOption(track.id, track.label, track.active);
      }
    };
    renderTrackPicker();

    let lastActionsSignature = '';
    let lastActionIdsSignature = '';
    const renderAdapterActions = () => {
      if (!session.actions) return;
      const actions = session.actions();
      const sig = actions
        .map((a) => `${a.id}|${a.label}|${Boolean(a.active)}|${Boolean(a.danger)}|${Boolean(a.disabled)}`)
        .join(';;');
      if (sig === lastActionsSignature) return;
      lastActionsSignature = sig;

      const idsSig = actions.map((a) => a.id).join('|');
      // Update existing Auto-Scroll switch in place so the CSS spring thumb slide animates smoothly
      if (idsSig === lastActionIdsSignature && actionsHost.children.length === actions.length) {
        let allUpdatedInPlace = true;
        for (let i = 0; i < actions.length; i += 1) {
          const action = actions[i]!;
          const el = actionsHost.children[i] as HTMLButtonElement | undefined;
          if (action.id === 'auto-scroll' && el?.classList.contains('fp-auto-switch')) {
            const on = Boolean(action.active);
            el.dataset.active = on ? 'true' : 'false';
            el.setAttribute('aria-checked', on ? 'true' : 'false');
            el.title = action.title ?? action.label;
            el.setAttribute('aria-label', action.title ?? action.label);
            el.disabled = Boolean(action.disabled);
          } else if (el && action.id === 'captions') {
            const on = Boolean(action.active);
            el.dataset.active = on ? 'true' : 'false';
            el.setAttribute('aria-pressed', on ? 'true' : 'false');
            el.title = action.title ?? action.label;
            el.setAttribute('aria-label', action.title ?? action.label);
            el.disabled = Boolean(action.disabled);
          } else if (el && (action.id === 'prev-short' || action.id === 'next-short')) {
            el.disabled = Boolean(action.disabled);
          } else {
            allUpdatedInPlace = false;
            break;
          }
        }
        if (allUpdatedInPlace) return;
      }

      lastActionIdsSignature = idsSig;
      actionsHost.textContent = '';
      for (const action of actions) {
        actionsHost.appendChild(
          this.createActionButton(
            pipDoc,
            action,
            () => {
              lastActionsSignature = '';
              renderAdapterActions();
            },
            onBeforeAction,
          ),
        );
      }
    };
    renderAdapterActions();

    if (video && !isShorts) {
      speedBtn = pipDoc.createElement('button');
      speedBtn.type = 'button';
      speedBtn.className = 'fp-btn fp-btn-mono';
      speedBtn.title = 'Cycle playback speed';
      speedBtn.textContent = `${video.playbackRate || 1}×`;
      speedBtn.addEventListener('click', () => {
        const curVid = getVideo();
        if (!curVid) return;
        const next = clampRate(nextSpeedPreset(curVid.playbackRate || 1, settings.speedPresets));
        if (session.setPlaybackRate) {
          session.setPlaybackRate(next);
        } else {
          curVid.playbackRate = next;
        }
        if (speedBtn) speedBtn.textContent = `${next}×`;
      });
      rightGroup.appendChild(speedBtn);
    }

    if (onToggleSidePanel && session.sidePanel) {
      const chatBtn = pipDoc.createElement('button');
      chatBtn.type = 'button';
      chatBtn.className = 'fp-btn';
      chatBtn.title = `Toggle ${session.sidePanel.label}`;
      chatBtn.setAttribute('aria-label', session.sidePanel.label);
      setButtonIcon(pipDoc, chatBtn, 'chat');
      chatBtn.addEventListener('click', onToggleSidePanel);
      sidePanelToggleBtns?.push(chatBtn);
      rightGroup.appendChild(chatBtn);
    }

    // 1-click Frameless / DRM-Safe Native Video PiP switch (omitted on Shorts/Reels for clean 5-control portrait dock)
    if (video && onSwitchToVideoPiP && !isShorts) {
      const framelessBtn = pipDoc.createElement('button');
      framelessBtn.type = 'button';
      framelessBtn.className = 'fp-btn';
      framelessBtn.dataset.action = 'frameless';
      framelessBtn.setAttribute('aria-label', session.drmProtected ? 'DRM Safe Frameless PiP' : 'Frameless Native PiP');
      framelessBtn.title = session.drmProtected
        ? 'Switch to Frameless Video PiP (DRM Safe)'
        : 'Switch to 0px-bar Frameless Native PiP';
      setButtonIcon(pipDoc, framelessBtn, 'frameless');
      framelessBtn.addEventListener('click', () => {
        this.close();
        onSwitchToVideoPiP();
      });
      rightGroup.appendChild(framelessBtn);
    }

    controlsRow.append(leftGroup, rightGroup);
    dock.appendChild(controlsRow);

    // Sync UI state smoothly from video, chapters & adapter actions
    let lastPlayState: boolean | null = null;
    let lastMuteState: boolean | null = null;

    const syncState = () => {
      const curVid = getVideo();
      if (curVid) {
        const isPaused = curVid.paused;
        if (playBtn && lastPlayState !== isPaused) {
          lastPlayState = isPaused;
          setButtonIcon(pipDoc, playBtn, isPaused ? 'play' : 'pause');
          playBtn.setAttribute('aria-label', isPaused ? 'Play' : 'Pause');
        }

        const level = Math.max(0, Math.min(maxVol, getEffectiveVolume()));
        const isMuted = session.getVolume ? level <= 0.001 : curVid.muted || level <= 0.001;
        if (muteBtn && lastMuteState !== isMuted) {
          lastMuteState = isMuted;
          setButtonIcon(pipDoc, muteBtn, isMuted ? 'muted' : 'volume');
          muteBtn.setAttribute('aria-label', isMuted ? 'Unmute' : 'Mute');
        }
        if (volSlider && pipDoc.activeElement !== volSlider) {
          volSlider.value = String(isMuted ? 0 : level);
          volSlider.dataset.boost = level > 1.001 ? 'true' : 'false';
          volSlider.title = `Volume ${Math.round((isMuted ? 0 : level) * 100)}%`;
        }
        if (volPctEl) {
          volPctEl.textContent = `${Math.round((isMuted ? 0 : level) * 100)}%`;
          volPctEl.dataset.boost = level > 1.001 ? 'true' : 'false';
        }
        renderTrackPicker();
        renderAudioPicker();

        if (speedBtn) {
          speedBtn.textContent = `${clampRate(curVid.playbackRate || 1)}×`;
        }

        const dur = curVid.duration;
        const cur = curVid.currentTime;
        const chapters = session.chapters ? session.chapters() : [];
        rebuildSegments(chapters, dur);

        if (scrubberEl && timeEl) {
          if (Number.isFinite(dur) && dur > 0) {
            scrubberEl.setAttribute('aria-disabled', 'false');
            scrubberEl.setAttribute('aria-valuemax', String(Math.round(dur)));
            scrubberEl.setAttribute('aria-valuenow', String(Math.round(cur)));
            timeEl.dataset.live = 'false';
            timeEl.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;

            let activeChapterTitle = '';
            for (const seg of segments) {
              const span = Math.max(0.01, seg.end - seg.start);
              const ratio = Math.max(0, Math.min(1, (cur - seg.start) / span));
              seg.fillEl.style.width = `${(ratio * 100).toFixed(2)}%`;
              if (cur >= seg.start) {
                activeChapterTitle = seg.title;
              }
            }

            if (chapterLabelEl && !hoveredChapterText) {
              chapterLabelEl.textContent = activeChapterTitle;
            }
          } else {
            scrubberEl.setAttribute('aria-disabled', 'true');
            timeEl.dataset.live = 'true';
            timeEl.textContent = 'LIVE';
            for (const seg of segments) {
              seg.fillEl.style.width = '100%';
            }
            if (chapterLabelEl && !hoveredChapterText) {
              chapterLabelEl.textContent = '';
            }
          }
        }
      }
      renderAdapterActions();
    };

    syncState();

    const intervalId = pipWin.setInterval(syncState, 500);
    this.cleanupFns.push(() => pipWin.clearInterval(intervalId));

    const mediaEvents = ['play', 'pause', 'ratechange', 'volumechange', 'timeupdate', 'loadedmetadata'] as const;
    let listenedVideo: HTMLVideoElement | null = null;
    const bindVideoEvents = (target: HTMLVideoElement | null) => {
      if (listenedVideo === target) return;
      if (listenedVideo) {
        for (const ev of mediaEvents) {
          listenedVideo.removeEventListener(ev, syncState);
        }
      }
      listenedVideo = target;
      if (target) {
        for (const ev of mediaEvents) {
          target.addEventListener(ev, syncState);
        }
      }
    };

    bindVideoEvents(video);
    this.cleanupFns.push(() => bindVideoEvents(null));

    return {
      dock,
      onVideoSwapped: (nextVideo: HTMLVideoElement) => {
        bindVideoEvents(nextVideo);
        lastPlayState = null;
        lastMuteState = null;
        syncState();
      },
      refreshActions: () => {
        lastActionsSignature = '';
        renderAdapterActions();
      },
    };
  }

  private renderMiniPlayer(pipDoc: Document, pipWin: Window, session: AdapterSession): void {
    const isYtMusic = /youtube/i.test(session.title);
    const service: 'spotify' | 'ytmusic' = isYtMusic ? 'ytmusic' : 'spotify';

    const root = pipDoc.createElement('div');
    root.className = 'fp-mini';
    root.dataset.service = service;

    // 48×48 album artwork tile with graceful music-note fallback
    const artWrap = pipDoc.createElement('div');
    artWrap.className = 'fp-mini-art-wrap';

    const art = pipDoc.createElement('img');
    art.className = 'fp-mini-art';
    art.alt = 'Track artwork';
    art.hidden = true;

    const fallbackIcon = createPiPIcon(pipDoc, 'musicNote', 18);
    artWrap.append(art, fallbackIcon);

    // Track title + official brand icon + artist
    const meta = pipDoc.createElement('div');
    meta.className = 'fp-mini-meta';

    const trackEl = pipDoc.createElement('div');
    trackEl.className = 'fp-mini-track';
    trackEl.textContent = session.title;

    const subRow = pipDoc.createElement('div');
    subRow.className = 'fp-mini-sub';

    const brandWrap = pipDoc.createElement('span');
    brandWrap.className = 'fp-mini-brand';
    brandWrap.appendChild(createMusicBrandIcon(pipDoc, service, 13));

    const artistEl = pipDoc.createElement('span');
    artistEl.className = 'fp-mini-artist';
    artistEl.textContent = session.subtitle || session.title;

    subRow.append(brandWrap, artistEl);
    meta.append(trackEl, subRow);

    // Inline transport controls (Prev / Play-Pause / Next / Like or Mute)
    const controls = pipDoc.createElement('div');
    controls.className = 'fp-mini-controls';

    // Edge-hugging full-width bottom progress hairline
    const rail = pipDoc.createElement('div');
    rail.className = 'fp-mini-rail';
    rail.setAttribute('role', 'slider');
    rail.setAttribute('aria-label', 'Track progress');
    rail.setAttribute('aria-valuemin', '0');
    rail.setAttribute('aria-disabled', String(!session.seekTo));

    const railTrack = pipDoc.createElement('div');
    railTrack.className = 'fp-mini-rail-track';

    const railFill = pipDoc.createElement('div');
    railFill.className = 'fp-mini-rail-fill';
    railTrack.appendChild(railFill);
    rail.appendChild(railTrack);

    let lastDuration = 0;
    const seekFromClientX = (clientX: number) => {
      if (!session.seekTo || lastDuration <= 0) return;
      const rect = rail.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      session.seekTo(pct * lastDuration);
    };

    rail.addEventListener('pointerdown', (ev) => {
      if (!session.seekTo || lastDuration <= 0) return;
      seekFromClientX(ev.clientX);
    });

    let lastActionsSignature = '';
    const refresh = () => {
      const snap = session.trackSnapshot?.();
      if (snap) {
        trackEl.textContent = snap.title || session.title;
        artistEl.textContent = snap.subtitle || session.title;
        if (snap.artwork) {
          if (art.src !== snap.artwork) art.src = snap.artwork;
          art.hidden = false;
          fallbackIcon.style.display = 'none';
        } else {
          art.hidden = true;
          fallbackIcon.style.display = '';
        }

        if (
          typeof snap.duration === 'number' &&
          Number.isFinite(snap.duration) &&
          snap.duration > 0
        ) {
          lastDuration = snap.duration;
          const pct = Math.max(0, Math.min(100, ((snap.currentTime ?? 0) / snap.duration) * 100));
          railFill.style.width = `${pct.toFixed(2)}%`;
          rail.setAttribute('aria-valuemax', String(Math.round(snap.duration)));
          rail.setAttribute('aria-valuenow', String(Math.round(snap.currentTime ?? 0)));
          rail.title = `${formatTime(snap.currentTime)} / ${formatTime(snap.duration)}`;
        } else {
          lastDuration = 0;
          railFill.style.width = '0%';
        }
      }

      const actions = session.actions?.() ?? [];
      const sig = actions
        .map((a) => `${a.id}|${a.icon ?? ''}|${Boolean(a.active)}|${Boolean(a.disabled)}`)
        .join(';;');
      if (sig !== lastActionsSignature) {
        lastActionsSignature = sig;
        controls.textContent = '';
        for (const action of actions) {
          const btn = this.createActionButton(pipDoc, action, () => {
            lastActionsSignature = '';
            refresh();
          });
          if (action.id === 'play-pause') {
            btn.className = 'fp-mini-play';
          }
          controls.appendChild(btn);
        }
      }
    };

    refresh();
    const timer = pipWin.setInterval(refresh, 500);
    this.cleanupFns.push(() => pipWin.clearInterval(timer));

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.close();
      } else if (event.key === ' ') {
        event.preventDefault();
        const playAction = session.actions?.().find((a) => a.id === 'play-pause');
        if (playAction) {
          void Promise.resolve(playAction.run()).then(() => {
            lastActionsSignature = '';
            refresh();
          });
        }
      }
    };
    pipWin.addEventListener('keydown', onKeyDown);
    this.cleanupFns.push(() => pipWin.removeEventListener('keydown', onKeyDown));

    root.append(artWrap, meta, controls, rail);
    pipDoc.body.appendChild(root);
  }

  private createActionButton(
    pipDoc: Document,
    action: PiPAction,
    afterRun: () => void,
    onBeforeAction?: (action: PiPAction) => void,
  ): HTMLButtonElement {
    const btn = pipDoc.createElement('button');
    btn.type = 'button';
    btn.dataset.actionId = action.id;
    btn.title = action.title ?? action.label;
    btn.setAttribute('aria-label', action.title ?? (action.label || action.id));
    btn.disabled = Boolean(action.disabled);

    // Tactile monochrome Auto-Scroll switch for Shorts & Reels
    if (action.id === 'auto-scroll') {
      btn.className = 'fp-auto-switch';
      btn.setAttribute('role', 'switch');
      btn.setAttribute('aria-checked', action.active ? 'true' : 'false');
      btn.dataset.active = action.active ? 'true' : 'false';

      const labelEl = pipDoc.createElement('span');
      labelEl.className = 'fp-auto-label';
      labelEl.textContent = 'Auto';

      const track = pipDoc.createElement('span');
      track.className = 'fp-switch-track';
      track.setAttribute('aria-hidden', 'true');
      const thumb = pipDoc.createElement('span');
      thumb.className = 'fp-switch-thumb';
      track.appendChild(thumb);

      btn.append(labelEl, track);
      btn.addEventListener('click', async () => {
        await action.run();
        afterRun();
      });
      return btn;
    }

    const visual = resolveActionIcon(action);
    btn.className = visual.pill ? 'fp-btn fp-btn-pill' : 'fp-btn';

    if (visual.icon) {
      setButtonIcon(pipDoc, btn, visual.icon, visual.showLabel ? action.label : undefined);
    } else {
      btn.textContent = action.label || action.icon || action.id;
    }

    if (action.id === 'captions') {
      btn.setAttribute('aria-pressed', action.active ? 'true' : 'false');
    }
    if (action.active && !visual.pill) btn.dataset.active = 'true';
    if (action.danger) btn.dataset.danger = 'true';
    btn.addEventListener('click', async () => {
      onBeforeAction?.(action);
      await action.run();
      afterRun();
    });
    return btn;
  }

  private performTogglePlay(session: AdapterSession): void {
    if (session.togglePlay) {
      session.togglePlay();
      return;
    }
    const video = session.video;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  }

  private performSeek(session: AdapterSession, deltaSeconds: number): void {
    if (session.seek) {
      session.seek(deltaSeconds);
      return;
    }
    const video = session.video;
    if (!video) return;
    if (!Number.isFinite(video.duration) && video.seekable && video.seekable.length > 0) {
      try {
        const min = video.seekable.start(0);
        const max = video.seekable.end(video.seekable.length - 1);
        if (Number.isFinite(min) && Number.isFinite(max) && max > min) {
          video.currentTime = Math.max(min, Math.min(max, video.currentTime + deltaSeconds));
          return;
        }
      } catch {
        // Fall back to standard clamping below
      }
    }
    const max = Number.isFinite(video.duration) ? video.duration : video.currentTime + Math.abs(deltaSeconds);
    video.currentTime = Math.max(0, Math.min(max, video.currentTime + deltaSeconds));
  }

  private performToggleMute(session: AdapterSession): void {
    if (session.toggleMute) {
      session.toggleMute();
      return;
    }
    if (session.video) {
      const currentlyMuted = session.video.muted || session.video.volume <= 0.001;
      if (currentlyMuted) {
        session.video.muted = false;
        if (session.video.volume <= 0.001) {
          session.video.volume = Math.min(1, Math.max(0.1, this.lastNonZeroVolume || 0.8));
        }
      } else {
        if (session.video.volume > 0.01) {
          this.lastNonZeroVolume = session.video.volume;
        }
        session.video.muted = true;
      }
    }
  }

  private performSetVolume(session: AdapterSession, level: number): void {
    const maxVol = session.maxVolume ?? 1;
    const clamped = Math.max(0, Math.min(maxVol, Number.isFinite(level) ? level : 1));
    if (clamped > 0.01) {
      this.lastNonZeroVolume = clamped;
    }
    if (session.setVolume) {
      session.setVolume(clamped);
      return;
    }
    if (session.video) {
      session.video.muted = clamped === 0;
      session.video.volume = Math.min(1, clamped);
    }
  }

  private performVolumeDelta(session: AdapterSession, delta: number): void {
    const current = session.getVolume
      ? session.getVolume()
      : session.video
        ? session.video.muted
          ? 0
          : session.video.volume
        : 1;
    this.performSetVolume(session, current + delta);
  }
}
