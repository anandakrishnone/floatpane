import type { AdapterSession } from '../types/adapter';
import { unlockVideoForPiP } from './video-finder';

export interface VideoPiPCloseCallback {
  (): void;
}

export class VideoPiPEngine {
  private activeVideo: HTMLVideoElement | null = null;
  private onLeaveCleanup: (() => void) | null = null;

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

    const handleLeave = () => {
      this.cleanup(onClose);
    };

    video.addEventListener('leavepictureinpicture', handleLeave, { once: true });
    this.onLeaveCleanup = () => {
      video.removeEventListener('leavepictureinpicture', handleLeave);
    };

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
  }

  private cleanup(onClose?: VideoPiPCloseCallback): void {
    this.onLeaveCleanup?.();
    this.onLeaveCleanup = null;
    this.activeVideo = null;
    onClose?.();
  }
}
