import type { ShortsPlatform } from '../adapters/shorts';

export const SHORTS_OVERLAY_HOST_ID = 'floatpane-shorts-overlay-host';

export interface ShortsOverlayState {
  platform: ShortsPlatform | null;
  enabled: boolean;
  autoScroll: boolean;
  pipActive: boolean;
}

export interface ShortsOverlayCallbacks {
  onTogglePiP: () => void | Promise<void>;
  onToggleAutoScroll: (next: boolean) => void | Promise<void>;
}

interface PillPosition {
  top: number | null;
  right: number | null;
  bottom: number | null;
  left: number | null;
}

const OVERLAY_STYLES = `
:host {
  all: initial;
  position: fixed;
  top: 10px;
  right: 240px;
  z-index: 2147483640;
  pointer-events: none;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}

:host([data-platform="instagram-reels"]) {
  top: 18px;
  right: 20px;
}

:host([data-hidden="true"]) {
  display: none !important;
}

@keyframes fp-shorts-pill-in {
  from {
    opacity: 0;
    transform: translateY(-6px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.fp-shorts-pill {
  box-sizing: border-box;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 36px;
  padding: 3px;
  border-radius: 999px;
  background: rgba(14, 15, 19, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.24), 0 1px 2px rgba(0, 0, 0, 0.16);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  color: #f4f4f5;
  user-select: none;
  touch-action: none;
  animation: fp-shorts-pill-in 210ms cubic-bezier(0.22, 1, 0.36, 1) both;
  transition: border-color 180ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 180ms cubic-bezier(0.22, 1, 0.36, 1),
    background 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.fp-shorts-pill:hover {
  background: rgba(14, 15, 19, 0.95);
  border-color: rgba(255, 255, 255, 0.22);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.34), 0 1px 3px rgba(0, 0, 0, 0.24);
}

.fp-shorts-pill[data-dragging="true"] {
  cursor: grabbing;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.42);
}

.fp-pill-pip {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px 0 9px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: #f4f4f5;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1;
  cursor: pointer;
  white-space: nowrap;
  transition: background 160ms cubic-bezier(0.22, 1, 0.36, 1),
    color 160ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 190ms cubic-bezier(0.34, 1.45, 0.64, 1);
}

.fp-pill-pip:hover {
  background: rgba(255, 255, 255, 0.12);
}

.fp-pill-pip:active {
  transform: scale(0.94);
}

.fp-pill-pip[data-floating="true"] {
  background: #f4f4f5;
  color: #09090b;
}

.fp-pill-pip[data-floating="true"]:hover {
  background: #ffffff;
}

.fp-pill-pip:focus-visible,
.fp-pill-auto:focus-visible {
  outline: 1.5px solid rgba(255, 255, 255, 0.72);
  outline-offset: 1px;
}

.fp-pill-divider {
  width: 1px;
  height: 16px;
  background: rgba(255, 255, 255, 0.14);
  flex-shrink: 0;
}

.fp-pill-auto {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 28px;
  padding: 0 6px 0 9px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: rgba(244, 244, 245, 0.8);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1;
  cursor: pointer;
  white-space: nowrap;
  transition: background 160ms cubic-bezier(0.22, 1, 0.36, 1),
    color 160ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 190ms cubic-bezier(0.34, 1.45, 0.64, 1);
}

.fp-pill-auto:hover {
  background: rgba(255, 255, 255, 0.1);
  color: #ffffff;
}

.fp-pill-auto:active {
  transform: scale(0.95);
}

.fp-pill-auto[data-active="true"] {
  color: #ffffff;
}

.fp-switch-track {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 28px;
  height: 16px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.14);
  flex-shrink: 0;
  box-sizing: border-box;
  transition: background 190ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 190ms cubic-bezier(0.22, 1, 0.36, 1);
}

.fp-pill-auto[data-active="true"] .fp-switch-track {
  background: #f4f4f5;
  border-color: #f4f4f5;
}

.fp-switch-thumb {
  position: absolute;
  top: 1px;
  left: 1px;
  width: 12px;
  height: 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.76);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.26);
  transition: transform 230ms cubic-bezier(0.34, 1.45, 0.64, 1),
    width 150ms cubic-bezier(0.22, 1, 0.36, 1),
    background 170ms cubic-bezier(0.22, 1, 0.36, 1);
}

.fp-pill-auto[data-active="true"] .fp-switch-thumb {
  transform: translateX(12px);
  background: #09090b;
}

.fp-pill-auto:active .fp-switch-thumb {
  width: 14px;
}

.fp-pill-auto[data-active="true"]:active .fp-switch-thumb {
  transform: translateX(10px);
}

@media (prefers-reduced-motion: reduce) {
  .fp-shorts-pill,
  .fp-pill-pip,
  .fp-pill-auto,
  .fp-switch-track,
  .fp-switch-thumb {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
`;

function createFloatPaneMark(doc: Document): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 128 128');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const frame = doc.createElementNS(ns, 'path');
  frame.setAttribute('d', 'M64 23 H40 C31.2 23 24 30.2 24 39 V80 H76');
  frame.setAttribute('stroke', 'currentColor');
  frame.setAttribute('stroke-width', '11');
  frame.setAttribute('stroke-linecap', 'round');
  frame.setAttribute('stroke-linejoin', 'round');

  const dot = doc.createElementNS(ns, 'circle');
  dot.setAttribute('cx', '24');
  dot.setAttribute('cy', '102');
  dot.setAttribute('r', '7.5');
  dot.setAttribute('fill', 'currentColor');

  const pipRect = doc.createElementNS(ns, 'rect');
  pipRect.setAttribute('x', '56');
  pipRect.setAttribute('y', '16');
  pipRect.setAttribute('width', '53');
  pipRect.setAttribute('height', '44');
  pipRect.setAttribute('rx', '13');
  pipRect.setAttribute('fill', 'currentColor');

  const playTri = doc.createElementNS(ns, 'path');
  playTri.setAttribute('d', 'M77.44 31.19 L89.31 38 L77.44 44.81 Z');
  playTri.setAttribute('fill', 'var(--fp-cutout, #0e0f13)');

  svg.append(frame, dot, pipRect, playTri);
  return svg;
}

/**
 * Common on-page floating control injected automatically when YouTube Shorts or
 * Instagram Reels is detected. Docks inside YouTube's top masthead beside + Create
 * (never blocking the Comments close button) and in Instagram's open top-right corner,
 * with smooth drag-to-reposition support.
 */
export class ShortsOverlayPill {
  private host: HTMLDivElement | null = null;
  private pillEl: HTMLDivElement | null = null;
  private pipBtn: HTMLButtonElement | null = null;
  private pipLabelEl: HTMLSpanElement | null = null;
  private autoBtn: HTMLButtonElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private settleTimer: number | null = null;
  private customPos: { left: number; top: number } | null = null;
  private suppressNextClick = false;
  private state: ShortsOverlayState = {
    platform: null,
    enabled: false,
    autoScroll: false,
    pipActive: false,
  };

  private readonly onFullscreenChange = () => {
    if (!this.host) return;
    this.host.dataset.hidden = this.doc.fullscreenElement ? 'true' : 'false';
  };

  private readonly onWindowResize = () => {
    this.syncPosition();
  };

  constructor(
    private readonly doc: Document,
    private readonly callbacks: ShortsOverlayCallbacks,
    private readonly win: Window = doc.defaultView ?? window,
  ) {}

  isMounted(): boolean {
    return Boolean(this.host && this.host.isConnected);
  }

  getHost(): HTMLDivElement | null {
    return this.host;
  }

  update(next: ShortsOverlayState): void {
    const platformChanged = this.state.platform !== next.platform;
    this.state = { ...next };

    if (!next.platform || !next.enabled) {
      this.unmount();
      return;
    }

    if (platformChanged) {
      this.customPos = null;
    }

    if (!this.isMounted()) {
      this.mount(next.platform);
    }

    if (!this.host || !this.pipBtn || !this.pipLabelEl || !this.autoBtn) return;

    this.host.dataset.platform = next.platform;
    this.host.dataset.hidden = this.doc.fullscreenElement ? 'true' : 'false';

    const clipNoun = next.platform === 'youtube-shorts' ? 'Short' : 'Reel';
    const floating = next.pipActive;
    this.pipBtn.dataset.floating = floating ? 'true' : 'false';
    this.pipBtn.style.setProperty('--fp-cutout', floating ? '#f4f4f5' : '#0e0f13');
    this.pipLabelEl.textContent = floating ? 'Return' : 'Float';
    this.pipBtn.title = floating
      ? 'Return to tab'
      : `Float ${clipNoun} in Picture-in-Picture (Alt+P)`;
    this.pipBtn.setAttribute('aria-label', this.pipBtn.title);

    const autoOn = Boolean(next.autoScroll);
    this.autoBtn.dataset.active = autoOn ? 'true' : 'false';
    this.autoBtn.setAttribute('aria-checked', autoOn ? 'true' : 'false');
    this.autoBtn.title = autoOn
      ? `Auto-Scroll ON (click to pause automatic ${clipNoun} scrolling)`
      : `Auto-Scroll OFF (automatically scroll to next ${clipNoun} when finished)`;
    this.autoBtn.setAttribute('aria-label', this.autoBtn.title);

    this.syncPosition();
  }

  syncPosition(): void {
    if (!this.host) return;
    if (this.customPos) {
      const clamped = this.clampToViewport(this.customPos.left, this.customPos.top);
      this.customPos = clamped;
      this.applyHostPosition({ top: clamped.top, left: clamped.left, right: null, bottom: null });
      return;
    }
    this.applyHostPosition(this.computeAutoPosition());
  }

  unmount(): void {
    this.doc.removeEventListener('fullscreenchange', this.onFullscreenChange);
    this.win.removeEventListener('resize', this.onWindowResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.settleTimer !== null) {
      this.win.clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
    this.host?.remove();
    this.host = null;
    this.pillEl = null;
    this.pipBtn = null;
    this.pipLabelEl = null;
    this.autoBtn = null;
    this.customPos = null;
  }

  private clampToViewport(left: number, top: number): { left: number; top: number } {
    const vw = this.win.innerWidth || 1280;
    const vh = this.win.innerHeight || 800;
    const rect = this.pillEl?.getBoundingClientRect();
    const pillW = Math.max(120, Math.round(rect?.width || 156));
    const pillH = Math.max(32, Math.round(rect?.height || 36));
    return {
      left: Math.max(8, Math.min(vw - pillW - 8, Math.round(left))),
      top: Math.max(8, Math.min(vh - pillH - 8, Math.round(top))),
    };
  }

  private computeAutoPosition(): PillPosition {
    if (this.state.platform === 'youtube-shorts') {
      const masthead = this.doc.querySelector<HTMLElement>('ytd-masthead, #masthead-container');
      const endEl = this.doc.querySelector<HTMLElement>('ytd-masthead #end, #masthead #end');
      const centerEl = this.doc.querySelector<HTMLElement>('ytd-masthead #center, #masthead #center');
      const vw = this.win.innerWidth || 1280;
      const rect = this.pillEl?.getBoundingClientRect();
      const pillW = Math.max(140, Math.round(rect?.width || 156));
      const pillH = Math.max(32, Math.round(rect?.height || 36));

      if (masthead && endEl) {
        const mRect = masthead.getBoundingClientRect();
        const endRect = endEl.getBoundingClientRect();
        const centerRect = centerEl?.getBoundingClientRect();
        if (mRect.height >= 40 && endRect.width > 0 && endRect.left > 0) {
          const gapRight = Math.max(16, Math.round(vw - endRect.left + 12));
          const pillLeft = vw - gapRight - pillW;
          const minLeft = centerRect && centerRect.width > 0 ? centerRect.right + 8 : 220;
          if (pillLeft >= minLeft) {
            const top = Math.max(4, Math.round(mRect.top + (mRect.height - pillH) / 2));
            return { top, right: gapRight, bottom: null, left: null };
          }
          // Narrow viewport: masthead gap is tight; sit cleanly at bottom-left clear of Comments & arrows
          return { top: null, right: null, bottom: 16, left: 16 };
        }
      }
      // Safe masthead fallback before #end finishes hydrating
      return { top: 10, right: 240, bottom: null, left: null };
    }

    // Instagram Reels: top-right corner stays completely clear of Reels, Comments, arrows, and Messages pill
    return { top: 18, right: 20, bottom: null, left: null };
  }

  private applyHostPosition(pos: PillPosition): void {
    if (!this.host) return;
    this.host.style.top = pos.top !== null ? `${pos.top}px` : 'auto';
    this.host.style.right = pos.right !== null ? `${pos.right}px` : 'auto';
    this.host.style.bottom = pos.bottom !== null ? `${pos.bottom}px` : 'auto';
    this.host.style.left = pos.left !== null ? `${pos.left}px` : 'auto';
  }

  private attachDragHandlers(pill: HTMLDivElement): void {
    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let originLeft = 0;
    let originTop = 0;
    let dragged = false;

    const onPointerMove = (ev: PointerEvent) => {
      if (pointerId === null || ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!dragged && Math.hypot(dx, dy) < 6) return;

      if (!dragged) {
        dragged = true;
        pill.dataset.dragging = 'true';
        try {
          pill.setPointerCapture(ev.pointerId);
        } catch {
          // Ignore pointer capture error in synthetic environments
        }
      }

      const clamped = this.clampToViewport(originLeft + dx, originTop + dy);
      this.customPos = clamped;
      this.applyHostPosition({ top: clamped.top, left: clamped.left, right: null, bottom: null });
    };

    const finishDrag = (ev: PointerEvent) => {
      if (pointerId === null || ev.pointerId !== pointerId) return;
      pointerId = null;
      this.win.removeEventListener('pointermove', onPointerMove);
      this.win.removeEventListener('pointerup', finishDrag);
      this.win.removeEventListener('pointercancel', finishDrag);
      pill.dataset.dragging = 'false';

      if (dragged) {
        this.suppressNextClick = true;
        this.win.setTimeout(() => {
          this.suppressNextClick = false;
        }, 0);
        try {
          pill.releasePointerCapture(ev.pointerId);
        } catch {
          // Ignore
        }
      }
      dragged = false;
    };

    pill.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      if (ev.button !== 0) return;
      const rect = pill.getBoundingClientRect();
      pointerId = ev.pointerId;
      startX = ev.clientX;
      startY = ev.clientY;
      originLeft = rect.left;
      originTop = rect.top;
      dragged = false;
      this.win.addEventListener('pointermove', onPointerMove);
      this.win.addEventListener('pointerup', finishDrag);
      this.win.addEventListener('pointercancel', finishDrag);
    });
  }

  private observeYouTubeMasthead(allowRetry = true): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.state.platform !== 'youtube-shorts') return;

    const RO = (this.win as Window & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    if (typeof RO === 'function') {
      const endEl = this.doc.querySelector<HTMLElement>('ytd-masthead #end, #masthead #end');
      const centerEl = this.doc.querySelector<HTMLElement>('ytd-masthead #center, #masthead #center');
      if (endEl || centerEl) {
        this.resizeObserver = new RO(() => this.syncPosition());
        if (endEl) this.resizeObserver.observe(endEl);
        if (centerEl) this.resizeObserver.observe(centerEl);
      }
    }

    if (this.settleTimer !== null) {
      this.win.clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
    if (allowRetry) {
      this.settleTimer = this.win.setTimeout(() => {
        this.settleTimer = null;
        if (!this.resizeObserver) {
          this.observeYouTubeMasthead(false);
        }
        this.syncPosition();
      }, 450);
    }
  }

  private mount(platform: ShortsPlatform): void {
    const existing = this.doc.getElementById(SHORTS_OVERLAY_HOST_ID);
    existing?.remove();

    const host = this.doc.createElement('div');
    host.id = SHORTS_OVERLAY_HOST_ID;
    host.dataset.platform = platform;
    host.dataset.hidden = this.doc.fullscreenElement ? 'true' : 'false';

    const shadow = host.attachShadow({ mode: 'open' });

    const style = this.doc.createElement('style');
    style.textContent = OVERLAY_STYLES;

    const pill = this.doc.createElement('div');
    pill.className = 'fp-shorts-pill';
    pill.setAttribute('role', 'region');
    pill.setAttribute('aria-label', 'FloatPane Shorts and Reels controls');

    // Prevent host page click/pointer listeners from capturing pill interactions
    const stopProp = (ev: Event) => ev.stopPropagation();
    pill.addEventListener('mousedown', stopProp);
    pill.addEventListener('click', stopProp);
    this.attachDragHandlers(pill);

    const pipBtn = this.doc.createElement('button');
    pipBtn.type = 'button';
    pipBtn.className = 'fp-pill-pip';
    const pipMark = createFloatPaneMark(this.doc);
    const pipLabel = this.doc.createElement('span');
    pipLabel.textContent = 'Float';
    pipBtn.append(pipMark, pipLabel);
    pipBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (this.suppressNextClick) return;
      if (ev.detail > 0) pipBtn.blur();
      void this.callbacks.onTogglePiP();
    });

    const divider = this.doc.createElement('span');
    divider.className = 'fp-pill-divider';
    divider.setAttribute('aria-hidden', 'true');

    const autoBtn = this.doc.createElement('button');
    autoBtn.type = 'button';
    autoBtn.className = 'fp-pill-auto';
    autoBtn.setAttribute('role', 'switch');
    autoBtn.setAttribute('aria-checked', 'false');
    autoBtn.dataset.active = 'false';

    const autoLabel = this.doc.createElement('span');
    autoLabel.textContent = 'Auto';

    const switchTrack = this.doc.createElement('span');
    switchTrack.className = 'fp-switch-track';
    switchTrack.setAttribute('aria-hidden', 'true');

    const switchThumb = this.doc.createElement('span');
    switchThumb.className = 'fp-switch-thumb';
    switchTrack.appendChild(switchThumb);

    autoBtn.append(autoLabel, switchTrack);
    autoBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (this.suppressNextClick) return;
      if (ev.detail > 0) autoBtn.blur();
      const next = !this.state.autoScroll;
      // Optimistically animate the spring switch immediately on click
      this.update({ ...this.state, autoScroll: next });
      void this.callbacks.onToggleAutoScroll(next);
    });

    pill.append(pipBtn, divider, autoBtn);
    shadow.append(style, pill);

    const mountTarget = this.doc.body ?? this.doc.documentElement;
    mountTarget?.appendChild(host);

    this.doc.addEventListener('fullscreenchange', this.onFullscreenChange);
    this.win.addEventListener('resize', this.onWindowResize);

    this.host = host;
    this.pillEl = pill;
    this.pipBtn = pipBtn;
    this.pipLabelEl = pipLabel;
    this.autoBtn = autoBtn;

    this.syncPosition();
    this.observeYouTubeMasthead();
  }
}
