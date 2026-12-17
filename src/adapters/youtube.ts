import type { AdapterContext, AdapterSession, ChapterItem, PiPAction, SiteAdapter, WidgetPreset } from '../types/adapter';
import { findBestVideo, isElementHidden, isVideoPlayable } from '../core/video-finder';
import { getTextTrimmed, queryFirst, safeClick } from '../shared/dom';
import { parseTimecode } from '../shared/time';
import { createDomSubtitleObserver, extractPageTitle, isButtonActive } from './base';

function isYouTubeHost(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  if (host === 'music.youtube.com') return false;
  return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
}

export function extractYouTubeChapters(doc: Document): ChapterItem[] {
  const chapters: ChapterItem[] = [];
  const seen = new Set<number>();

  // Strategy 1: Native YouTube chapter cards in engagement panel
  const items = doc.querySelectorAll('ytd-macro-markers-list-item-renderer');
  for (const item of items) {
    const title = getTextTrimmed(item.querySelector('h4, .macro-markers'));
    const rawTime = getTextTrimmed(item.querySelector('#time, .time'));
    const startSeconds = parseTimecode(rawTime);
    if (title && startSeconds !== null && !seen.has(startSeconds)) {
      seen.add(startSeconds);
      chapters.push({ title, startSeconds });
    }
  }
  if (chapters.length > 0) {
    return chapters.sort((a, b) => a.startSeconds - b.startSeconds);
  }

  // Strategy 2: Timestamp links inside video description (#description-inline-expander)
  const desc = doc.querySelector('#description-inline-expander, #description');
  if (desc) {
    const links = desc.querySelectorAll<HTMLAnchorElement>('a[href*="t="]');
    for (const link of links) {
      const startSeconds = parseTimecode(getTextTrimmed(link));
      if (startSeconds === null || seen.has(startSeconds)) continue;
      const siblingText = (link.nextSibling?.textContent ?? '').replace(/^[\s\-–—:]+/, '').trim();
      const title = siblingText.split('\n')[0]?.trim() || `Chapter ${chapters.length + 1}`;
      seen.add(startSeconds);
      chapters.push({ title, startSeconds });
    }
  }

  return chapters.sort((a, b) => a.startSeconds - b.startSeconds);
}

function isYouTubeWatchPage(url: URL): boolean {
  return (
    url.pathname === '/watch' ||
    url.pathname.startsWith('/live/') ||
    url.pathname.startsWith('/embed/')
  );
}

function getYouTubeLiveChat(doc: Document, win: Window = doc.defaultView ?? window): HTMLElement | null {
  const frame = queryFirst<HTMLElement>(doc, [
    'ytd-live-chat-frame:not([collapsed])',
    '#chat-container ytd-live-chat-frame:not([collapsed])',
  ]);
  if (frame && !isElementHidden(frame, win)) return frame;
  const fallback = doc.querySelector<HTMLElement>('#chat');
  if (
    fallback &&
    !fallback.hasAttribute('collapsed') &&
    !isElementHidden(fallback, win) &&
    fallback.offsetHeight > 40
  ) {
    return fallback;
  }
  return null;
}

export const youtubeAdapter: SiteAdapter = {
  id: 'youtube',
  name: 'YouTube',
  category: 'video',
  description: 'Custom FloatPane PiP with single CC toggle, mirrored captions, volume slider, chapters, speed presets, playlist controls, and Live Chat or Comments pop-out.',
  priority: 80,

  matches(url: URL): boolean {
    return isYouTubeHost(url);
  },

  getPresets(doc: Document, url: URL): WidgetPreset[] {
    const presets: WidgetPreset[] = [];
    const win = doc.defaultView ?? window;
    if (getYouTubeLiveChat(doc, win)) {
      presets.push({
        id: 'yt-live-chat',
        label: 'YouTube Live Chat',
        description: 'Float just the live stream chat panel',
        resolve: (d) => getYouTubeLiveChat(d, d.defaultView ?? window),
      });
    }
    if (isYouTubeWatchPage(url)) {
      presets.push({
        id: 'yt-comments',
        label: 'Comments Thread',
        description: 'Float the comments section while scrolling or working',
        resolve: (d) => {
          const el = d.querySelector<HTMLElement>('#comments');
          return el && !isElementHidden(el, d.defaultView ?? window) ? el : null;
        },
      });
    }
    return presets;
  },

  canAutoPiP(doc: Document): boolean {
    const best = findBestVideo(doc);
    return Boolean(best?.playing);
  },

  createSession(ctx: AdapterContext): AdapterSession | null {
    const { doc, win, presetId } = ctx;

    if (presetId) {
      const preset = this.getPresets?.(doc, ctx.url).find((p) => p.id === presetId);
      const el = preset?.resolve(doc);
      if (el) {
        return {
          adapterId: 'youtube',
          presentation: 'reparent-element',
          title: preset?.label ?? 'YouTube Panel',
          targetElement: el,
          preservePageStyles: true,
        };
      }
    }

    const mainCandidate = doc.querySelector<HTMLVideoElement>('video.html5-main-video');
    const video =
      (mainCandidate && isVideoPlayable(mainCandidate, win) ? mainCandidate : null) ??
      (ctx.bestVideo !== undefined ? ctx.bestVideo?.video : findBestVideo(doc, win)?.video) ??
      null;
    if (!video) return null;

    const title = extractPageTitle(doc, 'YouTube', [
      'h1.ytd-watch-metadata yt-formatted-string',
      'h1.title yt-formatted-string',
      '#title h1',
    ]).replace(/\s*-\s*YouTube$/, '');

    const liveChatEl = getYouTubeLiveChat(doc, win);

    const buildActions = (): PiPAction[] => {
      const actions: PiPAction[] = [];

      const skipAdBtn = queryFirst<HTMLElement>(doc, [
        '.ytp-skip-ad-button',
        '.ytp-ad-skip-button',
        '.ytp-ad-skip-button-modern',
      ]);
      if (skipAdBtn) {
        actions.push({
          id: 'skip-ad',
          label: 'Skip Ad',
          icon: '⏭',
          active: true,
          run: () => {
            safeClick(skipAdBtn);
          },
        });
      }

      const prevBtn = doc.querySelector<HTMLElement>('.ytp-prev-button');
      if (prevBtn && prevBtn.style.display !== 'none') {
        actions.push({
          id: 'prev',
          label: 'Prev',
          icon: '⏮',
          run: () => {
            safeClick(prevBtn);
          },
        });
      }

      const nextBtn = doc.querySelector<HTMLElement>('.ytp-next-button');
      if (nextBtn) {
        actions.push({
          id: 'next',
          label: 'Next',
          icon: '⏭',
          run: () => {
            safeClick(nextBtn);
          },
        });
      }

      const moviePlayer = doc.querySelector<HTMLElement>('#movie_player');
      const ccBtn = queryFirst<HTMLElement>(doc, [
        '#movie_player .ytp-subtitles-button',
        '.ytp-subtitles-button',
      ]);
      if (
        ccBtn &&
        ccBtn.style.display !== 'none' &&
        (!moviePlayer || !isElementHidden(moviePlayer, win))
      ) {
        const ccUnavailable =
          Boolean((ccBtn as HTMLButtonElement).disabled) ||
          ccBtn.getAttribute('aria-disabled') === 'true' ||
          /unavailable/i.test(ccBtn.getAttribute('aria-label') ?? ccBtn.getAttribute('title') ?? '');
        actions.push({
          id: 'captions',
          label: 'CC',
          icon: '',
          active: !ccUnavailable && isButtonActive(ccBtn),
          disabled: ccUnavailable,
          title: ccUnavailable ? 'No captions available for this video' : 'Toggle YouTube captions (C)',
          run: () => {
            if (!ccUnavailable) {
              safeClick(ccBtn);
            }
          },
        });
      }

      return actions;
    };

    return {
      adapterId: 'youtube',
      presentation: 'reparent-video',
      title,
      targetElement: video,
      video,
      chapters: () => extractYouTubeChapters(doc),
      captionObserver: createDomSubtitleObserver(
        doc,
        [
          '.caption-visual-line',
          '.ytp-caption-segment',
          '.caption-window .captions-text',
        ],
        {
          win,
          getRoot: () =>
            doc.querySelector('#movie_player .ytp-caption-window-container') ??
            doc.querySelector('#movie_player') ??
            doc,
          getToggleElement: () =>
            queryFirst<HTMLElement>(doc, [
              '#movie_player .ytp-subtitles-button',
              '.ytp-subtitles-button',
            ]),
          isEnabled: () => {
            const ccBtn = queryFirst<HTMLElement>(doc, [
              '#movie_player .ytp-subtitles-button',
              '.ytp-subtitles-button',
            ]);
            if (!ccBtn || ccBtn.style.display === 'none') {
              return false;
            }
            return isButtonActive(ccBtn);
          },
        },
      ),
      actions: buildActions,
      sidePanel: liveChatEl
        ? {
            id: 'yt-chat',
            label: 'Live Chat',
            element: liveChatEl,
            defaultOpen: false,
            width: 300,
          }
        : undefined,
    };
  },
};
