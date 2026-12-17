export type AutoPiPTrigger = () => Promise<void> | void;

export class AutoPiPManager {
  private registered = false;
  private activeTrigger: AutoPiPTrigger | null = null;
  private reassertTimer: number | null = null;
  private listenersBound = false;

  constructor(
    private readonly doc: Document | null = typeof document !== 'undefined' ? document : null,
    private readonly win: Window | null = typeof window !== 'undefined' ? window : null,
  ) {}

  isRegistered(): boolean {
    return this.registered;
  }

  private readonly bindHandler = (): boolean => {
    if (!this.activeTrigger) return false;
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return false;
    }

    const trigger = this.activeTrigger;
    try {
      navigator.mediaSession.setActionHandler(
        'enterpictureinpicture' as MediaSessionAction,
        () => {
          void trigger();
        },
      );
      this.registered = true;
      return true;
    } catch {
      this.registered = false;
      return false;
    }
  };

  private readonly scheduleReassert = (): void => {
    if (!this.activeTrigger) return;
    this.bindHandler();
    if (this.win) {
      if (this.reassertTimer !== null) {
        this.win.clearTimeout(this.reassertTimer);
      }
      // Site players (YouTube, Spotify, OTT) often overwrite MediaSession handlers shortly after play starts
      this.reassertTimer = this.win.setTimeout(() => {
        this.reassertTimer = null;
        if (this.activeTrigger) {
          this.bindHandler();
        }
      }, 220);
    }
  };

  enable(trigger: AutoPiPTrigger): boolean {
    this.activeTrigger = trigger;
    const ok = this.bindHandler();
    if (!ok) {
      this.activeTrigger = null;
      this.unbindListeners();
      return false;
    }

    if (!this.listenersBound) {
      this.listenersBound = true;
      this.doc?.addEventListener('play', this.scheduleReassert, true);
      this.doc?.addEventListener('loadedmetadata', this.scheduleReassert, true);
      this.win?.addEventListener('yt-navigate-finish', this.scheduleReassert);
    }
    return true;
  }

  disable(): void {
    this.activeTrigger = null;
    this.unbindListeners();
    if (!this.registered) return;
    this.registered = false;
    try {
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        navigator.mediaSession.setActionHandler(
          'enterpictureinpicture' as MediaSessionAction,
          null,
        );
      }
    } catch {
      // Unsupported action in this browser
    }
  }

  private unbindListeners(): void {
    if (this.win && this.reassertTimer !== null) {
      this.win.clearTimeout(this.reassertTimer);
      this.reassertTimer = null;
    }
    if (!this.listenersBound) return;
    this.listenersBound = false;
    this.doc?.removeEventListener('play', this.scheduleReassert, true);
    this.doc?.removeEventListener('loadedmetadata', this.scheduleReassert, true);
    this.win?.removeEventListener('yt-navigate-finish', this.scheduleReassert);
  }
}
