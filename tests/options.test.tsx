import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import App from '../src/entrypoints/options/App';
import { getSettings, updateSiteOverride } from '../src/shared/storage';
import { DEFAULT_SETTINGS } from '../src/types/settings';

describe('Options App (A · Centered Ceramic Sheet)', () => {
  it('defaults to Frameless + DRM-Safe silently and renders only the 4 focused settings', async () => {
    expect(DEFAULT_SETTINGS.preferredMode).toBe('video');
    expect(DEFAULT_SETTINGS.drmSafeModeDefault).toBe(true);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Auto-PiP on tab switch')).toBeInTheDocument();
    });

    expect(screen.getByText('Seek step')).toBeInTheDocument();
    expect(screen.getByText(/Caption size/i)).toBeInTheDocument();
    expect(screen.getByText('Remember window size')).toBeInTheDocument();
    expect(screen.getByLabelText('Keyboard shortcuts')).toBeInTheDocument();

    // Removed clutter options must not render
    expect(screen.queryByText(/Site Adapters/i)).toBeNull();
    expect(screen.queryByText(/Default PiP/i)).toBeNull();
    expect(screen.queryByText(/DRM-Safe/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '15s' }));

    await waitFor(async () => {
      const saved = await getSettings();
      expect(saved.seekSeconds).toBe(15);
    });
    expect(screen.getByRole('button', { name: '15s' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('displays per-site overrides when present and resets them on click', async () => {
    await updateSiteOverride('www.youtube.com', { autoPiP: false, autoScroll: true });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('www.youtube.com')).toBeInTheDocument();
    });
    expect(screen.getByText('Auto-PiP: off · Auto-Scroll: on')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));

    await waitFor(() => {
      expect(screen.queryByText('www.youtube.com')).toBeNull();
    });
  });
});
