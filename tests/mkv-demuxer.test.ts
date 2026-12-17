import { describe, expect, it, vi } from 'vitest';
import {
  classifyMkvAudioBackend,
  isTextSubtitleCodec,
  normalizeToPlayableChannels,
} from '../src/shared/mkv-audio-engine';
import {
  decodeMkvSubtitleText,
  findClusterOffsetForTime,
  parseMkvMetadata,
  readNextClusterPackets,
} from '../src/shared/mkv-demuxer';

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function encodeSize(len: number): Uint8Array {
  if (len < 0x7f) return new Uint8Array([0x80 | len]);
  if (len < 0x3fff) return new Uint8Array([0x40 | (len >> 8), len & 0xff]);
  return new Uint8Array([0x20 | (len >> 16), (len >> 8) & 0xff, len & 0xff]);
}

function el(idBytes: number[], payload: Uint8Array): Uint8Array {
  return concatBytes(new Uint8Array(idBytes), encodeSize(payload.length), payload);
}

function ascii(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function uintByte(n: number): Uint8Array {
  return new Uint8Array([n & 0xff]);
}

function uint16(n: number): Uint8Array {
  return new Uint8Array([(n >> 8) & 0xff, n & 0xff]);
}

function uint32(n: number): Uint8Array {
  return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
}

function float32(n: number): Uint8Array {
  const b = new ArrayBuffer(4);
  new DataView(b).setFloat32(0, n, false);
  return new Uint8Array(b);
}

function buildTrackEntry(opts: {
  num: number;
  type: number;
  codecId: string;
  lang: string;
  name?: string;
  isDefault?: boolean;
  channels?: number;
  sampleRate?: number;
}): Uint8Array {
  const parts: Uint8Array[] = [
    el([0xd7], uintByte(opts.num)),
    el([0x83], uintByte(opts.type)),
    el([0x88], uintByte(opts.isDefault === false ? 0 : 1)),
    el([0x86], ascii(opts.codecId)),
    el([0x22, 0xb5, 0x9c], ascii(opts.lang)),
  ];
  if (opts.name) parts.push(el([0x53, 0x6e], ascii(opts.name)));
  if (opts.type === 2) {
    parts.push(
      el(
        [0xe1],
        concatBytes(
          el([0xb5], float32(opts.sampleRate ?? 48000)),
          el([0x9f], uintByte(opts.channels ?? 2)),
        ),
      ),
    );
  }
  return el([0xae], concatBytes(...parts));
}

function buildSampleMkvBlob(): Blob {
  const ebml = el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x82], ascii('matroska')));
  const info = el(
    [0x15, 0x49, 0xa9, 0x66],
    concatBytes(el([0x2a, 0xd7, 0xb1], uint32(1_000_000)), el([0x44, 0x89], float32(120000))),
  );
  const spamTitle = 'Promo Channel Tag';
  const tracks = el(
    [0x16, 0x54, 0xae, 0x6b],
    concatBytes(
      buildTrackEntry({ num: 1, type: 1, codecId: 'V_MPEG4/ISO/AVC', lang: 'und' }),
      buildTrackEntry({ num: 2, type: 2, codecId: 'A_EAC3', lang: 'eng', name: spamTitle, isDefault: true, channels: 2 }),
      buildTrackEntry({ num: 3, type: 2, codecId: 'A_EAC3', lang: 'hin', name: spamTitle, isDefault: false, channels: 6 }),
      buildTrackEntry({ num: 4, type: 2, codecId: 'A_EAC3', lang: 'jpn', name: spamTitle, isDefault: false, channels: 2 }),
      buildTrackEntry({ num: 5, type: 2, codecId: 'A_EAC3', lang: 'tam', name: spamTitle, isDefault: false, channels: 2 }),
      buildTrackEntry({ num: 6, type: 2, codecId: 'A_EAC3', lang: 'tel', name: spamTitle, isDefault: false, channels: 2 }),
      buildTrackEntry({ num: 7, type: 17, codecId: 'S_TEXT/UTF8', lang: 'eng', name: spamTitle, isDefault: true }),
      buildTrackEntry({ num: 8, type: 17, codecId: 'S_TEXT/ASS', lang: 'hin', name: spamTitle, isDefault: false }),
    ),
  );

  // Cluster at 5000ms containing a SimpleBlock on Track 5 (Tamil) and a BlockGroup on Track 7 (Eng SRT)
  const audioBlock = concatBytes(
    new Uint8Array([0x85, 0x00, 0x20, 0x80]), // Track 5, relTime +32ms, flags=0x80 (no lacing)
    new Uint8Array([0x0b, 0x77, 0x01, 0x02]),
  );
  const subBlock = concatBytes(
    new Uint8Array([0x87, 0x00, 0x64, 0x00]), // Track 7, relTime +100ms
    ascii('<i>Domain Expansion!</i>'),
  );
  const blockGroup = el(
    [0xa0],
    concatBytes(el([0xa1], subBlock), el([0x9b], uint16(2500))),
  );
  const cluster = el(
    [0x1f, 0x43, 0xb6, 0x75],
    concatBytes(
      el([0xe7], uint16(5000)),
      el([0xa3], audioBlock),
      blockGroup,
    ),
  );

  const clusterPosInSeg = info.length + tracks.length;
  const cues = el(
    [0x1c, 0x53, 0xbb, 0x6b],
    el(
      [0xbb],
      concatBytes(
        el([0xb3], uint16(5000)),
        el([0xb7], concatBytes(el([0xf7], uintByte(1)), el([0xf1], uint16(clusterPosInSeg)))),
      ),
    ),
  );

  const segment = el([0x18, 0x53, 0x80, 0x67], concatBytes(info, tracks, cluster, cues));
  return new Blob([concatBytes(ebml, segment) as BlobPart], { type: 'video/x-matroska' });
}

describe('Matroska (MKV) streaming demuxer & multi-audio helpers', () => {
  it('parses all embedded multi-audio & subtitle tracks, strips duplicate spam titles, and seeks via Cues', async () => {
    const blob = buildSampleMkvBlob();
    const meta = await parseMkvMetadata(blob);
    expect(meta).not.toBeNull();
    expect(meta!.durationSec).toBeCloseTo(120, 1);

    expect(meta!.audioTracks.map((t) => t.displayLabel)).toEqual([
      'English',
      'Hindi',
      'Japanese',
      'Tamil',
      'Telugu',
    ]);
    expect(meta!.audioTracks[0]?.badge).toBe('E-AC-3 2.0');
    expect(meta!.audioTracks[1]?.badge).toBe('E-AC-3 5.1');
    expect(meta!.subtitleTracks.map((t) => `${t.displayLabel} (${t.badge})`)).toEqual([
      'English (SRT)',
      'Hindi (ASS)',
    ]);

    const clusterOff = findClusterOffsetForTime(meta!, 6);
    const res = await readNextClusterPackets(blob, meta!, clusterOff, new Set([5, 7]));
    expect(res.clusterTimeSec).toBeCloseTo(5, 2);

    const tamAudio = res.packets.find((p) => p.trackNumber === 5);
    expect(tamAudio).toBeDefined();
    expect(tamAudio!.timeSec).toBeCloseTo(5.032, 3);
    expect(Array.from(tamAudio!.data)).toEqual([0x0b, 0x77, 0x01, 0x02]);

    const engSub = res.packets.find((p) => p.trackNumber === 7);
    expect(engSub).toBeDefined();
    expect(engSub!.timeSec).toBeCloseTo(5.1, 3);
    expect(engSub!.durationSec).toBeCloseTo(2.5, 2);
    expect(decodeMkvSubtitleText(engSub!.data, 'S_TEXT/UTF8')).toBe('Domain Expansion!');
  });

  it('decodes Matroska ASS subtitle blocks cleanly and classifies audio backends', () => {
    const assRaw = new TextEncoder().encode(
      '12,0,Default,,0,0,0,,{\\an8\\pos(960,80)}Line one\\NLine two',
    );
    expect(decodeMkvSubtitleText(assRaw, 'S_TEXT/ASS')).toBe('Line one\nLine two');

    expect(classifyMkvAudioBackend('A_EAC3')).toBe('eac3-wasm');
    expect(classifyMkvAudioBackend('A_AC3')).toBe('eac3-wasm');
    expect(classifyMkvAudioBackend('A_AAC')).toBe('webcodecs');
    expect(classifyMkvAudioBackend('A_OPUS')).toBe('webcodecs');
    expect(classifyMkvAudioBackend('A_PCM/INT/LIT')).toBe('pcm');
    expect(classifyMkvAudioBackend('A_DTS')).toBe('unsupported');
    expect(isTextSubtitleCodec('S_TEXT/UTF8')).toBe(true);
    expect(isTextSubtitleCodec('S_HDMV/PGS')).toBe(false);
  });

  it('downmixes 5.1 surround channels into balanced stereo while preserving stereo untouched', () => {
    const stereo = [new Float32Array([0.5, -0.5]), new Float32Array([-0.25, 0.25])];
    expect(normalizeToPlayableChannels(stereo)).toBe(stereo);

    const surround = [
      new Float32Array([0.2]), // FL
      new Float32Array([0.2]), // FR
      new Float32Array([0.8]), // FC (dialogue)
      new Float32Array([0.0]), // LFE
      new Float32Array([0.1]), // BL
      new Float32Array([0.1]), // BR
    ];
    const downmixed = normalizeToPlayableChannels(surround);
    expect(downmixed.length).toBe(2);
    expect(downmixed[0]![0]).toBeGreaterThan(0.5);
    expect(downmixed[1]![0]).toBeGreaterThan(0.5);
  });

  it('skips large unwanted video payloads by byte offset instead of reading full multi-MB clusters', async () => {
    const ebml = el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x82], ascii('matroska')));
    const info = el(
      [0x15, 0x49, 0xa9, 0x66],
      concatBytes(el([0x2a, 0xd7, 0xb1], uint32(1_000_000)), el([0x44, 0x89], float32(60000))),
    );
    const tracks = el(
      [0x16, 0x54, 0xae, 0x6b],
      concatBytes(
        buildTrackEntry({ num: 1, type: 1, codecId: 'V_MPEG4/ISO/AVC', lang: 'und' }),
        buildTrackEntry({ num: 5, type: 2, codecId: 'A_EAC3', lang: 'tam', channels: 2 }),
        buildTrackEntry({ num: 7, type: 17, codecId: 'S_TEXT/UTF8', lang: 'eng' }),
      ),
    );

    // 512 KB unwanted video SimpleBlock (Track 1) sandwiched between Track 5 audio and Track 7 subtitle
    const bigVideoPayload = new Uint8Array(512 * 1024);
    bigVideoPayload.fill(0xaa);
    const videoBlock = concatBytes(new Uint8Array([0x81, 0x00, 0x00, 0x80]), bigVideoPayload);
    const audioBlock = concatBytes(
      new Uint8Array([0x85, 0x00, 0x10, 0x80]),
      new Uint8Array([0x0b, 0x77, 0xde, 0xad]),
    );
    const subBlock = concatBytes(
      new Uint8Array([0x87, 0x00, 0x50, 0x00]),
      ascii('Skipped 4K video payload!'),
    );
    const blockGroup = el([0xa0], concatBytes(el([0xa1], subBlock), el([0x9b], uint16(1500))));
    const cluster = el(
      [0x1f, 0x43, 0xb6, 0x75],
      concatBytes(el([0xe7], uint16(1000)), el([0xa3], audioBlock), el([0xa3], videoBlock), blockGroup),
    );
    const segment = el([0x18, 0x53, 0x80, 0x67], concatBytes(info, tracks, cluster));
    const blob = new Blob([concatBytes(ebml, segment) as BlobPart], { type: 'video/x-matroska' });

    const meta = await parseMkvMetadata(blob);
    expect(meta).not.toBeNull();

    let totalBytesSliced = 0;
    const origSlice = Blob.prototype.slice;
    const sliceSpy = vi.spyOn(Blob.prototype, 'slice').mockImplementation(function (
      this: Blob,
      start?: number,
      end?: number,
      contentType?: string,
    ) {
      const s = Math.max(0, start ?? 0);
      const e = Math.min(this.size, end ?? this.size);
      totalBytesSliced += Math.max(0, e - s);
      return origSlice.call(this, start, end, contentType);
    });

    try {
      const res = await readNextClusterPackets(blob, meta!, meta!.firstClusterOffset, new Set([5, 7]));
      expect(res.packets).toHaveLength(2);
      expect(Array.from(res.packets[0]!.data)).toEqual([0x0b, 0x77, 0xde, 0xad]);
      expect(decodeMkvSubtitleText(res.packets[1]!.data, 'S_TEXT/UTF8')).toBe(
        'Skipped 4K video payload!',
      );
      // Must read far less than the 512 KB video block payload (sliding 64 KB windows skip over Track 1)
      expect(totalBytesSliced).toBeLessThan(160 * 1024);
    } finally {
      sliceSpy.mockRestore();
    }
  });
});
