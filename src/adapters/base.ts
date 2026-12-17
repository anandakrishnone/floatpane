import { getTextTrimmed, queryFirst } from '../shared/dom';
import { isElementHidden } from '../core/video-finder';

export interface DomSubtitleObserverOptions {
  win?: Window;
  getRoot?: () => ParentNode | null;
  isEnabled?: () => boolean;
}

function isCaptionNodeHidden(el: Element, win: Window): boolean {
  if (isElementHidden(el, win)) return true;
  let node: Element | null = el;
  while (node) {
    try {
      const style = win.getComputedStyle(node);
      if (style.opacity === '0') return true;
    } catch {
      // Ignore detached style read
    }
    node = node.parentElement;
  }
  return false;
}

export function createDomSubtitleObserver(
  doc: Document,
  selectors: readonly string[],
  options: DomSubtitleObserverOptions = {},
): (onChange: (text: string) => void) => () => void {
  const win = options.win ?? doc.defaultView ?? window;
  return (onChange) => {
    let lastText = '';

    const readText = (): string => {
      if (options.isEnabled && !options.isEnabled()) {
        return '';
      }
      const searchRoot = options.getRoot ? options.getRoot() : doc;
      if (!searchRoot) return '';
      if (searchRoot instanceof Element && isCaptionNodeHidden(searchRoot, win)) {
        return '';
      }

      const lines: string[] = [];
      for (const selector of selectors) {
        try {
          const nodes = searchRoot.querySelectorAll(selector);
          if (nodes.length > 0) {
            for (const node of nodes) {
              if (isCaptionNodeHidden(node, win)) continue;
              const t = getTextTrimmed(node).replace(/\s+/g, ' ');
              if (t && !lines.includes(t)) {
                lines.push(t);
              }
            }
            if (lines.length > 0) break;
          }
        } catch {
          // Ignore invalid selector
        }
      }
      return lines.join('\n');
    };

    const emitIfChanged = () => {
      const next = readText();
      if (next !== lastText) {
        lastText = next;
        onChange(next);
      }
    };

    emitIfChanged();

    let mutationTimer: number | null = null;
    const scheduleEmit = () => {
      if (mutationTimer !== null) return;
      mutationTimer = win.setTimeout(() => {
        mutationTimer = null;
        emitIfChanged();
      }, 40);
    };

    const observer = new MutationObserver(() => {
      scheduleEmit();
    });

    const observeRoot = doc.body ?? doc.documentElement;
    if (observeRoot) {
      observer.observe(observeRoot, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    const interval = win.setInterval(emitIfChanged, 250);

    return () => {
      observer.disconnect();
      if (mutationTimer !== null) {
        win.clearTimeout(mutationTimer);
        mutationTimer = null;
      }
      win.clearInterval(interval);
    };
  };
}

export function isButtonActive(el: Element | null): boolean {
  if (!el) return false;
  const pressed = el.getAttribute('aria-pressed');
  if (pressed === 'true') return true;
  const checked = el.getAttribute('aria-checked');
  if (checked === 'true') return true;
  const isMuted = el.getAttribute('data-is-muted');
  if (isMuted === 'true') return true;
  return false;
}

export function findButtonByAriaPattern(
  doc: Document,
  patterns: readonly RegExp[],
  containerSelector?: string,
): HTMLElement | null {
  const root: ParentNode =
    (containerSelector ? doc.querySelector(containerSelector) : null) ?? doc;
  const buttons = root.querySelectorAll<HTMLElement>('button, [role="button"]');
  for (const btn of buttons) {
    const label = [
      btn.getAttribute('aria-label') ?? '',
      btn.getAttribute('data-tooltip') ?? '',
      btn.getAttribute('title') ?? '',
      btn.textContent ?? '',
    ]
      .join(' ')
      .trim();
    if (!label) continue;
    for (const pattern of patterns) {
      if (pattern.test(label)) {
        return btn;
      }
    }
  }
  return null;
}

export function extractPageTitle(doc: Document, fallback: string, selectors: readonly string[] = []): string {
  if (selectors.length > 0) {
    const el = queryFirst(doc, selectors);
    const txt = getTextTrimmed(el);
    if (txt) return txt;
  }
  return doc.title?.trim() || fallback;
}
