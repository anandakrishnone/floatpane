export interface MkvTrackInfo {
  trackNumber: number;
  type: 'video' | 'audio' | 'subtitle' | 'other';
  codecId: string;
  codecLabel: string;
  language: string;
  languageName: string;
  name: string;
  displayLabel: string;
  badge: string;
  isDefault: boolean;
  isForced: boolean;
  channels: number;
  sampleRate: number;
  bitDepth?: number;
  codecPrivate?: Uint8Array;
}

export interface MkvCuePoint {
  timeSec: number;
  clusterOffset: number;
}

export interface MkvMetadata {
  fileSize: number;
  segmentDataOffset: number;
  firstClusterOffset: number;
  timestampScaleNs: number;
  durationSec: number;
  tracks: MkvTrackInfo[];
  audioTracks: MkvTrackInfo[];
  subtitleTracks: MkvTrackInfo[];
  cues: MkvCuePoint[];
}

export interface MkvPacket {
  trackNumber: number;
  timeSec: number;
  durationSec?: number;
  data: Uint8Array;
  clusterOffset: number;
}

const EBML_MAGIC_0 = 0x1a;
const EBML_MAGIC_1 = 0x45;
const EBML_MAGIC_2 = 0xdf;
const EBML_MAGIC_3 = 0xa3;

// Top-level & metadata Matroska EBML Element IDs
const ID_EBML = 0x1a45dfa3;
const ID_SEGMENT = 0x18538067;
const ID_SEEK_HEAD = 0x114d9b74;
const ID_SEEK = 0x4dbb;
const ID_SEEK_ID = 0x53ab;
const ID_SEEK_POSITION = 0x53ac;
const ID_INFO = 0x1549a966;
const ID_TIMESTAMP_SCALE = 0x2ad7b1;
const ID_DURATION = 0x4489;
const ID_TRACKS = 0x1654ae6b;
const ID_TRACK_ENTRY = 0xae;
const ID_TRACK_NUMBER = 0xd7;
const ID_TRACK_TYPE = 0x83;
const ID_FLAG_DEFAULT = 0x88;
const ID_FLAG_FORCED = 0x55aa;
const ID_CODEC_ID = 0x86;
const ID_CODEC_PRIVATE = 0x63a2;
const ID_NAME = 0x536e;
const ID_LANGUAGE = 0x22b59c;
const ID_LANGUAGE_BCP47 = 0x22b59d;
const ID_AUDIO = 0xe1;
const ID_SAMPLING_FREQ = 0xb5;
const ID_OUTPUT_SAMPLING_FREQ = 0x78b5;
const ID_CHANNELS = 0x9f;
const ID_BIT_DEPTH = 0x6264;
const ID_CUES = 0x1c53bb6b;
const ID_CUE_POINT = 0xbb;
const ID_CUE_TIME = 0xb3;
const ID_CUE_TRACK_POSITIONS = 0xb7;
const ID_CUE_CLUSTER_POSITION = 0xf1;
const ID_CLUSTER = 0x1f43b675;
const ID_CLUSTER_TIMESTAMP = 0xe7;
const ID_SIMPLE_BLOCK = 0xa3;
const ID_BLOCK_GROUP = 0xa0;
const ID_BLOCK = 0xa1;
const ID_BLOCK_DURATION = 0x9b;

const ISO_LANG_NAMES: Record<string, string> = {
  eng: 'English',
  en: 'English',
  hin: 'Hindi',
  hi: 'Hindi',
  jpn: 'Japanese',
  ja: 'Japanese',
  tam: 'Tamil',
  ta: 'Tamil',
  tel: 'Telugu',
  te: 'Telugu',
  mal: 'Malayalam',
  ml: 'Malayalam',
  kan: 'Kannada',
  kn: 'Kannada',
  mar: 'Marathi',
  mr: 'Marathi',
  ben: 'Bengali',
  bn: 'Bengali',
  pan: 'Punjabi',
  pa: 'Punjabi',
  guj: 'Gujarati',
  gu: 'Gujarati',
  urd: 'Urdu',
  ur: 'Urdu',
  kor: 'Korean',
  ko: 'Korean',
  zho: 'Chinese',
  chi: 'Chinese',
  zh: 'Chinese',
  spa: 'Spanish',
  es: 'Spanish',
  fra: 'French',
  fre: 'French',
  fr: 'French',
  deu: 'German',
  ger: 'German',
  de: 'German',
  ita: 'Italian',
  it: 'Italian',
  por: 'Portuguese',
  pt: 'Portuguese',
  rus: 'Russian',
  ru: 'Russian',
  ara: 'Arabic',
  ar: 'Arabic',
  tur: 'Turkish',
  tr: 'Turkish',
  vie: 'Vietnamese',
  vi: 'Vietnamese',
  tha: 'Thai',
  th: 'Thai',
  ind: 'Indonesian',
  id: 'Indonesian',
  pol: 'Polish',
  pl: 'Polish',
  nld: 'Dutch',
  dut: 'Dutch',
  nl: 'Dutch',
  swe: 'Swedish',
  sv: 'Swedish',
  ukr: 'Ukrainian',
  uk: 'Ukrainian',
  und: 'Unknown',
};

const utf8Decoder = new TextDecoder('utf-8');

export function resolveLanguageName(code: string): string {
  const clean = code.trim().toLowerCase();
  if (!clean) return 'Unknown';
  const base = clean.split('-')[0] ?? clean;
  const direct = ISO_LANG_NAMES[clean] ?? ISO_LANG_NAMES[base];
  if (direct) return direct;
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      const dn = new Intl.DisplayNames(['en'], { type: 'language' });
      const resolved = dn.of(clean) ?? dn.of(base);
      if (resolved && resolved.toLowerCase() !== clean) return resolved;
    }
  } catch {
    // Ignore unsupported locale tags
  }
  return code.toUpperCase();
}

export function formatCodecLabel(codecId: string): string {
  const c = codecId.toUpperCase();
  if (c === 'A_EAC3') return 'E-AC-3';
  if (c === 'A_AC3') return 'AC-3';
  if (c.startsWith('A_AAC')) return 'AAC';
  if (c === 'A_OPUS') return 'Opus';
  if (c === 'A_VORBIS') return 'Vorbis';
  if (c === 'A_MPEG/L3') return 'MP3';
  if (c === 'A_MPEG/L2') return 'MP2';
  if (c === 'A_FLAC') return 'FLAC';
  if (c.startsWith('A_PCM')) return 'PCM';
  if (c.startsWith('A_DTS')) return 'DTS';
  if (c === 'A_TRUEHD') return 'TrueHD';
  if (c === 'S_TEXT/UTF8') return 'SRT';
  if (c === 'S_TEXT/ASS' || c === 'S_TEXT/SSA') return 'ASS';
  if (c === 'S_TEXT/WEBVTT') return 'VTT';
  return codecId.replace(/^[AVS]_/, '');
}

export function formatChannelLayout(channels: number): string {
  if (channels === 1) return '1.0';
  if (channels === 2) return '2.0';
  if (channels === 6) return '5.1';
  if (channels === 8) return '7.1';
  return `${channels}ch`;
}

function readElementId(buf: Uint8Array, offset: number): { id: number; length: number } | null {
  if (offset >= buf.length) return null;
  const first = buf[offset]!;
  if (first === 0) return null;
  let mask = 0x80;
  let length = 1;
  while (length <= 4 && (first & mask) === 0) {
    mask >>= 1;
    length += 1;
  }
  if (length > 4 || offset + length > buf.length) return null;
  let id = 0;
  for (let i = 0; i < length; i += 1) {
    id = id * 256 + buf[offset + i]!;
  }
  return { id, length };
}

function readVint(
  buf: Uint8Array,
  offset: number,
): { value: number; length: number; unknown: boolean } | null {
  if (offset >= buf.length) return null;
  const first = buf[offset]!;
  if (first === 0) return null;
  let mask = 0x80;
  let length = 1;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length += 1;
  }
  if (length > 8 || offset + length > buf.length) return null;

  const firstVal = first & (mask - 1);
  let value = firstVal;
  let allOnes = firstVal === mask - 1;
  for (let i = 1; i < length; i += 1) {
    const b = buf[offset + i]!;
    value = value * 256 + b;
    if (b !== 0xff) allOnes = false;
  }
  return { value, length, unknown: allOnes };
}

function readUint(buf: Uint8Array, offset: number, size: number): number {
  let v = 0;
  const end = Math.min(buf.length, offset + size);
  for (let i = offset; i < end; i += 1) {
    v = v * 256 + buf[i]!;
  }
  return v;
}

function readFloat(buf: Uint8Array, offset: number, size: number): number {
  if (offset + size > buf.length) return 0;
  const view = new DataView(buf.buffer, buf.byteOffset + offset, size);
  if (size === 4) return view.getFloat32(0, false);
  if (size === 8) return view.getFloat64(0, false);
  return 0;
}

function readAscii(buf: Uint8Array, offset: number, size: number): string {
  const slice = buf.subarray(offset, Math.min(buf.length, offset + size));
  let end = slice.length;
  while (end > 0 && slice[end - 1] === 0) end -= 1;
  return utf8Decoder.decode(slice.subarray(0, end));
}

async function readSlice(blob: Blob, start: number, length: number): Promise<Uint8Array> {
  const clampedStart = Math.max(0, Math.min(blob.size, start));
  const clampedEnd = Math.max(clampedStart, Math.min(blob.size, clampedStart + length));
  if (clampedEnd <= clampedStart) return new Uint8Array(0);
  const sliced = blob.slice(clampedStart, clampedEnd);
  if (typeof sliced.arrayBuffer === 'function') {
    return new Uint8Array(await sliced.arrayBuffer());
  }
  const ab = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Blob read failed'));
    reader.readAsArrayBuffer(sliced);
  });
  return new Uint8Array(ab);
}

export async function isMatroskaBlob(blob: Blob): Promise<boolean> {
  if (blob.size < 16) return false;
  const head = await readSlice(blob, 0, 4);
  return (
    head.length === 4 &&
    head[0] === EBML_MAGIC_0 &&
    head[1] === EBML_MAGIC_1 &&
    head[2] === EBML_MAGIC_2 &&
    head[3] === EBML_MAGIC_3
  );
}

function parseSeekHead(buf: Uint8Array, start: number, end: number): Map<number, number> {
  const map = new Map<number, number>();
  let pos = start;
  while (pos < end) {
    const idInfo = readElementId(buf, pos);
    if (!idInfo) break;
    const sizeInfo = readVint(buf, pos + idInfo.length);
    if (!sizeInfo) break;
    const dataStart = pos + idInfo.length + sizeInfo.length;
    const dataEnd = Math.min(end, dataStart + sizeInfo.value);

    if (idInfo.id === ID_SEEK) {
      let sp = dataStart;
      let seekId = 0;
      let seekPos = -1;
      while (sp < dataEnd) {
        const cid = readElementId(buf, sp);
        if (!cid) break;
        const csz = readVint(buf, sp + cid.length);
        if (!csz) break;
        const ds = sp + cid.length + csz.length;
        const de = Math.min(dataEnd, ds + csz.value);
        if (cid.id === ID_SEEK_ID) {
          seekId = readUint(buf, ds, de - ds);
        } else if (cid.id === ID_SEEK_POSITION) {
          seekPos = readUint(buf, ds, de - ds);
        }
        sp = de;
      }
      if (seekId && seekPos >= 0 && !map.has(seekId)) {
        map.set(seekId, seekPos);
      }
    }
    pos = dataEnd;
  }
  return map;
}

function parseInfo(
  buf: Uint8Array,
  start: number,
  end: number,
): { timestampScaleNs: number; durationRaw: number } {
  let timestampScaleNs = 1_000_000;
  let durationRaw = 0;
  let pos = start;
  while (pos < end) {
    const idInfo = readElementId(buf, pos);
    if (!idInfo) break;
    const sizeInfo = readVint(buf, pos + idInfo.length);
    if (!sizeInfo) break;
    const ds = pos + idInfo.length + sizeInfo.length;
    const de = Math.min(end, ds + sizeInfo.value);
    if (idInfo.id === ID_TIMESTAMP_SCALE) {
      timestampScaleNs = readUint(buf, ds, de - ds) || 1_000_000;
    } else if (idInfo.id === ID_DURATION) {
      durationRaw = readFloat(buf, ds, de - ds);
    }
    pos = de;
  }
  return { timestampScaleNs, durationRaw };
}

function parseTracks(buf: Uint8Array, start: number, end: number): MkvTrackInfo[] {
  const tracks: MkvTrackInfo[] = [];
  let pos = start;
  while (pos < end) {
    const idInfo = readElementId(buf, pos);
    if (!idInfo) break;
    const sizeInfo = readVint(buf, pos + idInfo.length);
    if (!sizeInfo) break;
    const ds = pos + idInfo.length + sizeInfo.length;
    const de = Math.min(end, ds + sizeInfo.value);

    if (idInfo.id === ID_TRACK_ENTRY) {
      let trackNumber = 0;
      let rawType = 0;
      let isDefault = true;
      let isForced = false;
      let codecId = '';
      let codecPrivate: Uint8Array | undefined;
      let name = '';
      let language = 'eng';
      let languageBcp47 = '';
      let channels = 2;
      let sampleRate = 48000;
      let outputSampleRate = 0;
      let bitDepth: number | undefined;

      let tp = ds;
      while (tp < de) {
        const cid = readElementId(buf, tp);
        if (!cid) break;
        const csz = readVint(buf, tp + cid.length);
        if (!csz) break;
        const tds = tp + cid.length + csz.length;
        const tde = Math.min(de, tds + csz.value);

        if (cid.id === ID_TRACK_NUMBER) {
          trackNumber = readUint(buf, tds, tde - tds);
        } else if (cid.id === ID_TRACK_TYPE) {
          rawType = readUint(buf, tds, tde - tds);
        } else if (cid.id === ID_FLAG_DEFAULT) {
          isDefault = readUint(buf, tds, tde - tds) !== 0;
        } else if (cid.id === ID_FLAG_FORCED) {
          isForced = readUint(buf, tds, tde - tds) !== 0;
        } else if (cid.id === ID_CODEC_ID) {
          codecId = readAscii(buf, tds, tde - tds);
        } else if (cid.id === ID_CODEC_PRIVATE) {
          codecPrivate = buf.slice(tds, tde);
        } else if (cid.id === ID_NAME) {
          name = readAscii(buf, tds, tde - tds).trim();
        } else if (cid.id === ID_LANGUAGE) {
          language = readAscii(buf, tds, tde - tds).trim() || 'eng';
        } else if (cid.id === ID_LANGUAGE_BCP47) {
          languageBcp47 = readAscii(buf, tds, tde - tds).trim();
        } else if (cid.id === ID_AUDIO) {
          let ap = tds;
          while (ap < tde) {
            const aid = readElementId(buf, ap);
            if (!aid) break;
            const asz = readVint(buf, ap + aid.length);
            if (!asz) break;
            const ads = ap + aid.length + asz.length;
            const ade = Math.min(tde, ads + asz.value);
            if (aid.id === ID_SAMPLING_FREQ) {
              sampleRate = Math.round(readFloat(buf, ads, ade - ads)) || 48000;
            } else if (aid.id === ID_OUTPUT_SAMPLING_FREQ) {
              outputSampleRate = Math.round(readFloat(buf, ads, ade - ads));
            } else if (aid.id === ID_CHANNELS) {
              channels = readUint(buf, ads, ade - ads) || 2;
            } else if (aid.id === ID_BIT_DEPTH) {
              bitDepth = readUint(buf, ads, ade - ads) || undefined;
            }
            ap = ade;
          }
        }
        tp = tde;
      }

      if (trackNumber > 0) {
        const type: MkvTrackInfo['type'] =
          rawType === 1 ? 'video' : rawType === 2 ? 'audio' : rawType === 17 ? 'subtitle' : 'other';
        const effectiveLang = languageBcp47 || language;
        const languageName = resolveLanguageName(effectiveLang);
        const codecLabel = formatCodecLabel(codecId);
        const badge =
          type === 'audio' ? `${codecLabel} ${formatChannelLayout(channels)}` : codecLabel;

        tracks.push({
          trackNumber,
          type,
          codecId,
          codecLabel,
          language: effectiveLang,
          languageName,
          name,
          displayLabel: languageName,
          badge,
          isDefault,
          isForced,
          channels,
          sampleRate: outputSampleRate || sampleRate,
          bitDepth,
          codecPrivate,
        });
      }
    }
    pos = de;
  }

  // Build clean, de-spammed human display labels per track type
  for (const kind of ['audio', 'subtitle'] as const) {
    const subset = tracks.filter((t) => t.type === kind);
    const nameCounts = new Map<string, number>();
    for (const t of subset) {
      if (t.name) {
        const key = t.name.toLowerCase();
        nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
      }
    }

    const langCounts = new Map<string, number>();
    for (const t of subset) {
      langCounts.set(t.languageName, (langCounts.get(t.languageName) ?? 0) + 1);
    }
    const langSeen = new Map<string, number>();

    for (const t of subset) {
      const idx = (langSeen.get(t.languageName) ?? 0) + 1;
      langSeen.set(t.languageName, idx);
      const isDuplicatedTitle = t.name ? (nameCounts.get(t.name.toLowerCase()) ?? 0) > 1 : false;
      const cleanName = t.name && !isDuplicatedTitle ? t.name : '';

      if (cleanName && cleanName.toLowerCase() !== t.languageName.toLowerCase()) {
        t.displayLabel =
          t.languageName !== 'Unknown' ? `${t.languageName} · ${cleanName}` : cleanName;
      } else if ((langCounts.get(t.languageName) ?? 0) > 1) {
        t.displayLabel = `${t.languageName} #${idx}`;
      } else {
        t.displayLabel = t.languageName !== 'Unknown' ? t.languageName : `Track ${t.trackNumber}`;
      }

      if (kind === 'subtitle' && t.isForced) {
        t.displayLabel = `${t.displayLabel} (Forced)`;
      }
    }
  }

  return tracks;
}

function parseCues(
  buf: Uint8Array,
  start: number,
  end: number,
  timestampScaleNs: number,
  segmentDataOffset: number,
): MkvCuePoint[] {
  const cues: MkvCuePoint[] = [];
  const scaleSec = timestampScaleNs / 1e9;
  let pos = start;

  while (pos < end) {
    const idInfo = readElementId(buf, pos);
    if (!idInfo) break;
    const sizeInfo = readVint(buf, pos + idInfo.length);
    if (!sizeInfo) break;
    const ds = pos + idInfo.length + sizeInfo.length;
    const de = Math.min(end, ds + sizeInfo.value);

    if (idInfo.id === ID_CUE_POINT) {
      let cueTime = -1;
      let clusterPos = -1;
      let cp = ds;
      while (cp < de) {
        const cid = readElementId(buf, cp);
        if (!cid) break;
        const csz = readVint(buf, cp + cid.length);
        if (!csz) break;
        const cds = cp + cid.length + csz.length;
        const cde = Math.min(de, cds + csz.value);
        if (cid.id === ID_CUE_TIME) {
          cueTime = readUint(buf, cds, cde - cds);
        } else if (cid.id === ID_CUE_TRACK_POSITIONS && clusterPos < 0) {
          let tp = cds;
          while (tp < cde) {
            const tid = readElementId(buf, tp);
            if (!tid) break;
            const tsz = readVint(buf, tp + tid.length);
            if (!tsz) break;
            const tds = tp + tid.length + tsz.length;
            const tde = Math.min(cde, tds + tsz.value);
            if (tid.id === ID_CUE_CLUSTER_POSITION) {
              clusterPos = readUint(buf, tds, tde - tds);
              break;
            }
            tp = tde;
          }
        }
        cp = cde;
      }
      if (cueTime >= 0 && clusterPos >= 0) {
        cues.push({
          timeSec: cueTime * scaleSec,
          clusterOffset: segmentDataOffset + clusterPos,
        });
      }
    }
    pos = de;
  }

  cues.sort((a, b) => a.timeSec - b.timeSec);
  return cues;
}

async function readElementAt(
  blob: Blob,
  absOffset: number,
  expectedId: number,
  maxBytes = 2 * 1024 * 1024,
): Promise<{ buf: Uint8Array; dataStart: number; dataEnd: number } | null> {
  const hdr = await readSlice(blob, absOffset, 16);
  const idInfo = readElementId(hdr, 0);
  if (!idInfo || idInfo.id !== expectedId) return null;
  const sizeInfo = readVint(hdr, idInfo.length);
  if (!sizeInfo || sizeInfo.unknown) return null;
  const headerLen = idInfo.length + sizeInfo.length;
  const payloadLen = Math.min(sizeInfo.value, maxBytes);
  const buf = await readSlice(blob, absOffset, headerLen + payloadLen);
  return { buf, dataStart: headerLen, dataEnd: Math.min(buf.length, headerLen + payloadLen) };
}

export async function parseMkvMetadata(blob: Blob): Promise<MkvMetadata | null> {
  if (!(await isMatroskaBlob(blob))) return null;

  const head = await readSlice(blob, 0, Math.min(blob.size, 256 * 1024));
  let pos = 0;

  // 1. Skip EBML header
  const ebmlId = readElementId(head, pos);
  if (!ebmlId || ebmlId.id !== ID_EBML) return null;
  const ebmlSize = readVint(head, pos + ebmlId.length);
  if (!ebmlSize) return null;
  pos += ebmlId.length + ebmlSize.length + ebmlSize.value;

  // 2. Locate Segment header
  let segmentDataOffset = -1;
  while (pos < head.length) {
    const idInfo = readElementId(head, pos);
    if (!idInfo) break;
    const sizeInfo = readVint(head, pos + idInfo.length);
    if (!sizeInfo) break;
    if (idInfo.id === ID_SEGMENT) {
      segmentDataOffset = pos + idInfo.length + sizeInfo.length;
      pos = segmentDataOffset;
      break;
    }
    if (sizeInfo.unknown) break;
    pos += idInfo.length + sizeInfo.length + sizeInfo.value;
  }
  if (segmentDataOffset < 0) return null;

  // 3. Scan top-level Segment elements present in initial header slice
  let seekMap = new Map<number, number>();
  let timestampScaleNs = 1_000_000;
  let durationRaw = 0;
  let hasInfo = false;
  let tracks: MkvTrackInfo[] = [];
  let cues: MkvCuePoint[] = [];
  let firstClusterOffset = -1;

  while (pos + 4 < head.length) {
    const idInfo = readElementId(head, pos);
    if (!idInfo) break;
    const sizeInfo = readVint(head, pos + idInfo.length);
    if (!sizeInfo) break;
    const ds = pos + idInfo.length + sizeInfo.length;

    if (idInfo.id === ID_CLUSTER) {
      if (firstClusterOffset < 0) firstClusterOffset = pos;
      break;
    }
    if (sizeInfo.unknown) break;

    const de = ds + sizeInfo.value;
    if (de > head.length) {
      // Element extends past initial slice; fetch it directly if needed
      if (idInfo.id === ID_INFO && !hasInfo) {
        const el = await readElementAt(blob, pos, ID_INFO);
        if (el) {
          const info = parseInfo(el.buf, el.dataStart, el.dataEnd);
          timestampScaleNs = info.timestampScaleNs;
          durationRaw = info.durationRaw;
          hasInfo = true;
        }
      } else if (idInfo.id === ID_TRACKS && tracks.length === 0) {
        const el = await readElementAt(blob, pos, ID_TRACKS);
        if (el) tracks = parseTracks(el.buf, el.dataStart, el.dataEnd);
      } else if (idInfo.id === ID_CUES && cues.length === 0) {
        const el = await readElementAt(blob, pos, ID_CUES, 4 * 1024 * 1024);
        if (el) cues = parseCues(el.buf, el.dataStart, el.dataEnd, timestampScaleNs, segmentDataOffset);
      }
      pos = de;
      continue;
    }

    if (idInfo.id === ID_SEEK_HEAD) {
      const m = parseSeekHead(head, ds, de);
      for (const [k, v] of m) if (!seekMap.has(k)) seekMap.set(k, v);
    } else if (idInfo.id === ID_INFO) {
      const info = parseInfo(head, ds, de);
      timestampScaleNs = info.timestampScaleNs;
      durationRaw = info.durationRaw;
      hasInfo = true;
    } else if (idInfo.id === ID_TRACKS) {
      tracks = parseTracks(head, ds, de);
    } else if (idInfo.id === ID_CUES) {
      cues = parseCues(head, ds, de, timestampScaleNs, segmentDataOffset);
    }
    pos = de;
  }

  // 4. Follow SeekHead pointers for Info, Tracks, or Cues placed later in the file
  if (!hasInfo && seekMap.has(ID_INFO)) {
    const el = await readElementAt(blob, segmentDataOffset + seekMap.get(ID_INFO)!, ID_INFO);
    if (el) {
      const info = parseInfo(el.buf, el.dataStart, el.dataEnd);
      timestampScaleNs = info.timestampScaleNs;
      durationRaw = info.durationRaw;
      hasInfo = true;
    }
  }
  if (tracks.length === 0 && seekMap.has(ID_TRACKS)) {
    const el = await readElementAt(blob, segmentDataOffset + seekMap.get(ID_TRACKS)!, ID_TRACKS);
    if (el) tracks = parseTracks(el.buf, el.dataStart, el.dataEnd);
  }
  if (cues.length === 0 && seekMap.has(ID_CUES)) {
    const el = await readElementAt(
      blob,
      segmentDataOffset + seekMap.get(ID_CUES)!,
      ID_CUES,
      4 * 1024 * 1024,
    );
    if (el) {
      cues = parseCues(el.buf, el.dataStart, el.dataEnd, timestampScaleNs, segmentDataOffset);
    }
  }

  // Fallback: scan last 512 KB for Cues if SeekHead omitted them
  if (cues.length === 0 && blob.size > 512 * 1024) {
    const tailStart = Math.max(segmentDataOffset, blob.size - 512 * 1024);
    const tail = await readSlice(blob, tailStart, blob.size - tailStart);
    for (let i = 0; i + 8 < tail.length; i += 1) {
      if (
        tail[i] === 0x1c &&
        tail[i + 1] === 0x53 &&
        tail[i + 2] === 0xbb &&
        tail[i + 3] === 0x6b
      ) {
        const csz = readVint(tail, i + 4);
        if (csz && !csz.unknown && i + 4 + csz.length + csz.value <= tail.length) {
          cues = parseCues(
            tail,
            i + 4 + csz.length,
            i + 4 + csz.length + csz.value,
            timestampScaleNs,
            segmentDataOffset,
          );
          if (cues.length > 0) break;
        }
      }
    }
  }

  if (firstClusterOffset < 0) {
    firstClusterOffset = cues[0]?.clusterOffset ?? segmentDataOffset;
  }

  const durationSec = durationRaw > 0 ? (durationRaw * timestampScaleNs) / 1e9 : 0;

  return {
    fileSize: blob.size,
    segmentDataOffset,
    firstClusterOffset,
    timestampScaleNs,
    durationSec,
    tracks,
    audioTracks: tracks.filter((t) => t.type === 'audio'),
    subtitleTracks: tracks.filter((t) => t.type === 'subtitle'),
    cues,
  };
}

/** Find the Cluster byte offset at or immediately before `targetSec`. */
export function findClusterOffsetForTime(meta: MkvMetadata, targetSec: number): number {
  if (targetSec <= 0.1 || meta.cues.length === 0) {
    return meta.firstClusterOffset;
  }
  let lo = 0;
  let hi = meta.cues.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = meta.cues[mid]!;
    if (cue.timeSec <= targetSec) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return meta.cues[best]?.clusterOffset ?? meta.firstClusterOffset;
}

function splitLacedFrames(buf: Uint8Array, start: number, end: number, lacingMode: number): Uint8Array[] {
  if (lacingMode === 0) {
    return [buf.slice(start, end)];
  }
  if (start >= end) return [];
  const numFrames = buf[start]! + 1;
  let cursor = start + 1;
  const frames: Uint8Array[] = [];

  if (lacingMode === 2) {
    // Fixed-size lacing
    const total = end - cursor;
    const frameSize = Math.floor(total / numFrames);
    if (frameSize <= 0) return [];
    for (let i = 0; i < numFrames; i += 1) {
      const fStart = cursor + i * frameSize;
      frames.push(buf.slice(fStart, Math.min(end, fStart + frameSize)));
    }
    return frames;
  }

  const sizes: number[] = [];
  if (lacingMode === 1) {
    // Xiph lacing
    for (let i = 0; i < numFrames - 1; i += 1) {
      let sz = 0;
      while (cursor < end) {
        const b = buf[cursor++]!;
        sz += b;
        if (b < 255) break;
      }
      sizes.push(sz);
    }
  } else if (lacingMode === 3) {
    // EBML lacing
    const first = readVint(buf, cursor);
    if (!first) return [];
    cursor += first.length;
    let prev = first.value;
    sizes.push(prev);
    for (let i = 1; i < numFrames - 1; i += 1) {
      const deltaV = readVint(buf, cursor);
      if (!deltaV) break;
      cursor += deltaV.length;
      const bias = Math.pow(2, 7 * deltaV.length - 1) - 1;
      prev += deltaV.value - bias;
      sizes.push(Math.max(0, prev));
    }
  }

  let dataPos = cursor;
  for (const sz of sizes) {
    if (dataPos + sz > end) break;
    frames.push(buf.slice(dataPos, dataPos + sz));
    dataPos += sz;
  }
  if (dataPos < end) {
    frames.push(buf.slice(dataPos, end));
  }
  return frames;
}

function parseBlockPackets(
  buf: Uint8Array,
  start: number,
  end: number,
  clusterTimeSec: number,
  scaleSec: number,
  wantedTracks: Set<number>,
  clusterOffset: number,
  durationSec?: number,
): MkvPacket[] {
  const trackV = readVint(buf, start);
  if (!trackV) return [];
  const trackNumber = trackV.value;
  if (!wantedTracks.has(trackNumber)) return [];

  const headerEnd = start + trackV.length + 3;
  if (headerEnd > end) return [];

  const relRaw = (buf[start + trackV.length]! << 8) | buf[start + trackV.length + 1]!;
  const relSigned = relRaw >= 0x8000 ? relRaw - 0x10000 : relRaw;
  const flags = buf[start + trackV.length + 2]!;
  const lacingMode = (flags >> 1) & 0x03;

  const baseTimeSec = Math.max(0, clusterTimeSec + relSigned * scaleSec);
  const frames = splitLacedFrames(buf, headerEnd, end, lacingMode);
  return frames.map((data) => ({
    trackNumber,
    timeSec: baseTimeSec,
    durationSec,
    data,
    clusterOffset,
  }));
}

/**
 * Streaming Cluster reader backed by random-access `Blob.slice()`.
 * Uses a compact rolling window and skips unwanted track payloads (e.g. 4K video frames)
 * directly by byte offset without reading their bytes into JS memory.
 */
export async function readNextClusterPackets(
  blob: Blob,
  meta: MkvMetadata,
  startOffset: number,
  wantedTracks: Set<number>,
): Promise<{ packets: MkvPacket[]; nextOffset: number; clusterTimeSec: number; eof: boolean }> {
  const packets: MkvPacket[] = [];
  const scaleSec = meta.timestampScaleNs / 1e9;
  let offset = startOffset;

  // Locate next Cluster element header
  while (offset + 8 < blob.size) {
    const hdr = await readSlice(blob, offset, 16);
    const idInfo = readElementId(hdr, 0);
    if (!idInfo) return { packets, nextOffset: blob.size, clusterTimeSec: 0, eof: true };
    const sizeInfo = readVint(hdr, idInfo.length);
    if (!sizeInfo) return { packets, nextOffset: blob.size, clusterTimeSec: 0, eof: true };
    const hdrLen = idInfo.length + sizeInfo.length;

    if (idInfo.id === ID_CLUSTER) {
      const clusterDataStart = offset + hdrLen;
      const clusterSize = sizeInfo.unknown
        ? Math.min(blob.size - clusterDataStart, 12 * 1024 * 1024)
        : Math.min(sizeInfo.value, blob.size - clusterDataStart);
      const clusterEnd = clusterDataStart + clusterSize;

      // Small clusters (<= 64 KB) read in 1 slice; large multi-MB 4K clusters stream in 64 KB windows
      // and jump straight past unwanted video frame payloads without allocating or reading them.
      const WINDOW_BYTES = 64 * 1024;
      let winBuf: Uint8Array = new Uint8Array(0);
      let winStart = -1;

      const ensureRange = async (absStart: number, len: number): Promise<{ buf: Uint8Array; off: number } | null> => {
        const clampedLen = Math.min(len, clusterEnd - absStart);
        if (clampedLen <= 0) return null;
        if (
          winStart >= 0 &&
          absStart >= winStart &&
          absStart + clampedLen <= winStart + winBuf.length
        ) {
          return { buf: winBuf, off: absStart - winStart };
        }
        const readLen = Math.min(clusterEnd - absStart, Math.max(WINDOW_BYTES, clampedLen));
        winBuf = await readSlice(blob, absStart, readLen);
        winStart = absStart;
        if (winBuf.length === 0) return null;
        return { buf: winBuf, off: 0 };
      };

      let filePos = clusterDataStart;
      let clusterTimeSec = 0;

      while (filePos + 2 < clusterEnd) {
        const headWin = await ensureRange(filePos, 32);
        if (!headWin) break;
        const cid = readElementId(headWin.buf, headWin.off);
        if (!cid) break;
        if (sizeInfo.unknown && (cid.id === ID_CLUSTER || cid.id === ID_CUES)) {
          return {
            packets,
            nextOffset: filePos,
            clusterTimeSec,
            eof: false,
          };
        }
        const csz = readVint(headWin.buf, headWin.off + cid.length);
        if (!csz || csz.unknown) break;
        const ds = filePos + cid.length + csz.length;
        const de = Math.min(clusterEnd, ds + csz.value);
        const payloadLen = de - ds;

        if (cid.id === ID_CLUSTER_TIMESTAMP) {
          const tsWin = await ensureRange(ds, payloadLen);
          if (tsWin) {
            clusterTimeSec = readUint(tsWin.buf, tsWin.off, Math.min(payloadLen, tsWin.buf.length - tsWin.off)) * scaleSec;
          }
        } else if (cid.id === ID_SIMPLE_BLOCK) {
          // Peek only the block's track VINT header before deciding whether to read the payload
          const probe = await ensureRange(ds, Math.min(16, payloadLen));
          const trackV = probe ? readVint(probe.buf, probe.off) : null;
          if (trackV && wantedTracks.has(trackV.value)) {
            const blkWin = await ensureRange(ds, payloadLen);
            if (blkWin) {
              const endOff = Math.min(blkWin.buf.length, blkWin.off + payloadLen);
              const parsed = parseBlockPackets(
                blkWin.buf,
                blkWin.off,
                endOff,
                clusterTimeSec,
                scaleSec,
                wantedTracks,
                offset,
              );
              for (const p of parsed) packets.push(p);
            }
          }
        } else if (cid.id === ID_BLOCK_GROUP) {
          let bp = ds;
          let blockDs = -1;
          let blockLen = 0;
          let blockWanted = false;
          let blockDurSec: number | undefined;
          while (bp + 2 < de) {
            const bHead = await ensureRange(bp, 24);
            if (!bHead) break;
            const bid = readElementId(bHead.buf, bHead.off);
            if (!bid) break;
            const bsz = readVint(bHead.buf, bHead.off + bid.length);
            if (!bsz || bsz.unknown) break;
            const bds = bp + bid.length + bsz.length;
            const bde = Math.min(de, bds + bsz.value);
            const bLen = bde - bds;
            if (bid.id === ID_BLOCK) {
              const probe = await ensureRange(bds, Math.min(16, bLen));
              const tv = probe ? readVint(probe.buf, probe.off) : null;
              if (tv && wantedTracks.has(tv.value)) {
                blockDs = bds;
                blockLen = bLen;
                blockWanted = true;
              }
            } else if (bid.id === ID_BLOCK_DURATION) {
              const durWin = await ensureRange(bds, bLen);
              if (durWin) {
                blockDurSec =
                  readUint(durWin.buf, durWin.off, Math.min(bLen, durWin.buf.length - durWin.off)) *
                  scaleSec;
              }
            }
            bp = bde;
          }
          if (blockWanted && blockDs >= 0 && blockLen > 0) {
            const blkWin = await ensureRange(blockDs, blockLen);
            if (blkWin) {
              const endOff = Math.min(blkWin.buf.length, blkWin.off + blockLen);
              const parsed = parseBlockPackets(
                blkWin.buf,
                blkWin.off,
                endOff,
                clusterTimeSec,
                scaleSec,
                wantedTracks,
                offset,
                blockDurSec,
              );
              for (const p of parsed) packets.push(p);
            }
          }
        }
        filePos = de;
      }

      return {
        packets,
        nextOffset: clusterEnd,
        clusterTimeSec,
        eof: clusterEnd >= blob.size,
      };
    }

    if (idInfo.id === ID_CUES) {
      return { packets, nextOffset: blob.size, clusterTimeSec: 0, eof: true };
    }
    if (sizeInfo.unknown) {
      return { packets, nextOffset: blob.size, clusterTimeSec: 0, eof: true };
    }
    offset += hdrLen + sizeInfo.value;
  }

  return { packets, nextOffset: blob.size, clusterTimeSec: 0, eof: true };
}

/** Decode an embedded MKV text subtitle packet (`S_TEXT/UTF8` or `S_TEXT/ASS`) into plain cue text. */
export function decodeMkvSubtitleText(data: Uint8Array, codecId: string): string {
  const raw = utf8Decoder.decode(data).trim();
  if (!raw) return '';
  const c = codecId.toUpperCase();
  if (c === 'S_TEXT/ASS' || c === 'S_TEXT/SSA') {
    // Matroska ASS Block layout: ReadOrder,Layer,Style,Name,MarginL,MarginR,MarginV,Effect,Text
    let commas = 0;
    let textIdx = 0;
    for (let i = 0; i < raw.length; i += 1) {
      if (raw[i] === ',') {
        commas += 1;
        if (commas === 8) {
          textIdx = i + 1;
          break;
        }
      }
    }
    const text = commas === 8 ? raw.slice(textIdx) : raw;
    return text
      .replace(/\{[^}]*\}/g, '')
      .replace(/\\N/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\h/g, ' ')
      .trim();
  }
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/<[^>]+>/g, '')
    .trim();
}
