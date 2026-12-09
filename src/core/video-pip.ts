import type { AdapterSession } from '../types/adapter';
import { unlockVideoForPiP } from './video-finder';

export interface VideoPiPCloseCallback {
  (): void;
}

export interface LiveDvrWindow {
  start: number;
  end: number;
  duration: number;
  position: number;
}

/**
 * Detects a live stream that has a rewindable DVR buffer (e.g. YouTube Live DVR,
 * JioHotstar deferred live, HLS/DASH sliding windows).
 * Returns null for normal VODs and non-DVR live streams without rewind buffer.
 */
export function getLiveDvrWindow(doc: Document, video: HTMLVideoElement): LiveDvrWindow | null {
  const seekable = video.seekable;
  const hasSeekable = Boolean(seekable && seekable.length > 0);
  const liveBadge = doc.querySelector<HTMLElement>('.ytp-live-badge');
  const hasVisibleYtLiveBadge = Boolean(
    liveBadge && liveBadge.offsetParent !== null && !liveBadge.hidden,
  );
  const isYtLive =
    Boolean(doc.querySelector('.html5-video-player.ytp-live')) || hasVisibleYtLiveBadge;

  let start = 0;
  let end = 0;
  if (hasSeekable && seekable) {
    try {
      start = seekable.start(0);
      end = seekable.end(seekable.length - 1);
    } catch {
      return null;
    }
  } else if (isYtLive && Number.isFinite(video.duration) && video.duration >= 15) {
    start = 0;
    end = video.duration;
  } else {
    return null;
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;

  const duration = end - start;
  const behindLive = Math.max(0, end - video.currentTime);
  const isLive = !Number.isFinite(video.duration) || start > 5 || isYtLive;
  if (!isLive) return null;

  // Expose back/forward controls when there is a meaningful DVR window or user skipped back
  if (duration < 20 && behindLive < 5) return null;

  const position = Math.max(0, Math.min(duration, video.currentTime - start));
  return { start, end, duration, position };
}

export class VideoPiPEngine {
  private activeVideo: HTMLVideoElement | null = null;
  private onLeaveCleanup: (() => void) | null = null;
  private observeCleanup: (() => void) | null = null;
  private dvrSyncCleanup: (() => void) | null = null;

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
      this.startLiveDvrSync(video, session ?? null, seekSeconds);
      return true;
    }

    await video.requestPictureInPicture();
    this.activeVideo = video;
    this.registerMediaSessionActions(video, session ?? null, seekSeconds);
    this.startLiveDvrSync(video, session ?? null, seekSeconds);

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
          this.registerMediaSessionActions(nextVideo, session, seekSeconds);
          this.startLiveDvrSync(nextVideo, session, seekSeconds);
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

  private syncLiveDvrPosition(video: HTMLVideoElement): boolean {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return false;
    const dvr = getLiveDvrWindow(this.doc, video);
    if (!dvr) return false;
    const ms = navigator.mediaSession;
    if (typeof ms.setPositionState !== 'function') return false;

    const safeDuration = Math.max(1, dvr.duration);
    const safePosition = Math.max(0, Math.min(safeDuration, dvr.position));
    const safeRate =
      Number.isFinite(video.playbackRate) && video.playbackRate > 0 ? video.playbackRate : 1;

    try {
      ms.setPositionState({
        duration: safeDuration,
        playbackRate: safeRate,
        position: safePosition,
      });
      return true;
    } catch {
      return false;
    }
  }

  private startLiveDvrSync(
    video: HTMLVideoElement,
    session: AdapterSession | null,
    seekSeconds: number,
  ): void {
    this.dvrSyncCleanup?.();
    this.dvrSyncCleanup = null;

    let followUpTimer: number | null = null;
    const win = this.doc.defaultView ?? (typeof window !== 'undefined' ? window : null);

    const runSync = () => {
      if (this.activeVideo !== video) return;
      if (this.syncLiveDvrPosition(video)) {
        this.registerMediaSessionActions(video, session, seekSeconds, true);
      }
    };

    const scheduleSync = () => {
      runSync();
      if (win) {
        if (followUpTimer !== null) win.clearTimeout(followUpTimer);
        // Re-assert shortly after page player scripts (e.g. YouTube) reset MediaSession to live
        followUpTimer = win.setTimeout(runSync, 150);
      }
    };

    scheduleSync();

    const events = ['play', 'pause', 'seeked', 'durationchange', 'ratechange'] as const;
    for (const evt of events) {
      video.addEventListener(evt, scheduleSync);
    }

    const heartbeat = win ? win.setInterval(runSync, 1000) : null;

    this.dvrSyncCleanup = () => {
      for (const evt of events) {
        video.removeEventListener(evt, scheduleSync);
      }
      if (win && followUpTimer !== null) {
        win.clearTimeout(followUpTimer);
        followUpTimer = null;
      }
      if (win && heartbeat !== null) {
        win.clearInterval(heartbeat);
      }
    };
  }

  private registerMediaSessionActions(
    video: HTMLVideoElement,
    session: AdapterSession | null,
    seekSeconds: number,
    includeSeekTo = false,
  ): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    const tryBind = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Unsupported action in this browser
      }
    };

    const seekRelative = (delta: number) => {
      if (session?.seek) {
        session.seek(delta);
        this.syncLiveDvrPosition(video);
        return;
      }
      const dvr = getLiveDvrWindow(this.doc, video);
      if (dvr) {
        const next = Math.max(dvr.start, Math.min(dvr.end, video.currentTime + delta));
        video.currentTime = next;
        this.syncLiveDvrPosition(video);
        return;
      }
      const max = Number.isFinite(video.duration) ? video.duration : video.currentTime + Math.abs(delta);
      video.currentTime = Math.max(0, Math.min(max, video.currentTime + delta));
    };

    tryBind('seekbackward', (details) => {
      const offset = details.seekOffset ?? seekSeconds;
      seekRelative(-offset);
    });

    tryBind('seekforward', (details) => {
      const offset = details.seekOffset ?? seekSeconds;
      seekRelative(offset);
    });

    if (includeSeekTo || getLiveDvrWindow(this.doc, video)) {
      tryBind('seekto', (details) => {
        if (typeof details.seekTime !== 'number' || !Number.isFinite(details.seekTime)) return;
        const dvr = getLiveDvrWindow(this.doc, video);
        if (dvr) {
          const target = Math.max(dvr.start, Math.min(dvr.end, dvr.start + details.seekTime));
          video.currentTime = target;
          this.syncLiveDvrPosition(video);
          return;
        }
        const max =
          Number.isFinite(video.duration) && video.duration > 0 ? video.duration : details.seekTime;
        video.currentTime = Math.max(0, Math.min(max, details.seekTime));
      });
    }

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
    this.dvrSyncCleanup?.();
    this.dvrSyncCleanup = null;
    this.onLeaveCleanup?.();
    this.onLeaveCleanup = null;
    this.observeCleanup?.();
    this.observeCleanup = null;
    this.activeVideo = null;
    onClose?.();
  }
}
