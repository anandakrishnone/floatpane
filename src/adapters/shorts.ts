import type { AdapterContext, AdapterSession, PiPAction, SiteAdapter } from '../types/adapter';
import { findAllVideos, findBestVideo } from '../core/video-finder';
import { queryFirst, safeClick } from '../shared/dom';
import { extractPageTitle } from './base';

export type ShortsPlatform = 'youtube-shorts' | 'instagram-reels';

export function detectShortsPlatform(url: URL): ShortsPlatform | null {
  const host = url.hostname.toLowerCase();
  if (
    (host === 'youtube.com' || host.endsWith('.youtube.com')) &&
    /^\/shorts(\/|$)/i.test(url.pathname)
  ) {
    return 'youtube-shorts';
  }
  if (
    (host === 'instagram.com' || host.endsWith('.instagram.com')) &&
    /^\/reels?(\/|$)/i.test(url.pathname)
  ) {
    return 'instagram-reels';
  }
  return null;
}

export function findActiveShortVideo(
  doc: Document,
  win: Window = window,
  platform?: ShortsPlatform | null,
): HTMLVideoElement | null {
  if (platform === 'youtube-shorts') {
    const activeReelVideo = queryFirst<HTMLVideoElement>(doc, [
      'ytd-reel-video-renderer[is-active] video.html5-main-video',
      'ytd-reel-video-renderer[is-active] video',
      '#shorts-player video.html5-main-video',
      '#shorts-player video',
    ]);
    if (activeReelVideo && activeReelVideo.readyState >= 1) {
      return activeReelVideo;
    }
  }

  const videos = findAllVideos(doc);
  if (videos.length === 0) return null;

  const viewportMidY = (win.innerHeight || 800) / 2;
  let bestVideo: HTMLVideoElement | null = null;
  let bestScore = -Infinity;

  for (const v of videos) {
    const rect = v.getBoundingClientRect();
    const visibleH = Math.max(0, Math.min(rect.bottom, win.innerHeight || 800) - Math.max(rect.top, 0));
    const visibleW = Math.max(0, Math.min(rect.right, win.innerWidth || 1200) - Math.max(rect.left, 0));
    const centerDist = Math.abs((rect.top + rect.bottom) / 2 - viewportMidY);
    const playing = !v.paused && !v.ended && v.readyState >= 2;

    let score = 0;
    if (playing) score += 1000;
    if (visibleH > 120 && visibleW > 80) score += 400;
    score += Math.min(300, (visibleH * visibleW) / 1000);
    score -= centerDist * 0.4;
    if (v.readyState >= 2) score += 120;

    if (score > bestScore) {
      bestScore = score;
      bestVideo = v;
    }
  }

  return bestVideo ?? findBestVideo(doc, win)?.video ?? null;
}

function findScrollableAncestor(el: HTMLElement | null, win: Window): HTMLElement | null {
  let node = el?.parentElement ?? null;
  while (node && node !== el?.ownerDocument?.body) {
    const style = win.getComputedStyle(node);
    const oy = style.overflowY;
    if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight + 40) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

export function navigateShortOrReel(
  doc: Document,
  win: Window,
  platform: ShortsPlatform,
  direction: 'next' | 'prev',
): boolean {
  if (platform === 'youtube-shorts') {
    const selectors =
      direction === 'next'
        ? [
            '#navigation-button-down button',
            'ytd-shorts #navigation-button-down button',
            'button[aria-label="Next video"]',
            'button[aria-label*="Next video" i]',
          ]
        : [
            '#navigation-button-up button',
            'ytd-shorts #navigation-button-up button',
            'button[aria-label="Previous video"]',
            'button[aria-label*="Previous video" i]',
          ];

    const btn = queryFirst<HTMLElement>(doc, selectors);
    if (btn && safeClick(btn)) {
      return true;
    }

    const container = queryFirst<HTMLElement>(doc, ['#shorts-container', 'ytd-shorts']);
    if (container && container.scrollHeight > container.clientHeight + 20) {
      const delta = (direction === 'next' ? 1 : -1) * Math.max(400, win.innerHeight || 720);
      container.scrollBy?.({ top: delta, behavior: 'smooth' });
      return true;
    }

    doc.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: direction === 'next' ? 'ArrowDown' : 'ArrowUp',
        code: direction === 'next' ? 'ArrowDown' : 'ArrowUp',
        bubbles: true,
      }),
    );
    return true;
  }

  // Instagram Reels navigation
  const igSelectors =
    direction === 'next'
      ? [
          'button[aria-label="Next"]',
          'button[aria-label*="Next" i]',
          'div[role="button"][aria-label*="Next" i]',
        ]
      : [
          'button[aria-label="Previous"]',
          'button[aria-label*="Previous" i]',
          'div[role="button"][aria-label*="Previous" i]',
        ];
  const igBtn = queryFirst<HTMLElement>(doc, igSelectors);
  if (igBtn && safeClick(igBtn)) {
    return true;
  }

  // Locate next/prev Reel video element in vertical feed order and scroll cleanly into center
  const videos = findAllVideos(doc)
    .map((v) => ({ video: v, rect: v.getBoundingClientRect() }))
    .filter(({ rect }) => rect.height > 80)
    .sort((a, b) => a.rect.top - b.rect.top);

  const midY = (win.innerHeight || 800) / 2;
  if (videos.length > 1) {
    const target =
      direction === 'next'
        ? videos.find(({ rect }) => rect.top > midY * 0.45)
        : [...videos].reverse().find(({ rect }) => rect.bottom < midY * 0.85);

    if (target) {
      const scrollTarget = (target.video.closest('article, section, main > div > div') ??
        target.video) as HTMLElement;
      scrollTarget.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      return true;
    }
  }

  // Scroll the Reels feed container or viewport by one screen height
  const current = findActiveShortVideo(doc, win, platform);
  const scroller = findScrollableAncestor(current, win);
  const step = (direction === 'next' ? 1 : -1) * Math.max(480, win.innerHeight || 760);
  if (scroller) {
    scroller.scrollBy?.({ top: step, behavior: 'smooth' });
  } else {
    win.scrollBy?.({ top: step, behavior: 'smooth' });
  }

  doc.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: direction === 'next' ? 'ArrowDown' : 'ArrowUp',
      code: direction === 'next' ? 'ArrowDown' : 'ArrowUp',
      bubbles: true,
    }),
  );
  return true;
}

/**
 * Watches the active Short/Reel video (whether in-tab or floated in Document PiP)
 * and automatically advances to the next clip when it reaches the end or loops.
 */
export class ShortsAutoScroller {
  private timer: number | null = null;
  private boundVideo: HTMLVideoElement | null = null;
  private lastTime = 0;
  private lastAdvanceAt = 0;
  private enabled = false;

  constructor(
    private readonly doc: Document,
    private readonly win: Window,
    private readonly getVideo: () => HTMLVideoElement | null,
    private readonly getPlatform: () => ShortsPlatform | null,
  ) {}

  setEnabled(next: boolean): void {
    this.enabled = next;
    if (next) {
      this.start();
    } else {
      this.stop();
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private readonly onEnded = () => {
    this.triggerAdvance();
  };

  private bindVideo(video: HTMLVideoElement | null): void {
    if (video === this.boundVideo) return;
    if (this.boundVideo) {
      this.boundVideo.removeEventListener('ended', this.onEnded);
    }
    this.boundVideo = video;
    this.lastTime = video?.currentTime ?? 0;
    if (video) {
      video.addEventListener('ended', this.onEnded);
    }
  }

  private triggerAdvance(): void {
    if (!this.enabled) return;
    const now = Date.now();
    if (now - this.lastAdvanceAt < 1800) return;

    const platform = this.getPlatform();
    if (!platform) return;

    this.lastAdvanceAt = now;
    this.lastTime = 0;
    navigateShortOrReel(this.doc, this.win, platform, 'next');
  }

  private start(): void {
    if (this.timer !== null) return;
    this.timer = this.win.setInterval(() => {
      if (!this.enabled) return;
      const platform = this.getPlatform();
      if (!platform) return;

      const video = this.getVideo();
      this.bindVideo(video);
      if (!video || video.paused) return;

      const dur = video.duration;
      const cur = video.currentTime;
      if (!Number.isFinite(dur) || dur < 1.5) return;

      const nearEnd = cur >= dur - 0.35;
      const loopedBack = this.lastTime > dur * 0.78 && cur < 0.85;
      this.lastTime = cur;

      if (nearEnd || loopedBack) {
        this.triggerAdvance();
      }
    }, 220);
  }

  stop(): void {
    if (this.timer !== null) {
      this.win.clearInterval(this.timer);
      this.timer = null;
    }
    this.bindVideo(null);
  }
}

export const shortsAdapter: SiteAdapter = {
  id: 'shorts',
  name: 'Shorts & Reels',
  category: 'video',
  description:
    'YouTube Shorts & Instagram Reels: vertical 9:16 floating player, Prev/Next navigation, and hands-free Auto-Scroll.',
  priority: 95,

  matches(url: URL): boolean {
    return detectShortsPlatform(url) !== null;
  },

  canAutoPiP(doc: Document): boolean {
    const active = findActiveShortVideo(doc);
    return Boolean(active && !active.paused && !active.ended);
  },

  createSession(ctx: AdapterContext): AdapterSession | null {
    const platform = detectShortsPlatform(ctx.url);
    if (!platform) return null;

    const video = findActiveShortVideo(ctx.doc, ctx.win, platform);
    if (!video) return null;

    const fallbackLabel = platform === 'youtube-shorts' ? 'YouTube Shorts' : 'Instagram Reels';
    const titleSelectors =
      platform === 'youtube-shorts'
        ? [
            'ytd-reel-video-renderer[is-active] h2.title yt-formatted-string',
            'ytd-reel-video-renderer[is-active] .ytShortsVideoTitleViewModelShortsVideoTitle',
            'h2.title',
          ]
        : ['h1', 'article span[dir="auto"]'];

    const title = extractPageTitle(ctx.doc, fallbackLabel, titleSelectors);
    let autoScrollOn = Boolean(ctx.siteConfig.autoScroll);
    let currentVideo: HTMLVideoElement = video;

    const buildActions = (): PiPAction[] => [
      {
        id: 'prev-short',
        label: 'Previous',
        icon: '↑',
        title: platform === 'youtube-shorts' ? 'Previous Short' : 'Previous Reel',
        run: () => {
          navigateShortOrReel(ctx.doc, ctx.win, platform, 'prev');
        },
      },
      {
        id: 'next-short',
        label: 'Next',
        icon: '↓',
        title: platform === 'youtube-shorts' ? 'Next Short' : 'Next Reel',
        run: () => {
          navigateShortOrReel(ctx.doc, ctx.win, platform, 'next');
        },
      },
      {
        id: 'auto-scroll',
        label: 'Auto',
        icon: '⇩',
        active: autoScrollOn,
        title: autoScrollOn
          ? 'Auto-Scroll ON (click to pause)'
          : 'Auto-Scroll OFF (automatically play next Short/Reel)',
        run: () => {
          autoScrollOn = !autoScrollOn;
          void ctx.onUpdateSiteOverride?.({ autoScroll: autoScrollOn });
        },
      },
    ];

    const observeActiveVideo = (onVideoChange: (nextVideo: HTMLVideoElement) => void) => {
      const interval = ctx.win.setInterval(() => {
        const candidate = findActiveShortVideo(ctx.doc, ctx.win, platform);
        if (
          candidate &&
          candidate !== currentVideo &&
          !candidate.paused &&
          candidate.readyState >= 2
        ) {
          currentVideo = candidate;
          onVideoChange(candidate);
        }
      }, 380);

      return () => {
        ctx.win.clearInterval(interval);
      };
    };

    return {
      adapterId: 'shorts',
      presentation: 'reparent-video',
      title,
      targetElement: video,
      video,
      defaultSize: { width: 320, height: 568 },
      actions: buildActions,
      observeActiveVideo,
    };
  },
};
