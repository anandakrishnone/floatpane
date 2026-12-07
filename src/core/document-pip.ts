import type { AdapterSession, ChapterItem, PiPAction } from '../types/adapter';
import type { FloatPaneSettings, WindowSize } from '../types/settings';
import { syncDocumentStyles } from '../shared/dom';
import { getSavedWindowSize, saveWindowSize } from '../shared/storage';
import { clampRate, formatTime, nextSpeedPreset } from '../shared/time';
import { getDocumentPiPBaseStyles, HOST_PLACEHOLDER_STYLES } from './pip-styles';

interface ReparentHandle {
  restore: () => void;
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
      return { width: 340, height: 185 };
    case 'reparent-element':
      return { width: 460, height: 540 };
    default:
      return session.sidePanel?.defaultOpen
        ? { width: 760, height: 340 }
        : { width: 480, height: 290 };
  }
}

export class DocumentPiPEngine {
  private pipWindow: Window | null = null;
  private activeSession: AdapterSession | null = null;
  private cleanupFns: Array<() => void> = [];
  private closing = false;

  constructor(
    private readonly hostWin: Window = window,
    private readonly hostDoc: Document = document,
  ) {}

  isActive(): boolean {
    return Boolean(this.pipWindow && !this.pipWindow.closed);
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
    subEl.style.fontSize = '12px';
    subEl.style.opacity = '0.75';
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

    const main = pipDoc.createElement('div');
    main.className = 'fp-main';

    // Top Header Bar
    const topbar = pipDoc.createElement('header');
    topbar.className = 'fp-topbar';

    const titleWrap = pipDoc.createElement('div');
    titleWrap.className = 'fp-title-wrap';

    const badge = pipDoc.createElement('span');
    badge.className = 'fp-badge';
    badge.textContent = session.adapterId;

    const titleEl = pipDoc.createElement('span');
    titleEl.className = 'fp-title';
    titleEl.textContent = session.title;
    titleWrap.append(badge, titleEl);

    const topActions = pipDoc.createElement('div');
    topActions.className = 'fp-top-actions';

    let sidePanelEl: HTMLElement | null = null;
    let sidePanelToggleBtn: HTMLButtonElement | null = null;
    let sidePanelHandle: ReparentHandle | null = null;

    if (session.sidePanel) {
      sidePanelToggleBtn = pipDoc.createElement('button');
      sidePanelToggleBtn.type = 'button';
      sidePanelToggleBtn.className = 'fp-btn';
      sidePanelToggleBtn.textContent = session.sidePanel.label;
      sidePanelToggleBtn.dataset.active = String(Boolean(session.sidePanel.defaultOpen));
      topActions.appendChild(sidePanelToggleBtn);
    }

    if (session.drmProtected && onSwitchToVideoPiP) {
      const drmBtn = pipDoc.createElement('button');
      drmBtn.type = 'button';
      drmBtn.className = 'fp-btn';
      drmBtn.title = 'Switch to browser-native Video PiP if DRM blanks frames';
      drmBtn.textContent = 'DRM Safe';
      drmBtn.addEventListener('click', () => {
        this.close();
        onSwitchToVideoPiP();
      });
      topActions.appendChild(drmBtn);
    }

    const returnBtn = pipDoc.createElement('button');
    returnBtn.type = 'button';
    returnBtn.className = 'fp-btn';
    returnBtn.title = 'Return to tab (Esc)';
    returnBtn.textContent = 'Return';
    returnBtn.addEventListener('click', () => this.close());
    topActions.appendChild(returnBtn);

    topbar.append(titleWrap, topActions);

    // Stage for target element / video
    const stage = pipDoc.createElement('div');
    stage.className = 'fp-stage';

    const reparentTarget = session.targetElement ?? session.video ?? null;
    if (reparentTarget) {
      const handle = this.reparentNode(
        reparentTarget,
        stage,
        `Floating in FloatPane (${session.title})`,
      );
      this.cleanupFns.push(() => handle.restore());
    }

    main.append(topbar, stage);

    // Live Caption Overlay (for OTT / YouTube / sites with DOM subtitle observers)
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

    // Floating Control Dock (for video/meeting/livestream sessions or whenever actions exist)
    const hasCustomActions = Boolean(session.actions && session.actions().length > 0);
    const showDock =
      session.presentation === 'reparent-video' || Boolean(session.video) || hasCustomActions;

    if (showDock) {
      const dock = this.buildControlDock(pipDoc, pipWin, session, settings);
      main.appendChild(dock);
    }

    shell.appendChild(main);

    // Optional collapsible Side Panel (e.g. Twitch / YouTube Live Chat)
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

      const mountSidePanel = () => {
        if (!sidePanelHandle) {
          sidePanelHandle = this.reparentNode(
            spec.element,
            panelBody,
            `${spec.label} floating in FloatPane`,
          );
          this.cleanupFns.push(() => {
            sidePanelHandle?.restore();
            sidePanelHandle = null;
          });
        }
        if (sidePanelEl) sidePanelEl.hidden = false;
        if (sidePanelToggleBtn) sidePanelToggleBtn.dataset.active = 'true';
      };

      const unmountSidePanel = () => {
        sidePanelHandle?.restore();
        sidePanelHandle = null;
        if (sidePanelEl) sidePanelEl.hidden = true;
        if (sidePanelToggleBtn) sidePanelToggleBtn.dataset.active = 'false';
      };

      if (spec.defaultOpen) {
        mountSidePanel();
      } else {
        sidePanelEl.hidden = true;
      }

      sidePanelToggleBtn?.addEventListener('click', () => {
        if (sidePanelEl?.hidden) {
          mountSidePanel();
        } else {
          unmountSidePanel();
        }
      });

      shell.appendChild(sidePanelEl);
    }

    // Keyboard ergonomics inside Document PiP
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
        this.performSeek(session, -settings.seekSeconds);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        this.performSeek(session, settings.seekSeconds);
      } else if (event.key.toLowerCase() === 'm') {
        event.preventDefault();
        this.performToggleMute(session);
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
  ): HTMLElement {
    const dock = pipDoc.createElement('div');
    dock.className = 'fp-dock';
    const video = session.video ?? null;

    // Progress scrubber row (when video has finite duration)
    let timeEl: HTMLSpanElement | null = null;
    let rangeEl: HTMLInputElement | null = null;

    if (video) {
      const progressRow = pipDoc.createElement('div');
      progressRow.className = 'fp-progress-row';

      timeEl = pipDoc.createElement('span');
      timeEl.className = 'fp-time';
      timeEl.textContent = '0:00 / 0:00';

      rangeEl = pipDoc.createElement('input');
      rangeEl.type = 'range';
      rangeEl.className = 'fp-range';
      rangeEl.min = '0';
      rangeEl.max = '100';
      rangeEl.step = '0.5';
      rangeEl.value = '0';
      rangeEl.setAttribute('aria-label', 'Seek timeline');

      rangeEl.addEventListener('input', () => {
        if (!rangeEl) return;
        const targetTime = Number(rangeEl.value);
        if (session.seekTo) {
          session.seekTo(targetTime);
        } else if (Number.isFinite(targetTime)) {
          video.currentTime = targetTime;
        }
      });

      progressRow.append(rangeEl, timeEl);
      dock.appendChild(progressRow);
    }

    const controlsRow = pipDoc.createElement('div');
    controlsRow.className = 'fp-controls-row';

    const leftGroup = pipDoc.createElement('div');
    leftGroup.className = 'fp-controls-group';

    const rightGroup = pipDoc.createElement('div');
    rightGroup.className = 'fp-controls-group';

    let playBtn: HTMLButtonElement | null = null;
    let speedBtn: HTMLButtonElement | null = null;
    let muteBtn: HTMLButtonElement | null = null;

    if (video || session.togglePlay) {
      const backBtn = pipDoc.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'fp-btn';
      backBtn.title = `Back ${settings.seekSeconds}s`;
      backBtn.textContent = `-${settings.seekSeconds}s`;
      backBtn.addEventListener('click', () => this.performSeek(session, -settings.seekSeconds));

      playBtn = pipDoc.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'fp-btn';
      playBtn.textContent = video && !video.paused ? 'Pause' : 'Play';
      playBtn.addEventListener('click', () => this.performTogglePlay(session));

      const fwdBtn = pipDoc.createElement('button');
      fwdBtn.type = 'button';
      fwdBtn.className = 'fp-btn';
      fwdBtn.title = `Forward ${settings.seekSeconds}s`;
      fwdBtn.textContent = `+${settings.seekSeconds}s`;
      fwdBtn.addEventListener('click', () => this.performSeek(session, settings.seekSeconds));

      leftGroup.append(backBtn, playBtn, fwdBtn);
    }

    if (video) {
      speedBtn = pipDoc.createElement('button');
      speedBtn.type = 'button';
      speedBtn.className = 'fp-btn';
      speedBtn.title = 'Cycle playback speed';
      speedBtn.textContent = `${video.playbackRate || 1}x`;
      speedBtn.addEventListener('click', () => {
        const next = clampRate(nextSpeedPreset(video.playbackRate || 1, settings.speedPresets));
        if (session.setPlaybackRate) {
          session.setPlaybackRate(next);
        } else {
          video.playbackRate = next;
        }
        if (speedBtn) speedBtn.textContent = `${next}x`;
      });

      muteBtn = pipDoc.createElement('button');
      muteBtn.type = 'button';
      muteBtn.className = 'fp-btn';
      muteBtn.title = 'Toggle mute (M)';
      muteBtn.textContent = video.muted ? 'Unmute' : 'Mute';
      muteBtn.addEventListener('click', () => {
        this.performToggleMute(session);
        if (muteBtn) muteBtn.textContent = video.muted ? 'Unmute' : 'Mute';
      });

      leftGroup.append(speedBtn, muteBtn);
    }

    // Chapters dropdown (e.g. YouTube)
    const chapters: ChapterItem[] = session.chapters ? session.chapters() : [];
    let chapterSelect: HTMLSelectElement | null = null;
    if (chapters.length > 0) {
      chapterSelect = pipDoc.createElement('select');
      chapterSelect.className = 'fp-select';
      chapterSelect.setAttribute('aria-label', 'Jump to chapter');
      for (const chapter of chapters) {
        const opt = pipDoc.createElement('option');
        opt.value = String(chapter.startSeconds);
        opt.textContent = `${formatTime(chapter.startSeconds)} · ${chapter.title}`;
        chapterSelect.appendChild(opt);
      }
      chapterSelect.addEventListener('change', () => {
        if (!chapterSelect) return;
        const sec = Number(chapterSelect.value);
        if (session.seekTo) {
          session.seekTo(sec);
        } else if (video) {
          video.currentTime = sec;
        }
      });
      rightGroup.appendChild(chapterSelect);
    }

    // Adapter-specific action buttons (live refreshed)
    const actionsHost = pipDoc.createElement('div');
    actionsHost.className = 'fp-controls-group';
    rightGroup.appendChild(actionsHost);

    const renderAdapterActions = () => {
      if (!session.actions) return;
      const actions = session.actions();
      actionsHost.textContent = '';
      for (const action of actions) {
        actionsHost.appendChild(this.createActionButton(pipDoc, action, renderAdapterActions));
      }
    };

    renderAdapterActions();

    controlsRow.append(leftGroup, rightGroup);
    dock.appendChild(controlsRow);

    // Sync UI state from video & adapter actions
    const syncState = () => {
      if (video) {
        if (playBtn) playBtn.textContent = video.paused ? 'Play' : 'Pause';
        if (speedBtn) speedBtn.textContent = `${clampRate(video.playbackRate || 1)}x`;
        if (muteBtn) muteBtn.textContent = video.muted ? 'Unmute' : 'Mute';

        const dur = video.duration;
        const cur = video.currentTime;
        if (rangeEl && timeEl) {
          if (Number.isFinite(dur) && dur > 0) {
            rangeEl.max = String(dur);
            rangeEl.value = String(Math.min(cur, dur));
            rangeEl.disabled = false;
            timeEl.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
          } else {
            rangeEl.disabled = true;
            timeEl.textContent = 'LIVE';
          }
        }

        if (chapterSelect && chapters.length > 0) {
          let activeIdx = 0;
          for (let i = 0; i < chapters.length; i += 1) {
            const ch = chapters[i];
            if (ch && cur >= ch.startSeconds) {
              activeIdx = i;
            }
          }
          const activeChapter = chapters[activeIdx];
          if (activeChapter) {
            chapterSelect.value = String(activeChapter.startSeconds);
          }
        }
      }
      renderAdapterActions();
    };

    syncState();

    const intervalId = pipWin.setInterval(syncState, 600);
    this.cleanupFns.push(() => pipWin.clearInterval(intervalId));

    if (video) {
      const events = ['play', 'pause', 'ratechange', 'volumechange', 'timeupdate'] as const;
      for (const ev of events) {
        video.addEventListener(ev, syncState);
      }
      this.cleanupFns.push(() => {
        for (const ev of events) {
          video.removeEventListener(ev, syncState);
        }
      });
    }

    return dock;
  }

  private renderMiniPlayer(pipDoc: Document, pipWin: Window, session: AdapterSession): void {
    const root = pipDoc.createElement('div');
    root.className = 'fp-mini';

    const header = pipDoc.createElement('div');
    header.className = 'fp-mini-header';

    const badge = pipDoc.createElement('span');
    badge.className = 'fp-badge';
    badge.textContent = session.title;

    const closeBtn = pipDoc.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'fp-btn';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => this.close());
    header.append(badge, closeBtn);

    const body = pipDoc.createElement('div');
    body.className = 'fp-mini-body';

    const art = pipDoc.createElement('img');
    art.className = 'fp-mini-art';
    art.alt = 'Track artwork';

    const meta = pipDoc.createElement('div');
    meta.className = 'fp-mini-meta';

    const trackEl = pipDoc.createElement('div');
    trackEl.className = 'fp-mini-track';
    trackEl.textContent = 'Nothing playing';

    const artistEl = pipDoc.createElement('div');
    artistEl.className = 'fp-mini-artist';
    artistEl.textContent = session.subtitle ?? '';
    meta.append(trackEl, artistEl);
    body.append(art, meta);

    const progressRow = pipDoc.createElement('div');
    progressRow.className = 'fp-progress-row';

    const curEl = pipDoc.createElement('span');
    curEl.className = 'fp-time';
    curEl.textContent = '0:00';

    const bar = pipDoc.createElement('input');
    bar.type = 'range';
    bar.className = 'fp-range';
    bar.min = '0';
    bar.max = '100';
    bar.value = '0';
    bar.disabled = !session.seekTo;
    bar.addEventListener('input', () => {
      session.seekTo?.(Number(bar.value));
    });

    const durEl = pipDoc.createElement('span');
    durEl.className = 'fp-time';
    durEl.textContent = '0:00';
    progressRow.append(curEl, bar, durEl);

    const controls = pipDoc.createElement('div');
    controls.className = 'fp-mini-controls';

    const refresh = () => {
      const snap = session.trackSnapshot?.();
      if (snap) {
        trackEl.textContent = snap.title || session.title;
        artistEl.textContent = snap.subtitle ?? '';
        if (snap.artwork) {
          art.src = snap.artwork;
          art.style.display = 'block';
        } else {
          art.style.display = 'none';
        }
        if (
          typeof snap.duration === 'number' &&
          Number.isFinite(snap.duration) &&
          snap.duration > 0
        ) {
          bar.max = String(snap.duration);
          bar.value = String(Math.min(snap.currentTime ?? 0, snap.duration));
          curEl.textContent = formatTime(snap.currentTime);
          durEl.textContent = formatTime(snap.duration);
        } else {
          curEl.textContent = formatTime(snap.currentTime);
          durEl.textContent = '--:--';
        }
      }

      controls.textContent = '';
      const actions = session.actions?.() ?? [];
      for (const action of actions) {
        const btn = this.createActionButton(pipDoc, action, refresh);
        if (action.id === 'play-pause') {
          btn.className = 'fp-mini-play';
        }
        controls.appendChild(btn);
      }
    };

    refresh();
    const timer = pipWin.setInterval(refresh, 500);
    this.cleanupFns.push(() => pipWin.clearInterval(timer));

    root.append(header, body, progressRow, controls);
    pipDoc.body.appendChild(root);
  }

  private createActionButton(
    pipDoc: Document,
    action: PiPAction,
    afterRun: () => void,
  ): HTMLButtonElement {
    const btn = pipDoc.createElement('button');
    btn.type = 'button';
    btn.className = 'fp-btn';
    btn.textContent = action.icon ? `${action.icon} ${action.label}`.trim() : action.label;
    btn.title = action.title ?? action.label;
    btn.disabled = Boolean(action.disabled);
    if (action.active) btn.dataset.active = 'true';
    if (action.danger) btn.dataset.danger = 'true';
    btn.addEventListener('click', async () => {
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
    const max = Number.isFinite(video.duration) ? video.duration : video.currentTime + Math.abs(deltaSeconds);
    video.currentTime = Math.max(0, Math.min(max, video.currentTime + deltaSeconds));
  }

  private performToggleMute(session: AdapterSession): void {
    if (session.toggleMute) {
      session.toggleMute();
      return;
    }
    if (session.video) {
      session.video.muted = !session.video.muted;
    }
  }
}
