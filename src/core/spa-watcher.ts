export type RouteChangeHandler = (nextUrl: URL, prevUrl: URL) => void;

/**
 * Watches client-side SPA route transitions safely from an ISOLATED world content script.
 * On Chromium 102+, uses the native Navigation API (`navigatesuccess`) with zero DOM
 * observers and zero polling intervals. Falls back to `<head>` observation + visibility-gated
 * polling only on browsers without `window.navigation`.
 */
export class SpaWatcher {
  private currentHref: string;
  private observer: MutationObserver | null = null;
  private checkTimer: number | null = null;
  private pollTimer: number | null = null;
  private active = false;

  constructor(
    private readonly win: Window,
    private readonly doc: Document,
    private readonly onChange: RouteChangeHandler,
  ) {
    this.currentHref = win.location.href;
  }

  start(): void {
    if (this.active) return;
    this.active = true;

    this.win.addEventListener('popstate', this.handleEvent);
    this.win.addEventListener('hashchange', this.handleEvent);
    this.win.addEventListener('yt-navigate-finish', this.handleEvent);

    // Native Navigation API (Chromium 102+): zero DOM observers, zero timers
    const nav = (this.win as Window & { navigation?: EventTarget }).navigation;
    if (nav && typeof nav.addEventListener === 'function') {
      nav.addEventListener('navigatesuccess', this.handleEvent);
      return;
    }

    // Fallback for Firefox / browsers without Navigation API: observe <head> title changes only
    const headTarget = this.doc.head ?? this.doc.querySelector('title');
    if (headTarget) {
      this.observer = new MutationObserver(() => {
        this.scheduleCheck();
      });
      this.observer.observe(headTarget, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    // Low-frequency fallback paused automatically while the tab is hidden
    this.pollTimer = this.win.setInterval(() => {
      if (!this.doc.hidden) this.checkUrl();
    }, 2000);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;

    this.win.removeEventListener('popstate', this.handleEvent);
    this.win.removeEventListener('hashchange', this.handleEvent);
    this.win.removeEventListener('yt-navigate-finish', this.handleEvent);

    const nav = (this.win as Window & { navigation?: EventTarget }).navigation;
    nav?.removeEventListener?.('navigatesuccess', this.handleEvent);

    this.observer?.disconnect();
    this.observer = null;

    if (this.checkTimer !== null) {
      this.win.clearTimeout(this.checkTimer);
      this.checkTimer = null;
    }
    if (this.pollTimer !== null) {
      this.win.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private handleEvent = (): void => {
    this.checkUrl();
  };

  private scheduleCheck(): void {
    if (this.checkTimer !== null) return;
    this.checkTimer = this.win.setTimeout(() => {
      this.checkTimer = null;
      this.checkUrl();
    }, 180);
  }

  private checkUrl(): void {
    const nextHref = this.win.location.href;
    if (nextHref === this.currentHref) return;
    const prevUrl = new URL(this.currentHref);
    const nextUrl = new URL(nextHref);
    this.currentHref = nextHref;
    this.onChange(nextUrl, prevUrl);
  }
}
