import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import App from '../src/entrypoints/popup/App';
import type { TabStatusResponse } from '../src/types/messages';

describe('Popup App', () => {
  it('renders B2 spatial tiles, live media header, progress bar, DRM Safe chip, and dispatches TOGGLE_PIP', async () => {
    const status: TabStatusResponse = {
      ok: true,
      hostname: 'www.netflix.com',
      url: 'https://www.netflix.com/watch/123',
      adapter: {
        id: 'ott',
        name: 'OTT Streaming',
        category: 'ott',
        description: 'Netflix, Prime Video & JioHotstar subtitles + DRM Safe fallback.',
      },
      media: {
        title: 'Dark · S1 E1',
        subtitle: 'OTT Streaming · 24:18 · Playing',
        brand: 'netflix',
        isPlaying: true,
        progress: 0.45,
        ctaLabel: 'Float Video',
      },
      capabilities: {
        documentPiP: true,
        videoPiP: true,
        mediaSessionAutoPiP: true,
      },
      pip: { active: false, mode: 'none' },
      pickerActive: false,
      videoCount: 1,
      iframeVideoCount: 0,
      canPopMedia: true,
      presets: [],
      siteConfig: {
        enabled: true,
        preferredMode: 'auto',
        autoPiP: true,
        drmSafeMode: false,
        autoScroll: false,
      },
    };

    vi.spyOn(browser.tabs, 'query').mockImplementation(
      (async () => [
        { id: 7, url: 'https://www.netflix.com/watch/123' } as Browser.tabs.Tab,
      ]) as unknown as typeof browser.tabs.query,
    );

    const sendSpy = vi
      .spyOn(browser.tabs, 'sendMessage')
      .mockImplementation(async (_tabId, message) => {
        if ((message as { type: string }).type === 'GET_TAB_STATUS') {
          return status;
        }
        return { ok: true, mode: 'document' };
      });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Dark · S1 E1')).toBeInTheDocument();
    });

    expect(screen.getByText('OTT Streaming · 24:18 · Playing')).toBeInTheDocument();
    expect(screen.getByLabelText('Playback progress')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /DRM Safe/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Auto-PiP/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Float Video/i }));

    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledWith(7, { type: 'TOGGLE_PIP' }, { frameId: 0 });
    });
  });

  it('shows a friendly hint on non-web browser tabs', async () => {
    vi.spyOn(browser.tabs, 'query').mockImplementation(
      (async () => [
        { id: 2, url: 'chrome://extensions' } as Browser.tabs.Tab,
      ]) as unknown as typeof browser.tabs.query,
    );

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Open any webpage/i)).toBeInTheDocument();
    });
  });
});
