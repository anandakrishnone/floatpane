import type { AdapterContext, AdapterSession, PiPAction, SiteAdapter, TrackSnapshot } from '../types/adapter';
import { getTextTrimmed, queryFirst, safeClick } from '../shared/dom';
import { parseTimecode } from '../shared/time';

type MusicService = 'spotify' | 'ytmusic';

export function detectMusicService(url: URL): MusicService | null {
  const host = url.hostname.toLowerCase();
  if (host === 'open.spotify.com') return 'spotify';
  if (host === 'music.youtube.com') return 'ytmusic';
  return null;
}

function readSpotifySnapshot(doc: Document): TrackSnapshot | null {
  const titleEl = queryFirst(doc, [
    '[data-testid="context-item-info-title"] a',
    '[data-testid="context-item-info-title"]',
    '[data-testid="now-playing-widget"] a[href*="/track/"]',
  ]);
  const artistEl = queryFirst(doc, [
    '[data-testid="context-item-info-subtitles"]',
    '[data-testid="context-item-info-artist"]',
  ]);
  const artEl = queryFirst<HTMLImageElement>(doc, [
    '[data-testid="cover-art-image"]',
    '[data-testid="now-playing-widget"] img',
  ]);
  const playBtn = doc.querySelector<HTMLElement>('[data-testid="control-button-playpause"]');
  const posText = getTextTrimmed(doc.querySelector('[data-testid="playback-position"]'));
  const durText = getTextTrimmed(doc.querySelector('[data-testid="playback-duration"]'));

  const msMeta = typeof navigator !== 'undefined' ? navigator.mediaSession?.metadata : null;
  const title = getTextTrimmed(titleEl) || msMeta?.title || '';
  const subtitle = getTextTrimmed(artistEl) || msMeta?.artist || '';
  const artwork = artEl?.src || msMeta?.artwork?.[0]?.src;

  if (!title && !playBtn) return null;

  const isPlaying = Boolean(
    playBtn && /pause/i.test(playBtn.getAttribute('aria-label') ?? ''),
  );

  return {
    title: title || 'Spotify',
    subtitle,
    artwork,
    currentTime: parseTimecode(posText) ?? undefined,
    duration: parseTimecode(durText) ?? undefined,
    isPlaying,
  };
}

function readYtMusicSnapshot(doc: Document): TrackSnapshot | null {
  const titleEl = queryFirst(doc, ['ytmusic-player-bar .title', '.content-info-wrapper .title']);
  const artistEl = queryFirst(doc, [
    'ytmusic-player-bar .byline',
    '.content-info-wrapper .byline',
  ]);
  const artEl = queryFirst<HTMLImageElement>(doc, [
    'ytmusic-player-bar img.image',
    'ytmusic-player-bar img',
  ]);
  const playBtn = queryFirst<HTMLElement>(doc, ['#play-pause-button', 'ytmusic-player-bar .play-pause-button']);
  const timeInfo = getTextTrimmed(doc.querySelector('.time-info'));
  const [curRaw, durRaw] = timeInfo.split('/').map((s) => s.trim());

  const msMeta = typeof navigator !== 'undefined' ? navigator.mediaSession?.metadata : null;
  const title = getTextTrimmed(titleEl) || msMeta?.title || '';
  const subtitle = getTextTrimmed(artistEl) || msMeta?.artist || '';
  const artwork = artEl?.src || msMeta?.artwork?.[0]?.src;

  if (!title && !playBtn) return null;

  const isPlaying = Boolean(
    playBtn && /pause/i.test(playBtn.getAttribute('aria-label') ?? playBtn.getAttribute('title') ?? ''),
  );

  return {
    title: title || 'YouTube Music',
    subtitle,
    artwork,
    currentTime: curRaw ? parseTimecode(curRaw) ?? undefined : undefined,
    duration: durRaw ? parseTimecode(durRaw) ?? undefined : undefined,
    isPlaying,
  };
}

export const musicAdapter: SiteAdapter = {
  id: 'music',
  name: 'Music Mini-Player',
  category: 'music',
  description: 'Spotify Web & YouTube Music — always-on-top mini-player with album artwork, transport controls, and progress bar.',
  priority: 95,

  matches(url: URL): boolean {
    return detectMusicService(url) !== null;
  },

  canAutoPiP(doc: Document, url: URL): boolean {
    const service = detectMusicService(url);
    if (!service) return false;
    const snap = service === 'spotify' ? readSpotifySnapshot(doc) : readYtMusicSnapshot(doc);
    return Boolean(snap?.isPlaying);
  },

  createSession(ctx: AdapterContext): AdapterSession | null {
    const service = detectMusicService(ctx.url);
    if (!service) return null;

    const readSnapshot = () =>
      service === 'spotify' ? readSpotifySnapshot(ctx.doc) : readYtMusicSnapshot(ctx.doc);

    const buildActions = (): PiPAction[] => {
      const snap = readSnapshot();

      if (service === 'spotify') {
        const prevBtn = ctx.doc.querySelector<HTMLElement>('[data-testid="control-button-skip-back"]');
        const playBtn = ctx.doc.querySelector<HTMLElement>('[data-testid="control-button-playpause"]');
        const nextBtn = ctx.doc.querySelector<HTMLElement>('[data-testid="control-button-skip-forward"]');
        const muteBtn = ctx.doc.querySelector<HTMLElement>('[data-testid="volume-bar-toggle-mute-button"]');

        return [
          {
            id: 'prev',
            label: '',
            icon: '⏮',
            title: 'Previous track',
            disabled: !prevBtn,
            run: () => {
              safeClick(prevBtn);
            },
          },
          {
            id: 'play-pause',
            label: '',
            icon: snap?.isPlaying ? '⏸' : '▶',
            title: snap?.isPlaying ? 'Pause' : 'Play',
            disabled: !playBtn,
            run: () => {
              safeClick(playBtn);
            },
          },
          {
            id: 'next',
            label: '',
            icon: '⏭',
            title: 'Next track',
            disabled: !nextBtn,
            run: () => {
              safeClick(nextBtn);
            },
          },
          {
            id: 'mute',
            label: '',
            icon: '🔊',
            title: 'Toggle mute',
            disabled: !muteBtn,
            run: () => {
              safeClick(muteBtn);
            },
          },
        ];
      }

      // YouTube Music
      const prevBtn = queryFirst<HTMLElement>(ctx.doc, ['.previous-button', 'tp-yt-paper-icon-button.previous-button']);
      const playBtn = queryFirst<HTMLElement>(ctx.doc, ['#play-pause-button', '.play-pause-button']);
      const nextBtn = queryFirst<HTMLElement>(ctx.doc, ['.next-button', 'tp-yt-paper-icon-button.next-button']);
      const likeBtn = queryFirst<HTMLElement>(ctx.doc, ['ytmusic-like-button-renderer .like']);

      return [
        {
          id: 'prev',
          label: '',
          icon: '⏮',
          title: 'Previous track',
          disabled: !prevBtn,
          run: () => {
            safeClick(prevBtn);
          },
        },
        {
          id: 'play-pause',
          label: '',
          icon: snap?.isPlaying ? '⏸' : '▶',
          title: snap?.isPlaying ? 'Pause' : 'Play',
          disabled: !playBtn,
          run: () => {
            safeClick(playBtn);
          },
        },
        {
          id: 'next',
          label: '',
          icon: '⏭',
          title: 'Next track',
          disabled: !nextBtn,
          run: () => {
            safeClick(nextBtn);
          },
        },
        {
          id: 'like',
          label: '',
          icon: '👍',
          title: 'Like track',
          disabled: !likeBtn,
          run: () => {
            safeClick(likeBtn);
          },
        },
      ];
    };

    const mediaEl = ctx.doc.querySelector<HTMLMediaElement>('audio, video');

    return {
      adapterId: 'music',
      presentation: 'mini-player',
      title: service === 'spotify' ? 'Spotify' : 'YouTube Music',
      trackSnapshot: readSnapshot,
      actions: buildActions,
      seekTo: mediaEl
        ? (seconds) => {
            if (Number.isFinite(seconds)) {
              mediaEl.currentTime = Math.max(0, seconds);
            }
          }
        : undefined,
      defaultSize: { width: 350, height: 196 },
    };
  },
};
