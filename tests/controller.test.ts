import { describe, expect, it, vi } from 'vitest';
import { FloatPaneController } from '../src/core/controller';

describe('FloatPaneController', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    delete (window as unknown as { documentPictureInPicture?: unknown }).documentPictureInPicture;
    delete (HTMLVideoElement.prototype as unknown as { requestPictureInPicture?: unknown })
      .requestPictureInPicture;
  });

  it('falls back to native Video PiP when Document PiP is unavailable', async () => {
    const reqPiP = vi.fn().mockResolvedValue({});
    Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
      value: reqPiP,
      configurable: true,
    });

    const video = document.createElement('video');
    video.src = 'https://example.com/demo.mp4';
    Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
    Object.defineProperty(video, 'paused', { value: false, configurable: true });
    vi.spyOn(video, 'getBoundingClientRect').mockReturnValue({
      width: 640,
      height: 360,
      left: 0,
      top: 0,
      right: 640,
      bottom: 360,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    document.body.appendChild(video);

    const onStateChange = vi.fn();
    const controller = new FloatPaneController(window, document, { onStateChange });
    await controller.init();

    const result = await controller.togglePiP();
    expect(result.ok).toBe(true);
    expect(result.mode).toBe('video');
    expect(reqPiP).toHaveBeenCalledTimes(1);
    expect(onStateChange).toHaveBeenCalledWith(
      expect.objectContaining({ active: true, mode: 'video' }),
    );

    controller.destroy();
  });

  it('delegates to cross-origin iframe Video PiP when no top-frame video exists', async () => {
    const requestIframeVideoPiP = vi.fn().mockResolvedValue(true);
    const getIframeVideoCount = vi.fn().mockResolvedValue(1);

    const controller = new FloatPaneController(window, document, {
      requestIframeVideoPiP,
      getIframeVideoCount,
    });
    await controller.init();

    const status = await controller.getStatus();
    expect(status.iframeVideoCount).toBe(1);
    expect(status.canPopMedia).toBe(true);

    const result = await controller.togglePiP();
    expect(result.ok).toBe(true);
    expect(result.mode).toBe('iframe-video');
    expect(requestIframeVideoPiP).toHaveBeenCalledTimes(1);

    controller.destroy();
  });

  it('returns a helpful error when neither videos nor presets exist', async () => {
    const controller = new FloatPaneController(window, document);
    await controller.init();

    const result = await controller.togglePiP();
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/Pick Element/i);

    controller.destroy();
  });

  it('reports No video and disables Float Video on YouTube non-watch pages with cached hidden videos', async () => {
    document.body.innerHTML = `
      <ytd-watch-flexy hidden>
        <video class="html5-main-video" src="blob:https://www.youtube.com/old"></video>
        <div id="comments">Cached comments</div>
      </ytd-watch-flexy>
    `;
    const ghost = document.querySelector<HTMLVideoElement>('video')!;
    Object.defineProperty(ghost, 'readyState', { value: 0, configurable: true });
    Object.defineProperty(ghost, 'paused', { value: true, configurable: true });

    const fakeWin = {
      ...window,
      location: new URL('https://www.youtube.com/paid_memberships'),
      innerWidth: 1280,
      innerHeight: 800,
      addEventListener: window.addEventListener.bind(window),
      removeEventListener: window.removeEventListener.bind(window),
      setInterval: window.setInterval.bind(window),
      clearInterval: window.clearInterval.bind(window),
      setTimeout: window.setTimeout.bind(window),
      clearTimeout: window.clearTimeout.bind(window),
      getComputedStyle: window.getComputedStyle.bind(window),
    } as unknown as Window;

    const controller = new FloatPaneController(fakeWin, document);
    await controller.init();

    const status = await controller.getStatus();
    expect(status.videoCount).toBe(0);
    expect(status.canPopMedia).toBe(false);
    expect(status.presets).toEqual([]);
    expect(status.media.subtitle).toContain('No video');
    expect(status.media.ctaLabel).toBe('No Video');

    controller.destroy();
  });

  it('routes YouTube Watch and Shorts to Custom Document PiP when Document PiP is available', async () => {
    const mockPipDoc = document.implementation.createHTMLDocument('PiP');
    const mockPipWin = {
      document: mockPipDoc,
      closed: false,
      innerWidth: 320,
      innerHeight: 568,
      close: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      setInterval: window.setInterval.bind(window),
      clearInterval: window.clearInterval.bind(window),
      setTimeout: window.setTimeout.bind(window),
      clearTimeout: window.clearTimeout.bind(window),
    };
    const reqDocPiP = vi.fn().mockResolvedValue(mockPipWin);
    const reqVideoPiP = vi.fn().mockResolvedValue({});
    Object.defineProperty(window, 'documentPictureInPicture', {
      value: { requestWindow: reqDocPiP },
      configurable: true,
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
      value: reqVideoPiP,
      configurable: true,
    });

    for (const rawUrl of [
      'https://www.youtube.com/watch?v=demo123',
      'https://www.youtube.com/shorts/short123',
    ]) {
      document.body.innerHTML = '';
      mockPipDoc.head.innerHTML = '';
      mockPipDoc.body.innerHTML = '';
      const video = document.createElement('video');
      video.className = 'html5-main-video';
      video.src = 'https://example.com/demo.mp4';
      Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
      Object.defineProperty(video, 'paused', { value: false, configurable: true });
      vi.spyOn(video, 'getBoundingClientRect').mockReturnValue({
        width: 640,
        height: 360,
        left: 0,
        top: 0,
        right: 640,
        bottom: 360,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect);
      document.body.appendChild(video);

      const fakeWin = {
        ...window,
        location: new URL(rawUrl),
        innerWidth: 1280,
        innerHeight: 800,
        documentPictureInPicture: { requestWindow: reqDocPiP },
        addEventListener: window.addEventListener.bind(window),
        removeEventListener: window.removeEventListener.bind(window),
        setInterval: window.setInterval.bind(window),
        clearInterval: window.clearInterval.bind(window),
        setTimeout: window.setTimeout.bind(window),
        clearTimeout: window.clearTimeout.bind(window),
        getComputedStyle: window.getComputedStyle.bind(window),
      } as unknown as Window;

      const controller = new FloatPaneController(fakeWin, document);
      await controller.init();

      const res = await controller.togglePiP();
      expect(res.ok).toBe(true);
      expect(res.mode).toBe('document');
      controller.destroy();
    }

    expect(reqDocPiP).toHaveBeenCalledTimes(2);
    expect(reqVideoPiP).not.toHaveBeenCalled();
  });

  it('opens PiP on Auto-PiP tab shift and exits automatically when returning to the tab', async () => {
    const origMediaSession = Object.getOwnPropertyDescriptor(navigator, 'mediaSession');
    const origVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    const origPipEl = Object.getOwnPropertyDescriptor(document, 'pictureInPictureElement');
    const origExitPiP = Object.getOwnPropertyDescriptor(document, 'exitPictureInPicture');

    const handlers = new Map<string, MediaSessionActionHandler | null>();
    Object.defineProperty(navigator, 'mediaSession', {
      value: {
        setActionHandler: vi.fn((action: string, handler: MediaSessionActionHandler | null) => {
          handlers.set(action, handler);
        }),
      },
      configurable: true,
    });

    const video = document.createElement('video');
    video.src = 'https://example.com/demo.mp4';
    Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
    Object.defineProperty(video, 'paused', { value: false, configurable: true });
    vi.spyOn(video, 'getBoundingClientRect').mockReturnValue({
      width: 640,
      height: 360,
      left: 0,
      top: 0,
      right: 640,
      bottom: 360,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    document.body.appendChild(video);

    let pipEl: Element | null = null;
    Object.defineProperty(document, 'pictureInPictureElement', {
      get: () => pipEl,
      configurable: true,
    });
    const reqPiP = vi.fn().mockImplementation(async () => {
      pipEl = video;
      return {};
    });
    const exitPiP = vi.fn().mockImplementation(async () => {
      pipEl = null;
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
      value: reqPiP,
      configurable: true,
    });
    Object.defineProperty(document, 'exitPictureInPicture', {
      value: exitPiP,
      configurable: true,
    });

    try {
      const controller = new FloatPaneController(window, document);
      await controller.init();

      const trigger = handlers.get('enterpictureinpicture');
      expect(typeof trigger).toBe('function');

      // Simulate tab shift firing Auto-PiP
      trigger?.({ action: 'enterpictureinpicture' as MediaSessionAction });
      await new Promise((r) => setTimeout(r, 10));
      expect(reqPiP).toHaveBeenCalledTimes(1);

      // Simulate returning to the tab -> should automatically exit PiP
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((r) => setTimeout(r, 10));
      expect(exitPiP).toHaveBeenCalledTimes(1);

      controller.destroy();
    } finally {
      if (origMediaSession) Object.defineProperty(navigator, 'mediaSession', origMediaSession);
      else delete (navigator as unknown as { mediaSession?: unknown }).mediaSession;
      if (origVisibility) Object.defineProperty(document, 'visibilityState', origVisibility);
      if (origPipEl) Object.defineProperty(document, 'pictureInPictureElement', origPipEl);
      else delete (document as unknown as { pictureInPictureElement?: unknown }).pictureInPictureElement;
      if (origExitPiP) Object.defineProperty(document, 'exitPictureInPicture', origExitPiP);
      else delete (document as unknown as { exitPictureInPicture?: unknown }).exitPictureInPicture;
    }
  });

  it('disables Float Video on generic webpages with <main> and zero videos so Pick Area is promoted', async () => {
    document.body.innerHTML = `<main><article><h1>Article without video</h1></article></main>`;

    const controller = new FloatPaneController(window, document);
    await controller.init();

    const status = await controller.getStatus();
    expect(status.adapter.id).toBe('universal');
    expect(status.videoCount).toBe(0);
    expect(status.canPopMedia).toBe(false);
    expect(status.media.ctaLabel).toBe('No Video');
    expect(status.presets.some((p) => p.id === 'main-content' && p.available)).toBe(true);

    controller.destroy();
  });

  it('re-asserts Auto-PiP MediaSession handler when a site overwrites it on video play', async () => {
    const origMediaSession = Object.getOwnPropertyDescriptor(navigator, 'mediaSession');
    const handlers = new Map<string, MediaSessionActionHandler | null>();
    Object.defineProperty(navigator, 'mediaSession', {
      value: {
        setActionHandler: vi.fn((action: string, handler: MediaSessionActionHandler | null) => {
          handlers.set(action, handler);
        }),
      },
      configurable: true,
    });

    try {
      const video = document.createElement('video');
      document.body.appendChild(video);

      const controller = new FloatPaneController(window, document);
      await controller.init();
      expect(typeof handlers.get('enterpictureinpicture')).toBe('function');

      // Site player wipes MediaSession handler when playback starts
      handlers.set('enterpictureinpicture', null);
      video.dispatchEvent(new Event('play'));

      expect(typeof handlers.get('enterpictureinpicture')).toBe('function');
      controller.destroy();
      expect(handlers.get('enterpictureinpicture')).toBeNull();
    } finally {
      if (origMediaSession) Object.defineProperty(navigator, 'mediaSession', origMediaSession);
      else delete (navigator as unknown as { mediaSession?: unknown }).mediaSession;
    }
  });

  it('uses zero polling timers on idle non-Shorts tabs and uses Navigation API with zero timers in SpaWatcher', async () => {
    const { SpaWatcher } = await import('../src/core/spa-watcher');
    const setIntervalSpy = vi.spyOn(window, 'setInterval');

    // 1. Generic non-YouTube/non-Instagram page must not start SpaWatcher polling
    const controller = new FloatPaneController(window, document);
    await controller.init();
    expect(setIntervalSpy).not.toHaveBeenCalled();
    controller.destroy();

    // 2. When Chromium window.navigation exists, SpaWatcher uses zero setInterval timers
    const navTarget = new EventTarget();
    const origNav = Object.getOwnPropertyDescriptor(window, 'navigation');
    Object.defineProperty(window, 'navigation', {
      value: navTarget,
      configurable: true,
    });
    const origUrl = window.location.href;
    const onUrlChange = vi.fn();

    try {
      const watcher = new SpaWatcher(window, document, onUrlChange);
      watcher.start();
      expect(setIntervalSpy).not.toHaveBeenCalled();

      window.history.pushState({}, '', '/shorts/perf-check');
      navTarget.dispatchEvent(new Event('navigatesuccess'));
      expect(onUrlChange).toHaveBeenCalledTimes(1);
      expect(String(onUrlChange.mock.calls[0]?.[0])).toContain('/shorts/perf-check');

      watcher.stop();
    } finally {
      window.history.replaceState({}, '', origUrl);
      if (origNav) Object.defineProperty(window, 'navigation', origNav);
      else delete (window as unknown as { navigation?: unknown }).navigation;
      setIntervalSpy.mockRestore();
    }
  });
});
