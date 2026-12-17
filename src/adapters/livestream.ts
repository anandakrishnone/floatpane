import type { AdapterContext, AdapterSession, PiPAction, SiteAdapter, WidgetPreset } from '../types/adapter';
import { findBestVideo } from '../core/video-finder';
import { queryFirst, safeClick } from '../shared/dom';
import { extractPageTitle } from './base';

function isLivestreamHost(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return (
    host === 'twitch.tv' ||
    host.endsWith('.twitch.tv') ||
    host === 'kick.com' ||
    host.endsWith('.kick.com')
  );
}

function findStreamChat(doc: Document): HTMLElement | null {
  return queryFirst<HTMLElement>(doc, [
    'section.chat-room',
    '.stream-chat',
    '[data-a-target="right-column-chat-bar"]',
    '#chatroom',
    '[data-testid="chat-room"]',
  ]);
}

export const livestreamAdapter: SiteAdapter = {
  id: 'livestream',
  name: 'Live Streams',
  category: 'livestream',
  description: 'Twitch & Kick — live video paired with a toggleable compact Live Chat drawer inside Document PiP.',
  priority: 85,

  matches(url: URL): boolean {
    return isLivestreamHost(url);
  },

  getPresets(doc: Document): WidgetPreset[] {
    const presets: WidgetPreset[] = [];
    if (findStreamChat(doc)) {
      presets.push({
        id: 'stream-chat',
        label: 'Live Chat Only',
        description: 'Float the live stream chat panel by itself',
        resolve: (d) => findStreamChat(d),
      });
    }
    return presets;
  },

  canAutoPiP(doc: Document): boolean {
    const best = findBestVideo(doc);
    return Boolean(best?.playing);
  },

  createSession(ctx: AdapterContext): AdapterSession | null {
    const { doc, win, presetId, siteConfig } = ctx;

    if (presetId === 'stream-chat') {
      const chat = findStreamChat(doc);
      if (chat) {
        return {
          adapterId: 'livestream',
          presentation: 'reparent-element',
          title: `${extractPageTitle(doc, 'Live Stream')} · Chat`,
          targetElement: chat,
          preservePageStyles: true,
        };
      }
    }

    const best = ctx.bestVideo !== undefined ? ctx.bestVideo : findBestVideo(doc, win);
    if (!best) return null;

    const chatEl = findStreamChat(doc);
    const title = extractPageTitle(doc, 'Live Stream', [
      'h1.tw-title',
      '[data-a-target="stream-title"]',
      'h1',
    ]).replace(/\s*-\s*Twitch$/, '');

    const buildActions = (): PiPAction[] => {
      const actions: PiPAction[] = [];
      const clipBtn = queryFirst<HTMLElement>(doc, [
        'button[data-a-target="player-clip-button"]',
        'button[aria-label*="clip" i]',
      ]);
      if (clipBtn) {
        actions.push({
          id: 'clip',
          label: 'Clip',
          icon: '✂',
          run: () => {
            safeClick(clipBtn);
          },
        });
      }
      return actions;
    };

    return {
      adapterId: 'livestream',
      presentation: siteConfig.preferredMode === 'video' ? 'video-pip-only' : 'reparent-video',
      title,
      targetElement: best.video,
      video: best.video,
      actions: buildActions,
      sidePanel: chatEl
        ? {
            id: 'live-chat',
            label: 'Live Chat',
            element: chatEl,
            defaultOpen: true,
            width: 300,
          }
        : undefined,
      defaultSize: chatEl ? { width: 760, height: 340 } : { width: 480, height: 280 },
    };
  },
};
