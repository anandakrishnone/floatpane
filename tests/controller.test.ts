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
});
