import type { AdapterContext, AdapterSession, SiteAdapter, WidgetPreset } from '../types/adapter';
import { findBestVideo } from '../core/video-finder';
import { queryFirst } from '../shared/dom';
import { extractPageTitle } from './base';

const GENERIC_PRESETS: WidgetPreset[] = [
  {
    id: 'main-content',
    label: 'Main Content',
    description: 'Float the primary article or main container on this page',
    resolve: (doc) => queryFirst<HTMLElement>(doc, ['main', 'article', '[role="main"]']),
  },
];

export const universalAdapter: SiteAdapter = {
  id: 'universal',
  name: 'Universal Engine',
  category: 'universal',
  description: 'Auto-detects videos across Shadow DOM & iframes, plus arbitrary element pop-out on any webpage.',
  priority: 0,

  matches(): boolean {
    return true;
  },

  getPresets(): WidgetPreset[] {
    return GENERIC_PRESETS;
  },

  canAutoPiP(doc: Document): boolean {
    const best = findBestVideo(doc);
    return Boolean(best?.playing);
  },

  createSession(ctx: AdapterContext): AdapterSession | null {
    const { doc, win, presetId, siteConfig } = ctx;

    if (presetId) {
      const preset = GENERIC_PRESETS.find((p) => p.id === presetId);
      const target = preset?.resolve(doc);
      if (target) {
        return {
          adapterId: 'universal',
          presentation: 'reparent-element',
          title: extractPageTitle(doc, preset?.label ?? 'Floating Pane'),
          targetElement: target,
          preservePageStyles: true,
        };
      }
    }

    const best = ctx.bestVideo !== undefined ? ctx.bestVideo : findBestVideo(doc, win);
    if (!best) return null;

    const presentation =
      siteConfig.preferredMode === 'video' ? 'video-pip-only' : 'reparent-video';

    return {
      adapterId: 'universal',
      presentation,
      title: extractPageTitle(doc, ctx.url.hostname),
      targetElement: best.video,
      video: best.video,
    };
  },
};
