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
});
