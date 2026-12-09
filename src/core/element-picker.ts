import { describeElement } from '../shared/dom';

const PICKER_HOST_ID = 'floatpane-element-picker-host';

const PICKER_STYLES = `
:host {
  all: initial;
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  pointer-events: none;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", sans-serif;
  -webkit-font-smoothing: antialiased;
}

@keyframes fp-pill-pop {
  from {
    opacity: 0;
    transform: translateY(4px) scale(0.96);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.fp-highlight {
  position: fixed;
  box-sizing: border-box;
  border: 1.5px dashed #101114;
  border-radius: 10px;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.86), 0 10px 26px rgba(15, 17, 21, 0.16);
  transition: top 90ms cubic-bezier(0.22, 1, 0.36, 1), left 90ms cubic-bezier(0.22, 1, 0.36, 1),
    width 90ms cubic-bezier(0.22, 1, 0.36, 1), height 90ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 160ms ease, box-shadow 160ms ease;
  pointer-events: none;
}

@media (prefers-color-scheme: dark) {
  .fp-highlight {
    border-color: #f4f6fa;
    box-shadow: 0 0 0 2px rgba(15, 17, 21, 0.78), 0 10px 26px rgba(0, 0, 0, 0.34);
  }
}

.fp-highlight[data-iframe="true"] {
  border-color: #f59e0b;
  box-shadow: 0 0 0 2px rgba(28, 22, 11, 0.8), 0 10px 26px rgba(245, 158, 11, 0.22);
}

.fp-inline-bar {
  position: absolute;
  top: -30px;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  pointer-events: none;
  animation: fp-pill-pop 160ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.fp-highlight[data-pill-pos="below"] .fp-inline-bar {
  top: calc(100% + 6px);
}

.fp-highlight[data-pill-pos="inside"] .fp-inline-bar {
  top: 6px;
  left: 6px;
  right: 6px;
}

.fp-inline-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 3.5px 9px;
  border-radius: 999px;
  background: rgba(15, 15, 18, 0.94);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: #f4f4f5;
  border: 1px solid rgba(255, 255, 255, 0.13);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28);
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fp-highlight[data-iframe="true"] .fp-inline-badge {
  background: rgba(28, 22, 11, 0.96);
  border-color: rgba(245, 158, 11, 0.55);
  color: #fcd34d;
}

.fp-tag-name {
  font-family: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fp-tag-dims {
  font-family: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace;
  opacity: 0.6;
  font-weight: 500;
  flex-shrink: 0;
}

.fp-tag-warn {
  color: #fbbf24;
  font-weight: 600;
  flex-shrink: 0;
}

.fp-inline-keys {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 7px;
  border-radius: 999px;
  background: rgba(15, 15, 18, 0.92);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: rgba(244, 244, 245, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.13);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25);
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
  pointer-events: auto;
}

.fp-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 15px;
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: #ffffff;
  font-size: 9px;
  font-weight: 600;
}

.fp-cancel-btn {
  border: none;
  background: transparent;
  color: rgba(244, 246, 250, 0.78);
  font: inherit;
  padding: 0 2px;
  cursor: pointer;
  transition: color 130ms ease, transform 140ms cubic-bezier(0.34, 1.45, 0.64, 1);
}

.fp-cancel-btn:hover {
  color: #ffffff;
}

.fp-cancel-btn:active {
  transform: scale(0.9);
}

.fp-start-whisper {
  position: fixed;
  bottom: 18px;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(15, 15, 18, 0.92);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.13);
  color: #f4f4f5;
  font-size: 11px;
  font-weight: 500;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
  pointer-events: auto;
  white-space: nowrap;
  animation: fp-pill-pop 200ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

@media (prefers-reduced-motion: reduce) {
  .fp-highlight,
  .fp-inline-bar,
  .fp-start-whisper,
  .fp-cancel-btn {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
`;

export class ElementPicker {
  private active = false;
  private host: HTMLDivElement | null = null;
  private highlightBox: HTMLDivElement | null = null;
  private tagNameEl: HTMLSpanElement | null = null;
  private tagDimsEl: HTMLSpanElement | null = null;
  private tagWarnEl: HTMLSpanElement | null = null;
  private keysChipEl: HTMLDivElement | null = null;
  private startWhisperEl: HTMLDivElement | null = null;
  private currentTarget: HTMLElement | null = null;
  private childStack: HTMLElement[] = [];
  private resolver: ((el: HTMLElement | null) => void) | null = null;

  constructor(
    private readonly doc: Document = document,
    private readonly win: Window = window,
  ) {}

  isActive(): boolean {
    return this.active;
  }

  getCurrentTarget(): HTMLElement | null {
    return this.currentTarget;
  }

  start(): Promise<HTMLElement | null> {
    if (this.active) {
      this.cancel();
    }

    return new Promise<HTMLElement | null>((resolve) => {
      this.active = true;
      this.resolver = resolve;
      this.currentTarget = null;
      this.childStack = [];

      this.mountOverlay();
      this.doc.addEventListener('mousemove', this.onMouseMove, true);
      this.doc.addEventListener('click', this.onClick, true);
      this.doc.addEventListener('contextmenu', this.onContextMenu, true);
      this.doc.addEventListener('keydown', this.onKeyDown, true);
      this.doc.addEventListener('wheel', this.onWheel, { capture: true, passive: false });
    });
  }

  cancel(): void {
    if (!this.active) return;
    this.finish(null);
  }

  stepToParent(): boolean {
    const cur = this.currentTarget;
    if (!cur) return false;
    const parent = cur.parentElement;
    if (!parent || parent === this.doc.documentElement || parent === this.doc.body) {
      return false;
    }
    this.childStack.push(cur);
    this.setTarget(parent);
    return true;
  }

  stepToChild(): boolean {
    const prev = this.childStack.pop();
    if (!prev || !prev.isConnected) return false;
    this.setTarget(prev);
    return true;
  }

  private mountOverlay(): void {
    const existing = this.doc.getElementById(PICKER_HOST_ID);
    existing?.remove();

    const host = this.doc.createElement('div');
    host.id = PICKER_HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });

    const style = this.doc.createElement('style');
    style.textContent = PICKER_STYLES;

    const highlight = this.doc.createElement('div');
    highlight.className = 'fp-highlight';
    highlight.style.display = 'none';

    const inlineBar = this.doc.createElement('div');
    inlineBar.className = 'fp-inline-bar';

    const badge = this.doc.createElement('span');
    badge.className = 'fp-inline-badge';

    const tagName = this.doc.createElement('span');
    tagName.className = 'fp-tag-name';

    const tagDims = this.doc.createElement('span');
    tagDims.className = 'fp-tag-dims';

    const tagWarn = this.doc.createElement('span');
    tagWarn.className = 'fp-tag-warn';
    tagWarn.style.display = 'none';

    badge.append(tagName, tagDims, tagWarn);

    const keysChip = this.doc.createElement('div');
    keysChip.className = 'fp-inline-keys';

    const arrowsKbd = this.doc.createElement('span');
    arrowsKbd.className = 'fp-kbd';
    arrowsKbd.textContent = '↑↓';

    const cancelBtn = this.doc.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'fp-cancel-btn';
    cancelBtn.title = 'Cancel picking (Esc)';
    cancelBtn.textContent = 'Esc';
    cancelBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cancel();
    });

    keysChip.append(arrowsKbd, cancelBtn);
    inlineBar.append(badge, keysChip);
    highlight.appendChild(inlineBar);

    // Subtle start whisper shown only until the user hovers a target element
    const startWhisper = this.doc.createElement('div');
    startWhisper.className = 'fp-start-whisper';
    const startText = this.doc.createElement('span');
    startText.textContent = 'Click any element to float';
    const startEsc = this.doc.createElement('button');
    startEsc.type = 'button';
    startEsc.className = 'fp-cancel-btn';
    startEsc.textContent = 'Esc';
    startEsc.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cancel();
    });
    startWhisper.append(startText, startEsc);

    shadow.append(style, highlight, startWhisper);
    (this.doc.body ?? this.doc.documentElement).appendChild(host);

    this.host = host;
    this.highlightBox = highlight;
    this.tagNameEl = tagName;
    this.tagDimsEl = tagDims;
    this.tagWarnEl = tagWarn;
    this.keysChipEl = keysChip;
    this.startWhisperEl = startWhisper;
  }

  private setTarget(el: HTMLElement | null): void {
    this.currentTarget = el;
    if (!this.highlightBox || !this.tagNameEl || !this.tagDimsEl || !this.tagWarnEl) return;

    if (!el || el === this.host || this.host?.contains(el)) {
      this.highlightBox.style.display = 'none';
      if (this.startWhisperEl) this.startWhisperEl.style.display = 'inline-flex';
      return;
    }

    if (this.startWhisperEl) this.startWhisperEl.style.display = 'none';

    const rect = el.getBoundingClientRect();
    const top = Math.max(0, rect.top);
    const left = Math.max(0, rect.left);
    const width = Math.max(0, rect.width);
    const height = Math.max(0, rect.height);

    this.highlightBox.style.display = 'block';
    this.highlightBox.style.top = `${top}px`;
    this.highlightBox.style.left = `${left}px`;
    this.highlightBox.style.width = `${width}px`;
    this.highlightBox.style.height = `${height}px`;

    // Smart inline pill placement so it never clips off the top of the viewport
    const viewH = this.win.innerHeight || 800;
    if (top >= 34) {
      this.highlightBox.dataset.pillPos = 'above';
    } else if (top + height + 34 <= viewH) {
      this.highlightBox.dataset.pillPos = 'below';
    } else {
      this.highlightBox.dataset.pillPos = 'inside';
    }

    if (this.keysChipEl) {
      this.keysChipEl.style.display = width > 0 && width < 220 ? 'none' : 'inline-flex';
    }

    const hasIframe = el.tagName === 'IFRAME' || Boolean(el.querySelector('iframe'));
    this.highlightBox.dataset.iframe = String(hasIframe);

    this.tagNameEl.textContent = describeElement(el);
    this.tagDimsEl.textContent = `${Math.round(width)} × ${Math.round(height)}`;

    if (hasIframe) {
      this.tagWarnEl.textContent = '· iframe may reload';
      this.tagWarnEl.style.display = 'inline';
    } else {
      this.tagWarnEl.style.display = 'none';
    }
  }

  private onMouseMove = (event: MouseEvent): void => {
    const raw = this.doc.elementFromPoint(event.clientX, event.clientY) ?? (event.target as Element | null);
    if (!(raw instanceof HTMLElement)) return;
    if (raw === this.host || this.host?.contains(raw)) return;
    if (raw === this.doc.documentElement || raw === this.doc.body) return;

    if (raw !== this.currentTarget) {
      this.childStack = [];
      this.setTarget(raw);
    }
  };

  private onClick = (event: MouseEvent): void => {
    if (this.host && event.composedPath().includes(this.host)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    const target = this.currentTarget ?? (event.target instanceof HTMLElement ? event.target : null);
    this.finish(target);
  };

  private onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    this.cancel();
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.cancel();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      this.stepToParent();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      this.stepToChild();
    } else if (event.key === 'Enter' && this.currentTarget) {
      event.preventDefault();
      event.stopPropagation();
      this.finish(this.currentTarget);
    }
  };

  private onWheel = (event: WheelEvent): void => {
    if (!this.currentTarget) return;
    event.preventDefault();
    if (event.deltaY < 0) {
      this.stepToParent();
    } else if (event.deltaY > 0) {
      this.stepToChild();
    }
  };

  private finish(result: HTMLElement | null): void {
    this.active = false;
    this.doc.removeEventListener('mousemove', this.onMouseMove, true);
    this.doc.removeEventListener('click', this.onClick, true);
    this.doc.removeEventListener('contextmenu', this.onContextMenu, true);
    this.doc.removeEventListener('keydown', this.onKeyDown, true);
    this.doc.removeEventListener('wheel', this.onWheel, true);

    this.host?.remove();
    this.host = null;
    this.highlightBox = null;
    this.tagNameEl = null;
    this.tagDimsEl = null;
    this.tagWarnEl = null;
    this.keysChipEl = null;
    this.startWhisperEl = null;
    this.currentTarget = null;
    this.childStack = [];

    const resolve = this.resolver;
    this.resolver = null;
    resolve?.(result);
  }
}
