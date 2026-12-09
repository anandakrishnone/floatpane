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

const OVERLAY_STYLES = `
:host {
  all: initial;
  position: fixed;
  top: 72px;
  right: 20px;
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
  animation: fp-shorts-pill-in 210ms cubic-bezier(0.22, 1, 0.36, 1) both;
  transition: border-color 180ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 180ms cubic-bezier(0.22, 1, 0.36, 1),
    background 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.fp-shorts-pill:hover {
  background: rgba(14, 15, 19, 0.94);
  border-color: rgba(255, 255, 255, 0.22);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.34), 0 1px 3px rgba(0, 0, 0, 0.24);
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
 * Instagram Reels is detected. Provides one-click Portrait PiP and an animated
 * Auto-Scroll toggle switch that works both on-page and inside PiP.
 */
export class ShortsOverlayPill {
  private host: HTMLDivElement | null = null;
  private pipBtn: HTMLButtonElement | null = null;
  private pipLabelEl: HTMLSpanElement | null = null;
  private autoBtn: HTMLButtonElement | null = null;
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

  constructor(
    private readonly doc: Document,
    private readonly callbacks: ShortsOverlayCallbacks,
  ) {}

  isMounted(): boolean {
    return Boolean(this.host && this.host.isConnected);
  }

  getHost(): HTMLDivElement | null {
    return this.host;
  }

  update(next: ShortsOverlayState): void {
    this.state = { ...next };

    if (!next.platform || !next.enabled) {
      this.unmount();
      return;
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
  }

  unmount(): void {
    this.doc.removeEventListener('fullscreenchange', this.onFullscreenChange);
    this.host?.remove();
    this.host = null;
    this.pipBtn = null;
    this.pipLabelEl = null;
    this.autoBtn = null;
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
    pill.addEventListener('pointerdown', stopProp);
    pill.addEventListener('mousedown', stopProp);
    pill.addEventListener('click', stopProp);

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

    this.host = host;
    this.pipBtn = pipBtn;
    this.pipLabelEl = pipLabel;
    this.autoBtn = autoBtn;
  }
}
