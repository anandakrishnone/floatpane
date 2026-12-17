import { describe, expect, it, vi } from 'vitest';
import { DocumentPiPEngine } from '../src/core/document-pip';
import { DEFAULT_SETTINGS } from '../src/types/settings';
import type { AdapterSession } from '../src/types/adapter';

function createMockPiPWindow() {
  const pipDoc = document.implementation.createHTMLDocument('PiP');
  const listeners = new Map<string, Set<EventListener>>();

  const mockWin = {
    document: pipDoc,
    closed: false,
    innerWidth: 500,
    innerHeight: 320,
    setInterval: window.setInterval.bind(window),
    clearInterval: window.clearInterval.bind(window),
    addEventListener(type: string, fn: EventListener) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type: string, fn: EventListener) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(typeOrEvent: string | Event) {
      const event = typeof typeOrEvent === 'string' ? new Event(typeOrEvent) : typeOrEvent;
      for (const fn of [...(listeners.get(event.type) ?? [])]) {
        fn(event);
      }
    },
    close() {
      this.closed = true;
      this.dispatch('pagehide');
    },
  };

  return { mockWin: mockWin as unknown as Window & { dispatch: (t: string | Event) => void }, pipDoc };
}

describe('DocumentPiPEngine', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
    delete (window as unknown as { documentPictureInPicture?: unknown }).documentPictureInPicture;
  });

  it('reparents a video with a host placeholder, renders captions & chapters, and restores cleanly on pagehide', async () => {
    const { mockWin, pipDoc } = createMockPiPWindow();
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      value: {
        requestWindow: vi.fn().mockResolvedValue(mockWin),
      },
    });

    const wrapper = document.createElement('div');
    const before = document.createElement('span');
    const video = document.createElement('video');
    const after = document.createElement('span');
    wrapper.append(before, video, after);
    document.body.appendChild(wrapper);

    const captionSink: { emit: ((text: string) => void) | null } = { emit: null };
    const seekToSpy = vi.fn();
    const switchDrmSpy = vi.fn();

    const session: AdapterSession = {
      adapterId: 'ott',
      presentation: 'reparent-video',
      title: 'Dark S01E01',
      targetElement: video,
      video,
      drmProtected: true,
      captionObserver: (onChange) => {
        captionSink.emit = onChange;
        return () => undefined;
      },
      chapters: () => [
        { title: 'Intro', startSeconds: 0 },
        { title: 'Act 1', startSeconds: 95 },
      ],
      seekTo: seekToSpy,
    };

    const engine = new DocumentPiPEngine(window, document);
    const opened = await engine.open({
      session,
      settings: DEFAULT_SETTINGS,
      sizeKey: 'ott:reparent-video',
      onSwitchToVideoPiP: switchDrmSpy,
    });

    expect(opened).toBe(true);
    expect(engine.isActive()).toBe(true);

    // Video moved into PiP document with ZERO duplicate FloatPane topbar (Pure Edge)
    expect(pipDoc.body.contains(video)).toBe(true);
    expect(pipDoc.querySelector('.fp-topbar')).toBeNull();
    const placeholder = wrapper.querySelector('[data-floatpane-placeholder="true"]');
    expect(placeholder).not.toBeNull();
    expect(before.nextSibling).toBe(placeholder);
    expect(placeholder?.nextSibling).toBe(after);

    // Live caption update renders inside PiP document
    captionSink.emit?.('The question is not where, but when.');
    expect(pipDoc.querySelector('.fp-captions-text')?.textContent).toBe(
      'The question is not where, but when.',
    );

    // Segmented chapter scrubber renders proportional chapter segments & clicking seeks
    const segments = pipDoc.querySelectorAll<HTMLDivElement>('.fp-chapter-seg');
    expect(segments.length).toBe(2);
    const act1Seg = pipDoc.querySelector<HTMLDivElement>('.fp-chapter-seg[data-chapter-start="95"]');
    expect(act1Seg).not.toBeNull();
    act1Seg!.click();
    expect(seekToSpy).toHaveBeenCalledWith(95);

    // SVG action controls render (including Frameless / DRM Safe switch button)
    const framelessBtn = pipDoc.querySelector<HTMLButtonElement>('button[data-action="frameless"]');
    expect(framelessBtn).not.toBeNull();
    expect(framelessBtn?.querySelector('svg')).not.toBeNull();

    // Close triggers pagehide -> restores video back to exact original DOM slot
    mockWin.close();
    expect(engine.isActive()).toBe(false);
    expect(wrapper.querySelector('[data-floatpane-placeholder="true"]')).toBeNull();
    expect(before.nextSibling).toBe(video);
    expect(video.nextSibling).toBe(after);
  });

  it('switches to Frameless Native Video PiP when frameless action button is clicked', async () => {
    const { mockWin, pipDoc } = createMockPiPWindow();
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      value: {
        requestWindow: vi.fn().mockResolvedValue(mockWin),
      },
    });

    const video = document.createElement('video');
    document.body.appendChild(video);
    const switchSpy = vi.fn();

    const engine = new DocumentPiPEngine(window, document);
    await engine.open({
      session: {
        adapterId: 'youtube',
        presentation: 'reparent-video',
        title: 'Demo',
        targetElement: video,
        video,
      },
      settings: DEFAULT_SETTINGS,
      sizeKey: 'youtube:reparent-video',
      onSwitchToVideoPiP: switchSpy,
    });

    const framelessBtn = pipDoc.querySelector<HTMLButtonElement>('button[data-action="frameless"]');
    expect(framelessBtn).not.toBeNull();
    framelessBtn!.click();

    expect(switchSpy).toHaveBeenCalledTimes(1);
    expect(engine.isActive()).toBe(false);
    expect(document.body.contains(video)).toBe(true);
  });

  it('reparents arbitrary elements with synced page styles and restores sidePanel cleanly', async () => {
    const { mockWin, pipDoc } = createMockPiPWindow();
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      value: {
        requestWindow: vi.fn().mockResolvedValue(mockWin),
      },
    });

    const hostStyle = document.createElement('style');
    hostStyle.textContent = '.custom-widget { color: rgb(1, 2, 3); }';
    document.head.appendChild(hostStyle);

    const container = document.createElement('div');
    const widget = document.createElement('section');
    widget.className = 'custom-widget';
    widget.textContent = 'Pomodoro 24:59';
    const chatHost = document.createElement('aside');
    const chat = document.createElement('div');
    chat.textContent = 'Live chat message';
    chatHost.appendChild(chat);
    container.appendChild(widget);
    document.body.append(container, chatHost);

    const engine = new DocumentPiPEngine(window, document);
    await engine.open({
      session: {
        adapterId: 'livestream',
        presentation: 'reparent-element',
        title: 'Focus Timer',
        targetElement: widget,
        sidePanel: {
          id: 'chat',
          label: 'Live Chat',
          element: chat,
          defaultOpen: true,
        },
        preservePageStyles: true,
      },
      settings: DEFAULT_SETTINGS,
      sizeKey: 'livestream:reparent-element',
    });

    expect(pipDoc.head.querySelector('style[data-floatpane-synced="inline"]')?.textContent).toContain(
      '.custom-widget',
    );
    expect(pipDoc.body.contains(widget)).toBe(true);
    expect(pipDoc.body.contains(chat)).toBe(true);

    engine.close();
    expect(container.contains(widget)).toBe(true);
    expect(chatHost.contains(chat)).toBe(true);
  });

  it('renders Music Mini-Player with live track metadata and controls', async () => {
    const { mockWin, pipDoc } = createMockPiPWindow();
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      value: {
        requestWindow: vi.fn().mockResolvedValue(mockWin),
      },
    });

    const nextSpy = vi.fn();
    const engine = new DocumentPiPEngine(window, document);
    await engine.open({
      session: {
        adapterId: 'music',
        presentation: 'mini-player',
        title: 'Spotify',
        trackSnapshot: () => ({
          title: 'Starboy',
          subtitle: 'The Weeknd',
          artwork: 'https://example.com/art.jpg',
          currentTime: 65,
          duration: 230,
          isPlaying: true,
        }),
        actions: () => [
          { id: 'play-pause', label: '', icon: '⏸', run: () => undefined },
          { id: 'next', label: '', icon: '⏭', run: nextSpy },
        ],
      },
      settings: DEFAULT_SETTINGS,
      sizeKey: 'music:mini-player',
    });

    expect(pipDoc.querySelector('.fp-mini-header')).toBeNull();
    expect(pipDoc.querySelector('.fp-mini-brand svg')).not.toBeNull();
    expect(pipDoc.querySelector('.fp-mini-track')?.textContent).toBe('Starboy');
    expect(pipDoc.querySelector('.fp-mini-artist')?.textContent).toBe('The Weeknd');
    const fillWidth = pipDoc.querySelector<HTMLDivElement>('.fp-mini-rail-fill')?.style.width;
    expect(fillWidth).toBe('28.26%');

    const buttons = Array.from(pipDoc.querySelectorAll<HTMLButtonElement>('.fp-mini-controls button'));
    buttons[1]?.click();
    expect(nextSpy).toHaveBeenCalledTimes(1);

    engine.close();
  });

  it('keeps volume slider working via session.getVolume/setVolume even when host video is muted', async () => {
    const { mockWin, pipDoc } = createMockPiPWindow();
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      value: {
        requestWindow: vi.fn().mockResolvedValue(mockWin),
      },
    });

    const video = document.createElement('video');
    video.muted = true;
    document.body.appendChild(video);

    let customVol = 1;
    const engine = new DocumentPiPEngine(window, document);
    await engine.open({
      session: {
        adapterId: 'universal',
        presentation: 'reparent-video',
        title: 'Multi-Audio MKV',
        targetElement: video,
        video,
        maxVolume: 2,
        getVolume: () => customVol,
        setVolume: (v) => {
          customVol = v;
        },
      },
      settings: DEFAULT_SETTINGS,
      sizeKey: 'universal:reparent-video',
    });

    const slider = pipDoc.querySelector<HTMLInputElement>('.fp-vol-slider');
    const pct = pipDoc.querySelector<HTMLSpanElement>('.fp-vol-pct');
    expect(slider?.value).toBe('1');
    expect(pct?.textContent).toBe('100%');

    slider!.value = '1.5';
    slider!.dispatchEvent(new Event('input', { bubbles: true }));
    expect(customVol).toBe(1.5);
    expect(pct?.textContent).toBe('150%');

    engine.close();
  });

  it('renders dedicated Shorts/Reels portrait dock with volume slider, in-place CC and Auto switch', async () => {
    const { mockWin, pipDoc } = createMockPiPWindow();
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      value: {
        requestWindow: vi.fn().mockResolvedValue(mockWin),
      },
    });

    const video = document.createElement('video');
    Object.defineProperty(video, 'duration', { value: 45, configurable: true });
    Object.defineProperty(video, 'currentTime', { value: 12, writable: true, configurable: true });
    video.volume = 0.8;
    video.muted = false;
    document.body.appendChild(video);

    let autoOn = false;
    let ccOn = false;
    const prevSpy = vi.fn();
    const nextSpy = vi.fn();
    const engine = new DocumentPiPEngine(window, document);

    await engine.open({
      session: {
        adapterId: 'shorts',
        presentation: 'reparent-video',
        title: 'Demo Short',
        targetElement: video,
        video,
        actions: () => [
          { id: 'prev-short', label: 'Previous', icon: '↑', run: prevSpy },
          { id: 'next-short', label: 'Next', icon: '↓', run: nextSpy },
          {
            id: 'captions',
            label: 'CC',
            icon: '',
            active: ccOn,
            title: 'Toggle Shorts captions (C)',
            run: () => {
              ccOn = !ccOn;
            },
          },
          {
            id: 'auto-scroll',
            label: 'Auto',
            icon: '⇩',
            active: autoOn,
            run: () => {
              autoOn = !autoOn;
            },
          },
        ],
      },
      settings: DEFAULT_SETTINGS,
      sizeKey: 'shorts:reparent-video',
    });

    // Dedicated portrait Shorts dock: volume slider included, no seek/speed/frameless/menu clutter
    expect(pipDoc.querySelector('.fp-dock-shorts')).not.toBeNull();
    expect(pipDoc.querySelector('.fp-btn-seek')).toBeNull();
    expect(pipDoc.querySelector('.fp-btn-mono')).toBeNull();
    expect(pipDoc.querySelector('button[data-action="frameless"]')).toBeNull();
    expect(pipDoc.querySelector<HTMLElement>('.fp-cc-wrap')?.hidden).toBe(true);

    // Volume slider adjusts volume and unmuting after dragging to 0 restores last non-zero level
    const volSlider = pipDoc.querySelector<HTMLInputElement>('.fp-vol-slider');
    expect(volSlider).not.toBeNull();
    volSlider!.value = '0.45';
    volSlider!.dispatchEvent(new Event('input'));
    expect(video.volume).toBeCloseTo(0.45, 2);
    expect(video.muted).toBe(false);

    volSlider!.value = '0';
    volSlider!.dispatchEvent(new Event('input'));
    expect(video.muted).toBe(true);

    const muteBtn = pipDoc.querySelector<HTMLButtonElement>('.fp-vol-wrap > .fp-btn');
    muteBtn!.click();
    expect(video.muted).toBe(false);
    expect(video.volume).toBeCloseTo(0.45, 2);

    // Tactile monochrome Auto switch & CC button update in place (preserving CSS transitions)
    const autoBtn = pipDoc.querySelector<HTMLButtonElement>('button[role="switch"][data-action-id="auto-scroll"]');
    const ccBtn = pipDoc.querySelector<HTMLButtonElement>('button[data-action-id="captions"]');
    expect(autoBtn).not.toBeNull();
    expect(ccBtn).not.toBeNull();
    expect(autoBtn?.getAttribute('aria-checked')).toBe('false');
    expect(ccBtn?.getAttribute('aria-pressed')).toBe('false');

    autoBtn!.click();
    await new Promise((r) => setTimeout(r, 10));
    expect(pipDoc.querySelector('button[role="switch"][data-action-id="auto-scroll"]')).toBe(autoBtn);
    expect(autoBtn?.getAttribute('aria-checked')).toBe('true');

    mockWin.dispatch(new KeyboardEvent('keydown', { key: 'c' }));
    await new Promise((r) => setTimeout(r, 10));
    expect(pipDoc.querySelector('button[data-action-id="captions"]')).toBe(ccBtn);
    expect(ccBtn?.getAttribute('aria-pressed')).toBe('true');

    // ArrowDown / ArrowUp navigate Shorts/Reels; Shift+ArrowUp/Down adjusts volume
    mockWin.dispatch(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    mockWin.dispatch(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    expect(nextSpy).toHaveBeenCalledTimes(1);
    expect(prevSpy).toHaveBeenCalledTimes(1);

    mockWin.dispatch(new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true }));
    expect(video.volume).toBeCloseTo(0.5, 2);

    engine.close();
  });

  it('toggles single CC button directly via click or C key on YouTube Document PiP without opening a menu', async () => {
    const { mockWin, pipDoc } = createMockPiPWindow();
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      value: {
        requestWindow: vi.fn().mockResolvedValue(mockWin),
      },
    });

    const video = document.createElement('video');
    document.body.appendChild(video);

    let captionsOn = false;
    const toggleCc = vi.fn(() => {
      captionsOn = !captionsOn;
    });

    const engine = new DocumentPiPEngine(window, document);
    await engine.open({
      session: {
        adapterId: 'youtube',
        presentation: 'reparent-video',
        title: 'YouTube Demo',
        targetElement: video,
        video,
        actions: () => [
          {
            id: 'captions',
            label: 'CC',
            icon: '',
            active: captionsOn,
            title: 'Toggle YouTube captions (C)',
            run: toggleCc,
          },
        ],
      },
      settings: DEFAULT_SETTINGS,
      sizeKey: 'youtube:reparent-video',
    });

    const ccBtn = pipDoc.querySelector<HTMLButtonElement>('button[data-action-id="captions"]');
    expect(ccBtn).not.toBeNull();
    expect(pipDoc.querySelector<HTMLElement>('.fp-cc-wrap')?.hidden).toBe(true);

    ccBtn!.click();
    await new Promise((r) => setTimeout(r, 10));
    expect(toggleCc).toHaveBeenCalledTimes(1);

    mockWin.dispatch(new KeyboardEvent('keydown', { key: 'c' }));
    await new Promise((r) => setTimeout(r, 10));
    expect(toggleCc).toHaveBeenCalledTimes(2);

    engine.close();
  });

  it('invokes onClose exactly once on Escape or host placeholder click and ignores modifier key combos', async () => {
    const { mockWin, pipDoc } = createMockPiPWindow();
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      value: {
        requestWindow: vi.fn().mockResolvedValue(mockWin),
      },
    });

    const video = document.createElement('video');
    video.muted = false;
    document.body.appendChild(video);

    const onClose = vi.fn();
    const toggleCc = vi.fn();

    const engine = new DocumentPiPEngine(window, document);
    await engine.open({
      session: {
        adapterId: 'youtube',
        presentation: 'reparent-video',
        title: 'Shortcut Guard',
        targetElement: video,
        video,
        actions: () => [
          { id: 'captions', label: 'CC', icon: '', active: false, run: toggleCc },
        ],
      },
      settings: DEFAULT_SETTINGS,
      sizeKey: 'youtube:reparent-video',
      onClose,
    });

    // OS/browser shortcuts (Cmd+C, Ctrl+M) must never hijack single-key PiP bindings
    mockWin.dispatch(new KeyboardEvent('keydown', { key: 'c', metaKey: true }));
    mockWin.dispatch(new KeyboardEvent('keydown', { key: 'm', ctrlKey: true }));
    expect(toggleCc).not.toHaveBeenCalled();
    expect(video.muted).toBe(false);

    // Escape closes PiP and fires onClose exactly once
    mockWin.dispatch(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(engine.isActive()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.body.contains(video)).toBe(true);

    // Reopen and verify clicking the host tab placeholder also fires onClose once
    const { mockWin: mockWin2 } = createMockPiPWindow();
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      value: {
        requestWindow: vi.fn().mockResolvedValue(mockWin2),
      },
    });
    const onClose2 = vi.fn();
    await engine.open({
      session: {
        adapterId: 'youtube',
        presentation: 'reparent-video',
        title: 'Placeholder Return',
        targetElement: video,
        video,
      },
      settings: DEFAULT_SETTINGS,
      sizeKey: 'youtube:reparent-video',
      onClose: onClose2,
    });

    const placeholder = document.querySelector<HTMLElement>('[data-floatpane-placeholder="true"]');
    expect(placeholder).not.toBeNull();
    placeholder!.click();
    expect(engine.isActive()).toBe(false);
    expect(onClose2).toHaveBeenCalledTimes(1);
  });

  it('appends custom captionFontSize override after base Document PiP stylesheet so CSS cascade preserves it', async () => {
    const { getDocumentPiPBaseStyles } = await import('../src/core/pip-styles');
    const css = getDocumentPiPBaseStyles(22);
    const defaultIdx = css.indexOf('--fp-caption-size: 15px') !== -1
      ? css.indexOf('--fp-caption-size: 15px')
      : css.indexOf('--fp-caption-size:15px');
    const overrideIdx = css.lastIndexOf('--fp-caption-size:22px');
    expect(overrideIdx).toBeGreaterThan(-1);
    if (defaultIdx !== -1) {
      expect(overrideIdx).toBeGreaterThan(defaultIdx);
    }
  });
});
