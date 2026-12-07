import { describeElement } from '../shared/dom';

const PICKER_HOST_ID = 'floatpane-element-picker-host';

const PICKER_STYLES = `
:host {
  all: initial;
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  pointer-events: none;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}

.fp-highlight {
  position: fixed;
  box-sizing: border-box;
  border: 2px solid #60a5fa;
  background: rgba(59, 130, 246, 0.14);
  border-radius: 6px;
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.7), 0 8px 24px rgba(0, 0, 0, 0.35);
  transition: all 60ms ease-out;
  pointer-events: none;
}

.fp-highlight[data-iframe="true"] {
  border-color: #f59e0b;
  background: rgba(245, 158, 11, 0.14);
}

.fp-hud {
  position: fixed;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(11, 14, 20, 0.94);
  border: 1px solid rgba(96, 165, 250, 0.45);
  color: #f8fafc;
  font-size: 12px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
  pointer-events: auto;
  white-space: nowrap;
}

.fp-hud-tag {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: #93c5fd;
  font-weight: 600;
}

.fp-hud-warn {
  color: #fbbf24;
  font-weight: 600;
}

.fp-hud-hint {
  color: #94a3b8;
  font-size: 11px;
}

.fp-hud-cancel {
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: #f8fafc;
  border-radius: 999px;
  padding: 2px 9px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
`;

export class ElementPicker {
  private active = false;
  private host: HTMLDivElement | null = null;
  private highlightBox: HTMLDivElement | null = null;
  private tagLabel: HTMLSpanElement | null = null;
  private warnLabel: HTMLSpanElement | null = null;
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

    const hud = this.doc.createElement('div');
    hud.className = 'fp-hud';

    const tag = this.doc.createElement('span');
    tag.className = 'fp-hud-tag';
    tag.textContent = 'Hover any element';

    const warn = this.doc.createElement('span');
    warn.className = 'fp-hud-warn';
    warn.style.display = 'none';

    const hint = this.doc.createElement('span');
    hint.className = 'fp-hud-hint';
    hint.textContent = 'Scroll / ↑↓ adjust · Click to float · Esc cancel';

    const cancelBtn = this.doc.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'fp-hud-cancel';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cancel();
    });

    hud.append(tag, warn, hint, cancelBtn);
    shadow.append(style, highlight, hud);
    (this.doc.body ?? this.doc.documentElement).appendChild(host);

    this.host = host;
    this.highlightBox = highlight;
    this.tagLabel = tag;
    this.warnLabel = warn;
  }

  private setTarget(el: HTMLElement | null): void {
    this.currentTarget = el;
    if (!this.highlightBox || !this.tagLabel || !this.warnLabel) return;

    if (!el || el === this.host || this.host?.contains(el)) {
      this.highlightBox.style.display = 'none';
      return;
    }

    const rect = el.getBoundingClientRect();
    this.highlightBox.style.display = 'block';
    this.highlightBox.style.top = `${Math.max(0, rect.top)}px`;
    this.highlightBox.style.left = `${Math.max(0, rect.left)}px`;
    this.highlightBox.style.width = `${Math.max(0, rect.width)}px`;
    this.highlightBox.style.height = `${Math.max(0, rect.height)}px`;

    const hasIframe = el.tagName === 'IFRAME' || Boolean(el.querySelector('iframe'));
    this.highlightBox.dataset.iframe = String(hasIframe);

    const dims = `${Math.round(rect.width)}×${Math.round(rect.height)}`;
    this.tagLabel.textContent = `${describeElement(el)} · ${dims}`;

    if (hasIframe) {
      this.warnLabel.textContent = 'Contains iframe (may reload)';
      this.warnLabel.style.display = 'inline';
    } else {
      this.warnLabel.style.display = 'none';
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
    this.tagLabel = null;
    this.warnLabel = null;
    this.currentTarget = null;
    this.childStack = [];

    const resolve = this.resolver;
    this.resolver = null;
    resolve?.(result);
  }
}
