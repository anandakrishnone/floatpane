import { getTextTrimmed, queryFirst } from '../shared/dom';

export interface DomSubtitleObserverOptions {
  win?: Window;
  getRoot?: () => ParentNode | null;
  getToggleElement?: () => Element | null;
  isEnabled?: () => boolean;
}

type CheckVisEl = Element & {
  checkVisibility?: (options?: {
    checkOpacity?: boolean;
    checkVisibilityCSS?: boolean;
  }) => boolean;
};

function isCaptionNodeHidden(el: Element, win: Window): boolean {
  const checkVis = (el as CheckVisEl).checkVisibility;
  if (typeof checkVis === 'function') {
    try {
      return !checkVis.call(el, { checkOpacity: true, checkVisibilityCSS: true });
    } catch {
      // Fall through to single-pass ancestor check
    }
  }

  let node: Element | null = el;
  let checkedSelfVisibility = false;
  while (node) {
    if (node instanceof HTMLElement && (node.hidden || node.hasAttribute('hidden'))) {
      return true;
    }
    try {
      const style = win.getComputedStyle(node);
      if (style.display === 'none' || style.opacity === '0') {
        return true;
      }
      if (!checkedSelfVisibility) {
        checkedSelfVisibility = true;
        if (style.visibility === 'hidden' || style.visibility === 'collapse') {
          return true;
        }
      }
    } catch {
      // Ignore detached style read
    }
    if (node.parentElement) {
      node = node.parentElement;
    } else {
      const root = node.getRootNode?.();
      node = root instanceof ShadowRoot ? root.host : null;
    }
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

    const scopedRoot = options.getRoot?.();
    const observeRoot =
      scopedRoot instanceof Element ? scopedRoot : (doc.body ?? doc.documentElement);
    const isScoped = scopedRoot instanceof Element;

    if (observeRoot) {
      observer.observe(observeRoot, {
        childList: true,
        subtree: true,
        characterData: true,
        ...(isScoped
          ? {
              attributes: true,
              attributeFilter: ['aria-pressed', 'aria-checked', 'hidden', 'style'],
            }
          : {}),
      });
    }

    const toggleEl = options.getToggleElement?.();
    if (toggleEl && (!observeRoot || !observeRoot.contains(toggleEl))) {
      observer.observe(toggleEl, {
        attributes: true,
        attributeFilter: ['aria-pressed', 'aria-checked', 'disabled', 'aria-disabled'],
      });
    }

    const interval = win.setInterval(emitIfChanged, isScoped ? 1000 : 300);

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
