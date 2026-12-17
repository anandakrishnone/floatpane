import type { AdapterContext, AdapterSession, PiPAction, SiteAdapter } from '../types/adapter';
import { findBestVideo } from '../core/video-finder';
import { queryFirst, safeClick } from '../shared/dom';
import { createDomSubtitleObserver, extractPageTitle, findButtonByAriaPattern } from './base';

type OttProvider = 'netflix' | 'prime' | 'hotstar' | 'zee5';

interface OttProviderSpec {
  id: OttProvider;
  label: string;
  titleSelectors: readonly string[];
  subtitleSelectors: readonly string[];
  controlsContainerSelector?: string;
  skipSelectors: readonly string[];
  nextEpisodeSelectors: readonly string[];
}

const OTT_PROVIDERS: Record<OttProvider, OttProviderSpec> = {
  netflix: {
    id: 'netflix',
    label: 'Netflix',
    titleSelectors: ['[data-uia="video-title"]', '.ellipsize-text h4', '.watch-video--header-title'],
    subtitleSelectors: ['.player-timedtext-text-container', '.player-timedtext span'],
    controlsContainerSelector: '.watch-video',
    skipSelectors: [
      '[data-uia="player-skip-intro"]',
      '[data-uia="player-skip-recap"]',
      '.watch-video--skip-content-button',
    ],
    nextEpisodeSelectors: ['[data-uia="next-episode-seamless-button"]', '[data-uia="control-next"]'],
  },
  prime: {
    id: 'prime',
    label: 'Prime Video',
    titleSelectors: ['.atvwebplayersdk-title-text', '.atvwebplayersdk-subtitle-text'],
    subtitleSelectors: ['.atvwebplayersdk-captions-text', '.f35bt6a', '.timedTextWindow span'],
    controlsContainerSelector: '.atvwebplayersdk-overlays-container',
    skipSelectors: ['.atvwebplayersdk-skipelement-button', '.skipElement'],
    nextEpisodeSelectors: ['.atvwebplayersdk-nextupcard-button', '.atvwebplayersdk-nexttitle-button'],
  },
  hotstar: {
    id: 'hotstar',
    label: 'JioHotstar',
    titleSelectors: ['[data-testid="player-title"]', '.player-title', 'h1'],
    subtitleSelectors: [
      '.shaka-text-container span',
      '.shaka-text-container',
      '[data-testid="subtitle-text"]',
      '.subtitle-container',
    ],
    controlsContainerSelector: '[data-testid="player-container"]',
    skipSelectors: [
      '[data-testid="skip-intro-button"]',
      '[data-testid="skip-recap-button"]',
      '[data-testid="skip-credits-button"]',
    ],
    nextEpisodeSelectors: ['[data-testid="next-episode-button"]', '[data-testid="up-next-cta"]'],
  },
  zee5: {
    id: 'zee5',
    label: 'ZEE5',
    titleSelectors: ['.player-title', '.videoTitle', '[data-testid="player-title"]', 'h1'],
    subtitleSelectors: [
      '.shaka-text-container span',
      '.shaka-text-container',
      '.vjs-text-track-display',
      '.bmpui-ui-subtitle-label',
      '[data-testid="subtitle-text"]',
    ],
    controlsContainerSelector: '.player-container',
    skipSelectors: [
      '.skipIntroBtn',
      '[data-testid="skip-intro"]',
      '[class*="skipIntro"]',
      '.bmpui-ui-skip-button',
    ],
    nextEpisodeSelectors: [
      '.nextEpisodeBtn',
      '[data-testid="next-episode"]',
      '[class*="nextEpisode"]',
      '.upNextBtn',
    ],
  },
};

export function detectOttProvider(url: URL): OttProvider | null {
  const host = url.hostname.toLowerCase();
  if (host === 'netflix.com' || host.endsWith('.netflix.com')) return 'netflix';
  if (
    host === 'primevideo.com' ||
    host.endsWith('.primevideo.com') ||
    (host.includes('amazon.') &&
      (url.pathname.includes('/gp/video') || url.pathname.includes('/detail/')))
  ) {
    return 'prime';
  }
  if (
    host === 'jiohotstar.com' ||
    host.endsWith('.jiohotstar.com') ||
    host === 'hotstar.com' ||
    host.endsWith('.hotstar.com') ||
    host === 'jiocinema.com' ||
    host.endsWith('.jiocinema.com')
  ) {
    return 'hotstar';
  }
  if (host === 'zee5.com' || host.endsWith('.zee5.com')) return 'zee5';
  return null;
}

export function getOttProviderLabel(url: URL): string | null {
  const provider = detectOttProvider(url);
  return provider ? OTT_PROVIDERS[provider].label : null;
}

export const ottAdapter: SiteAdapter = {
  id: 'ott',
  name: 'OTT Streaming',
  category: 'ott',
  description:
    'Netflix, Prime Video, JioHotstar & ZEE5: live DOM subtitle mirroring, Skip Intro/Next Episode controls, and DRM-Safe Video PiP fallback.',
  priority: 85,

  matches(url: URL): boolean {
    return detectOttProvider(url) !== null;
  },

  canAutoPiP(doc: Document): boolean {
    const best = findBestVideo(doc);
    return Boolean(best?.playing);
  },

  createSession(ctx: AdapterContext): AdapterSession | null {
    const providerId = detectOttProvider(ctx.url);
    if (!providerId) return null;
    const spec = OTT_PROVIDERS[providerId];

    const best = ctx.bestVideo !== undefined ? ctx.bestVideo : findBestVideo(ctx.doc, ctx.win);
    if (!best) return null;

    const title = extractPageTitle(ctx.doc, spec.label, spec.titleSelectors);
    const forceVideoPiP = ctx.siteConfig.drmSafeMode;

    const buildActions = (): PiPAction[] => {
      const actions: PiPAction[] = [];

      const skipBtn =
        queryFirst<HTMLElement>(ctx.doc, spec.skipSelectors) ??
        findButtonByAriaPattern(
          ctx.doc,
          [/^skip\s+(intro|recap|credits)/i],
          spec.controlsContainerSelector,
        );
      if (skipBtn) {
        actions.push({
          id: 'skip-intro',
          label: 'Skip Intro',
          icon: '⏭',
          active: true,
          run: () => {
            safeClick(skipBtn);
          },
        });
      }

      const nextEpBtn =
        queryFirst<HTMLElement>(ctx.doc, spec.nextEpisodeSelectors) ??
        findButtonByAriaPattern(ctx.doc, [/next\s+episode/i], spec.controlsContainerSelector);
      if (nextEpBtn) {
        actions.push({
          id: 'next-episode',
          label: 'Next Ep',
          icon: '▶|',
          run: () => {
            safeClick(nextEpBtn);
          },
        });
      }

      return actions;
    };

    return {
      adapterId: 'ott',
      presentation: forceVideoPiP ? 'video-pip-only' : 'reparent-video',
      title,
      targetElement: best.video,
      video: best.video,
      drmProtected: true,
      captionObserver: createDomSubtitleObserver(ctx.doc, spec.subtitleSelectors, {
        win: ctx.win,
        getRoot: () =>
          (spec.controlsContainerSelector
            ? ctx.doc.querySelector(spec.controlsContainerSelector)
            : null) ?? ctx.doc,
      }),
      actions: buildActions,
    };
  },
};
