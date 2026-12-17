import type { AdapterContext, AdapterSession, PiPAction, SiteAdapter } from '../types/adapter';
import { findAllVideos, findBestVideo } from '../core/video-finder';
import { queryFirst, safeClick } from '../shared/dom';
import { createDomSubtitleObserver, extractPageTitle, isButtonActive } from './base';

export type ShortsPlatform = 'youtube-shorts' | 'instagram-reels';

export interface NavigateShortOptions {
  instant?: boolean;
}

const IG_UI_LABELS = new Set([
  'follow',
  'following',
  'like',
  'unlike',
  'comment',
  'repost',
  'share',
  'save',
  'saved',
  'more',
  'audio is muted',
  'audio is playing',
  'press to play',
  'play button icon',
  'ai content',
  'see translation',
  'original audio',
]);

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

function isUsableVideo(video: HTMLVideoElement): boolean {
  const rect = video.getBoundingClientRect();
  const hasLayout = rect.width >= 40 && rect.height >= 40;
  const hasSource = Boolean(video.currentSrc || video.src || video.readyState >= 1);
  return hasLayout && hasSource;
}

export function findActiveShortVideo(
  doc: Document,
  win: Window = window,
  platform?: ShortsPlatform | null,
): HTMLVideoElement | null {
  if (platform === 'youtube-shorts') {
    const directCandidates = [
      '#shorts-player video.html5-main-video',
      '#shorts-player video',
      'ytd-reel-video-renderer[is-active] video.html5-main-video',
      'ytd-reel-video-renderer[is-active] video',
      'ytd-shorts video.html5-main-video',
    ];
    for (const sel of directCandidates) {
      const candidate = doc.querySelector<HTMLVideoElement>(sel);
      if (candidate && (candidate.readyState >= 1 || candidate.currentSrc || candidate.src)) {
        const rect = candidate.getBoundingClientRect();
        if (rect.width >= 40 && rect.height >= 40) return candidate;
        // In jsdom or hidden tabs rects may be 0x0 even when readyState >= 1
        if (candidate.readyState >= 1) return candidate;
      }
    }
  }

  const lightVideos = doc.getElementsByTagName('video');
  const videos: HTMLVideoElement[] =
    lightVideos.length > 0 ? Array.from(lightVideos) : findAllVideos(doc);
  if (videos.length === 0) return null;

  const viewportH = win.innerHeight || 800;
  const viewportW = win.innerWidth || 1200;
  const viewportMidY = viewportH / 2;

  let bestVideo: HTMLVideoElement | null = null;
  let bestScore = -Infinity;

  for (const v of videos) {
    const rect = v.getBoundingClientRect();
    const visibleH = Math.max(0, Math.min(rect.bottom, viewportH) - Math.max(rect.top, 0));
    const visibleW = Math.max(0, Math.min(rect.right, viewportW) - Math.max(rect.left, 0));
    const centerDist = Math.abs((rect.top + rect.bottom) / 2 - viewportMidY);
    const hasSize = rect.width >= 40 && rect.height >= 40;
    const playing = !v.paused && !v.ended && v.readyState >= 2;
    const hasMedia = Boolean(v.currentSrc || v.src || v.readyState >= 1);
    if (!hasMedia && !hasSize) continue;

    const visibleRatio = rect.height > 0 ? visibleH / rect.height : 0;

    let score = 0;
    if (playing) score += 1600;
    if (hasSize && visibleH > 120 && visibleW > 80) score += 600;
    score += visibleRatio * 500;
    score += Math.min(250, (visibleH * visibleW) / 1500);
    score -= centerDist * 0.55;
    if (v.readyState >= 2) score += 150;
    if (!hasSize) score -= 900;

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

function isElementDisabled(el: HTMLElement | null): boolean {
  if (!el) return true;
  if ('disabled' in el && (el as HTMLButtonElement).disabled) return true;
  if (el.getAttribute('aria-disabled') === 'true') return true;
  if (el.hasAttribute('disabled')) return true;
  return false;
}

function findYouTubeShortsCaptionButton(doc: Document): HTMLElement | null {
  return queryFirst<HTMLElement>(doc, [
    'ytd-shorts-player-controls button.ytmClosedCaptioningButtonButton',
    'ytm-closed-captioning-button button',
    'button.ytmClosedCaptioningButtonButton',
    '#shorts-player .ytp-subtitles-button',
  ]);
}

function findInstagramReelCard(video: HTMLVideoElement | null): HTMLElement | null {
  if (!video) return null;
  let node = video.parentElement;
  let best: HTMLElement | null = null;
  for (let depth = 0; depth < 18 && node && node !== video.ownerDocument?.body; depth += 1) {
    const videoCount = node.querySelectorAll('video').length;
    if (videoCount > 1) break;
    if (videoCount === 1 && node.querySelector('a[href*="/reels/"]')) {
      best = node;
    }
    node = node.parentElement;
  }
  return best;
}

export function extractShortTitle(
  doc: Document,
  win: Window,
  platform: ShortsPlatform,
  video?: HTMLVideoElement | null,
): string {
  if (platform === 'youtube-shorts') {
    const domTitle = extractPageTitle(doc, '', [
      'yt-shorts-video-title-view-model',
      'h2.ytShortsVideoTitleViewModelShortsVideoTitle',
      'ytd-reel-video-renderer[is-active] h2.title yt-formatted-string',
      'ytd-reel-video-renderer[is-active] .ytShortsVideoTitleViewModelShortsVideoTitle',
      'h2.title',
    ]);
    const cleanedDom = domTitle.replace(/\s*-\s*YouTube$/i, '').trim();
    if (cleanedDom && cleanedDom.toLowerCase() !== 'youtube') {
      return cleanedDom;
    }
    const msTitle =
      typeof navigator !== 'undefined' ? navigator.mediaSession?.metadata?.title?.trim() : '';
    if (msTitle) return msTitle;
    return 'YouTube Shorts';
  }

  // Instagram Reels: locate author handle + caption inside the active Reel card
  const activeVideo = video ?? findActiveShortVideo(doc, win, platform);
  const card = findInstagramReelCard(activeVideo);
  if (card) {
    let handle = '';
    const authorLink = card.querySelector<HTMLAnchorElement>('a[href*="/reels/"]');
    if (authorLink) {
      const href = authorLink.getAttribute('href') ?? '';
      const hrefMatch = href.match(/^\/([a-z0-9._]+)\/reels\/?$/i);
      const aria = authorLink.getAttribute('aria-label') ?? '';
      const ariaMatch = aria.match(/^([a-z0-9._]+)\s+reels$/i);
      const raw = hrefMatch?.[1] ?? ariaMatch?.[1] ?? authorLink.textContent?.trim() ?? '';
      if (raw && raw.toLowerCase() !== 'audio') {
        handle = raw.startsWith('@') ? raw : `@${raw}`;
      }
    }

    let caption = '';
    const buttons = card.querySelectorAll<HTMLElement>('[role="button"], button');
    for (const btn of buttons) {
      const txt = (btn.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!txt || txt.length < 4 || txt.length > 180) continue;
      const lower = txt.toLowerCase();
      if (IG_UI_LABELS.has(lower)) continue;
      if (/^[\d.,]+[kmb]?$/i.test(txt)) continue;
      if (/^\d+\s+others?$/i.test(txt)) continue;
      if (lower.includes('profile picture')) continue;
      caption = txt;
      break;
    }

    if (handle && caption) return `${handle} · ${caption}`;
    if (handle) return `${handle} · Reel`;
    if (caption) return caption;
  }

  const fallbackTitle = doc.title.replace(/^\(\d+\)\s*/, '').trim();
  if (fallbackTitle && fallbackTitle.toLowerCase() !== 'instagram') {
    return fallbackTitle;
  }
  return 'Instagram Reels';
}

function findAdjacentInstagramReel(
  doc: Document,
  win: Window,
  current: HTMLVideoElement | null,
  direction: 'next' | 'prev',
): HTMLVideoElement | null {
  const ordered = findAllVideos(doc)
    .map((video) => ({ video, rect: video.getBoundingClientRect() }))
    .filter(({ video, rect }) => rect.height > 80 || video === current)
    .sort((a, b) => a.rect.top - b.rect.top);

  if (ordered.length === 0) return null;

  if (current) {
    const curIdx = ordered.findIndex((entry) => entry.video === current);
    if (curIdx !== -1) {
      const nextEntry = direction === 'next' ? ordered[curIdx + 1] : ordered[curIdx - 1];
      if (nextEntry) return nextEntry.video;
    }
  }

  // When current Reel video is reparented into Document PiP, locate its host placeholder slot
  const placeholder = doc.querySelector<HTMLElement>('[data-floatpane-placeholder="true"]');
  if (placeholder) {
    const phRect = placeholder.getBoundingClientRect();
    const target =
      direction === 'next'
        ? ordered.find(({ rect }) => rect.top >= phRect.bottom - 120)
        : [...ordered].reverse().find(({ rect }) => rect.bottom <= phRect.top + 120);
    if (target) return target.video;
  }

  const midY = (win.innerHeight || 800) / 2;
  const fallback =
    direction === 'next'
      ? ordered.find(({ rect }) => rect.top > midY * 0.45)
      : [...ordered].reverse().find(({ rect }) => rect.bottom < midY * 0.85);
  return fallback?.video ?? null;
}

export function navigateShortOrReel(
  doc: Document,
  win: Window,
  platform: ShortsPlatform,
  direction: 'next' | 'prev',
  opts: NavigateShortOptions = {},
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

    for (const sel of selectors) {
      const btn = doc.querySelector<HTMLElement>(sel);
      if (btn && !isElementDisabled(btn) && safeClick(btn)) {
        return true;
      }
    }

    const container = queryFirst<HTMLElement>(doc, ['#shorts-container', 'ytd-shorts']);
    if (container && container.scrollHeight > container.clientHeight + 20) {
      const delta = (direction === 'next' ? 1 : -1) * Math.max(400, win.innerHeight || 720);
      container.scrollBy?.({ top: delta, behavior: doc.hidden || opts.instant ? 'instant' : 'smooth' });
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
  const currentVideo = findActiveShortVideo(doc, win, platform);
  const targetVideo = findAdjacentInstagramReel(doc, win, currentVideo, direction);
  const wasMuted = currentVideo?.muted ?? false;
  const wasVolume = currentVideo?.volume ?? 1;
  const useInstant = Boolean(opts.instant || doc.hidden);

  // 1. Prefer Instagram's official Reels navigation toolbar controls (keeps URL & React state synced)
  const igSelectors =
    direction === 'next'
      ? [
          '[role="toolbar"][aria-label*="Reel" i] [role="button"][aria-label*="next Reel" i]',
          '[aria-label="Navigate to next Reel"]',
          '[role="button"][aria-label*="next Reel" i]',
          'button[aria-label*="next Reel" i]',
        ]
      : [
          '[role="toolbar"][aria-label*="Reel" i] [role="button"][aria-label*="previous Reel" i]',
          '[aria-label="Navigate to previous Reel"]',
          '[role="button"][aria-label*="previous Reel" i]',
          'button[aria-label*="previous Reel" i]',
        ];

  let clickedToolbar = false;
  for (const sel of igSelectors) {
    const igBtn = doc.querySelector<HTMLElement>(sel);
    if (igBtn && !isElementDisabled(igBtn) && safeClick(igBtn)) {
      clickedToolbar = true;
      break;
    }
  }

  const scrollToTarget = (behavior: ScrollBehavior) => {
    if (targetVideo) {
      const scrollTarget = (findInstagramReelCard(targetVideo) ?? targetVideo) as HTMLElement;
      scrollTarget.scrollIntoView?.({ behavior, block: 'center' });
      return true;
    }
    const scroller = findScrollableAncestor(currentVideo, win);
    const step = (direction === 'next' ? 1 : -1) * Math.max(480, win.innerHeight || 760);
    if (scroller) {
      scroller.scrollBy?.({ top: step, behavior });
      return true;
    }
    win.scrollBy?.({ top: step, behavior });
    return false;
  };

  if (!clickedToolbar || useInstant) {
    scrollToTarget(useInstant ? 'instant' : 'smooth');
  }

  // In background tabs (or if smooth scroll stalls), ensure the target Reel snaps and plays cleanly
  if (targetVideo) {
    win.setTimeout(() => {
      if (!targetVideo.isConnected) return;
      if (targetVideo.paused) {
        if (doc.hidden || useInstant) {
          scrollToTarget('instant');
        }
        if (currentVideo && currentVideo !== targetVideo && !currentVideo.paused) {
          currentVideo.pause();
        }
        targetVideo.muted = wasMuted;
        targetVideo.volume = wasVolume;
        void targetVideo.play().catch(() => undefined);
      }
    }, useInstant ? 120 : 320);
  }

  if (!clickedToolbar && !targetVideo) {
    doc.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: direction === 'next' ? 'ArrowDown' : 'ArrowUp',
        code: direction === 'next' ? 'ArrowDown' : 'ArrowUp',
        bubbles: true,
      }),
    );
  }
  return true;
}

/**
 * Watches the active Short/Reel video via unthrottled media events (works reliably even
 * when the source tab is in the background during Picture-in-Picture) and advances
 * automatically when the clip finishes or loops.
 */
export class ShortsAutoScroller {
  private pollTimer: number | null = null;
  private boundVideo: HTMLVideoElement | null = null;
  private boundSrc = '';
  private boundUrl = '';
  private lastTime = 0;
  private peakTime = 0;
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

  private resetClipTracking(video: HTMLVideoElement | null): void {
    this.boundSrc = video ? video.currentSrc || video.src || '' : '';
    this.boundUrl = this.win.location.pathname;
    const cur = video?.currentTime ?? 0;
    this.lastTime = cur;
    this.peakTime = cur;
  }

  private readonly onEnded = () => {
    this.triggerAdvance();
  };

  private readonly onTimeUpdate = () => {
    if (!this.enabled || !this.boundVideo) return;
    this.inspectVideoProgress(this.boundVideo);
  };

  private readonly onSeeking = () => {
    if (!this.enabled || !this.boundVideo) return;
    const video = this.boundVideo;
    if (video.paused && !video.ended) return;
    const dur = video.duration;
    const cur = video.currentTime;
    if (!Number.isFinite(dur) || dur < 1.5) return;
    // Catch both native <video loop> and JS-driven loops seeking straight from end back to 0s
    if (this.peakTime >= Math.max(1.2, dur - 1.2) && cur < 0.45) {
      this.triggerAdvance();
    }
  };

  private inspectVideoProgress(video: HTMLVideoElement): void {
    const src = video.currentSrc || video.src || '';
    const path = this.win.location.pathname;
    if ((src && src !== this.boundSrc) || path !== this.boundUrl) {
      // YouTube Shorts reuses the same <video> node across clips and SPA route swaps
      this.resetClipTracking(video);
      return;
    }

    if (video.paused && !video.ended) return;
    const dur = video.duration;
    const cur = video.currentTime;
    if (!Number.isFinite(dur) || dur < 1.5) return;

    const prevPeak = this.peakTime;
    if (cur > this.peakTime) {
      this.peakTime = cur;
    }

    const nearEnd = video.ended || dur - cur <= 0.35;
    const loopedBack =
      prevPeak >= Math.max(1.2, dur - 1.2) &&
      cur < Math.min(1.5, dur * 0.35) &&
      cur < this.lastTime - 0.8;

    this.lastTime = cur;

    if (nearEnd || loopedBack) {
      this.triggerAdvance();
    }
  }

  private bindVideo(video: HTMLVideoElement | null): void {
    if (video === this.boundVideo) return;
    if (this.boundVideo) {
      this.boundVideo.removeEventListener('ended', this.onEnded);
      this.boundVideo.removeEventListener('timeupdate', this.onTimeUpdate);
      this.boundVideo.removeEventListener('seeking', this.onSeeking);
    }
    this.boundVideo = video;
    this.resetClipTracking(video);
    if (video) {
      video.addEventListener('ended', this.onEnded);
      video.addEventListener('timeupdate', this.onTimeUpdate);
      video.addEventListener('seeking', this.onSeeking);
    }
  }

  private triggerAdvance(): void {
    if (!this.enabled) return;
    const now = Date.now();
    if (now - this.lastAdvanceAt < 1600) return;

    const platform = this.getPlatform();
    if (!platform) return;

    this.lastAdvanceAt = now;
    this.lastTime = 0;
    this.peakTime = 0;
    navigateShortOrReel(this.doc, this.win, platform, 'next', { instant: this.doc.hidden });
  }

  private readonly onCapturePlay = (ev: Event) => {
    if (!this.enabled) return;
    const target = ev.target;
    if (target instanceof HTMLVideoElement) {
      this.bindVideo(target);
      this.inspectVideoProgress(target);
    }
  };

  private start(): void {
    const initial = this.getVideo();
    this.bindVideo(initial);
    if (initial) this.inspectVideoProgress(initial);

    if (this.pollTimer !== null) return;
    this.doc.addEventListener('play', this.onCapturePlay, true);
    // Low-frequency fallback watcher (skips DOM scan while bound video is connected & playing)
    this.pollTimer = this.win.setInterval(() => {
      if (!this.enabled) return;
      if (!this.getPlatform()) return;

      if (this.boundVideo && this.boundVideo.isConnected && !this.boundVideo.paused && !this.boundVideo.ended) {
        this.inspectVideoProgress(this.boundVideo);
        return;
      }

      const video = this.getVideo();
      this.bindVideo(video);
      if (video) {
        this.inspectVideoProgress(video);
      }
    }, 1000);
  }

  stop(): void {
    this.doc.removeEventListener('play', this.onCapturePlay, true);
    if (this.pollTimer !== null) {
      this.win.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.bindVideo(null);
  }
}

export const shortsAdapter: SiteAdapter = {
  id: 'shorts',
  name: 'Shorts & Reels',
  category: 'video',
  description:
    'YouTube Shorts & Instagram Reels: custom vertical PiP with ↑/↓ navigation, volume slider, single CC toggle, and background-safe Auto-Scroll.',
  priority: 95,

  matches(url: URL): boolean {
    return detectShortsPlatform(url) !== null;
  },

  canAutoPiP(doc: Document, url: URL): boolean {
    const platform = detectShortsPlatform(url);
    const active = findActiveShortVideo(doc, doc.defaultView ?? window, platform);
    return Boolean(active && !active.paused && !active.ended);
  },

  createSession(ctx: AdapterContext): AdapterSession | null {
    const platform = detectShortsPlatform(ctx.url);
    if (!platform) return null;

    const video = findActiveShortVideo(ctx.doc, ctx.win, platform);
    if (!video) return null;

    const title = extractShortTitle(ctx.doc, ctx.win, platform, video);
    let autoScrollOn = Boolean(ctx.siteConfig.autoScroll);
    const isAutoScrollOn = () =>
      ctx.getSiteConfig ? Boolean(ctx.getSiteConfig().autoScroll) : autoScrollOn;
    let currentVideo: HTMLVideoElement = video;

    const buildActions = (): PiPAction[] => {
      const activeAuto = isAutoScrollOn();
      const actions: PiPAction[] = [
        {
          id: 'prev-short',
          label: 'Previous',
          icon: '↑',
          title: platform === 'youtube-shorts' ? 'Previous Short' : 'Previous Reel',
          run: () => {
            navigateShortOrReel(ctx.doc, ctx.win, platform, 'prev', { instant: ctx.doc.hidden });
          },
        },
        {
          id: 'next-short',
          label: 'Next',
          icon: '↓',
          title: platform === 'youtube-shorts' ? 'Next Short' : 'Next Reel',
          run: () => {
            navigateShortOrReel(ctx.doc, ctx.win, platform, 'next', { instant: ctx.doc.hidden });
          },
        },
      ];

      if (platform === 'youtube-shorts') {
        const ccBtn = findYouTubeShortsCaptionButton(ctx.doc);
        if (ccBtn) {
          const unavailable =
            isElementDisabled(ccBtn) ||
            /no captions|unavailable/i.test(ccBtn.getAttribute('aria-label') ?? ccBtn.getAttribute('title') ?? '');
          actions.push({
            id: 'captions',
            label: 'CC',
            icon: '',
            active: !unavailable && isButtonActive(ccBtn),
            disabled: unavailable,
            title: unavailable ? 'No captions available for this Short' : 'Toggle Shorts captions (C)',
            run: () => {
              const liveBtn = findYouTubeShortsCaptionButton(ctx.doc);
              if (liveBtn && !isElementDisabled(liveBtn)) {
                safeClick(liveBtn);
              }
            },
          });
        }
      }

      actions.push({
        id: 'auto-scroll',
        label: 'Auto',
        icon: '⇩',
        active: activeAuto,
        title: activeAuto
          ? 'Auto-Scroll ON (click to pause)'
          : 'Auto-Scroll OFF (automatically play next Short/Reel)',
        run: () => {
          autoScrollOn = !isAutoScrollOn();
          void ctx.onUpdateSiteOverride?.({ autoScroll: autoScrollOn });
        },
      });

      return actions;
    };

    const observeActiveVideo = (onVideoChange: (nextVideo: HTMLVideoElement) => void) => {
      const checkForActiveVideo = () => {
        if (currentVideo.isConnected && !currentVideo.paused && !currentVideo.ended) {
          return;
        }
        const candidate = findActiveShortVideo(ctx.doc, ctx.win, platform);
        if (
          candidate &&
          candidate !== currentVideo &&
          isUsableVideo(candidate) &&
          !candidate.paused &&
          candidate.readyState >= 1
        ) {
          currentVideo = candidate;
          onVideoChange(candidate);
        }
      };

      // React immediately when Instagram starts playing a new Reel <video> node (works in background tabs)
      const onCapturePlay = (ev: Event) => {
        const target = ev.target;
        if (!(target instanceof HTMLVideoElement)) return;
        if (target !== currentVideo && target.readyState >= 1) {
          currentVideo = target;
          onVideoChange(target);
        }
      };

      ctx.doc.addEventListener('play', onCapturePlay, true);
      const interval = ctx.win.setInterval(checkForActiveVideo, 1000);

      return () => {
        ctx.doc.removeEventListener('play', onCapturePlay, true);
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
      captionObserver:
        platform === 'youtube-shorts'
          ? createDomSubtitleObserver(
              ctx.doc,
              [
                '.caption-visual-line',
                '.ytp-caption-segment',
                '.caption-window .captions-text',
              ],
              {
                win: ctx.win,
                getRoot: () => ctx.doc.querySelector('#shorts-player'),
                getToggleElement: () => findYouTubeShortsCaptionButton(ctx.doc),
                isEnabled: () => {
                  const ccBtn = findYouTubeShortsCaptionButton(ctx.doc);
                  if (!ccBtn || isElementDisabled(ccBtn)) return false;
                  return isButtonActive(ccBtn);
                },
              },
            )
          : undefined,
      actions: buildActions,
      observeActiveVideo,
    };
  },
};
