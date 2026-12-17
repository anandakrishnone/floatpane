import {
  decodeMkvSubtitleText,
  findClusterOffsetForTime,
  readNextClusterPackets,
  type MkvMetadata,
  type MkvPacket,
  type MkvTrackInfo,
} from './mkv-demuxer';
import type { SubtitleCue } from './subtitles';

export type MkvAudioBackend = 'eac3-wasm' | 'webcodecs' | 'pcm' | 'unsupported';

interface DecodedAudioChunk {
  timeSec: number;
  sampleRate: number;
  channelData: Float32Array[];
}

interface PacketDecoder {
  decodeBatch(packets: MkvPacket[]): Promise<DecodedAudioChunk[]>;
  reset(): void;
  close(): void;
}

const LOOKAHEAD_SEC = 3.2;
const BATCH_TARGET_SEC = 0.48;
const DRIFT_RESYNC_SEC = 0.14;

export function classifyMkvAudioBackend(codecId: string): MkvAudioBackend {
  const c = codecId.toUpperCase();
  if (c === 'A_EAC3' || c === 'A_AC3') return 'eac3-wasm';
  if (
    c.startsWith('A_AAC') ||
    c === 'A_OPUS' ||
    c === 'A_VORBIS' ||
    c === 'A_MPEG/L3' ||
    c === 'A_FLAC'
  ) {
    return 'webcodecs';
  }
  if (c === 'A_PCM/INT/LIT' || c === 'A_PCM/FLOAT/IEEE') {
    return 'pcm';
  }
  return 'unsupported';
}

export function isTextSubtitleCodec(codecId: string): boolean {
  const c = codecId.toUpperCase();
  return (
    c === 'S_TEXT/UTF8' ||
    c === 'S_TEXT/ASS' ||
    c === 'S_TEXT/SSA' ||
    c === 'S_TEXT/WEBVTT'
  );
}

/** Downmix 5.1 / 7.1 WAV-ordered channels to balanced stereo; keep mono/stereo untouched. */
export function normalizeToPlayableChannels(channels: Float32Array[]): Float32Array[] {
  if (channels.length <= 2) return channels;
  const len = channels[0]?.length ?? 0;
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const fl = channels[0]!;
  const fr = channels[1]!;
  const fc = channels[2];
  const lfe = channels[3];
  const bl = channels[4];
  const br = channels[5];
  const sl = channels[6];
  const sr = channels[7];
  const invSqrt2 = 0.70710678;

  for (let i = 0; i < len; i += 1) {
    let l = fl[i]!;
    let r = fr[i]!;
    if (fc) {
      const c = fc[i]! * invSqrt2;
      l += c;
      r += c;
    }
    if (lfe) {
      const sub = lfe[i]! * 0.45;
      l += sub;
      r += sub;
    }
    if (bl) l += bl[i]! * invSqrt2;
    if (br) r += br[i]! * invSqrt2;
    if (sl) l += sl[i]! * invSqrt2;
    if (sr) r += sr[i]! * invSqrt2;
    // Gentle normalization headroom before DynamicsCompressor
    l *= 0.72;
    r *= 0.72;
    left[i] = l > 1 ? 1 : l < -1 ? -1 : l;
    right[i] = r > 1 ? 1 : r < -1 ? -1 : r;
  }
  return [left, right];
}

function buildAacAudioSpecificConfig(sampleRate: number, channels: number): Uint8Array {
  const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
  let freqIdx = rates.indexOf(sampleRate);
  if (freqIdx < 0) freqIdx = 3; // 48000 fallback
  const objectType = 2; // AAC-LC
  const ch = Math.min(7, Math.max(1, channels));
  const b0 = ((objectType & 0x1f) << 3) | ((freqIdx >> 1) & 0x07);
  const b1 = ((freqIdx & 0x01) << 7) | ((ch & 0x0f) << 3);
  return new Uint8Array([b0, b1]);
}

function resolveWebCodecsCodec(track: MkvTrackInfo): {
  codec: string;
  description?: Uint8Array;
} {
  const c = track.codecId.toUpperCase();
  if (c.startsWith('A_AAC')) {
    const desc =
      track.codecPrivate && track.codecPrivate.byteLength >= 2
        ? track.codecPrivate
        : buildAacAudioSpecificConfig(track.sampleRate, track.channels);
    return { codec: 'mp4a.40.2', description: desc };
  }
  if (c === 'A_OPUS') {
    return { codec: 'opus', description: track.codecPrivate };
  }
  if (c === 'A_VORBIS') {
    return { codec: 'vorbis', description: track.codecPrivate };
  }
  if (c === 'A_MPEG/L3') {
    return { codec: 'mp3' };
  }
  if (c === 'A_FLAC') {
    return { codec: 'flac', description: track.codecPrivate };
  }
  return { codec: c };
}

async function createEac3PacketDecoder(): Promise<PacketDecoder> {
  const mod = await import('@audio/decode-eac3');
  const dec = await mod.decoder();
  return {
    async decodeBatch(packets: MkvPacket[]): Promise<DecodedAudioChunk[]> {
      const out: DecodedAudioChunk[] = [];
      for (const pkt of packets) {
        const res = dec.decode(pkt.data);
        if (res.channelData.length > 0 && res.sampleRate > 0 && res.channelData[0]!.length > 0) {
          out.push({
            timeSec: pkt.timeSec,
            sampleRate: res.sampleRate,
            channelData: normalizeToPlayableChannels(res.channelData),
          });
        }
      }
      return out;
    },
    reset() {
      dec.flush();
    },
    close() {
      dec.free();
    },
  };
}

async function createWebCodecsPacketDecoder(track: MkvTrackInfo): Promise<PacketDecoder> {
  if (typeof AudioDecoder === 'undefined' || typeof EncodedAudioChunk === 'undefined') {
    throw new Error('WebCodecs AudioDecoder is unavailable in this browser.');
  }
  const { codec, description } = resolveWebCodecsCodec(track);
  const cfg: AudioDecoderConfig = {
    codec,
    sampleRate: track.sampleRate || 48000,
    numberOfChannels: track.channels || 2,
    ...(description && description.byteLength > 0 ? { description } : {}),
  };
  const support = await AudioDecoder.isConfigSupported(cfg);
  if (!support.supported) {
    throw new Error(`Browser WebCodecs cannot decode ${track.codecLabel} (${codec}).`);
  }

  let collected: DecodedAudioChunk[] = [];
  let decoder: AudioDecoder | null = null;

  const initDecoder = () => {
    decoder = new AudioDecoder({
      output(audioData) {
        try {
          const nch = audioData.numberOfChannels;
          const frames = audioData.numberOfFrames;
          const sr = audioData.sampleRate;
          if (nch > 0 && frames > 0 && sr > 0) {
            const isPlanar = audioData.format?.endsWith('-planar') ?? true;
            const channels: Float32Array[] = [];
            if (isPlanar) {
              for (let c = 0; c < nch; c += 1) {
                const plane = new Float32Array(frames);
                audioData.copyTo(plane, { planeIndex: c, format: 'f32-planar' });
                channels.push(plane);
              }
            } else {
              const interleaved = new Float32Array(frames * nch);
              audioData.copyTo(interleaved, { planeIndex: 0, format: 'f32' });
              for (let c = 0; c < nch; c += 1) {
                const plane = new Float32Array(frames);
                for (let i = 0; i < frames; i += 1) {
                  plane[i] = interleaved[i * nch + c]!;
                }
                channels.push(plane);
              }
            }
            collected.push({
              timeSec: audioData.timestamp / 1e6,
              sampleRate: sr,
              channelData: normalizeToPlayableChannels(channels),
            });
          }
        } finally {
          audioData.close();
        }
      },
      error() {
        // Individual corrupt packet errors are tolerated during streaming
      },
    });
    decoder.configure(cfg);
  };

  initDecoder();

  return {
    async decodeBatch(packets: MkvPacket[]): Promise<DecodedAudioChunk[]> {
      if (!decoder || decoder.state === 'closed') initDecoder();
      collected = [];
      for (const pkt of packets) {
        if (!decoder || decoder.state !== 'configured') break;
        const chunk = new EncodedAudioChunk({
          type: 'key',
          timestamp: Math.round(pkt.timeSec * 1e6),
          data: pkt.data,
        });
        decoder.decode(chunk);
      }
      if (decoder && decoder.state === 'configured') {
        await decoder.flush().catch(() => undefined);
      }
      const result = collected;
      collected = [];
      return result;
    },
    reset() {
      if (decoder && decoder.state === 'configured') {
        try {
          decoder.reset();
          decoder.configure(cfg);
        } catch {
          initDecoder();
        }
      }
    },
    close() {
      if (decoder && decoder.state !== 'closed') {
        try {
          decoder.close();
        } catch {
          // ignore
        }
      }
      decoder = null;
    },
  };
}

function createPcmPacketDecoder(track: MkvTrackInfo): PacketDecoder {
  const isFloat = track.codecId.toUpperCase().includes('FLOAT');
  const bitDepth = track.bitDepth ?? (isFloat ? 32 : 16);
  const bytesPerSample = Math.max(1, Math.floor(bitDepth / 8));
  const nch = Math.max(1, track.channels || 2);
  const sr = track.sampleRate || 48000;

  return {
    async decodeBatch(packets: MkvPacket[]): Promise<DecodedAudioChunk[]> {
      const out: DecodedAudioChunk[] = [];
      for (const pkt of packets) {
        const frameBytes = bytesPerSample * nch;
        const frames = Math.floor(pkt.data.byteLength / frameBytes);
        if (frames <= 0) continue;
        const view = new DataView(pkt.data.buffer, pkt.data.byteOffset, pkt.data.byteLength);
        const channels = Array.from({ length: nch }, () => new Float32Array(frames));
        for (let i = 0; i < frames; i += 1) {
          for (let c = 0; c < nch; c += 1) {
            const off = (i * nch + c) * bytesPerSample;
            let sample = 0;
            if (isFloat && bytesPerSample === 4) {
              sample = view.getFloat32(off, true);
            } else if (bytesPerSample === 2) {
              sample = view.getInt16(off, true) / 32768;
            } else if (bytesPerSample === 3) {
              const b0 = pkt.data[off]!;
              const b1 = pkt.data[off + 1]!;
              const b2 = pkt.data[off + 2]!;
              let val = b0 | (b1 << 8) | (b2 << 16);
              if (val & 0x800000) val |= ~0xffffff;
              sample = val / 8388608;
            } else if (bytesPerSample === 1) {
              sample = (pkt.data[off]! - 128) / 128;
            }
            channels[c]![i] = sample;
          }
        }
        out.push({
          timeSec: pkt.timeSec,
          sampleRate: sr,
          channelData: normalizeToPlayableChannels(channels),
        });
      }
      return out;
    },
    reset() {
      // stateless
    },
    close() {
      // stateless
    },
  };
}

/** Merge tiny ~32ms decoded packets into contiguous ~0.5s AudioBuffers for click-free playback. */
function coalesceChunks(chunks: DecodedAudioChunk[]): DecodedAudioChunk[] {
  if (chunks.length <= 1) return chunks;
  const merged: DecodedAudioChunk[] = [];
  let group: DecodedAudioChunk[] = [];
  let groupSamples = 0;

  const flushGroup = () => {
    if (group.length === 0) return;
    if (group.length === 1) {
      merged.push(group[0]!);
    } else {
      const first = group[0]!;
      const nch = first.channelData.length;
      const outCh = Array.from({ length: nch }, () => new Float32Array(groupSamples));
      let off = 0;
      for (const g of group) {
        const len = g.channelData[0]!.length;
        for (let c = 0; c < nch; c += 1) {
          outCh[c]!.set(g.channelData[c]!, off);
        }
        off += len;
      }
      merged.push({
        timeSec: first.timeSec,
        sampleRate: first.sampleRate,
        channelData: outCh,
      });
    }
    group = [];
    groupSamples = 0;
  };

  for (const ch of chunks) {
    const first = group[0];
    if (first) {
      const expectedNext = first.timeSec + groupSamples / first.sampleRate;
      const gap = Math.abs(ch.timeSec - expectedNext);
      const sameFormat =
        ch.sampleRate === first.sampleRate && ch.channelData.length === first.channelData.length;
      if (!sameFormat || gap > 0.08 || groupSamples / first.sampleRate >= BATCH_TARGET_SEC) {
        flushGroup();
      }
    }
    group.push(ch);
    groupSamples += ch.channelData[0]!.length;
  }
  flushGroup();
  return merged;
}

export interface MkvEngineCallbacks {
  onSubtitlesUpdated?: () => void;
  onError?: (message: string) => void;
}

/**
 * Streams & decodes a selected embedded MKV audio track (and all embedded text subtitle tracks)
 * in sample-accurate sync with an HTMLVideoElement, supporting 0-200% boost & audio sync delay.
 */
export class MkvStreamEngine {
  private readonly blob: Blob;
  private readonly meta: MkvMetadata;
  private readonly video: HTMLVideoElement;
  private readonly callbacks: MkvEngineCallbacks;

  private audioCtx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private compressorNode: DynamicsCompressorNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();

  private activeAudioTrack: MkvTrackInfo | null = null;
  private decoder: PacketDecoder | null = null;
  private audioEnabled = false;
  private gainLevel = 1;
  private audioDelaySec = 0;

  private nextReadOffset: number;
  private eof = false;
  private generation = 0;
  private pumping = false;
  private pumpTimer: number | null = null;

  private scheduledHorizonMediaSec = 0;
  private nextScheduledCtxTime = 0;
  private nextScheduledMediaSec = 0;
  private anchorCtxTime = 0;
  private anchorMediaSec = 0;
  private anchorRate = 1;

  // Embedded subtitle cache keyed by trackNumber -> deduped cues
  private subtitleCues = new Map<number, SubtitleCue[]>();
  private subtitleKeys = new Map<number, Set<string>>();
  private textSubTrackMap = new Map<number, MkvTrackInfo>();
  private subtitleOnlyMode = false;
  private activeSubtitleTrackNumber: number | null = null;

  constructor(blob: Blob, meta: MkvMetadata, video: HTMLVideoElement, callbacks: MkvEngineCallbacks = {}) {
    this.blob = blob;
    this.meta = meta;
    this.video = video;
    this.callbacks = callbacks;
    this.nextReadOffset = meta.firstClusterOffset;

    for (const sub of meta.subtitleTracks) {
      if (isTextSubtitleCodec(sub.codecId)) {
        this.textSubTrackMap.set(sub.trackNumber, sub);
        this.subtitleCues.set(sub.trackNumber, []);
        this.subtitleKeys.set(sub.trackNumber, new Set());
      }
    }
  }

  public getMetadata(): MkvMetadata {
    return this.meta;
  }

  public getSubtitleCues(trackNumber: number): SubtitleCue[] {
    return this.subtitleCues.get(trackNumber) ?? [];
  }

  public isAudioActive(): boolean {
    return this.audioEnabled && this.activeAudioTrack !== null;
  }

  public resumeAudio(): void {
    if (this.audioCtx?.state === 'suspended') {
      void this.audioCtx.resume().catch(() => undefined);
    }
  }

  public setGain(level: number): void {
    this.gainLevel = Math.max(0, Math.min(2, level));
    if (this.gainNode && this.audioCtx) {
      this.gainNode.gain.setTargetAtTime(this.gainLevel, this.audioCtx.currentTime, 0.015);
    }
  }

  public setAudioDelay(delaySec: number): void {
    if (Math.abs(this.audioDelaySec - delaySec) < 0.001) return;
    this.audioDelaySec = delaySec;
    if (this.audioEnabled && !this.video.paused) {
      void this.resync();
    }
  }

  /** Enable streaming for embedded subtitles even when native <video> handles audio. */
  public setSubtitleStreaming(enabled: boolean, trackNumber: number | null = null): void {
    this.subtitleOnlyMode = enabled;
    this.activeSubtitleTrackNumber = enabled ? trackNumber : null;
    if (enabled && !this.audioEnabled) {
      this.startPumpLoop();
      void this.primeSubtitlesAt(this.video.currentTime);
    } else if (!enabled && !this.audioEnabled) {
      this.stopPumpLoop();
    }
  }

  /** Switch to an embedded MKV audio track (or pass null to release audio back to <video>). */
  public async selectAudioTrack(trackNumber: number | null): Promise<boolean> {
    this.generation += 1;
    const gen = this.generation;
    this.stopScheduledSources();

    if (this.decoder) {
      this.decoder.close();
      this.decoder = null;
    }

    if (trackNumber === null) {
      this.audioEnabled = false;
      this.activeAudioTrack = null;
      if (!this.subtitleOnlyMode) this.stopPumpLoop();
      return true;
    }

    const track = this.meta.audioTracks.find((t) => t.trackNumber === trackNumber);
    if (!track) return false;

    const backend = classifyMkvAudioBackend(track.codecId);
    if (backend === 'unsupported') {
      this.audioEnabled = false;
      this.activeAudioTrack = null;
      this.callbacks.onError?.(
        `${track.displayLabel} uses ${track.codecLabel}, which cannot be decoded in the browser yet.`,
      );
      return false;
    }

    try {
      let dec: PacketDecoder;
      if (backend === 'eac3-wasm') {
        dec = await createEac3PacketDecoder();
      } else if (backend === 'webcodecs') {
        dec = await createWebCodecsPacketDecoder(track);
      } else {
        dec = createPcmPacketDecoder(track);
      }

      if (gen !== this.generation) {
        dec.close();
        return false;
      }

      this.ensureAudioGraph();
      this.decoder = dec;
      this.activeAudioTrack = track;
      this.audioEnabled = true;
      this.startPumpLoop();

      if (!this.video.paused) {
        void this.resync();
      } else {
        void this.primeSubtitlesAt(this.video.currentTime);
      }
      return true;
    } catch (err) {
      this.audioEnabled = false;
      this.activeAudioTrack = null;
      this.callbacks.onError?.(
        err instanceof Error ? err.message : `Could not start ${track.codecLabel} audio decoder.`,
      );
      return false;
    }
  }

  public onVideoPlay(): void {
    if (!this.audioEnabled) {
      if (this.subtitleOnlyMode) void this.primeSubtitlesAt(this.video.currentTime);
      return;
    }
    this.ensureAudioGraph();
    if (this.audioCtx?.state === 'suspended') {
      void this.audioCtx.resume().catch(() => undefined);
    }
    void this.resync();
  }

  public onVideoPause(): void {
    this.generation += 1;
    this.stopScheduledSources();
  }

  public onVideoSeeked(): void {
    if (this.audioEnabled) {
      if (!this.video.paused) {
        void this.resync();
      } else {
        this.generation += 1;
        this.stopScheduledSources();
        void this.primeSubtitlesAt(this.video.currentTime);
      }
    } else if (this.subtitleOnlyMode) {
      void this.primeSubtitlesAt(this.video.currentTime);
    }
  }

  public onVideoRateChange(): void {
    if (this.audioEnabled && !this.video.paused) {
      void this.resync();
    }
  }

  public async resync(): Promise<void> {
    if (!this.audioEnabled || !this.activeAudioTrack || !this.decoder) return;
    this.generation += 1;
    const gen = this.generation;
    this.stopScheduledSources();
    this.decoder.reset();

    this.ensureAudioGraph();
    if (this.audioCtx?.state === 'suspended') {
      await this.audioCtx.resume().catch(() => undefined);
    }
    if (gen !== this.generation || this.video.paused) return;

    const targetMedia = Math.max(0, this.video.currentTime + this.audioDelaySec);
    this.nextReadOffset = findClusterOffsetForTime(this.meta, targetMedia);
    this.eof = false;
    this.scheduledHorizonMediaSec = targetMedia;
    this.nextScheduledMediaSec = targetMedia;
    this.anchorMediaSec = targetMedia;
    this.anchorRate = this.video.playbackRate || 1;
    this.anchorCtxTime = this.audioCtx?.currentTime ?? 0;
    this.nextScheduledCtxTime = this.anchorCtxTime + 0.04;

    if (this.textSubTrackMap.size > 0 && targetMedia > 2) {
      void this.primeSubtitlesAt(targetMedia);
    }

    await this.pump(gen, true);
  }

  private getWantedSubtitleTracks(): number[] {
    if (
      this.activeSubtitleTrackNumber !== null &&
      this.textSubTrackMap.has(this.activeSubtitleTrackNumber)
    ) {
      return [this.activeSubtitleTrackNumber];
    }
    return [...this.textSubTrackMap.keys()];
  }

  public async primeSubtitlesAt(timeSec: number): Promise<void> {
    if (this.textSubTrackMap.size === 0) return;
    const wanted = new Set<number>(this.getWantedSubtitleTracks());
    // Look back 6 seconds so multi-second subtitle cues spanning a cluster boundary appear immediately
    let off = findClusterOffsetForTime(this.meta, Math.max(0, timeSec - 6));
    for (let i = 0; i < 3; i += 1) {
      const res = await readNextClusterPackets(this.blob, this.meta, off, wanted);
      this.ingestSubtitlePackets(res.packets);
      off = res.nextOffset;
      if (res.eof || res.clusterTimeSec > timeSec + 8) break;
    }
  }

  public destroy(): void {
    this.generation += 1;
    this.stopPumpLoop();
    this.stopScheduledSources();
    if (this.decoder) {
      this.decoder.close();
      this.decoder = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
      this.gainNode = null;
      this.compressorNode = null;
    }
  }

  private ensureAudioGraph(): void {
    if (this.audioCtx) return;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const gain = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    gain.gain.value = this.gainLevel;
    comp.threshold.value = -3;
    comp.knee.value = 12;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.12;
    gain.connect(comp);
    comp.connect(ctx.destination);
    this.audioCtx = ctx;
    this.gainNode = gain;
    this.compressorNode = comp;
  }

  private stopScheduledSources(): void {
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear();
  }

  private startPumpLoop(): void {
    if (this.pumpTimer !== null) return;
    this.pumpTimer = window.setInterval(() => {
      if (this.video.paused) return;
      if (this.audioEnabled) {
        // Check A/V drift and re-anchor if video stalled or jumped
        if (this.audioCtx && this.activeSources.size > 0) {
          const expectedMedia =
            this.anchorMediaSec + (this.audioCtx.currentTime - this.anchorCtxTime) * this.anchorRate;
          const actualMedia = Math.max(0, this.video.currentTime + this.audioDelaySec);
          if (Math.abs(expectedMedia - actualMedia) > DRIFT_RESYNC_SEC) {
            void this.resync();
            return;
          }
        }
        const gen = this.generation;
        if (!this.pumping && !this.eof) {
          const target = Math.max(0, this.video.currentTime + this.audioDelaySec);
          if (this.scheduledHorizonMediaSec - target < LOOKAHEAD_SEC) {
            void this.pump(gen, false);
          }
        }
      } else if (this.subtitleOnlyMode && !this.pumping) {
        const gen = this.generation;
        void this.pumpSubtitlesOnly(gen);
      }
    }, 240);
  }

  private stopPumpLoop(): void {
    if (this.pumpTimer !== null) {
      window.clearInterval(this.pumpTimer);
      this.pumpTimer = null;
    }
  }

  private async pumpSubtitlesOnly(gen: number): Promise<void> {
    if (this.pumping || this.textSubTrackMap.size === 0) return;
    this.pumping = true;
    try {
      const target = this.video.currentTime;
      if (this.scheduledHorizonMediaSec < target || this.scheduledHorizonMediaSec - target > 15) {
        this.nextReadOffset = findClusterOffsetForTime(this.meta, Math.max(0, target - 1));
        this.eof = false;
      }
      const wanted = new Set<number>(this.getWantedSubtitleTracks());
      let safety = 0;
      while (gen === this.generation && !this.eof && safety < 4) {
        safety += 1;
        const res = await readNextClusterPackets(this.blob, this.meta, this.nextReadOffset, wanted);
        if (gen !== this.generation) return;
        this.nextReadOffset = res.nextOffset;
        this.eof = res.eof;
        this.ingestSubtitlePackets(res.packets);
        this.scheduledHorizonMediaSec = Math.max(this.scheduledHorizonMediaSec, res.clusterTimeSec + 4);
        if (res.clusterTimeSec > target + 8) break;
      }
    } finally {
      this.pumping = false;
    }
  }

  private async pump(gen: number, isInitialAnchor: boolean): Promise<void> {
    if (this.pumping || !this.audioEnabled || !this.activeAudioTrack || !this.decoder || !this.audioCtx) {
      return;
    }
    this.pumping = true;
    try {
      const wanted = new Set<number>([
        this.activeAudioTrack.trackNumber,
        ...(this.subtitleOnlyMode ? this.getWantedSubtitleTracks() : []),
      ]);
      let safety = 0;

      while (gen === this.generation && !this.eof && !this.video.paused && safety < 10) {
        const targetNow = Math.max(0, this.video.currentTime + this.audioDelaySec);
        if (this.scheduledHorizonMediaSec - targetNow >= LOOKAHEAD_SEC + 1.2) {
          break;
        }
        safety += 1;

        const res = await readNextClusterPackets(this.blob, this.meta, this.nextReadOffset, wanted);
        if (gen !== this.generation || this.video.paused) return;
        this.nextReadOffset = res.nextOffset;
        this.eof = res.eof;

        const audioPackets: MkvPacket[] = [];
        const subPackets: MkvPacket[] = [];
        for (const p of res.packets) {
          if (p.trackNumber === this.activeAudioTrack.trackNumber) {
            audioPackets.push(p);
          } else if (this.textSubTrackMap.has(p.trackNumber)) {
            subPackets.push(p);
          }
        }
        if (subPackets.length > 0) this.ingestSubtitlePackets(subPackets);
        if (audioPackets.length === 0) continue;

        const decoded = await this.decoder.decodeBatch(audioPackets);
        if (gen !== this.generation || this.video.paused) return;
        if (decoded.length === 0) continue;

        const batches = coalesceChunks(decoded);
        this.scheduleBatches(batches, isInitialAnchor);
        isInitialAnchor = false;
      }
    } finally {
      this.pumping = false;
    }
  }

  private scheduleBatches(batches: DecodedAudioChunk[], isInitialAnchor: boolean): void {
    const ctx = this.audioCtx;
    const dest = this.gainNode;
    if (!ctx || !dest) return;

    const rate = this.video.playbackRate || 1;
    let anchored = !isInitialAnchor;

    for (const batch of batches) {
      const frames = batch.channelData[0]?.length ?? 0;
      if (frames === 0 || batch.sampleRate <= 0) continue;
      const batchDur = frames / batch.sampleRate;
      const batchStart = batch.timeSec;
      const batchEnd = batchStart + batchDur;

      const mediaNow = Math.max(0, this.video.currentTime + this.audioDelaySec);
      const ctxNow = ctx.currentTime;

      if (batchEnd <= mediaNow + 0.015) {
        continue;
      }

      const trimOffset = batchStart < mediaNow ? mediaNow - batchStart : 0;
      const effectiveMediaStart = batchStart + trimOffset;
      const playDur = batchDur - trimOffset;
      if (playDur <= 0.005) continue;

      const audioBuf = ctx.createBuffer(batch.channelData.length, frames, batch.sampleRate);
      for (let c = 0; c < batch.channelData.length; c += 1) {
        audioBuf.copyToChannel(batch.channelData[c]! as Float32Array<ArrayBuffer>, c);
      }

      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      src.playbackRate.value = rate;
      src.connect(dest);

      let startCtxTime: number;
      if (!anchored) {
        startCtxTime = ctxNow + Math.max(0.015, (effectiveMediaStart - mediaNow) / rate);
        this.anchorCtxTime = startCtxTime;
        this.anchorMediaSec = effectiveMediaStart;
        this.anchorRate = rate;
        anchored = true;
      } else if (
        Math.abs(effectiveMediaStart - this.nextScheduledMediaSec) < 0.09 &&
        this.nextScheduledCtxTime >= ctxNow - 0.02
      ) {
        startCtxTime = Math.max(ctxNow, this.nextScheduledCtxTime);
      } else {
        startCtxTime = ctxNow + Math.max(0.01, (effectiveMediaStart - mediaNow) / rate);
        this.anchorCtxTime = startCtxTime;
        this.anchorMediaSec = effectiveMediaStart;
        this.anchorRate = rate;
      }

      this.activeSources.add(src);
      src.onended = () => {
        this.activeSources.delete(src);
        try {
          src.disconnect();
        } catch {
          // ignore
        }
      };

      src.start(startCtxTime, trimOffset);
      this.nextScheduledCtxTime = startCtxTime + playDur / rate;
      this.nextScheduledMediaSec = batchEnd;
      this.scheduledHorizonMediaSec = Math.max(this.scheduledHorizonMediaSec, batchEnd);
    }
  }

  private ingestSubtitlePackets(packets: MkvPacket[]): void {
    let activeChanged = false;
    for (const pkt of packets) {
      const subTrack = this.textSubTrackMap.get(pkt.trackNumber);
      if (!subTrack) continue;
      const text = decodeMkvSubtitleText(pkt.data, subTrack.codecId);
      if (!text) continue;
      const start = pkt.timeSec;
      const end = start + (pkt.durationSec && pkt.durationSec > 0 ? pkt.durationSec : 3.5);
      const key = `${Math.round(start * 100)}:${text}`;
      const seen = this.subtitleKeys.get(pkt.trackNumber)!;
      if (seen.has(key)) continue;
      seen.add(key);
      const list = this.subtitleCues.get(pkt.trackNumber)!;
      const cue: SubtitleCue = { start, end, text };
      // O(1) tail-append for chronological cues; binary insert only when out-of-order
      if (list.length === 0 || list[list.length - 1]!.start <= start) {
        list.push(cue);
      } else {
        let lo = 0;
        let hi = list.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (list[mid]!.start <= start) lo = mid + 1;
          else hi = mid;
        }
        list.splice(lo, 0, cue);
      }
      if (
        this.activeSubtitleTrackNumber === null ||
        pkt.trackNumber === this.activeSubtitleTrackNumber
      ) {
        activeChanged = true;
      }
    }
    if (activeChanged) {
      this.callbacks.onSubtitlesUpdated?.();
    }
  }
}
