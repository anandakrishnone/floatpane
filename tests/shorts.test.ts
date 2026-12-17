import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  detectShortsPlatform,
  ShortsAutoScroller,
  shortsAdapter,
} from '../src/adapters/shorts';
import { DEFAULT_SETTINGS, resolveSiteConfig } from '../src/types/settings';

function mountShortVideo(duration = 15, currentTime = 2): HTMLVideoElement {
  const video = document.createElement('video');
  video.src = 'https://example.com/short.mp4';
  Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
  Object.defineProperty(video, 'paused', { value: false, configurable: true });
  Object.defineProperty(video, 'duration', { value: duration, configurable: true });
  Object.defineProperty(video, 'currentTime', {
    value: currentTime,
    writable: true,
    configurable: true,
  });
  vi.spyOn(video, 'getBoundingClientRect').mockReturnValue({
    width: 360,
    height: 640,
    left: 200,
    top: 40,
    right: 560,
    bottom: 680,
    x: 200,
    y: 40,
    toJSON: () => ({}),
  } as DOMRect);
  document.body.appendChild(video);
  return video;
}

describe('Shorts & Reels Adapter', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('detects YouTube Shorts and Instagram Reels URLs without colliding with standard watch pages', () => {
    expect(detectShortsPlatform(new URL('https://www.youtube.com/shorts/abc123'))).toBe(
      'youtube-shorts',
    );
    expect(detectShortsPlatform(new URL('https://www.instagram.com/reels/xyz/'))).toBe(
      'instagram-reels',
    );
    expect(detectShortsPlatform(new URL('https://www.instagram.com/reel/xyz/'))).toBe(
      'instagram-reels',
    );
    expect(detectShortsPlatform(new URL('https://www.youtube.com/watch?v=abc123'))).toBeNull();
  });

  it('creates a vertical 9:16 session with Prev, Next, and persisted Auto-Scroll toggle', async () => {
    document.body.innerHTML = `
      <ytd-reel-video-renderer is-active>
        <h2 class="title"><yt-formatted-string>Coding Setup Short</yt-formatted-string></h2>
      </ytd-reel-video-renderer>
      <div id="navigation-button-down"><button aria-label="Next video">Next</button></div>
      <div id="navigation-button-up"><button aria-label="Previous video">Prev</button></div>
    `;
    const renderer = document.querySelector('ytd-reel-video-renderer')!;
    const vid = mountShortVideo();
    renderer.appendChild(vid);

    const nextClick = vi.fn();
    document.querySelector('#navigation-button-down button')?.addEventListener('click', nextClick);
    const onOverride = vi.fn();

    const url = new URL('https://www.youtube.com/shorts/abc123');
    const session = shortsAdapter.createSession({
      doc: document,
      win: window,
      url,
      settings: DEFAULT_SETTINGS,
      siteConfig: resolveSiteConfig(DEFAULT_SETTINGS, url.hostname),
      onUpdateSiteOverride: onOverride,
    });

    expect(session).not.toBeNull();
    expect(session?.presentation).toBe('reparent-video');
    expect(session?.defaultSize).toEqual({ width: 320, height: 568 });
    expect(session?.title).toBe('Coding Setup Short');

    const actions = session?.actions?.() ?? [];
    expect(actions.map((a) => a.id)).toEqual(['prev-short', 'next-short', 'auto-scroll']);

    await actions.find((a) => a.id === 'next-short')?.run();
    expect(nextClick).toHaveBeenCalledTimes(1);

    await actions.find((a) => a.id === 'auto-scroll')?.run();
    expect(onOverride).toHaveBeenCalledWith({ autoScroll: true });
    expect(session?.actions?.().find((a) => a.id === 'auto-scroll')?.active).toBe(true);
  });

  it('ShortsAutoScroller advances automatically when a looping Short nears the end', () => {
    vi.useFakeTimers();
    document.body.innerHTML = `<div id="navigation-button-down"><button aria-label="Next video">Next</button></div>`;
    const nextClick = vi.fn();
    document.querySelector('#navigation-button-down button')?.addEventListener('click', nextClick);

    const video = mountShortVideo(15, 14.8);
    const scroller = new ShortsAutoScroller(
      document,
      window,
      () => video,
      () => 'youtube-shorts',
    );
    scroller.setEnabled(true);

    vi.advanceTimersByTime(300);
    expect(nextClick).toHaveBeenCalledTimes(1);

    // Debounce prevents double-skipping immediately
    vi.advanceTimersByTime(300);
    expect(nextClick).toHaveBeenCalledTimes(1);

    scroller.stop();
  });

  it('extracts Instagram Reels @handle + caption and clicks official Reels toolbar controls', async () => {
    document.body.innerHTML = `
      <main>
        <div class="reel-card">
          <a href="/bhavanipayan/reels/" aria-label="bhavanipayan reels"></a>
          <div role="button">Follow</div>
          <div role="button">#muruga #tamilkadavul Temple vlog</div>
          <div class="vid-slot"></div>
        </div>
      </main>
      <div role="toolbar" aria-label="Reels navigation controls">
        <div role="button" aria-label="Navigate to previous Reel" aria-disabled="true"></div>
        <div role="button" aria-label="Navigate to next Reel"></div>
      </div>
    `;
    const slot = document.querySelector('.vid-slot')!;
    const vid = mountShortVideo(30, 5);
    slot.appendChild(vid);

    const nextClick = vi.fn();
    document
      .querySelector('[aria-label="Navigate to next Reel"]')
      ?.addEventListener('click', nextClick);

    const url = new URL('https://www.instagram.com/reels/DfO38zFp49L/');
    const session = shortsAdapter.createSession({
      doc: document,
      win: window,
      url,
      settings: DEFAULT_SETTINGS,
      siteConfig: resolveSiteConfig(DEFAULT_SETTINGS, url.hostname),
    });

    expect(session).not.toBeNull();
    expect(session?.presentation).toBe('reparent-video');
    expect(session?.title).toBe('@bhavanipayan · #muruga #tamilkadavul Temple vlog');

    const nextAction = session?.actions?.().find((a) => a.id === 'next-short');
    await nextAction?.run();
    expect(nextClick).toHaveBeenCalledTimes(1);
  });

  it('ShortsAutoScroller advances via unthrottled timeupdate/ended events even in background tabs', () => {
    document.body.innerHTML = `
      <div role="toolbar" aria-label="Reels navigation controls">
        <div role="button" aria-label="Navigate to next Reel"></div>
      </div>
    `;
    const nextClick = vi.fn();
    document
      .querySelector('[aria-label="Navigate to next Reel"]')
      ?.addEventListener('click', nextClick);

    const video = mountShortVideo(20, 10);
    const scroller = new ShortsAutoScroller(
      document,
      window,
      () => video,
      () => 'instagram-reels',
    );
    scroller.setEnabled(true);

    // Mid-clip progress should not advance
    video.currentTime = 12;
    video.dispatchEvent(new Event('timeupdate'));
    expect(nextClick).not.toHaveBeenCalled();

    // Ended event advances immediately without waiting for setInterval
    video.dispatchEvent(new Event('ended'));
    expect(nextClick).toHaveBeenCalledTimes(1);

    scroller.stop();
  });

  it('ShortsAutoScroller advances on JS-driven loop seek back to 0 even when video.loop is false', () => {
    document.body.innerHTML = `<div id="navigation-button-down"><button aria-label="Next video">Next</button></div>`;
    const nextClick = vi.fn();
    document.querySelector('#navigation-button-down button')?.addEventListener('click', nextClick);

    const video = mountShortVideo(10, 9.2);
    video.loop = false;

    const scroller = new ShortsAutoScroller(
      document,
      window,
      () => video,
      () => 'youtube-shorts',
    );
    scroller.setEnabled(true);

    // JS player loops by seeking back to 0 without setting video.loop
    video.currentTime = 0.05;
    video.dispatchEvent(new Event('seeking'));
    expect(nextClick).toHaveBeenCalledTimes(1);

    scroller.stop();
  });

  it('exposes YouTube Shorts CC toggle action and mirrors live #shorts-player captions', async () => {
    document.body.innerHTML = `
      <div id="shorts-player">
        <div class="ytp-caption-window-container">
          <span class="ytp-caption-segment">Hello Shorts captions</span>
        </div>
      </div>
      <ytd-shorts-player-controls>
        <ytm-closed-captioning-button>
          <button class="ytmClosedCaptioningButtonButton" aria-label="Subtitles/CC turned off" aria-pressed="false"></button>
        </ytm-closed-captioning-button>
      </ytd-shorts-player-controls>
    `;
    const vid = mountShortVideo();
    document.querySelector('#shorts-player')!.appendChild(vid);

    const ccEl = document.querySelector<HTMLButtonElement>('.ytmClosedCaptioningButtonButton')!;
    ccEl.addEventListener('click', () => {
      const next = ccEl.getAttribute('aria-pressed') !== 'true';
      ccEl.setAttribute('aria-pressed', String(next));
    });

    const url = new URL('https://www.youtube.com/shorts/cc123');
    const session = shortsAdapter.createSession({
      doc: document,
      win: window,
      url,
      settings: DEFAULT_SETTINGS,
      siteConfig: resolveSiteConfig(DEFAULT_SETTINGS, url.hostname),
    });

    const actions = session?.actions?.() ?? [];
    expect(actions.map((a) => a.id)).toEqual(['prev-short', 'next-short', 'captions', 'auto-scroll']);

    const ccAction = actions.find((a) => a.id === 'captions');
    expect(ccAction?.active).toBe(false);
    expect(ccAction?.disabled).toBe(false);

    // While Shorts CC is OFF, caption observer must not leak captions
    const seenWhileOff: string[] = [];
    const stopOff = session?.captionObserver?.((txt) => seenWhileOff.push(txt));
    expect(seenWhileOff).toEqual([]);
    stopOff?.();

    await ccAction?.run();
    expect(session?.actions?.().find((a) => a.id === 'captions')?.active).toBe(true);

    const seen: string[] = [];
    const stop = session?.captionObserver?.((txt) => seen.push(txt));
    expect(seen).toContain('Hello Shorts captions');
    stop?.();
  });
});
