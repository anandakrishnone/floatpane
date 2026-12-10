export const TRACK_PREFS_STORAGE_KEY = 'floatpane:track-prefs:v1';
export const MAX_TRACK_PREF_FILES = 10;

export interface MediaFileFingerprint {
  name: string;
  size: number;
}

export interface SavedTrackChoice {
  id: string;
  lang?: string;
  label?: string;
}

export interface FileTrackPreference {
  audio?: SavedTrackChoice;
  /**
   * undefined: user has not made a subtitle decision yet for this file
   * null: user explicitly turned subtitles Off
   * SavedTrackChoice: user explicitly chose a subtitle track
   */
  subtitle?: SavedTrackChoice | null;
  updatedAt: number;
}

export function mediaFileKey(item: MediaFileFingerprint): string {
  return `${item.name}:${item.size}`;
}

function normalizeToken(value?: string): string {
  return (value ?? '').trim().toLowerCase();
}

export function loadTrackPrefsMap(): Record<string, FileTrackPreference> {
  try {
    const raw = window.localStorage?.getItem(TRACK_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, FileTrackPreference>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function persistTrackPrefsMap(map: Record<string, FileTrackPreference>): void {
  try {
    const keys = Object.keys(map);
    if (keys.length > MAX_TRACK_PREF_FILES) {
      keys
        .sort((a, b) => (map[a]?.updatedAt ?? 0) - (map[b]?.updatedAt ?? 0))
        .slice(0, keys.length - MAX_TRACK_PREF_FILES)
        .forEach((k) => delete map[k]);
    }
    window.localStorage?.setItem(TRACK_PREFS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore restricted storage environments
  }
}

export function readFileTrackPreference(
  item: MediaFileFingerprint,
  touch = false,
): FileTrackPreference | null {
  const map = loadTrackPrefsMap();
  const key = mediaFileKey(item);
  const entry = map[key];
  if (!entry || typeof entry !== 'object') return null;

  if (touch) {
    entry.updatedAt = Date.now();
    map[key] = entry;
    persistTrackPrefsMap(map);
  }
  return entry;
}

export function saveFileTrackPreference(
  item: MediaFileFingerprint,
  patch: { audio?: SavedTrackChoice; subtitle?: SavedTrackChoice | null },
): void {
  const map = loadTrackPrefsMap();
  const key = mediaFileKey(item);
  const existing = map[key];
  const next: FileTrackPreference = {
    ...(existing && typeof existing === 'object' ? existing : {}),
    updatedAt: Date.now(),
  };

  if ('audio' in patch && patch.audio !== undefined) {
    next.audio = {
      id: patch.audio.id,
      ...(patch.audio.lang ? { lang: patch.audio.lang } : {}),
      ...(patch.audio.label ? { label: patch.audio.label } : {}),
    };
  }
  if ('subtitle' in patch && patch.subtitle !== undefined) {
    next.subtitle =
      patch.subtitle === null
        ? null
        : {
            id: patch.subtitle.id,
            ...(patch.subtitle.lang ? { lang: patch.subtitle.lang } : {}),
            ...(patch.subtitle.label ? { label: patch.subtitle.label } : {}),
          };
  }

  map[key] = next;
  persistTrackPrefsMap(map);
}

export function matchSavedTrack<T>(
  tracks: readonly T[],
  saved: SavedTrackChoice | null | undefined,
  describe: (track: T) => { id: string; lang?: string; label?: string },
): T | null {
  if (!saved || tracks.length === 0) return null;

  const byId = tracks.find((t) => describe(t).id === saved.id);
  if (byId) return byId;

  const wantedLabel = normalizeToken(saved.label);
  if (wantedLabel) {
    const byLabel = tracks.find((t) => normalizeToken(describe(t).label) === wantedLabel);
    if (byLabel) return byLabel;
  }

  const wantedLang = normalizeToken(saved.lang);
  if (wantedLang && wantedLang !== 'und') {
    const byLang = tracks.find((t) => normalizeToken(describe(t).lang) === wantedLang);
    if (byLang) return byLang;
  }

  return null;
}
