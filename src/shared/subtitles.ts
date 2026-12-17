export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface ParsedSubtitleTrack {
  id: string;
  label: string;
  format: 'srt' | 'vtt' | 'ass';
  cues: SubtitleCue[];
}

function parseTimestamp(raw: string): number | null {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length < 2 || parts.length > 3) return null;

  let hours = 0;
  let minutes = 0;
  let seconds = 0;

  if (parts.length === 3) {
    hours = Number(parts[0]);
    minutes = Number(parts[1]);
    seconds = Number(parts[2]);
  } else {
    minutes = Number(parts[0]);
    seconds = Number(parts[1]);
  }

  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds;
}

function cleanCueText(raw: string): string {
  return raw
    .replace(/\{\\[^}]*\}/g, '') // Strip ASS/SSA override tags like {\an8}, {\i1}
    .replace(/<[^>]+>/g, '') // Strip inline HTML tags like <i>, <b>, <font>
    .replace(/\\N|\\n/g, '\n')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

export function parseSrtOrVtt(input: string): SubtitleCue[] {
  const normalized = input.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (lines.length === 0) continue;

    // Skip WEBVTT header, NOTE blocks, STYLE blocks
    const first = (lines[0] ?? '').toUpperCase();
    if (first.startsWith('WEBVTT') || first.startsWith('NOTE') || first.startsWith('STYLE')) {
      continue;
    }

    const timingIndex = lines.findIndex((line) => line.includes('-->'));
    if (timingIndex === -1) continue;

    const timingLine = lines[timingIndex];
    if (!timingLine) continue;
    const [rawStart, rawEndRest] = timingLine.split('-->');
    if (!rawStart || !rawEndRest) continue;

    // VTT may have cue settings after the end timestamp (e.g. "00:01:02.000 align:start")
    const rawEnd = rawEndRest.trim().split(/\s+/)[0] ?? '';
    const start = parseTimestamp(rawStart);
    const end = parseTimestamp(rawEnd);
    if (start === null || end === null || end <= start) continue;

    const text = cleanCueText(lines.slice(timingIndex + 1).join('\n'));
    if (!text) continue;

    cues.push({ start, end, text });
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function parseAss(input: string): SubtitleCue[] {
  const normalized = input.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const cues: SubtitleCue[] = [];

  for (const line of lines) {
    if (!line.startsWith('Dialogue:')) continue;
    const payload = line.slice('Dialogue:'.length).trim();
    // Standard ASS Dialogue format has 9 comma-separated header fields before Text
    const fields = payload.split(',');
    if (fields.length < 10) continue;

    const start = parseTimestamp(fields[1] ?? '');
    const end = parseTimestamp(fields[2] ?? '');
    if (start === null || end === null || end <= start) continue;

    const rawText = fields.slice(9).join(',');
    const text = cleanCueText(rawText);
    if (!text) continue;

    cues.push({ start, end, text });
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function parseSubtitleFile(filename: string, content: string): ParsedSubtitleTrack {
  const lower = filename.toLowerCase();
  const format: 'srt' | 'vtt' | 'ass' =
    lower.endsWith('.ass') || lower.endsWith('.ssa')
      ? 'ass'
      : lower.endsWith('.vtt')
        ? 'vtt'
        : 'srt';

  const cues = format === 'ass' ? parseAss(content) : parseSrtOrVtt(content);
  const label = filename.replace(/\.(srt|vtt|ass|ssa)$/i, '').trim() || 'Subtitle Track';

  return {
    id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label,
    format,
    cues,
  };
}

const cueMaxDurationCache = new WeakMap<readonly SubtitleCue[], { len: number; maxDur: number }>();

function getMaxCueDuration(cues: readonly SubtitleCue[]): number {
  const cached = cueMaxDurationCache.get(cues);
  if (cached && cached.len === cues.length) {
    return cached.maxDur;
  }
  let maxDur = 0;
  for (let i = 0; i < cues.length; i += 1) {
    const c = cues[i]!;
    const d = c.end - c.start;
    if (d > maxDur) maxDur = d;
  }
  cueMaxDurationCache.set(cues, { len: cues.length, maxDur });
  return maxDur;
}

export function findActiveCueText(
  cues: readonly SubtitleCue[],
  currentTimeSeconds: number,
  delaySeconds = 0,
): string {
  const len = cues.length;
  if (len === 0 || !Number.isFinite(currentTimeSeconds)) return '';
  const target = currentTimeSeconds - delaySeconds;

  // Binary search for the last cue whose start <= target (cues are sorted ascending by start)
  let lo = 0;
  let hi = len - 1;
  let right = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid]!.start <= target) {
      right = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (right < 0) return '';

  const maxDur = getMaxCueDuration(cues);
  const minStart = target - maxDur;
  const active: string[] = [];

  for (let i = right; i >= 0; i -= 1) {
    const cue = cues[i]!;
    if (cue.start < minStart) break;
    if (target <= cue.end) {
      active.push(cue.text);
    }
  }

  if (active.length <= 1) return active[0] ?? '';
  active.reverse();
  return active.join('\n');
}

export function isSubtitleFilename(name: string): boolean {
  return /\.(srt|vtt|ass|ssa)$/i.test(name);
}

export function isMediaFilename(name: string, mimeType = ''): boolean {
  if (mimeType.startsWith('video/') || mimeType.startsWith('audio/')) return true;
  return /\.(mp4|m4v|webm|mkv|mov|ogv|avi|mp3|wav|flac|m4a|aac|ogg|opus)$/i.test(name);
}
