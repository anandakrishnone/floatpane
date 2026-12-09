import type { AdapterContext, AdapterSession, SiteAdapter, WidgetPreset } from '../types/adapter';
import { queryFirst } from '../shared/dom';
import { extractPageTitle } from './base';

interface ProductivitySiteRule {
  label: string;
  hosts: readonly string[];
  presets: readonly WidgetPreset[];
}

function queryVisibleFirst(doc: Document, selectors: readonly string[]): HTMLElement | null {
  for (const sel of selectors) {
    const matches = doc.querySelectorAll<HTMLElement>(sel);
    for (const el of matches) {
      const rect = el.getBoundingClientRect();
      if (rect.height > 40 && rect.width > 40) return el;
    }
  }
  return queryFirst<HTMLElement>(doc, selectors);
}

const PRODUCTIVITY_RULES: readonly ProductivitySiteRule[] = [
  {
    label: 'ChatGPT',
    hosts: ['chatgpt.com', 'chat.openai.com'],
    presets: [
      {
        id: 'ai-chat-thread',
        label: 'Chat Thread',
        description: 'Float the active ChatGPT conversation & composer',
        resolve: (doc) => queryFirst<HTMLElement>(doc, ['main', '[role="presentation"] main']),
      },
    ],
  },
  {
    label: 'Claude',
    hosts: ['claude.ai'],
    presets: [
      {
        id: 'ai-chat-thread',
        label: 'Claude Conversation',
        description: 'Float the active Claude thread alongside your editor',
        resolve: (doc) => queryVisibleFirst(doc, ['[data-testid="chat-thread"]', 'main']),
      },
    ],
  },
  {
    label: 'Gemini',
    hosts: ['gemini.google.com'],
    presets: [
      {
        id: 'ai-chat-thread',
        label: 'Gemini Thread',
        description: 'Float the active Gemini conversation panel',
        resolve: (doc) => queryFirst<HTMLElement>(doc, ['chat-window', 'main']),
      },
    ],
  },
  {
    label: 'GitHub',
    hosts: ['github.com'],
    presets: [
      {
        id: 'github-readme-or-code',
        label: 'Code / README / PR',
        description: 'Float the active README, file viewer, or PR conversation',
        resolve: (doc) =>
          queryVisibleFirst(doc, [
            '#readme',
            'article.markdown-body',
            '#discussion_bucket',
            '[data-testid="code-view"]',
            'main',
          ]),
      },
    ],
  },
  {
    label: 'MDN Docs',
    hosts: ['developer.mozilla.org'],
    presets: [
      {
        id: 'docs-article',
        label: 'MDN Article',
        description: 'Float the MDN reference documentation panel',
        resolve: (doc) => queryFirst<HTMLElement>(doc, ['article.main-page-content', 'main']),
      },
    ],
  },
  {
    label: 'Notion',
    hosts: ['notion.so', 'www.notion.so'],
    presets: [
      {
        id: 'notion-page',
        label: 'Notion Page',
        description: 'Float the current Notion document',
        resolve: (doc) => queryFirst<HTMLElement>(doc, ['.notion-page-content', 'main']),
      },
    ],
  },
  {
    label: 'Linear',
    hosts: ['linear.app'],
    presets: [
      {
        id: 'linear-view',
        label: 'Issue / Board View',
        description: 'Float the active Linear issue or sprint list',
        resolve: (doc) => queryFirst<HTMLElement>(doc, ['main', '[role="main"]']),
      },
    ],
  },
  {
    label: 'Pomodoro Timer',
    hosts: ['pomofocus.io', 'pomodor.app', 'tomato-timer.com'],
    presets: [
      {
        id: 'pomodoro-timer',
        label: 'Focus Timer',
        description: 'Keep your Pomodoro countdown floating on top',
        resolve: (doc) =>
          queryFirst<HTMLElement>(doc, ['#timer', '.timer', '[class*="timer" i]', 'main']),
      },
    ],
  },
];

export function matchProductivityRule(url: URL): ProductivitySiteRule | null {
  const host = url.hostname.toLowerCase();
  return (
    PRODUCTIVITY_RULES.find((rule) =>
      rule.hosts.some((h) => host === h || host.endsWith(`.${h}`)),
    ) ?? null
  );
}

export const productivityAdapter: SiteAdapter = {
  id: 'productivity',
  name: 'Productivity & AI Chats',
  category: 'productivity',
  description:
    'One-click DOM pop-out presets for ChatGPT, Claude, Gemini, GitHub, MDN, Notion, Linear, and Pomodoro timers.',
  priority: 70,

  matches(url: URL): boolean {
    return matchProductivityRule(url) !== null;
  },

  getPresets(_doc: Document, url: URL): WidgetPreset[] {
    const rule = matchProductivityRule(url);
    return rule ? [...rule.presets] : [];
  },

  createSession(ctx: AdapterContext): AdapterSession | null {
    const rule = matchProductivityRule(ctx.url);
    if (!rule) return null;

    const targetPreset =
      (ctx.presetId ? rule.presets.find((p) => p.id === ctx.presetId) : null) ?? rule.presets[0];
    if (!targetPreset) return null;

    const target = targetPreset.resolve(ctx.doc);
    if (!target) return null;

    const isTimer = targetPreset.id === 'pomodoro-timer';

    return {
      adapterId: 'productivity',
      presentation: 'reparent-element',
      title: extractPageTitle(ctx.doc, `${rule.label} · ${targetPreset.label}`),
      targetElement: target,
      preservePageStyles: true,
      defaultSize: isTimer ? { width: 340, height: 280 } : { width: 460, height: 580 },
    };
  },
};
