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
    dispatch(type: string) {
      const event = new Event(type);
      for (const fn of [...(listeners.get(type) ?? [])]) {
        fn(event);
      }
    },
    close() {
      this.closed = true;
      this.dispatch('pagehide');
    },
  };

  return { mockWin: mockWin as unknown as Window & { dispatch: (t: string) => void }, pipDoc };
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

    // Video moved into PiP document and placeholder placed between before & after
    expect(pipDoc.body.contains(video)).toBe(true);
    const placeholder = wrapper.querySelector('[data-floatpane-placeholder="true"]');
    expect(placeholder).not.toBeNull();
    expect(before.nextSibling).toBe(placeholder);
    expect(placeholder?.nextSibling).toBe(after);

    // Live caption update renders inside PiP document
    captionSink.emit?.('The question is not where, but when.');
    expect(pipDoc.querySelector('.fp-captions-text')?.textContent).toBe(
      'The question is not where, but when.',
    );

    // Chapter select triggers seekTo
    const select = pipDoc.querySelector<HTMLSelectElement>('select.fp-select');
    expect(select).not.toBeNull();
    select!.value = '95';
    select!.dispatchEvent(new Event('change'));
    expect(seekToSpy).toHaveBeenCalledWith(95);

    // Close triggers pagehide -> restores video back to exact original DOM slot
    mockWin.close();
    expect(engine.isActive()).toBe(false);
    expect(wrapper.querySelector('[data-floatpane-placeholder="true"]')).toBeNull();
    expect(before.nextSibling).toBe(video);
    expect(video.nextSibling).toBe(after);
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

    expect(pipDoc.querySelector('.fp-mini-track')?.textContent).toBe('Starboy');
    expect(pipDoc.querySelector('.fp-mini-artist')?.textContent).toBe('The Weeknd');

    const buttons = Array.from(pipDoc.querySelectorAll<HTMLButtonElement>('.fp-mini-controls button'));
    buttons[1]?.click();
    expect(nextSpy).toHaveBeenCalledTimes(1);

    engine.close();
  });
});
