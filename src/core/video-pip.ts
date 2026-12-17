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
  const finiteDuration = Number.isFinite(video.duration) && video.duration <= 86400 * 7;

  let start = 0;
  let end = 0;
  if (hasSeekable && seekable) {
    try {
      start = seekable.start(0);
      end = seekable.end(seekable.length - 1);
    } catch {
      return null;
    }
  }

  let isYtLive = Boolean(doc.querySelector('.html5-video-player.ytp-live'));
  if (!isYtLive && (!finiteDuration || start > 5 || !hasSeekable)) {
    const liveBadge = doc.querySelector<HTMLElement>('.ytp-live-badge');
    isYtLive = Boolean(liveBadge && !liveBadge.hidden && liveBadge.offsetParent !== null);
  }

  if (!hasSeekable) {
    if (isYtLive && Number.isFinite(video.duration) && video.duration >= 15) {
      start = 0;
      end = video.duration;
    } else {
      return null;
    }
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;

  const duration = end - start;
  // Ignore sentinel 2^32 live ranges (e.g. Shaka Player on JioHotstar live streams)
  if (duration > 86400 * 7) return null;
  const behindLive = Math.max(0, end - video.currentTime);
  const isLive = !finiteDuration || start > 5 || isYtLive;
  if (!isLive) return null;

  // Expose back/forward controls when there is a meaningful DVR window or user skipped back
  if (duration < 20 && behindLive < 5) return null;

  const position = Math.max(0, Math.min(duration, video.currentTime - start));
  return { start, end, duration, position };
}

export class VideoPiPEngine {
  private activeVideo: HTMLVideoElement | null = null;
  private activeOnClose: VideoPiPCloseCallback | null = null;
  private onLeaveCleanup: (() => void) | null = null;
  private observeCleanup: (() => void) | null = null;
  private mediaSyncCleanup: (() => void) | null = null;
  private swappingVideo = false;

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

    const bindLeaveListener = (targetVideo: HTMLVideoElement) => {
      this.onLeaveCleanup?.();
      const handleLeave = () => {
        if (this.swappingVideo) return;
        if (this.activeVideo === targetVideo) {
          this.cleanup();
        }
      };
      targetVideo.addEventListener('leavepictureinpicture', handleLeave, { once: true });
      this.onLeaveCleanup = () => {
        targetVideo.removeEventListener('leavepictureinpicture', handleLeave);
      };
    };

    if (this.doc.pictureInPictureElement === video) {
      this.activeVideo = video;
      if (onClose) this.activeOnClose = onClose;
      bindLeaveListener(video);
      this.registerMediaSessionActions(video, session ?? null, seekSeconds);
      this.startMediaSessionSync(video, session ?? null, seekSeconds);
      return true;
    }

    await video.requestPictureInPicture();
    this.activeVideo = video;
    this.activeOnClose = onClose ?? null;
    this.registerMediaSessionActions(video, session ?? null, seekSeconds);
    this.startMediaSessionSync(video, session ?? null, seekSeconds);

    bindLeaveListener(video);

    this.observeCleanup?.();
    this.observeCleanup = null;
    if (session?.observeActiveVideo) {
      const waitForMetadata = (target: HTMLVideoElement) =>
        new Promise<void>((resolve) => {
          if (target.readyState >= 1) {
            resolve();
            return;
          }
          const win = this.doc.defaultView ?? (typeof window !== 'undefined' ? window : null);
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            target.removeEventListener('loadedmetadata', finish);
            target.removeEventListener('canplay', finish);
            resolve();
          };
          target.addEventListener('loadedmetadata', finish, { once: true });
          target.addEventListener('canplay', finish, { once: true });
          win?.setTimeout(finish, 1200);
        });

      this.observeCleanup = session.observeActiveVideo((nextVideo) => {
        if (!this.isActive() || nextVideo === this.activeVideo || this.swappingVideo) return;
        if (typeof nextVideo.requestPictureInPicture !== 'function') return;

        this.swappingVideo = true;
        unlockVideoForPiP(nextVideo);
        void (async () => {
          try {
            await waitForMetadata(nextVideo);
            if (!this.isActive() || !nextVideo.isConnected) return;
            await nextVideo.requestPictureInPicture();
            this.activeVideo = nextVideo;
            bindLeaveListener(nextVideo);
            this.registerMediaSessionActions(nextVideo, session, seekSeconds);
            this.startMediaSessionSync(nextVideo, session, seekSeconds);
          } catch {
            // Leave activeVideo intact so a later clip or gesture can still swap cleanly
          } finally {
            this.swappingVideo = false;
          }
        })();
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

  private startMediaSessionSync(
    video: HTMLVideoElement,
    session: AdapterSession | null,
    seekSeconds: number,
  ): void {
    this.mediaSyncCleanup?.();
    this.mediaSyncCleanup = null;

    let followUpTimer: number | null = null;
    let heartbeat: number | null = null;
    const win = this.doc.defaultView ?? (typeof window !== 'undefined' ? window : null);

    const hasTrackNav = () =>
      (session?.actions?.() ?? []).some(
        (a) => a.id === 'prev-short' || a.id === 'prev' || a.id === 'next-short' || a.id === 'next',
      );
    const cachedTrackNav = hasTrackNav();

    const ensureDvrHeartbeat = (active: boolean) => {
      if (!win) return;
      if (active && heartbeat === null) {
        // Lightweight position-only update for rolling live DVR buffers; never runs on standard VODs
        heartbeat = win.setInterval(() => {
          if (this.activeVideo !== video) return;
          if (!this.syncLiveDvrPosition(video)) {
            if (heartbeat !== null) {
              win.clearInterval(heartbeat);
              heartbeat = null;
            }
          }
        }, 2000);
      } else if (!active && heartbeat !== null) {
        win.clearInterval(heartbeat);
        heartbeat = null;
      }
    };

    const runSync = () => {
      if (this.activeVideo !== video) return;
      const dvrSynced = this.syncLiveDvrPosition(video);
      ensureDvrHeartbeat(dvrSynced);
      if (dvrSynced || cachedTrackNav) {
        this.registerMediaSessionActions(video, session, seekSeconds, dvrSynced);
      }
    };

    const scheduleSync = () => {
      runSync();
      if (win) {
        if (followUpTimer !== null) win.clearTimeout(followUpTimer);
        // Re-assert shortly after page player scripts (e.g. YouTube Shorts/Live) overwrite MediaSession
        followUpTimer = win.setTimeout(runSync, 150);
      }
    };

    scheduleSync();

    const events = [
      'play',
      'pause',
      'seeked',
      'loadedmetadata',
      'durationchange',
      'ratechange',
      'emptied',
    ] as const;
    for (const evt of events) {
      video.addEventListener(evt, scheduleSync);
    }
    win?.addEventListener('yt-navigate-finish', scheduleSync);

    this.mediaSyncCleanup = () => {
      for (const evt of events) {
        video.removeEventListener(evt, scheduleSync);
      }
      win?.removeEventListener('yt-navigate-finish', scheduleSync);
      if (win && followUpTimer !== null) {
        win.clearTimeout(followUpTimer);
        followUpTimer = null;
      }
      if (win && heartbeat !== null) {
        win.clearInterval(heartbeat);
        heartbeat = null;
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

    if (session?.adapterId === 'shorts') {
      // Keep portrait Frameless Video PiP clean with Prev / Play-Pause / Next instead of crowded -10s/+10s
      tryBind('seekbackward', null);
      tryBind('seekforward', null);
    } else {
      tryBind('seekbackward', (details) => {
        const offset = details.seekOffset ?? seekSeconds;
        seekRelative(-offset);
      });

      tryBind('seekforward', (details) => {
        const offset = details.seekOffset ?? seekSeconds;
        seekRelative(offset);
      });
    }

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

    if ((prevAction || nextAction) && typeof navigator.mediaSession !== 'undefined') {
      try {
        navigator.mediaSession.playbackState = video.paused ? 'paused' : 'playing';
        if (!navigator.mediaSession.metadata && session?.title && typeof MediaMetadata !== 'undefined') {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: session.title,
            artist: 'FloatPane',
          });
        }
      } catch {
        // Ignore unsupported MediaSession metadata fields
      }
    }
  }

  private cleanup(): void {
    this.swappingVideo = false;
    this.mediaSyncCleanup?.();
    this.mediaSyncCleanup = null;
    this.onLeaveCleanup?.();
    this.onLeaveCleanup = null;
    this.observeCleanup?.();
    this.observeCleanup = null;
    this.activeVideo = null;
    const onClose = this.activeOnClose;
    this.activeOnClose = null;
    onClose?.();
  }
}
