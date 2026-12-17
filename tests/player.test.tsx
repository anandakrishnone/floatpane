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

  it('auto-resumes saved playback position locally and handles J/L, 0-9, C, and frame-step shortcuts', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    URL.createObjectURL = vi.fn().mockReturnValue('blob:local-resume');
    URL.revokeObjectURL = vi.fn();
    window.localStorage.clear();

    try {
      const videoFile = new File(['video-bytes-12345'], 'Episode02.mp4', { type: 'video/mp4' });
      const subFile = new File(
        ['1\n00:00:00,000 --> 00:10:00,000\nResumed subtitle cue\n'],
        'English.srt',
        { type: 'text/plain' },
      );
      Object.defineProperty(subFile, 'text', {
        value: async () => '1\n00:00:00,000 --> 00:10:00,000\nResumed subtitle cue\n',
        configurable: true,
      });

      window.localStorage.setItem(
        'floatpane:resume:v1',
        JSON.stringify({ [`${videoFile.name}:${videoFile.size}`]: { time: 125, updatedAt: Date.now() } }),
      );

      const { container, unmount } = render(<PlayerApp />);
      const mediaInput = container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement;
      Object.defineProperty(mediaInput, 'files', { value: [videoFile, subFile], configurable: true });
      fireEvent.change(mediaInput);

      await waitFor(() => {
        expect(screen.getByText('Episode02.mp4')).toBeInTheDocument();
      });

      const videoEl = container.querySelector('video') as HTMLVideoElement;
      Object.defineProperty(videoEl, 'duration', { value: 600, writable: true, configurable: true });
      Object.defineProperty(videoEl, 'currentTime', { value: 0, writable: true, configurable: true });
      fireEvent.loadedMetadata(videoEl);

      expect(videoEl.currentTime).toBe(125);
      await waitFor(() => {
        expect(screen.getByText(/Resumed at 2:05/)).toBeInTheDocument();
      });

      // J / L seek by configured seekSeconds (default 10s)
      fireEvent.keyDown(window, { key: 'l' });
      expect(videoEl.currentTime).toBe(135);
      fireEvent.keyDown(window, { key: 'j' });
      expect(videoEl.currentTime).toBe(125);

      // 0 restarts to 0:00, 5 jumps to 50% (300s)
      fireEvent.keyDown(window, { key: '5' });
      expect(videoEl.currentTime).toBe(300);
      fireEvent.keyDown(window, { key: '0' });
      expect(videoEl.currentTime).toBe(0);

      // Frame-step while paused with '.' and ','
      Object.defineProperty(videoEl, 'paused', { value: true, writable: true, configurable: true });
      fireEvent.keyDown(window, { key: '.' });
      expect(videoEl.currentTime).toBeCloseTo(1 / 24, 4);
      fireEvent.keyDown(window, { key: ',' });
      expect(videoEl.currentTime).toBeCloseTo(0, 4);

      // C cycles subtitle tracks Off and back On
      fireEvent.timeUpdate(videoEl);
      await waitFor(() => {
        expect(screen.getByText('Resumed subtitle cue')).toBeInTheDocument();
      });
      fireEvent.keyDown(window, { key: 'c' });
      await waitFor(() => {
        expect(screen.queryByText('Resumed subtitle cue')).not.toBeInTheDocument();
      });

      // Pausing saves updated resume position into localStorage
      videoEl.currentTime = 240;
      fireEvent.pause(videoEl);
      const saved = JSON.parse(window.localStorage.getItem('floatpane:resume:v1') ?? '{}') as Record<
        string,
        { time: number }
      >;
      expect(saved[`${videoFile.name}:${videoFile.size}`]?.time).toBe(240);

      unmount();
    } finally {
      window.localStorage.clear();
      pauseSpy.mockRestore();
      playSpy.mockRestore();
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('syncs native PiP mute toggles, hides synthetic FloatPane tracks, renders zero dots, and registers Auto-PiP', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origMediaSession = Object.getOwnPropertyDescriptor(navigator, 'mediaSession');
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    URL.createObjectURL = vi.fn().mockReturnValue('blob:local-pip');
    URL.revokeObjectURL = vi.fn();

    const handlers = new Map<string, MediaSessionActionHandler | null>();
    Object.defineProperty(navigator, 'mediaSession', {
      value: {
        metadata: null,
        playbackState: 'none',
        setActionHandler: vi.fn((action: string, handler: MediaSessionActionHandler | null) => {
          handlers.set(action, handler);
        }),
      },
      configurable: true,
    });

    try {
      const { container, unmount } = render(<PlayerApp />);
      const mediaInput = container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement;
      const videoFile = new File(['video-bytes'], 'Movie.mp4', { type: 'video/mp4' });
      Object.defineProperty(mediaInput, 'files', { value: [videoFile], configurable: true });
      fireEvent.change(mediaInput);

      await waitFor(() => {
        expect(screen.getByText('Movie.mp4')).toBeInTheDocument();
      });

      const videoEl = container.querySelector('video') as HTMLVideoElement;
      // Inject a synthetic FloatPane PiP mirror track and verify it is filtered out
      Object.defineProperty(videoEl, 'textTracks', {
        value: [{ kind: 'subtitles', label: 'FloatPane', language: 'en', mode: 'hidden' }],
        configurable: true,
      });

      fireEvent.click(screen.getByRole('button', { name: 'Subtitle tracks' }));
      expect(screen.getByText('Subtitles (0)')).toBeInTheDocument();
      expect(screen.queryByText('FloatPane')).not.toBeInTheDocument();
      expect(container.querySelectorAll('.fp-menu-dot, .has-dot')).toHaveLength(0);

      // Simulate native Chrome Video PiP mute/unmute toggling video.muted
      videoEl.muted = true;
      fireEvent.volumeChange(videoEl);
      await waitFor(() => {
        expect(screen.getByText('0%')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Unmute' })).toBeInTheDocument();
      });

      videoEl.muted = false;
      fireEvent.volumeChange(videoEl);
      await waitFor(() => {
        expect(screen.getByText('100%')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Mute' })).toBeInTheDocument();
      });

      // Auto-PiP MediaSession action must be registered
      expect(typeof handlers.get('enterpictureinpicture')).toBe('function');

      unmount();
    } finally {
      window.localStorage.clear();
      if (origMediaSession) {
        Object.defineProperty(navigator, 'mediaSession', origMediaSession);
      } else {
        delete (navigator as unknown as { mediaSession?: unknown }).mediaSession;
      }
      pauseSpy.mockRestore();
      playSpy.mockRestore();
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('remembers chosen audio track and subtitle decision (track or Off) when reopening a file', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    URL.createObjectURL = vi.fn().mockReturnValue('blob:local-remember');
    URL.revokeObjectURL = vi.fn();
    window.localStorage.clear();

    const makeVideoFile = () =>
      new File(['remember-track-bytes'], 'AnimeS01E02.mp4', { type: 'video/mp4' });

    const attachNativeTracks = (videoEl: HTMLVideoElement) => {
      const audioTracks = [
        { label: 'English', language: 'en', enabled: true },
        { label: 'Japanese', language: 'ja', enabled: false },
      ];
      const textTracks = [
        { kind: 'subtitles', label: 'English', language: 'en', mode: 'showing' },
        { kind: 'subtitles', label: 'Hindi', language: 'hi', mode: 'disabled' },
      ];
      Object.defineProperty(videoEl, 'audioTracks', { value: audioTracks, configurable: true });
      Object.defineProperty(videoEl, 'textTracks', { value: textTracks, configurable: true });
      return { audioTracks, textTracks };
    };

    try {
      // Session 1: User opens file, chooses Japanese audio and Hindi subtitles
      const first = render(<PlayerApp />);
      const input1 = first.container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement;
      Object.defineProperty(input1, 'files', { value: [makeVideoFile()], configurable: true });
      fireEvent.change(input1);

      await waitFor(() => {
        expect(screen.getByText('AnimeS01E02.mp4')).toBeInTheDocument();
      });

      const vid1 = first.container.querySelector('video') as HTMLVideoElement;
      const tracks1 = attachNativeTracks(vid1);
      fireEvent.loadedMetadata(vid1);

      fireEvent.click(screen.getByRole('button', { name: 'Audio tracks' }));
      fireEvent.click(screen.getByText('Japanese'));
      expect(tracks1.audioTracks[1]!.enabled).toBe(true);

      fireEvent.click(screen.getByRole('button', { name: 'Subtitle tracks' }));
      fireEvent.click(screen.getByText('Hindi'));
      expect(tracks1.textTracks[1]!.mode).toBe('showing');
      first.unmount();

      // Session 2: User re-opens same file -> automatically restores Japanese audio & Hindi subtitle
      const second = render(<PlayerApp />);
      const input2 = second.container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement;
      Object.defineProperty(input2, 'files', { value: [makeVideoFile()], configurable: true });
      fireEvent.change(input2);

      await waitFor(() => {
        expect(screen.getByText('AnimeS01E02.mp4')).toBeInTheDocument();
      });

      const vid2 = second.container.querySelector('video') as HTMLVideoElement;
      const tracks2 = attachNativeTracks(vid2);
      fireEvent.loadedMetadata(vid2);

      expect(tracks2.audioTracks[0]!.enabled).toBe(false);
      expect(tracks2.audioTracks[1]!.enabled).toBe(true);
      expect(tracks2.textTracks[0]!.mode).toBe('disabled');
      expect(tracks2.textTracks[1]!.mode).toBe('showing');

      // Now user explicitly chooses Subtitles Off -> Session 3 must stay Off (not revert to default)
      fireEvent.click(screen.getByRole('button', { name: 'Subtitle tracks' }));
      fireEvent.click(screen.getByText('Off'));
      second.unmount();

      const third = render(<PlayerApp />);
      const input3 = third.container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement;
      Object.defineProperty(input3, 'files', { value: [makeVideoFile()], configurable: true });
      fireEvent.change(input3);

      await waitFor(() => {
        expect(screen.getByText('AnimeS01E02.mp4')).toBeInTheDocument();
      });

      const vid3 = third.container.querySelector('video') as HTMLVideoElement;
      const tracks3 = attachNativeTracks(vid3);
      fireEvent.loadedMetadata(vid3);

      expect(tracks3.audioTracks[1]!.enabled).toBe(true);
      expect(tracks3.textTracks[0]!.mode).toBe('disabled');
      expect(tracks3.textTracks[1]!.mode).toBe('disabled');
      third.unmount();
    } finally {
      window.localStorage.clear();
      pauseSpy.mockRestore();
      playSpy.mockRestore();
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('displays VLC-style Recent media on welcome stage and inside Library drawer with one-click reopen', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    URL.createObjectURL = vi.fn().mockReturnValue('blob:local-recent');
    URL.revokeObjectURL = vi.fn();
    window.localStorage.clear();

    try {
      const recentEntry = {
        key: 'Jujutsu_E02.mkv:123456',
        name: 'Jujutsu_E02.mkv',
        size: 123456,
        isAudioOnly: false,
        duration: 1439,
        lastTime: 309,
        audioLabel: 'Japanese',
        subtitleLabel: 'English',
        updatedAt: Date.now(),
      };
      window.localStorage.setItem('floatpane:recent-files:v1', JSON.stringify([recentEntry]));

      const { container, unmount } = render(<PlayerApp />);

      await waitFor(() => {
        expect(screen.getByText('Jujutsu_E02.mkv')).toBeInTheDocument();
      });
      expect(screen.getByText(/5:09 \/ 23:59/)).toBeInTheDocument();
      expect(screen.getByText(/Japanese/)).toBeInTheDocument();
      expect(screen.getByText(/CC English/)).toBeInTheDocument();

      // Open another video -> pressing R toggles the Queue / Recent library drawer
      const mediaInput = container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement;
      const vidFile = new File(['demo-video'], 'NextEpisode.mp4', { type: 'video/mp4' });
      Object.defineProperty(mediaInput, 'files', { value: [vidFile], configurable: true });
      fireEvent.change(mediaInput);

      await waitFor(() => {
        expect(screen.getByText('NextEpisode.mp4')).toBeInTheDocument();
      });

      fireEvent.keyDown(window, { key: 'r' });
      await waitFor(() => {
        expect(screen.getByRole('complementary', { name: 'Media library' })).toBeInTheDocument();
        expect(screen.getByText('Jujutsu_E02.mkv')).toBeInTheDocument();
      });

      // Clear recent list works cleanly
      fireEvent.click(screen.getByText('Clear'));
      await waitFor(() => {
        expect(screen.getByText('Opened files will appear here.')).toBeInTheDocument();
      });

      unmount();
    } finally {
      window.localStorage.clear();
      pauseSpy.mockRestore();
      playSpy.mockRestore();
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('queues multiple media files, supports reordering without interrupting playback, Shift+N/P navigation, and Recent multi-select', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    URL.createObjectURL = vi.fn().mockImplementation((f: File) => `blob:${f.name}`);
    URL.revokeObjectURL = vi.fn();
    window.localStorage.clear();

    try {
      // Seed 2 recent items to verify multi-select queue staging on Welcome screen
      window.localStorage.setItem(
        'floatpane:recent-files:v1',
        JSON.stringify([
          {
            key: 'ClipA.mp4:100',
            name: 'ClipA.mp4',
            size: 100,
            isAudioOnly: false,
            duration: 120,
            updatedAt: Date.now(),
          },
          {
            key: 'ClipB.mp4:200',
            name: 'ClipB.mp4',
            size: 200,
            isAudioOnly: false,
            duration: 180,
            updatedAt: Date.now() - 1000,
          },
        ]),
      );

      const { container, unmount } = render(<PlayerApp />);

      await waitFor(() => {
        expect(screen.getByText('ClipA.mp4')).toBeInTheDocument();
      });

      // Stage both Recent files into a numbered queue selection
      fireEvent.click(screen.getByRole('button', { name: 'Add ClipB.mp4 to queue' }));
      fireEvent.click(screen.getByRole('button', { name: 'Add ClipA.mp4 to queue' }));
      expect(screen.getByText('2 files queued')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Play Queue' })).toBeInTheDocument();

      // Open 3 local files at once via multi-file picker
      const mediaInput = container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement;
      const f1 = new File(['111'], 'Ep01.mp4', { type: 'video/mp4' });
      const f2 = new File(['222'], 'Ep02.mp4', { type: 'video/mp4' });
      const f3 = new File(['333'], 'Ep03.mp4', { type: 'video/mp4' });
      Object.defineProperty(mediaInput, 'files', { value: [f1, f2, f3], configurable: true });
      fireEvent.change(mediaInput);

      await waitFor(() => {
        expect(screen.getByText('Ep01.mp4')).toBeInTheDocument();
      });

      // Adding another file appends to queue without interrupting Ep01.mp4
      const f4 = new File(['444'], 'Ep04.mp4', { type: 'video/mp4' });
      Object.defineProperty(mediaInput, 'files', { value: [f4], configurable: true });
      fireEvent.change(mediaInput);

      // Open Queue drawer and verify expandable width toggle + hover full-name reveal structure
      fireEvent.click(screen.getByRole('button', { name: 'Queue and recent files' }));
      await waitFor(() => {
        expect(screen.getByText('Queue (4)')).toBeInTheDocument();
      });
      const drawerEl = screen.getByRole('complementary', { name: 'Media library' });
      const expandBtn = screen.getByRole('button', { name: 'Expand drawer width' });
      expect(drawerEl.className).not.toContain('expanded');
      fireEvent.click(expandBtn);
      expect(drawerEl.className).toContain('expanded');
      fireEvent.click(screen.getByRole('button', { name: 'Collapse drawer width' }));
      expect(drawerEl.className).not.toContain('expanded');
      expect(drawerEl.querySelectorAll('.fp-name-reveal .fp-name-short').length).toBeGreaterThanOrEqual(4);

      // Reorder Ep01.mp4 down by 1 -> Ep01.mp4 remains the active playing file
      fireEvent.click(screen.getByRole('button', { name: 'Move Ep01.mp4 down' }));
      const titleEl = container.querySelector('.fp-file-title');
      expect(titleEl?.textContent).toBe('Ep01.mp4');

      // Shift+N advances to the next file in queue (Ep03.mp4 after reorder) and Shift+P goes back
      fireEvent.keyDown(window, { key: 'N', shiftKey: true });
      await waitFor(() => {
        expect(container.querySelector('.fp-file-title')?.textContent).toBe('Ep03.mp4');
      });

      // Removing an earlier item in the queue keeps the active later item (Ep03.mp4) playing
      fireEvent.click(screen.getByRole('button', { name: 'Remove Ep02.mp4' }));
      await waitFor(() => {
        expect(screen.getByText('Queue (3)')).toBeInTheDocument();
      });
      expect(container.querySelector('.fp-file-title')?.textContent).toBe('Ep03.mp4');

      // OS/browser modifier shortcuts (Cmd+R, Ctrl+C, Ctrl+A) must never hijack player keys
      fireEvent.keyDown(window, { key: 'r', metaKey: true });
      fireEvent.keyDown(window, { key: 'c', ctrlKey: true });
      fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
      expect(screen.getByText('Queue (3)')).toBeInTheDocument();

      fireEvent.keyDown(window, { key: 'P', shiftKey: true });
      await waitFor(() => {
        expect(container.querySelector('.fp-file-title')?.textContent).toBe('Ep01.mp4');
      });

      // Clear others leaves only the active item in Queue (1)
      fireEvent.click(screen.getByText('Clear others'));
      await waitFor(() => {
        expect(screen.getByText('Queue (1)')).toBeInTheDocument();
      });

      unmount();
    } finally {
      window.localStorage.clear();
      pauseSpy.mockRestore();
      playSpy.mockRestore();
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });
});
