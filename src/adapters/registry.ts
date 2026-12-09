import type { SiteAdapter } from '../types/adapter';
import type { FloatPaneSettings, ToggleableAdapterId } from '../types/settings';
import { livestreamAdapter } from './livestream';
import { meetingsAdapter } from './meetings';
import { musicAdapter } from './music';
import { ottAdapter } from './ott';
import { productivityAdapter } from './productivity';
import { shortsAdapter } from './shorts';
import { universalAdapter } from './universal';
import { youtubeAdapter } from './youtube';

export const BUILTIN_ADAPTERS: readonly SiteAdapter[] = [
  shortsAdapter,
  musicAdapter,
  meetingsAdapter,
  ottAdapter,
  livestreamAdapter,
  youtubeAdapter,
  productivityAdapter,
  universalAdapter,
];

export class AdapterRegistry {
  private readonly adapters: SiteAdapter[];

  constructor(adapters: readonly SiteAdapter[] = BUILTIN_ADAPTERS) {
    this.adapters = [...adapters].sort((a, b) => b.priority - a.priority);
  }

  list(): readonly SiteAdapter[] {
    return this.adapters;
  }

  resolve(url: URL, doc: Document, settings: FloatPaneSettings): SiteAdapter {
    for (const adapter of this.adapters) {
      if (adapter.id !== 'universal') {
        const enabled = settings.enabledAdapters[adapter.id as ToggleableAdapterId];
        if (enabled === false) continue;
      }
      try {
        if (adapter.matches(url, doc)) {
          return adapter;
        }
      } catch {
        // Never allow a faulty matcher to crash resolution
      }
    }
    return universalAdapter;
  }
}
