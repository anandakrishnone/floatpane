import { afterEach, describe, expect, it, vi } from 'vitest';
import { FloatPaneController } from '../src/core/controller';
import { SHORTS_OVERLAY_HOST_ID, ShortsOverlayPill } from '../src/core/shorts-overlay';

function createFakeWindow(href: string): Window {
  const url = new URL(href);
  return {
    location: {
      href: url.href,
      hostname: url.hostname,
      pathname: url.pathname,
    },
    innerWidth: 1280,
    innerHeight: 800,
    addEventListener: window.addEventListener.bind(window),
    removeEventListener: window.removeEventListener.bind(window),
    setInterval: window.setInterval.bind(window),
    clearInterval: window.clearInterval.bind(window),
    setTimeout: window.setTimeout.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
    getComputedStyle: window.getComputedStyle.bind(window),
    scrollBy: vi.fn(),
  } as unknown as Window;
}

describe('ShortsOverlayPill', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('mounts on YouTube Shorts and Instagram Reels with platform styling, updates Auto switch in place, and unmounts off-platform', () => {
    const onTogglePiP = vi.fn();
    const onToggleAutoScroll = vi.fn();
    const overlay = new ShortsOverlayPill(document, {
      onTogglePiP,
      onToggleAutoScroll,
    });

    // Not mounted on non-shorts pages
    overlay.update({ platform: null, enabled: true, autoScroll: false, pipActive: false });
    expect(overlay.isMounted()).toBe(false);
    expect(document.getElementById(SHORTS_OVERLAY_HOST_ID)).toBeNull();

    // Mounts on YouTube Shorts
    overlay.update({
      platform: 'youtube-shorts',
      enabled: true,
      autoScroll: false,
      pipActive: false,
    });
    expect(overlay.isMounted()).toBe(true);
    const host = document.getElementById(SHORTS_OVERLAY_HOST_ID)!;
    expect(host.dataset.platform).toBe('youtube-shorts');

    const pipBtn = host.shadowRoot?.querySelector<HTMLButtonElement>('.fp-pill-pip');
    const autoBtn = host.shadowRoot?.querySelector<HTMLButtonElement>('.fp-pill-auto');
    expect(pipBtn?.textContent).toContain('Float');
    expect(autoBtn?.getAttribute('role')).toBe('switch');
    expect(autoBtn?.getAttribute('aria-checked')).toBe('false');
    expect(autoBtn?.dataset.active).toBe('false');

    // Clicking Auto toggles switch in place (preserves DOM identity for spring CSS slide)
    autoBtn?.click();
    expect(onToggleAutoScroll).toHaveBeenCalledWith(true);
    const autoBtnAfter = host.shadowRoot?.querySelector<HTMLButtonElement>('.fp-pill-auto');
    expect(autoBtnAfter).toBe(autoBtn);
    expect(autoBtnAfter?.getAttribute('aria-checked')).toBe('true');
    expect(autoBtnAfter?.dataset.active).toBe('true');

    // Clicking Float triggers PiP callback and reflects floating state
    pipBtn?.click();
    expect(onTogglePiP).toHaveBeenCalledTimes(1);
    overlay.update({
      platform: 'instagram-reels',
      enabled: true,
      autoScroll: true,
      pipActive: true,
    });
    expect(host.dataset.platform).toBe('instagram-reels');
    expect(pipBtn?.dataset.floating).toBe('true');
    expect(pipBtn?.textContent).toContain('Return');

    // Unmounts cleanly when navigating away or disabling site
    overlay.update({ platform: null, enabled: true, autoScroll: true, pipActive: false });
    expect(overlay.isMounted()).toBe(false);
    expect(document.getElementById(SHORTS_OVERLAY_HOST_ID)).toBeNull();
  });

  it('auto-injects on Shorts detection via FloatPaneController and auto-scrolls when switched ON', async () => {
    document.body.innerHTML = `
      <div id="shorts-player">
        <video class="html5-main-video" src="https://example.com/short1.mp4"></video>
      </div>
      <div id="navigation-button-down">
        <button aria-label="Next video">Next</button>
      </div>
    `;

    const video = document.querySelector<HTMLVideoElement>('video')!;
    Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
    Object.defineProperty(video, 'paused', { value: false, configurable: true });
    Object.defineProperty(video, 'duration', { value: 12, configurable: true });
    Object.defineProperty(video, 'currentTime', { value: 5, writable: true, configurable: true });
    vi.spyOn(video, 'getBoundingClientRect').mockReturnValue({
      width: 360,
      height: 640,
      left: 300,
      top: 60,
      right: 660,
      bottom: 700,
      x: 300,
      y: 60,
      toJSON: () => ({}),
    } as DOMRect);

    const nextClick = vi.fn();
    document.querySelector('#navigation-button-down button')?.addEventListener('click', nextClick);

    const fakeWin = createFakeWindow('https://www.youtube.com/shorts/abc123');
    const controller = new FloatPaneController(fakeWin, document);
    await controller.init();

    const host = document.getElementById(SHORTS_OVERLAY_HOST_ID);
    expect(host).not.toBeNull();
    expect(host?.dataset.platform).toBe('youtube-shorts');

    // Turn ON Auto-Scroll directly from the on-page floating switch (no PiP needed)
    const autoBtn = host?.shadowRoot?.querySelector<HTMLButtonElement>('.fp-pill-auto');
    expect(autoBtn?.getAttribute('aria-checked')).toBe('false');
    autoBtn?.click();
    await new Promise((r) => setTimeout(r, 15));
    expect(autoBtn?.getAttribute('aria-checked')).toBe('true');

    // When the clip finishes, ShortsAutoScroller automatically clicks Next
    video.currentTime = 11.8;
    video.dispatchEvent(new Event('timeupdate'));
    expect(nextClick).toHaveBeenCalledTimes(1);

    controller.destroy();
    expect(document.getElementById(SHORTS_OVERLAY_HOST_ID)).toBeNull();
  });

  it('docks inside YouTube masthead beside #end so it never blocks the Comments close button, and falls back to bottom-left on narrow viewports', () => {
    document.body.innerHTML = `
      <ytd-masthead>
        <div id="center"></div>
        <div id="end"></div>
      </ytd-masthead>
    `;
    const masthead = document.querySelector('ytd-masthead')!;
    const center = document.querySelector('#center')!;
    const end = document.querySelector('#end')!;

    vi.spyOn(masthead, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 56,
      left: 0,
      right: 1280,
      width: 1280,
      height: 56,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    const centerRectSpy = vi.spyOn(center, 'getBoundingClientRect').mockReturnValue({
      top: 8,
      bottom: 48,
      left: 300,
      right: 760,
      width: 460,
      height: 40,
      x: 300,
      y: 8,
      toJSON: () => ({}),
    } as DOMRect);
    const endRectSpy = vi.spyOn(end, 'getBoundingClientRect').mockReturnValue({
      top: 8,
      bottom: 48,
      left: 1050,
      right: 1264,
      width: 214,
      height: 40,
      x: 1050,
      y: 8,
      toJSON: () => ({}),
    } as DOMRect);

    const fakeWin = createFakeWindow('https://www.youtube.com/shorts/abc123');
    const overlay = new ShortsOverlayPill(
      document,
      { onTogglePiP: vi.fn(), onToggleAutoScroll: vi.fn() },
      fakeWin,
    );
    overlay.update({
      platform: 'youtube-shorts',
      enabled: true,
      autoScroll: false,
      pipActive: false,
    });

    const host = document.getElementById(SHORTS_OVERLAY_HOST_ID)!;
    // Vertically centered inside 56px masthead (top: 10px) and 12px left of #end (right: 1280 - 1050 + 12 = 242px)
    expect(host.style.top).toBe('10px');
    expect(host.style.right).toBe('242px');
    expect(host.style.bottom).toBe('auto');

    // Narrow viewport where masthead gap < pill width -> falls back cleanly to bottom-left
    Object.defineProperty(fakeWin, 'innerWidth', { value: 780, configurable: true });
    centerRectSpy.mockReturnValue({
      top: 8,
      bottom: 48,
      left: 140,
      right: 520,
      width: 380,
      height: 40,
      x: 140,
      y: 8,
      toJSON: () => ({}),
    } as DOMRect);
    endRectSpy.mockReturnValue({
      top: 8,
      bottom: 48,
      left: 560,
      right: 768,
      width: 208,
      height: 40,
      x: 560,
      y: 8,
      toJSON: () => ({}),
    } as DOMRect);

    overlay.syncPosition();
    expect(host.style.bottom).toBe('16px');
    expect(host.style.left).toBe('16px');
    expect(host.style.top).toBe('auto');

    overlay.unmount();
  });
});
