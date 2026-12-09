import { describe, expect, it } from 'vitest';
import { AdapterRegistry } from '../src/adapters/registry';
import { DEFAULT_SETTINGS } from '../src/types/settings';

describe('AdapterRegistry', () => {
  const registry = new AdapterRegistry();

  const cases: Array<[string, string]> = [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube'],
    ['https://www.youtube.com/shorts/abc123XYZ', 'shorts'],
    ['https://www.instagram.com/reels/C8xYz123/', 'shorts'],
    ['https://www.instagram.com/reel/C8xYz123/', 'shorts'],
    ['https://music.youtube.com/watch?v=abc123', 'music'],
    ['https://open.spotify.com/track/123', 'music'],
    ['https://www.netflix.com/watch/80100172', 'ott'],
    ['https://www.primevideo.com/detail/0ABC', 'ott'],
    ['https://www.amazon.in/gp/video/detail/B001', 'ott'],
    ['https://www.hotstar.com/in/shows/123', 'ott'],
    ['https://www.jiohotstar.com/in/shows/123', 'ott'],
    ['https://www.jiocinema.com/tv-shows/123', 'ott'],
    ['https://www.zee5.com/tv-shows/details/123', 'ott'],
    ['https://meet.google.com/abc-defg-hij', 'meetings'],
    ['https://us05web.zoom.us/wc/123456/join', 'meetings'],
    ['https://teams.microsoft.com/v2/', 'meetings'],
    ['https://www.twitch.tv/shroud', 'livestream'],
    ['https://kick.com/someone', 'livestream'],
    ['https://chatgpt.com/c/123', 'productivity'],
    ['https://claude.ai/chat/123', 'productivity'],
    ['https://gemini.google.com/app', 'productivity'],
    ['https://github.com/anandakrishnone/floatpane', 'productivity'],
    ['https://developer.mozilla.org/en-US/docs/Web/API/Document_Picture-in-Picture_API', 'productivity'],
    ['https://pomofocus.io/', 'productivity'],
    ['https://example.org/random-article', 'universal'],
  ];

  it.each(cases)('resolves %s to "%s"', (rawUrl, expectedId) => {
    const adapter = registry.resolve(new URL(rawUrl), document, DEFAULT_SETTINGS);
    expect(adapter.id).toBe(expectedId);
  });

  it('falls back to universal when a matching adapter is disabled in settings', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      enabledAdapters: {
        ...DEFAULT_SETTINGS.enabledAdapters,
        youtube: false,
      },
    };
    const adapter = registry.resolve(
      new URL('https://www.youtube.com/watch?v=123'),
      document,
      settings,
    );
    expect(adapter.id).toBe('universal');
  });
});
