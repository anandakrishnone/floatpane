export function collectElementsDeep<T extends Element = Element>(
  root: Document | ShadowRoot | Element,
  selector: string,
  maxDepth = 8,
): T[] {
  const results: T[] = [];
  const seen = new Set<Element>();

  const walk = (node: Document | ShadowRoot | Element, depth: number) => {
    if (depth > maxDepth) return;
    try {
      const matched = node.querySelectorAll<T>(selector);
      for (const el of matched) {
        if (!seen.has(el)) {
          seen.add(el);
          results.push(el);
        }
      }
    } catch {
      // Invalid selector or detached root
    }

    let all: NodeListOf<Element> | HTMLCollection | null = null;
    try {
      all = node.querySelectorAll('*');
    } catch {
      all = null;
    }
    if (!all) return;

    for (const child of all) {
      if (child.shadowRoot) {
        walk(child.shadowRoot, depth + 1);
      }
    }
  };

  walk(root, 0);
  return results;
}

export function queryFirst<T extends Element = HTMLElement>(
  root: Document | Element,
  selectors: readonly string[],
): T | null {
  for (const selector of selectors) {
    try {
      const found = root.querySelector<T>(selector);
      if (found) return found;
    } catch {
      // Ignore unsupported pseudo-selectors
    }
  }
  return null;
}

export function isElementVisible(el: Element): boolean {
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 4 && rect.height > 4;
}

export function describeElement(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const id = el.id ? `#${el.id}` : '';
  const classNames =
    typeof el.className === 'string'
      ? el.className
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((c) => `.${c}`)
          .join('')
      : '';
  return `${tag}${id}${classNames}`;
}

export function syncDocumentStyles(sourceDoc: Document, targetDoc: Document): void {
  // Mirror root theme classes & data attributes (Tailwind dark mode, CSS variables, etc.)
  const srcHtml = sourceDoc.documentElement;
  const dstHtml = targetDoc.documentElement;
  if (srcHtml && dstHtml) {
    dstHtml.className = srcHtml.className;
    for (const attr of Array.from(srcHtml.attributes)) {
      if (attr.name.startsWith('data-') || attr.name === 'dir' || attr.name === 'lang') {
        dstHtml.setAttribute(attr.name, attr.value);
      }
    }
    const computedRoot = sourceDoc.defaultView?.getComputedStyle(srcHtml);
    if (computedRoot?.colorScheme) {
      dstHtml.style.colorScheme = computedRoot.colorScheme;
    }
  }

  for (const sheet of Array.from(sourceDoc.styleSheets)) {
    try {
      const rules = Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .join('\n');
      if (rules.trim().length > 0) {
        const styleEl = targetDoc.createElement('style');
        styleEl.dataset.floatpaneSynced = 'inline';
        styleEl.textContent = rules;
        targetDoc.head.appendChild(styleEl);
      }
    } catch {
      // Cross-origin stylesheet: link it directly so the PiP window loads it
      if (sheet.href) {
        const linkEl = targetDoc.createElement('link');
        linkEl.rel = 'stylesheet';
        linkEl.href = sheet.href;
        linkEl.dataset.floatpaneSynced = 'link';
        targetDoc.head.appendChild(linkEl);
      }
    }
  }

  // Copy adoptedStyleSheets where readable
  const adopted = sourceDoc.adoptedStyleSheets;
  if (adopted && adopted.length > 0) {
    for (const sheet of adopted) {
      try {
        const rules = Array.from(sheet.cssRules)
          .map((rule) => rule.cssText)
          .join('\n');
        if (rules.trim().length > 0) {
          const styleEl = targetDoc.createElement('style');
          styleEl.dataset.floatpaneSynced = 'adopted';
          styleEl.textContent = rules;
          targetDoc.head.appendChild(styleEl);
        }
      } catch {
        // Ignore inaccessible constructed stylesheet
      }
    }
  }
}

export function safeClick(el: Element | null | undefined): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  el.click();
  return true;
}

export function getTextTrimmed(el: Element | null | undefined): string {
  return el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}
