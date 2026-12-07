import { getTextTrimmed, queryFirst } from '../shared/dom';

export function createDomSubtitleObserver(
  doc: Document,
  selectors: readonly string[],
): (onChange: (text: string) => void) => () => void {
  return (onChange) => {
    let lastText = '';

    const readText = (): string => {
      const chunks: string[] = [];
      for (const selector of selectors) {
        try {
          const nodes = doc.querySelectorAll(selector);
          if (nodes.length > 0) {
            for (const node of nodes) {
              const t = getTextTrimmed(node);
              if (t && !chunks.includes(t)) {
                chunks.push(t);
              }
            }
            if (chunks.length > 0) break;
          }
        } catch {
          // Ignore invalid selector
        }
      }
      return chunks.join('\n');
    };

    const emitIfChanged = () => {
      const next = readText();
      if (next !== lastText) {
        lastText = next;
        onChange(next);
      }
    };

    emitIfChanged();

    const observer = new MutationObserver(() => {
      emitIfChanged();
    });

    const root = doc.body ?? doc.documentElement;
    if (root) {
      observer.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    const interval = window.setInterval(emitIfChanged, 400);

    return () => {
      observer.disconnect();
      window.clearInterval(interval);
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
