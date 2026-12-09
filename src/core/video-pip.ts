import type { AdapterSession } from '../types/adapter';
import { unlockVideoForPiP } from './video-finder';

export interface VideoPiPCloseCallback {
  (): void;
}

export class VideoPiPEngine {
  private activeVideo: HTMLVideoElement | null = null;
  private onLeaveCleanup: (() => void) | null = null;
  private observeCleanup: (() => void) | null = null;

  constructor(private readonly doc: Document = document) {}

  isActive(): boolean {
    return Boolean(this.doc.pictureInPictureElement || this.activeVideo);
  }

  getActiveVideo(): HTMLVideoElement | null {
    return (this.doc.pictureInPictureElement as HTMLVideoElement | null) ?? this.activeVideo;
  }

  async open(
    video: HTMLVideoElement,
    session?: AdapterSession | null,
    seekSeconds = 10,
    onClose?: VideoPiPCloseCallback,
  ): Promise<boolean> {
    if (typeof video.requestPictureInPicture !== 'function') {
      return false;
    }

    unlockVideoForPiP(video);

    if (this.doc.pictureInPictureElement === video) {
      return true;
    }

    await video.requestPictureInPicture();
    this.activeVideo = video;
    this.registerMediaSessionActions(video, session ?? null, seekSeconds);

    const bindLeaveListener = (targetVideo: HTMLVideoElement) => {
      this.onLeaveCleanup?.();
      const handleLeave = () => {
        if (this.activeVideo === targetVideo) {
          this.cleanup(onClose);
        }
      };
      targetVideo.addEventListener('leavepictureinpicture', handleLeave, { once: true });
      this.onLeaveCleanup = () => {
        targetVideo.removeEventListener('leavepictureinpicture', handleLeave);
      };
    };

    bindLeaveListener(video);

    this.observeCleanup?.();
    this.observeCleanup = null;
    if (session?.observeActiveVideo) {
      this.observeCleanup = session.observeActiveVideo((nextVideo) => {
        if (!this.isActive() || nextVideo === this.activeVideo) return;
        unlockVideoForPiP(nextVideo);
        if (typeof nextVideo.requestPictureInPicture === 'function') {
          this.activeVideo = nextVideo;
          bindLeaveListener(nextVideo);
          void nextVideo.requestPictureInPicture().catch(() => {
            // Browser may require a user gesture when swapping to a distinct <video> node
          });
        }
      });
    }

    return true;
  }

  async close(): Promise<void> {
    try {
      if (this.doc.pictureInPictureElement && typeof this.doc.exitPictureInPicture === 'function') {
        await this.doc.exitPictureInPicture();
      }
    } finally {
      this.cleanup();
    }
  }

  private registerMediaSessionActions(
    video: HTMLVideoElement,
    session: AdapterSession | null,
    seekSeconds: number,
  ): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    const tryBind = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Unsupported action in this browser
      }
    };

    tryBind('seekbackward', (details) => {
      const offset = details.seekOffset ?? seekSeconds;
      if (session?.seek) {
        session.seek(-offset);
      } else {
        video.currentTime = Math.max(0, video.currentTime - offset);
      }
    });

    tryBind('seekforward', (details) => {
      const offset = details.seekOffset ?? seekSeconds;
      if (session?.seek) {
        session.seek(offset);
      } else {
        const max = Number.isFinite(video.duration) ? video.duration : video.currentTime + offset;
        video.currentTime = Math.min(max, video.currentTime + offset);
      }
    });

    const actions = session?.actions?.() ?? [];
    const prevAction = actions.find((a) => a.id === 'prev-short' || a.id === 'prev');
    const nextAction = actions.find((a) => a.id === 'next-short' || a.id === 'next');

    if (prevAction) {
      tryBind('previoustrack', () => {
        void prevAction.run();
      });
    }
    if (nextAction) {
      tryBind('nexttrack', () => {
        void nextAction.run();
      });
    }
  }

  private cleanup(onClose?: VideoPiPCloseCallback): void {
    this.onLeaveCleanup?.();
    this.onLeaveCleanup = null;
    this.observeCleanup?.();
    this.observeCleanup = null;
    this.activeVideo = null;
    onClose?.();
  }
}
