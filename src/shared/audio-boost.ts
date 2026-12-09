/**
 * VLC-style Volume & 200% Boost Controller.
 * - 0.0 to 1.0 drives native HTMLMediaElement.volume directly (zero audio graph overhead).
 * - 1.01 to 2.0 attaches a Web Audio GainNode + soft DynamicsCompressor limiter so
 *   boosted local files stay loud and clean without harsh digital clipping.
 */
export class AudioBoostController {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private level = 1;
  private silenced = false;

  constructor(private readonly media: HTMLMediaElement) {
    this.level = media.muted ? 0 : media.volume;
  }

  getLevel(): number {
    return this.media.muted ? 0 : this.level;
  }

  /**
   * Silence the native <video>/<audio> output via Web Audio (gain = 0) while leaving
   * HTMLMediaElement.muted free to mirror user mute state to native PiP controls.
   * Returns true when Web Audio silencing succeeded, or false if unavailable.
   */
  setPassthroughSilenced(silenced: boolean): boolean {
    this.silenced = silenced;
    if (silenced) {
      this.ensureGraph();
      if (!this.gainNode) return false;
      this.gainNode.gain.value = 0;
      return true;
    }
    if (this.gainNode) {
      this.gainNode.gain.value = this.level > 1 ? this.level : 1;
    }
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return true;
  }

  resume(): void {
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  setLevel(rawLevel: number): number {
    const clamped = Math.max(0, Math.min(2, Number.isFinite(rawLevel) ? rawLevel : 1));
    this.level = clamped;

    if (clamped === 0) {
      this.media.muted = true;
      this.media.volume = 0;
      if (this.gainNode && !this.silenced) this.gainNode.gain.value = 1;
      return 0;
    }

    this.media.muted = false;

    if (clamped <= 1) {
      this.media.volume = clamped;
      if (this.gainNode && !this.silenced) this.gainNode.gain.value = 1;
      if (!this.silenced && this.ctx?.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return clamped;
    }

    // Above 100%: maximize native volume and apply Web Audio GainNode boost
    this.media.volume = 1;
    this.ensureGraph();
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (this.gainNode && !this.silenced) {
      this.gainNode.gain.value = clamped;
    }
    return clamped;
  }

  toggleMute(): boolean {
    if (this.media.muted || this.level === 0) {
      this.media.muted = false;
      if (this.level === 0) this.level = 1;
      this.setLevel(this.level);
      return false;
    }
    this.media.muted = true;
    return true;
  }

  private ensureGraph(): void {
    if (this.ctx && this.gainNode) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(this.media);
      const gainNode = ctx.createGain();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 12;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.15;

      source.connect(gainNode);
      gainNode.connect(limiter);
      limiter.connect(ctx.destination);

      this.ctx = ctx;
      this.source = source;
      this.gainNode = gainNode;
      this.limiter = limiter;
    } catch {
      // Gracefully fall back to native 100% max if MediaElementSource cannot attach
    }
  }

  destroy(): void {
    try {
      this.source?.disconnect();
      this.gainNode?.disconnect();
      this.limiter?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Ignore audio teardown errors
    }
    this.ctx = null;
    this.source = null;
    this.gainNode = null;
    this.limiter = null;
  }
}
