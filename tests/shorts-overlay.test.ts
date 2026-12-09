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
});
