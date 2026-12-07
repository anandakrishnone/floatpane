export type RouteChangeHandler = (nextUrl: URL, prevUrl: URL) => void;

/**
 * Watches client-side SPA route transitions safely from an ISOLATED world content script.
 * Does not rely on patching MAIN-world window.history.pushState (which isolated worlds cannot see).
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

    // Navigation API (Chromium 102+)
    const nav = (this.win as Window & { navigation?: EventTarget }).navigation;
    nav?.addEventListener?.('navigatesuccess', this.handleEvent);

    // Debounced MutationObserver on <head> title / body mutations catches React/Next/Spotify/Netflix SPA swaps
    if (this.doc.documentElement) {
      this.observer = new MutationObserver(() => {
        this.scheduleCheck();
      });
      this.observer.observe(this.doc.documentElement, {
        childList: true,
        subtree: true,
      });
    }

    // Low-frequency fallback check for silent replaceState updates
    this.pollTimer = this.win.setInterval(() => this.checkUrl(), 1500);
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
