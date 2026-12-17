import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLiveDvrWindow, VideoPiPEngine } from '../src/core/video-pip';

function mockTimeRanges(startSec: number, endSec: number): TimeRanges {
  return {
    length: 1,
    start: () => startSec,
    end: () => endSec,
  };
}

describe('VideoPiPEngine live DVR seek support', () => {
  const origMediaSession = Object.getOwnPropertyDescriptor(navigator, 'mediaSession');

  afterEach(() => {
    document.body.innerHTML = '';
    if (origMediaSession) {
      Object.defineProperty(navigator, 'mediaSession', origMediaSession);
    } else {
      delete (navigator as unknown as { mediaSession?: unknown }).mediaSession;
    }
    delete (HTMLVideoElement.prototype as unknown as { requestPictureInPicture?: unknown })
      .requestPictureInPicture;
  });

  it('publishes finite DVR position state and maps seekto/back/forward inside rolling live seekable window', async () => {
    const handlers = new Map<string, MediaSessionActionHandler | null>();
    const setPositionState = vi.fn();

    Object.defineProperty(navigator, 'mediaSession', {
      value: {
        setPositionState,
        setActionHandler: vi.fn((action: string, handler: MediaSessionActionHandler | null) => {
          handlers.set(action, handler);
        }),
      },
      configurable: true,
    });

    const video = document.createElement('video');
    Object.defineProperty(video, 'duration', { value: Infinity, configurable: true });
    Object.defineProperty(video, 'seekable', {
      value: mockTimeRanges(1000, 4600),
      configurable: true,
    });
    Object.defineProperty(video, 'currentTime', { value: 4300, writable: true, configurable: true });
    Object.defineProperty(video, 'playbackRate', { value: 1, writable: true, configurable: true });
    Object.defineProperty(video, 'requestPictureInPicture', {
      value: vi.fn().mockResolvedValue({}),
      configurable: true,
    });
    document.body.appendChild(video);

    const engine = new VideoPiPEngine(document);
    const ok = await engine.open(video, null, 10);
    expect(ok).toBe(true);

    // Must publish finite DVR duration (3600s) instead of Infinity so Chromium shows -10s / +10s buttons
    expect(setPositionState).toHaveBeenCalledWith({
      duration: 3600,
      playbackRate: 1,
      position: 3300,
    });

    // Chrome clicking Replay 10s invokes seekto(position - 10) = 3290 -> maps to 1000 + 3290 = 4290
    const seekTo = handlers.get('seekto');
    expect(typeof seekTo).toBe('function');
    seekTo?.({ action: 'seekto', seekTime: 3290 });
    expect(video.currentTime).toBe(4290);

    // Chrome clicking Forward 10s invokes seekto(position + 10) = 3300 -> maps to 4300
    seekTo?.({ action: 'seekto', seekTime: 3300 });
    expect(video.currentTime).toBe(4300);

    // seekbackward / seekforward stay clamped inside [1000, 4600]
    handlers.get('seekbackward')?.({ action: 'seekbackward', seekOffset: 5000 });
    expect(video.currentTime).toBe(1000);
    handlers.get('seekforward')?.({ action: 'seekforward', seekOffset: 5000 });
    expect(video.currentTime).toBe(4600);

    await engine.close();
  });

  it('detects YouTube Live DVR even when HTMLVideoElement.duration is finite', () => {
    const player = document.createElement('div');
    player.className = 'html5-video-player ytp-live';
    const video = document.createElement('video');
    Object.defineProperty(video, 'duration', { value: 7200, configurable: true });
    Object.defineProperty(video, 'seekable', {
      value: mockTimeRanges(0, 7200),
      configurable: true,
    });
    Object.defineProperty(video, 'currentTime', { value: 6500, writable: true, configurable: true });
    player.appendChild(video);
    document.body.appendChild(player);

    expect(getLiveDvrWindow(document, video)).toEqual({
      start: 0,
      end: 7200,
      duration: 7200,
      position: 6500,
    });
  });

  it('returns null for non-DVR live streams and standard VOD videos', () => {
    const nonDvr = document.createElement('video');
    Object.defineProperty(nonDvr, 'duration', { value: Infinity, configurable: true });
    Object.defineProperty(nonDvr, 'seekable', {
      value: mockTimeRanges(100, 108),
      configurable: true,
    });
    Object.defineProperty(nonDvr, 'currentTime', { value: 107, writable: true, configurable: true });
    expect(getLiveDvrWindow(document, nonDvr)).toBeNull();

    const vod = document.createElement('video');
    Object.defineProperty(vod, 'duration', { value: 600, configurable: true });
    Object.defineProperty(vod, 'seekable', {
      value: mockTimeRanges(0, 600),
      configurable: true,
    });
    Object.defineProperty(vod, 'currentTime', { value: 120, writable: true, configurable: true });
    expect(getLiveDvrWindow(document, vod)).toBeNull();
  });

  it('re-asserts prev/next MediaSession actions after Shorts navigation and swaps video nodes safely', async () => {
    const handlers = new Map<string, MediaSessionActionHandler | null>();
    Object.defineProperty(navigator, 'mediaSession', {
      value: {
        metadata: null,
        playbackState: 'none',
        setActionHandler: vi.fn((action: string, handler: MediaSessionActionHandler | null) => {
          handlers.set(action, handler);
        }),
      },
      configurable: true,
    });

    const v1 = document.createElement('video');
    const v2 = document.createElement('video');
    Object.defineProperty(v1, 'readyState', { value: 4, configurable: true });
    Object.defineProperty(v2, 'readyState', { value: 4, configurable: true });
    const req1 = vi.fn().mockResolvedValue({});
    const req2 = vi.fn().mockImplementation(async () => {
      // Simulate Chromium firing leavepictureinpicture on v1 during swap to v2
      v1.dispatchEvent(new Event('leavepictureinpicture'));
      return {};
    });
    Object.defineProperty(v1, 'requestPictureInPicture', { value: req1, configurable: true });
    Object.defineProperty(v2, 'requestPictureInPicture', { value: req2, configurable: true });
    document.body.append(v1, v2);

    const onClose = vi.fn();
    const swapHolder: { fn: ((v: HTMLVideoElement) => void) | null } = { fn: null };
    const nextRun = vi.fn();
    const prevRun = vi.fn();

    const engine = new VideoPiPEngine(document);
    await engine.open(
      v1,
      {
        adapterId: 'shorts',
        presentation: 'reparent-video',
        title: '@creator · Demo Reel',
        video: v1,
        actions: () => [
          { id: 'prev-short', label: 'Previous', icon: '↑', run: prevRun },
          { id: 'next-short', label: 'Next', icon: '↓', run: nextRun },
        ],
        observeActiveVideo: (cb) => {
          swapHolder.fn = cb;
          return () => {
            swapHolder.fn = null;
          };
        },
      },
      10,
      onClose,
    );

    expect(typeof handlers.get('nexttrack')).toBe('function');
    expect(typeof handlers.get('previoustrack')).toBe('function');
    expect(handlers.get('seekbackward')).toBeNull();
    expect(handlers.get('seekforward')).toBeNull();

    // Simulate YouTube Shorts wiping nexttrack/previoustrack on play -> engine restores them
    handlers.set('nexttrack', null);
    handlers.set('previoustrack', null);
    v1.dispatchEvent(new Event('play'));
    expect(typeof handlers.get('nexttrack')).toBe('function');
    expect(typeof handlers.get('previoustrack')).toBe('function');
    expect(handlers.get('seekbackward')).toBeNull();
    expect(handlers.get('seekforward')).toBeNull();

    // Simulate Instagram Reels swapping to v2 while v1 fires leavepictureinpicture
    swapHolder.fn?.(v2);
    await new Promise((r) => setTimeout(r, 20));
    expect(req2).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(engine.getActiveVideo()).toBe(v2);

    // Programmatic close must fire onClose exactly once even without synchronous leavepictureinpicture
    await engine.close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
