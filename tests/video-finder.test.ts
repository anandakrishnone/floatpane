import { describe, expect, it, vi } from 'vitest';
import { findAllVideos, findBestVideo, unlockVideoForPiP } from '../src/core/video-finder';

function mockRect(el: Element, width: number, height: number, left = 0, top = 0) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    width,
    height,
    left,
    top,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect);
}

function makeVideo(opts: {
  paused?: boolean;
  muted?: boolean;
  readyState?: number;
  width?: number;
  height?: number;
  src?: string;
  disablePiP?: boolean;
}): HTMLVideoElement {
  const video = document.createElement('video');
  if (opts.src) video.src = opts.src;
  if (opts.disablePiP) {
    video.setAttribute('disablepictureinpicture', '');
    Object.defineProperty(video, 'disablePictureInPicture', {
      value: true,
      writable: true,
      configurable: true,
    });
  }
  Object.defineProperty(video, 'paused', { value: opts.paused ?? true, configurable: true });
  Object.defineProperty(video, 'ended', { value: false, configurable: true });
  Object.defineProperty(video, 'muted', { value: opts.muted ?? false, configurable: true });
  Object.defineProperty(video, 'volume', { value: 1, configurable: true });
  Object.defineProperty(video, 'readyState', { value: opts.readyState ?? 4, configurable: true });
  mockRect(video, opts.width ?? 640, opts.height ?? 360);
  return video;
}

describe('video-finder', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('pierces open Shadow DOM to discover nested videos', () => {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const shadowVideo = makeVideo({ paused: false, src: 'https://example.com/a.mp4' });
    shadow.appendChild(shadowVideo);
    document.body.appendChild(host);

    const found = findAllVideos(document);
    expect(found).toContain(shadowVideo);
  });

  it('ranks actively playing main video above paused or muted previews', () => {
    const pausedBig = makeVideo({
      paused: true,
      width: 900,
      height: 500,
      src: 'https://example.com/big.mp4',
    });
    const playingMain = makeVideo({
      paused: false,
      muted: false,
      width: 640,
      height: 360,
      src: 'https://example.com/live.mp4',
    });
    const mutedThumb = makeVideo({
      paused: false,
      muted: true,
      width: 80,
      height: 50,
      src: 'https://example.com/thumb.mp4',
    });

    document.body.append(pausedBig, playingMain, mutedThumb);

    const best = findBestVideo(document, window);
    expect(best?.video).toBe(playingMain);
    expect(best?.playing).toBe(true);
  });

  it('strips disablePictureInPicture attribute and flag on unlock', () => {
    const video = makeVideo({
      paused: false,
      src: 'https://example.com/locked.mp4',
      disablePiP: true,
    });
    document.body.appendChild(video);

    unlockVideoForPiP(video);
    expect(video.hasAttribute('disablepictureinpicture')).toBe(false);
    expect(video.disablePictureInPicture).toBe(false);
  });

  it('ignores unloaded (readyState 0) and hidden SPA ghost videos', () => {
    const unloaded = makeVideo({
      paused: true,
      readyState: 0,
      src: 'blob:https://www.youtube.com/stale',
    });
    const hiddenWrap = document.createElement('div');
    hiddenWrap.setAttribute('hidden', '');
    const hiddenLoaded = makeVideo({
      paused: true,
      readyState: 4,
      src: 'https://example.com/cached.mp4',
    });
    hiddenWrap.appendChild(hiddenLoaded);
    document.body.append(unloaded, hiddenWrap);

    expect(findBestVideo(document, window)).toBeNull();
  });
});
