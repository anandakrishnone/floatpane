import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import PlayerApp from '../src/entrypoints/player/App';

describe('Local Media Player (VLC mode)', () => {
  it('opens local media files, loads .srt subtitle tracks, switches tracks, and boosts volume to 200%', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    URL.createObjectURL = vi.fn().mockReturnValue('blob:local-demo');
    URL.revokeObjectURL = vi.fn();

    try {
      const { container, unmount } = render(<PlayerApp />);
      expect(screen.getByText('Drop a video or audio file')).toBeInTheDocument();

      const fileInputs = container.querySelectorAll('input[type="file"]');
      const mediaInput = fileInputs[0] as HTMLInputElement;

      const videoFile = new File(['video-bytes'], 'DemoMovie.mp4', { type: 'video/mp4' });
      const subFile = new File(
        ['1\n00:00:00,000 --> 00:00:08,000\nTesting live SRT subtitles!\n'],
        'English.srt',
        { type: 'text/plain' },
      );
      Object.defineProperty(subFile, 'text', {
        value: async () => '1\n00:00:00,000 --> 00:00:08,000\nTesting live SRT subtitles!\n',
        configurable: true,
      });

      Object.defineProperty(mediaInput, 'files', { value: [videoFile, subFile], configurable: true });
      fireEvent.change(mediaInput);

      await waitFor(() => {
        expect(screen.getByText('DemoMovie.mp4')).toBeInTheDocument();
      });

      // Trigger timeupdate at 2s and verify parsed .srt subtitle renders on stage
      const videoEl = container.querySelector('video') as HTMLVideoElement;
      expect(videoEl).not.toBeNull();
      Object.defineProperty(videoEl, 'currentTime', { value: 2, writable: true, configurable: true });
      fireEvent.timeUpdate(videoEl);

      await waitFor(() => {
        expect(screen.getByText('Testing live SRT subtitles!')).toBeInTheDocument();
      });

      // Test 200% VLC volume slider
      const volSlider = screen.getByLabelText(/Volume/i) as HTMLInputElement;
      fireEvent.input(volSlider, { target: { value: '1.75' } });
      expect(screen.getByText('175%')).toBeInTheDocument();

      // Open subtitle track menu & switch Off
      fireEvent.click(screen.getByRole('button', { name: 'Subtitle tracks' }));
      expect(screen.getByText('English (.srt)')).toBeInTheDocument();
      fireEvent.click(screen.getByText('Off'));

      await waitFor(() => {
        expect(screen.queryByText('Testing live SRT subtitles!')).not.toBeInTheDocument();
      });

      // Open Audio Tracks menu, load an external audio track, and switch back to Original
      fireEvent.click(screen.getByRole('button', { name: 'Audio tracks' }));
      expect(screen.getByText('Original (Embedded)')).toBeInTheDocument();

      const audioInput = fileInputs[2] as HTMLInputElement;
      const dubFile = new File(['audio-bytes'], 'Tamil_Dub.m4a', { type: 'audio/mp4' });
      Object.defineProperty(audioInput, 'files', { value: [dubFile], configurable: true });
      fireEvent.change(audioInput);

      fireEvent.click(screen.getByRole('button', { name: 'Audio tracks' }));
      await waitFor(() => {
        expect(screen.getByText('Tamil_Dub')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Original (Embedded)'));

      // Open Playback options menu and toggle Loop switch & 16:9 Aspect
      fireEvent.click(screen.getByRole('button', { name: 'Playback options' }));
      const loopSwitch = screen.getByRole('switch', { name: 'Loop playback' });
      expect(loopSwitch).toHaveAttribute('aria-checked', 'false');
      fireEvent.click(loopSwitch);
      expect(loopSwitch).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(screen.getByText('16:9'));
      expect(videoEl.className).toContain('fit-16-9');

      unmount();
    } finally {
      pauseSpy.mockRestore();
      playSpy.mockRestore();
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });
});
