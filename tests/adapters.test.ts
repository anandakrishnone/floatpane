import { describe, expect, it, vi } from 'vitest';
import { youtubeAdapter, extractYouTubeChapters } from '../src/adapters/youtube';
import { ottAdapter } from '../src/adapters/ott';
import { meetingsAdapter } from '../src/adapters/meetings';
import { livestreamAdapter } from '../src/adapters/livestream';
import { musicAdapter } from '../src/adapters/music';
import { productivityAdapter } from '../src/adapters/productivity';
import { DEFAULT_SETTINGS, resolveSiteConfig } from '../src/types/settings';

function createCtx(rawUrl: string, drmSafeMode = false) {
  const url = new URL(rawUrl);
  const siteConfig = {
    ...resolveSiteConfig(DEFAULT_SETTINGS, url.hostname),
    preferredMode: drmSafeMode ? ('video' as const) : ('document' as const),
    drmSafeMode,
  };
  return {
    doc: document,
    win: window,
    url,
    settings: DEFAULT_SETTINGS,
    siteConfig,
  };
}

function attachPlayableVideo(className?: string): HTMLVideoElement {
  const video = document.createElement('video');
  if (className) video.className = className;
  video.src = 'https://example.com/stream.mp4';
  Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
  Object.defineProperty(video, 'paused', { value: false, configurable: true });
  vi.spyOn(video, 'getBoundingClientRect').mockReturnValue({
    width: 800,
    height: 450,
    left: 0,
    top: 0,
    right: 800,
    bottom: 450,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
  document.body.appendChild(video);
  return video;
}

describe('Site Adapters', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('YouTube adapter extracts chapters, controls, and live chat drawer', () => {
    document.body.innerHTML = `
      <h1 class="ytd-watch-metadata"><yt-formatted-string>Building FloatPane</yt-formatted-string></h1>
      <div id="description-inline-expander">
        <a href="/watch?v=1&t=0s">0:00</a> Intro
        <a href="/watch?v=1&t=75s">1:15</a> Architecture
      </div>
      <button class="ytp-subtitles-button" aria-pressed="true"></button>
      <button class="ytp-next-button"></button>
      <ytd-live-chat-frame id="chat"></ytd-live-chat-frame>
    `;
    attachPlayableVideo('html5-main-video');

    const chapters = extractYouTubeChapters(document);
    expect(chapters).toEqual([
      { title: 'Intro', startSeconds: 0 },
      { title: 'Architecture', startSeconds: 75 },
    ]);

    const session = youtubeAdapter.createSession(createCtx('https://www.youtube.com/watch?v=1'));
    expect(session).not.toBeNull();
    expect(session?.presentation).toBe('reparent-video');
    expect(session?.title).toBe('Building FloatPane');
    expect(session?.sidePanel?.label).toBe('Live Chat');

    const actions = session?.actions?.() ?? [];
    const cc = actions.find((a) => a.id === 'captions');
    expect(cc?.active).toBe(true);
    expect(actions.some((a) => a.id === 'next')).toBe(true);
  });

  it('YouTube adapter ignores hidden unloaded SPA videos and Comments on non-watch pages like /paid_memberships', () => {
    document.body.innerHTML = `
      <ytd-watch-flexy hidden>
        <video class="html5-main-video" src="blob:https://www.youtube.com/old"></video>
        <div id="comments">Old cached comments</div>
      </ytd-watch-flexy>
    `;
    const ghostVideo = document.querySelector<HTMLVideoElement>('video')!;
    Object.defineProperty(ghostVideo, 'readyState', { value: 0, configurable: true });
    Object.defineProperty(ghostVideo, 'paused', { value: true, configurable: true });

    const ctx = createCtx('https://www.youtube.com/paid_memberships');
    expect(youtubeAdapter.createSession(ctx)).toBeNull();
    expect(youtubeAdapter.getPresets?.(document, ctx.url)).toEqual([]);
  });

  it('YouTube caption observer suppresses stale Shorts/hidden captions when CC is off and groups visual lines when on', async () => {
    vi.useFakeTimers();
    try {
      document.body.innerHTML = `
        <div id="shorts-player" style="display: none">
          <span class="caption-visual-line">
            <span class="ytp-caption-segment">Stale Shorts caption</span>
          </span>
        </div>
        <div id="movie_player">
          <div class="ytp-caption-window-container">
            <span class="caption-visual-line">
              <span class="ytp-caption-segment">Line one</span>
              <span class="ytp-caption-segment">continues</span>
            </span>
            <span class="caption-visual-line">
              <span class="ytp-caption-segment">Second line</span>
            </span>
          </div>
          <button class="ytp-subtitles-button" aria-pressed="false"></button>
        </div>
      `;
      const video = attachPlayableVideo('html5-main-video');
      document.querySelector('#movie_player')!.appendChild(video);

      const session = youtubeAdapter.createSession(createCtx('https://www.youtube.com/watch?v=cc-guard'));
      expect(session).not.toBeNull();

      const emitted: string[] = [];
      const stop = session!.captionObserver!((txt) => emitted.push(txt));
      // CC is OFF: must never emit stale Shorts or Watch captions
      expect(emitted).toEqual([]);

      // Turning CC ON mirrors ONLY #movie_player's visual lines via scoped MutationObserver (~40ms debounce)
      const ccBtn = document.querySelector<HTMLButtonElement>('#movie_player .ytp-subtitles-button')!;
      ccBtn.setAttribute('aria-pressed', 'true');
      await Promise.resolve();
      vi.advanceTimersByTime(60);
      expect(emitted.at(-1)).toBe('Line one continues\nSecond line');

      // Turning CC back OFF clears mirrored captions immediately
      ccBtn.setAttribute('aria-pressed', 'false');
      await Promise.resolve();
      vi.advanceTimersByTime(60);
      expect(emitted.at(-1)).toBe('');

      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('OTT adapter mirrors Netflix DOM captions, exposes Skip Intro, and honors DRM Safe Mode', () => {
    document.body.innerHTML = `
      <div data-uia="video-title">Stranger Things</div>
      <div class="player-timedtext-text-container">Friends don't lie.</div>
      <button data-uia="player-skip-intro">Skip Intro</button>
    `;
    attachPlayableVideo();

    const normalSession = ottAdapter.createSession(createCtx('https://www.netflix.com/watch/1', false));
    expect(normalSession?.presentation).toBe('reparent-video');
    expect(normalSession?.drmProtected).toBe(true);

    const seenCaptions: string[] = [];
    const stop = normalSession?.captionObserver?.((text) => seenCaptions.push(text));
    expect(seenCaptions).toContain("Friends don't lie.");
    stop?.();

    const skipClick = vi.fn();
    document.querySelector('[data-uia="player-skip-intro"]')?.addEventListener('click', skipClick);
    const skipAction = normalSession?.actions?.().find((a) => a.id === 'skip-intro');
    expect(skipAction).toBeDefined();
    void skipAction?.run();
    expect(skipClick).toHaveBeenCalledTimes(1);

    const safeSession = ottAdapter.createSession(createCtx('https://www.netflix.com/watch/1', true));
    expect(safeSession?.presentation).toBe('video-pip-only');
  });

  it('OTT adapter supports JioHotstar and ZEE5 subtitles, Skip Intro, and DRM Safe Mode', () => {
    document.body.innerHTML = `
      <div class="player-title">Vikram</div>
      <div class="shaka-text-container"><span>Once upon a time there lived a ghost.</span></div>
      <button class="skipIntroBtn">Skip Intro</button>
    `;
    attachPlayableVideo();

    const jhSession = ottAdapter.createSession(createCtx('https://www.jiohotstar.com/in/movies/vikram', false));
    expect(jhSession?.presentation).toBe('reparent-video');
    expect(jhSession?.title).toBe('Vikram');

    const zeeSession = ottAdapter.createSession(createCtx('https://www.zee5.com/movies/details/vikram', false));
    expect(zeeSession?.presentation).toBe('reparent-video');
    expect(zeeSession?.title).toBe('Vikram');

    const captions: string[] = [];
    const stop = zeeSession?.captionObserver?.((text) => captions.push(text));
    expect(captions).toContain('Once upon a time there lived a ghost.');
    stop?.();
    expect(zeeSession?.actions?.().some((a) => a.id === 'skip-intro')).toBe(true);

    const zeeSafe = ottAdapter.createSession(createCtx('https://www.zee5.com/movies/details/vikram', true));
    expect(zeeSafe?.presentation).toBe('video-pip-only');
  });

  it('Meetings adapter binds Google Meet Mic, Camera, Raise Hand, and Leave Call controls', () => {
    document.body.innerHTML = `
      <button aria-label="Turn off microphone" data-is-muted="false"></button>
      <button aria-label="Turn off camera" data-is-muted="false"></button>
      <button aria-label="Raise hand" aria-pressed="false"></button>
      <button aria-label="Leave call"></button>
    `;
    attachPlayableVideo();

    const micClick = vi.fn();
    document.querySelector('[aria-label="Turn off microphone"]')?.addEventListener('click', micClick);

    const session = meetingsAdapter.createSession(createCtx('https://meet.google.com/abc-defg-hij'));
    expect(session).not.toBeNull();
    const actions = session?.actions?.() ?? [];
    expect(actions.map((a) => a.id)).toEqual(['mic', 'camera', 'hand', 'leave']);
    expect(actions.find((a) => a.id === 'leave')?.danger).toBe(true);

    void actions.find((a) => a.id === 'mic')?.run();
    expect(micClick).toHaveBeenCalledTimes(1);
  });

  it('Live Streams adapter pairs Twitch video with default-open Live Chat side panel', () => {
    document.body.innerHTML = `
      <h1 data-a-target="stream-title">Coding Live</h1>
      <section class="chat-room">Chat messages</section>
    `;
    attachPlayableVideo();

    const session = livestreamAdapter.createSession(createCtx('https://www.twitch.tv/ananda'));
    expect(session?.title).toBe('Coding Live');
    expect(session?.sidePanel?.defaultOpen).toBe(true);
    expect(session?.sidePanel?.element.classList.contains('chat-room')).toBe(true);
  });

  it('Music adapter creates a Spotify mini-player snapshot and wires transport buttons', () => {
    document.body.innerHTML = `
      <div data-testid="context-item-info-title"><a href="/track/1">Midnight City</a></div>
      <div data-testid="context-item-info-subtitles">M83</div>
      <img data-testid="cover-art-image" src="https://example.com/m83.jpg" />
      <span data-testid="playback-position">1:05</span>
      <span data-testid="playback-duration">4:03</span>
      <button data-testid="control-button-skip-back"></button>
      <button data-testid="control-button-playpause" aria-label="Pause"></button>
      <button data-testid="control-button-skip-forward"></button>
    `;

    const playClick = vi.fn();
    document.querySelector('[data-testid="control-button-playpause"]')?.addEventListener('click', playClick);

    const session = musicAdapter.createSession(createCtx('https://open.spotify.com/'));
    expect(session?.presentation).toBe('mini-player');

    const snap = session?.trackSnapshot?.();
    expect(snap).toMatchObject({
      title: 'Midnight City',
      subtitle: 'M83',
      currentTime: 65,
      duration: 243,
      isPlaying: true,
    });

    const playAction = session?.actions?.().find((a) => a.id === 'play-pause');
    void playAction?.run();
    expect(playClick).toHaveBeenCalledTimes(1);
  });

  it('Productivity adapter resolves AI Chat & Pomodoro DOM presets', () => {
    document.body.innerHTML = `<main id="thread">Chat thread</main>`;
    const session = productivityAdapter.createSession(createCtx('https://chatgpt.com/c/abc'));
    expect(session?.presentation).toBe('reparent-element');
    expect(session?.targetElement?.id).toBe('thread');
  });
});
