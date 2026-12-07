export function formatTime(seconds: number | undefined | null): string {
  if (seconds === undefined || seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${mins}:${pad(secs)}`;
}

export function parseTimecode(raw: string): number | null {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hrs = match[1] ? Number(match[1]) : 0;
  const mins = Number(match[2]);
  const secs = Number(match[3]);
  if (Number.isNaN(hrs) || Number.isNaN(mins) || Number.isNaN(secs)) return null;
  return hrs * 3600 + mins * 60 + secs;
}

export function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(0.25, Math.min(4, Math.round(rate * 100) / 100));
}

export function nextSpeedPreset(current: number, presets: number[]): number {
  if (presets.length === 0) return 1;
  const sorted = [...presets].sort((a, b) => a - b);
  const next = sorted.find((value) => value > current + 0.01);
  return next ?? sorted[0] ?? 1;
}
