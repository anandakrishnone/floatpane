import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { AutoPiPManager } from '../../core/auto-pip';
import { VideoPiPEngine } from '../../core/video-pip';
import { AudioBoostController } from '../../shared/audio-boost';
import {
  classifyMkvAudioBackend,
  isTextSubtitleCodec,
  MkvStreamEngine,
} from '../../shared/mkv-audio-engine';
import { parseMkvMetadata, type MkvMetadata } from '../../shared/mkv-demuxer';
import {
  matchSavedTrack,
  mediaFileKey,
  readFileTrackPreference,
  saveFileTrackPreference,
} from '../../shared/player-prefs';
import {
  clearRecentFiles,
  loadRecentFiles,
  loadRecentFilesSync,
  removeRecentFile,
  reopenRecentFileHandle,
  upsertRecentFile,
  type RecentFileRecord,
  type StoredFileHandle,
} from '../../shared/recent-files';
import { getSettings, watchSettings } from '../../shared/storage';
import {
  findActiveCueText,
  isMediaFilename,
  isSubtitleFilename,
  parseSubtitleFile,
  type ParsedSubtitleTrack,
} from '../../shared/subtitles';
import { clampRate, formatTime } from '../../shared/time';
import type { AudioTrackOption, SubtitleTrackOption } from '../../types/adapter';
import { DEFAULT_SETTINGS, type FloatPaneSettings } from '../../types/settings';

interface LocalMediaItem {
  id: string;
  name: string;
  url: string;
  file: File;
  size: number;
  isAudioOnly: boolean;
}

interface AudioTrackItem {
  index: number;
  label: string;
  enabled: boolean;
}

interface ExternalAudioTrack {
  id: string;
  label: string;
  url: string;
}

type FitMode = 'contain' | 'fill' | '16-9' | '21-9';

const FIT_MODES: readonly FitMode[] = ['contain', 'fill', '16-9', '21-9'];
const FIT_LABELS: Record<FitMode, string> = {
  contain: 'Fit',
  fill: 'Fill',
  '16-9': '16:9',
  '21-9': '21:9',
};

interface ExtendedMediaElement extends HTMLVideoElement {
  audioTracks?: ArrayLike<{
    id?: string;
    label?: string;
    language?: string;
    enabled: boolean;
  }>;
}

interface PickerWindow extends Window {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    excludeAcceptAllOption?: boolean;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<StoredFileHandle[]>;
}

interface DataTransferItemWithHandle extends DataTransferItem {
  getAsFileSystemHandle?: () => Promise<StoredFileHandle | null>;
}

interface IngestEntry {
  file: File;
  handle?: StoredFileHandle;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function isAudioFile(file: File): boolean {
  if (file.type.startsWith('audio/')) return true;
  return /\.(mp3|wav|flac|m4a|aac|ogg|opus)$/i.test(file.name);
}

function isMacOS(): boolean {
  return typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);
}

function renderRevealName(name: string) {
  const parts = name.split(/([_.-])/);
  return (
    <div class="fp-name-reveal" title={name}>
      <span class="fp-name-short" data-label={name} aria-hidden="true" />
      <span class="fp-name-full">
        {parts.map((part, idx) =>
          part === '_' || part === '.' || part === '-' ? (
            <>
              {part}
              <wbr key={idx} />
            </>
          ) : (
            part
          ),
        )}
      </span>
    </div>
  );
}

const RESUME_STORAGE_KEY = 'floatpane:resume:v1';
const MAX_RESUME_ENTRIES = 40;

interface ResumeEntry {
  time: number;
  updatedAt: number;
}

function resumeKey(item: Pick<LocalMediaItem, 'name' | 'size'>): string {
  return `${item.name}:${item.size}`;
}

let cachedResumeRaw: string | null | undefined;
let cachedResumeMap: Record<string, ResumeEntry> | null = null;

function loadResumeMap(): Record<string, ResumeEntry> {
  try {
    const raw = window.localStorage?.getItem(RESUME_STORAGE_KEY) ?? null;
    if (raw === cachedResumeRaw && cachedResumeMap) return cachedResumeMap;
    if (!raw) {
      cachedResumeRaw = null;
      cachedResumeMap = {};
      return cachedResumeMap;
    }
    const parsed = JSON.parse(raw) as Record<string, ResumeEntry>;
    cachedResumeRaw = raw;
    cachedResumeMap = parsed && typeof parsed === 'object' ? parsed : {};
    return cachedResumeMap;
  } catch {
    return {};
  }
}

function readResumeTime(item: Pick<LocalMediaItem, 'name' | 'size'>): number {
  const entry = loadResumeMap()[resumeKey(item)];
  return entry && Number.isFinite(entry.time) && entry.time > 12 ? entry.time : 0;
}

function saveResumeTime(
  item: Pick<LocalMediaItem, 'name' | 'size'>,
  time: number,
  dur: number,
): void {
  if (!Number.isFinite(dur) || dur < 30) return;
  try {
    const map = { ...loadResumeMap() };
    const key = resumeKey(item);
    if (time < 12 || dur - time < 15) {
      delete map[key];
    } else {
      map[key] = { time: Math.floor(time), updatedAt: Date.now() };
      const keys = Object.keys(map);
      if (keys.length > MAX_RESUME_ENTRIES) {
        keys
          .sort((a, b) => (map[a]?.updatedAt ?? 0) - (map[b]?.updatedAt ?? 0))
          .slice(0, keys.length - MAX_RESUME_ENTRIES)
          .forEach((k) => delete map[k]);
      }
    }
    const serialized = JSON.stringify(map);
    window.localStorage?.setItem(RESUME_STORAGE_KEY, serialized);
    cachedResumeRaw = serialized;
    cachedResumeMap = map;
  } catch {
    // Ignore restricted storage environments
  }
}

export default function App() {
  const [settings, setSettings] = useState<FloatPaneSettings>(DEFAULT_SETTINGS);
  const [playlist, setPlaylist] = useState<LocalMediaItem[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [subTracks, setSubTracks] = useState<ParsedSubtitleTrack[]>([]);
  const [activeSubId, setActiveSubId] = useState<string | null>(null);
  const [subDelay, setSubDelay] = useState<number>(0);
  const [nativeSubCount, setNativeSubCount] = useState<number>(0);
  const [audioTracks, setAudioTracks] = useState<AudioTrackItem[]>([]);
  const [extAudioTracks, setExtAudioTracks] = useState<ExternalAudioTrack[]>([]);
  const [activeAudioId, setActiveAudioId] = useState<string>('native-0');
  const [audioDelay, setAudioDelay] = useState<number>(0);
  const [mkvMeta, setMkvMeta] = useState<MkvMetadata | null>(null);
  const [activeCueText, setActiveCueText] = useState<string>('');

  const [paused, setPaused] = useState<boolean>(true);
  const [duration, setDuration] = useState<number>(0);
  const [volume, setVolume] = useState<number>(1);
  const [muted, setMuted] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1);
  const [loop, setLoop] = useState<boolean>(false);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [fitMode, setFitMode] = useState<FitMode>('contain');
  const [floating, setFloating] = useState<boolean>(false);

  const [hudVisible, setHudVisible] = useState<boolean>(true);
  const [playlistOpen, setPlaylistOpen] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<'queue' | 'recent'>('queue');
  const [drawerExpanded, setDrawerExpanded] = useState<boolean>(false);
  const [drawerResizing, setDrawerResizing] = useState<boolean>(false);
  const [drawerWidth, setDrawerWidth] = useState<number | null>(null);
  const [recentFiles, setRecentFiles] = useState<RecentFileRecord[]>(() => loadRecentFilesSync());
  const [selectedRecentKeys, setSelectedRecentKeys] = useState<string[]>([]);
  const [dragQueueIdx, setDragQueueIdx] = useState<number | null>(null);
  const [dragOverQueueIdx, setDragOverQueueIdx] = useState<number | null>(null);
  const [openMenu, setOpenMenu] = useState<'none' | 'subs' | 'audio' | 'more'>('none');
  const [draggingFiles, setDraggingFiles] = useState<boolean>(false);
  const [scrubbing, setScrubbing] = useState<boolean>(false);
  const [burstIcon, setBurstIcon] = useState<{ id: number; kind: 'play' | 'pause' } | null>(null);
  const [osdText, setOsdText] = useState<string>('');
  const [osdVisible, setOsdVisible] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const extAudioRef = useRef<HTMLAudioElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const subInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const seekWrapRef = useRef<HTMLDivElement>(null);
  const seekFillRef = useRef<HTMLDivElement>(null);
  const seekThumbPosRef = useRef<HTMLSpanElement>(null);
  const seekTipRef = useRef<HTMLSpanElement>(null);
  const timeCurRef = useRef<HTMLSpanElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const drawerDragRef = useRef<{ startX: number; startW: number } | null>(null);
  const boostRef = useRef<AudioBoostController | null>(null);
  const extBoostRef = useRef<AudioBoostController | null>(null);
  const mkvEngineRef = useRef<MkvStreamEngine | null>(null);
  const videoPiPRef = useRef<VideoPiPEngine | null>(null);
  const autoPiPRef = useRef<AutoPiPManager | null>(null);
  const openedByAutoPiPRef = useRef<boolean>(false);
  const openingPiPRef = useRef<boolean>(false);
  const passthroughSilencedRef = useRef<boolean>(false);
  const mkvEngineWantedRef = useRef<boolean>(false);
  const pipTextTrackRef = useRef<TextTrack | null>(null);
  const hideHudTimer = useRef<number | null>(null);
  const osdTimer = useRef<number | null>(null);
  const burstTimer = useRef<number | null>(null);
  const scrubbingRef = useRef<boolean>(false);
  const lastResumeSaveRef = useRef<number>(0);
  const thumbCapturedForRef = useRef<string | null>(null);
  const currentTimeRef = useRef<number>(0);
  const durationRef = useRef<number>(0);
  const activeCueTextRef = useRef<string>('');
  const lastDisplayedSecRef = useRef<number>(-1);
  const seekRectRef = useRef<DOMRect | null>(null);
  const scrubRafRef = useRef<number | null>(null);
  const pendingHoverXRef = useRef<number | null>(null);
  const lastHudWakeRef = useRef<number>(0);

  // Keep refs synced for live PiP callbacks and ref-driven hot paths
  const subTracksRef = useRef<ParsedSubtitleTrack[]>(subTracks);
  const activeSubIdRef = useRef<string | null>(activeSubId);
  const subDelayRef = useRef<number>(subDelay);
  const playlistRef = useRef<LocalMediaItem[]>(playlist);
  const activeIndexRef = useRef<number>(activeIndex);
  const shuffleRef = useRef<boolean>(shuffle);
  const settingsRef = useRef<FloatPaneSettings>(settings);
  const audioTracksRef = useRef<AudioTrackItem[]>(audioTracks);
  const extAudioTracksRef = useRef<ExternalAudioTrack[]>(extAudioTracks);
  const activeAudioIdRef = useRef<string>(activeAudioId);
  const audioDelayRef = useRef<number>(audioDelay);
  const mkvMetaRef = useRef<MkvMetadata | null>(mkvMeta);
  const volumeRef = useRef<number>(volume);
  const mutedRef = useRef<boolean>(muted);
  const openMenuRef = useRef<'none' | 'subs' | 'audio' | 'more'>(openMenu);
  const hudVisibleRef = useRef<boolean>(hudVisible);
  const playlistOpenRef = useRef<boolean>(playlistOpen);
  const speedRef = useRef<number>(speed);
  const floatingRef = useRef<boolean>(floating);

  subTracksRef.current = subTracks;
  activeSubIdRef.current = activeSubId;
  subDelayRef.current = subDelay;
  playlistRef.current = playlist;
  activeIndexRef.current = activeIndex;
  shuffleRef.current = shuffle;
  settingsRef.current = settings;
  audioTracksRef.current = audioTracks;
  extAudioTracksRef.current = extAudioTracks;
  activeAudioIdRef.current = activeAudioId;
  audioDelayRef.current = audioDelay;
  mkvMetaRef.current = mkvMeta;
  volumeRef.current = volume;
  mutedRef.current = muted;
  openMenuRef.current = openMenu;
  hudVisibleRef.current = hudVisible;
  playlistOpenRef.current = playlistOpen;
  speedRef.current = speed;
  floatingRef.current = floating;
  durationRef.current = duration;

  const activeItem = playlist[activeIndex] ?? null;
  const activeItemRef = useRef<LocalMediaItem | null>(null);
  activeItemRef.current = activeItem;

  const isSyntheticPipTrack = (track: TextTrack): boolean =>
    track === pipTextTrackRef.current || track.label === 'FloatPane';

  const silenceNativeVideo = (vid: HTMLVideoElement | null, userMuted: boolean) => {
    if (!vid) return;
    const routedSilent = boostRef.current?.setPassthroughSilenced(true) ?? false;
    passthroughSilencedRef.current = routedSilent;
    if (routedSilent) {
      vid.volume = 1;
      vid.muted = userMuted;
    } else {
      vid.muted = true;
    }
  };

  const releaseNativeVideoSilence = () => {
    passthroughSilencedRef.current = false;
    boostRef.current?.setPassthroughSilenced(false);
  };

  const showOsd = (msg: string) => {
    setOsdText(msg);
    setOsdVisible(true);
    if (osdTimer.current) window.clearTimeout(osdTimer.current);
    osdTimer.current = window.setTimeout(() => setOsdVisible(false), 1400);
  };

  const wakeHud = () => {
    const now = Date.now();
    if (!hudVisibleRef.current) {
      hudVisibleRef.current = true;
      setHudVisible(true);
    } else if (now - lastHudWakeRef.current < 250) {
      return;
    }
    lastHudWakeRef.current = now;
    if (hideHudTimer.current) window.clearTimeout(hideHudTimer.current);
    hideHudTimer.current = window.setTimeout(() => {
      const vid = videoRef.current;
      if (vid && !vid.paused && openMenuRef.current === 'none') {
        hudVisibleRef.current = false;
        setHudVisible(false);
      }
    }, 2400);
  };

  // Load saved FloatPane settings, recent files & initialize Frameless PiP + Auto-PiP engines
  useEffect(() => {
    videoPiPRef.current = new VideoPiPEngine(document);
    autoPiPRef.current = new AutoPiPManager(document, window);
    void getSettings().then(setSettings).catch(() => undefined);
    void loadRecentFiles().then(setRecentFiles).catch(() => undefined);
    let unwatch: (() => void) | null = null;
    try {
      unwatch = watchSettings(setSettings);
    } catch {
      // Ignore outside extension context (e.g. standalone preview)
    }

    const onPageHide = () => {
      const item = activeItemRef.current;
      const vid = videoRef.current;
      if (item && vid && Number.isFinite(vid.duration) && vid.duration > 0) {
        saveResumeTime(item, vid.currentTime, vid.duration);
      }
    };
    window.addEventListener('pagehide', onPageHide);

    return () => {
      window.removeEventListener('pagehide', onPageHide);
      if (hideHudTimer.current) window.clearTimeout(hideHudTimer.current);
      if (osdTimer.current) window.clearTimeout(osdTimer.current);
      if (burstTimer.current) window.clearTimeout(burstTimer.current);
      if (scrubRafRef.current !== null) cancelAnimationFrame(scrubRafRef.current);
      unwatch?.();
      autoPiPRef.current?.disable();
      void videoPiPRef.current?.close();
      mkvEngineRef.current?.destroy();
      mkvEngineRef.current = null;
      boostRef.current?.destroy();
      extBoostRef.current?.destroy();
      for (const item of playlistRef.current) {
        URL.revokeObjectURL?.(item.url);
      }
      for (const track of extAudioTracksRef.current) {
        URL.revokeObjectURL?.(track.url);
      }
    };
  }, []);

  // Attach AudioBoostController once <video> mounts
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const boost = new AudioBoostController(vid);
    boostRef.current = boost;
    return () => {
      boost.destroy();
      boostRef.current = null;
    };
  }, [Boolean(activeItem)]);

  // Attach secondary AudioBoostController for external synced audio tracks
  useEffect(() => {
    const aud = extAudioRef.current;
    if (!aud) return;
    const boost = new AudioBoostController(aud);
    extBoostRef.current = boost;
    return () => {
      boost.destroy();
      extBoostRef.current = null;
    };
  }, []);

  // Parse Matroska/MKV container headers on load for embedded multi-audio & subtitle tracks
  useEffect(() => {
    mkvEngineRef.current?.destroy();
    mkvEngineRef.current = null;
    mkvEngineWantedRef.current = false;
    mkvMetaRef.current = null;
    setMkvMeta(null);
    activeAudioIdRef.current = 'native-0';
    setActiveAudioId('native-0');
    if (
      activeSubIdRef.current?.startsWith('mkv-sub-') ||
      activeSubIdRef.current?.startsWith('native-')
    ) {
      activeSubIdRef.current = null;
      setActiveSubId(null);
    }
    releaseNativeVideoSilence();
    if (videoRef.current) {
      videoRef.current.muted = mutedRef.current;
    }
    if (!activeItem) return;

    let cancelled = false;
    void parseMkvMetadata(activeItem.file)
      .then(async (meta) => {
        if (cancelled || !meta) return;
        const vid = videoRef.current;
        if (!vid) return;

        mkvMetaRef.current = meta;
        setMkvMeta(meta);

        const engine = new MkvStreamEngine(activeItem.file, meta, vid, {
          onSubtitlesUpdated: () => syncActiveCue(),
          onError: (msg) => setErrorMsg(msg),
        });
        mkvEngineRef.current = engine;

        const savedPref = readFileTrackPreference(activeItem, true);

        // Restore remembered audio track for this file (last 10 files) or fall back to container default
        const defAudio = meta.audioTracks.find((t) => t.isDefault) ?? meta.audioTracks[0];
        const restoredAudio = matchSavedTrack(meta.audioTracks, savedPref?.audio, (t) => ({
          id: `mkv-audio-${t.trackNumber}`,
          lang: t.language,
          label: t.displayLabel,
        }));
        const chosenAudio = restoredAudio ?? defAudio;
        if (chosenAudio) {
          const trackId = `mkv-audio-${chosenAudio.trackNumber}`;
          activeAudioIdRef.current = trackId;
          setActiveAudioId(trackId);
          const backend = classifyMkvAudioBackend(chosenAudio.codecId);
          const needsEngine =
            backend === 'eac3-wasm' ||
            backend === 'pcm' ||
            chosenAudio.trackNumber !== defAudio?.trackNumber;
          if (needsEngine) {
            mkvEngineWantedRef.current = true;
            silenceNativeVideo(vid, mutedRef.current);
            engine.setGain(mutedRef.current ? 0 : volumeRef.current);
            engine.setAudioDelay(audioDelayRef.current);
            const ok = await engine.selectAudioTrack(chosenAudio.trackNumber);
            if (!cancelled && ok) {
              silenceNativeVideo(vid, mutedRef.current);
              engine.setGain(mutedRef.current ? 0 : volumeRef.current);
              const countNote =
                meta.audioTracks.length > 1 ? ` · ${meta.audioTracks.length} audio tracks` : '';
              showOsd(`${chosenAudio.displayLabel} (${chosenAudio.badge})${countNote}`);
            } else if (!cancelled) {
              mkvEngineWantedRef.current = false;
              releaseNativeVideoSilence();
            }
          } else if (meta.audioTracks.length > 1) {
            showOsd(
              restoredAudio
                ? `${chosenAudio.displayLabel} · ${meta.audioTracks.length} audio tracks`
                : `${meta.audioTracks.length} embedded audio tracks`,
            );
          }
        }

        // Restore remembered subtitle decision (explicit Off OR chosen track) instead of resetting to default
        const textSubs = meta.subtitleTracks.filter((s) => isTextSubtitleCodec(s.codecId));
        if (!cancelled) {
          if (savedPref && 'subtitle' in savedPref) {
            if (savedPref.subtitle === null) {
              activeSubIdRef.current = null;
              setActiveSubId(null);
              engine.setSubtitleStreaming(false, null);
            } else if (savedPref.subtitle) {
              const matchedMkvSub = matchSavedTrack(textSubs, savedPref.subtitle, (s) => ({
                id: `mkv-sub-${s.trackNumber}`,
                lang: s.language,
                label: s.displayLabel,
              }));
              if (matchedMkvSub) {
                const subId = `mkv-sub-${matchedMkvSub.trackNumber}`;
                activeSubIdRef.current = subId;
                setActiveSubId(subId);
                engine.setSubtitleStreaming(true, matchedMkvSub.trackNumber);
                void engine.primeSubtitlesAt(vid.currentTime);
              } else {
                const matchedExtSub = matchSavedTrack(subTracksRef.current, savedPref.subtitle, (t) => ({
                  id: t.id,
                  label: t.label,
                }));
                if (matchedExtSub) {
                  activeSubIdRef.current = matchedExtSub.id;
                  setActiveSubId(matchedExtSub.id);
                }
              }
            }
          } else {
            const defSub = textSubs.find((s) => s.isDefault);
            if (defSub && !activeSubIdRef.current) {
              const subId = `mkv-sub-${defSub.trackNumber}`;
              activeSubIdRef.current = subId;
              setActiveSubId(subId);
              engine.setSubtitleStreaming(true, defSub.trackNumber);
              void engine.primeSubtitlesAt(vid.currentTime);
            }
          }
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      mkvEngineRef.current?.destroy();
      mkvEngineRef.current = null;
    };
  }, [activeItem?.id]);

  const getActiveCueTextAt = (timeSec: number): string => {
    const id = activeSubIdRef.current;
    if (!id) return '';
    if (id.startsWith('mkv-sub-')) {
      const num = Number(id.replace('mkv-sub-', ''));
      const cues = mkvEngineRef.current?.getSubtitleCues(num) ?? [];
      return findActiveCueText(cues, timeSec, subDelayRef.current);
    }
    const parsed = subTracksRef.current.find((t) => t.id === id);
    if (parsed) {
      return findActiveCueText(parsed.cues, timeSec, subDelayRef.current);
    }
    return '';
  };

  const syncActiveCue = (timeSec = currentTimeRef.current) => {
    const next = getActiveCueTextAt(timeSec);
    if (next !== activeCueTextRef.current) {
      activeCueTextRef.current = next;
      setActiveCueText(next);
    }
  };

  const syncTimelineDom = (timeSec: number, dur = durationRef.current) => {
    const safeTime = Number.isFinite(timeSec) && timeSec > 0 ? timeSec : 0;
    currentTimeRef.current = safeTime;
    const ratio = dur > 0 ? Math.max(0, Math.min(1, safeTime / dur)) : 0;
    if (seekFillRef.current) {
      seekFillRef.current.style.transform = `scaleX(${ratio})`;
    }
    if (seekThumbPosRef.current) {
      seekThumbPosRef.current.style.transform = `translateX(${ratio * 100}%)`;
    }
    const wholeSec = Math.floor(safeTime);
    if (wholeSec !== lastDisplayedSecRef.current) {
      lastDisplayedSecRef.current = wholeSec;
      if (timeCurRef.current) {
        timeCurRef.current.textContent = formatTime(safeTime);
      }
      if (seekWrapRef.current) {
        seekWrapRef.current.setAttribute('aria-valuenow', String(Math.round(safeTime)));
      }
    }
    syncActiveCue(safeTime);
  };

  const hideSeekTip = () => {
    if (scrubRafRef.current !== null) {
      cancelAnimationFrame(scrubRafRef.current);
      scrubRafRef.current = null;
    }
    pendingHoverXRef.current = null;
    seekTipRef.current?.classList.remove('visible');
  };

  const applySeekPointerAt = (clientX: number, rect: DOMRect) => {
    const dur = durationRef.current;
    if (rect.width <= 0 || dur <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const nextTime = ratio * dur;
    const tipX = Math.max(24, Math.min(rect.width - 24, ratio * rect.width));
    const tip = seekTipRef.current;
    if (tip) {
      tip.textContent = formatTime(nextTime);
      tip.style.transform = `translate3d(${tipX}px, 0, 0) translateX(-50%)`;
      tip.classList.add('visible');
    }
    if (scrubbingRef.current && videoRef.current) {
      videoRef.current.currentTime = nextTime;
      syncTimelineDom(nextTime, dur);
    }
  };

  // Re-evaluate live caption text only when track selection, cues, or sync delay change
  useEffect(() => {
    syncActiveCue(currentTimeRef.current);
  }, [activeSubId, subTracks, subDelay, activeItem?.id]);

  // Mirror active subtitles onto a native TextTrack while floating in Frameless Video PiP
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || typeof vid.addTextTrack !== 'function' || typeof VTTCue === 'undefined') return;

    if (!floating) {
      if (pipTextTrackRef.current) {
        pipTextTrackRef.current.mode = 'hidden';
        const existing = pipTextTrackRef.current.cues;
        if (existing) {
          while (existing.length > 0) {
            pipTextTrackRef.current.removeCue(existing[0]!);
          }
        }
      }
      return;
    }

    let track = pipTextTrackRef.current;
    if (!track) {
      try {
        track = vid.addTextTrack('subtitles', 'FloatPane', 'en');
        pipTextTrackRef.current = track;
      } catch {
        return;
      }
    }

    track.mode = activeCueText ? 'showing' : 'hidden';
    const existing = track.cues;
    if (existing) {
      while (existing.length > 0) {
        try {
          track.removeCue(existing[0]!);
        } catch {
          break;
        }
      }
    }
    if (activeCueText) {
      try {
        const now = Math.max(0, vid.currentTime);
        track.addCue(new VTTCue(Math.max(0, now - 0.15), now + 10, activeCueText));
      } catch {
        // Ignore browser VTTCue bounds edge cases
      }
    }
  }, [floating, activeCueText]);

  const isUsingExternalAudio = () => activeAudioIdRef.current.startsWith('ext-audio-');
  const isUsingMkvAudio = () =>
    Boolean(mkvEngineRef.current?.isAudioActive() || mkvEngineWantedRef.current);

  const syncExternalAudio = (forceTime = false) => {
    const vid = videoRef.current;
    const aud = extAudioRef.current;
    if (!vid || !aud) return;
    if (!isUsingExternalAudio()) {
      if (!aud.paused) aud.pause();
      return;
    }
    const target = Math.max(0, vid.currentTime - audioDelayRef.current);
    if (forceTime || Math.abs(aud.currentTime - target) > 0.08) {
      try {
        aud.currentTime = target;
      } catch {
        // Ignore seek before metadata ready
      }
    }
    aud.playbackRate = vid.playbackRate;
    if (vid.paused) {
      if (!aud.paused) aud.pause();
    } else if (aud.paused && aud.src) {
      void aud.play().catch(() => undefined);
    }
  };

  const applyVolume = (nextLevel: number, announce = false) => {
    const clamped = Math.max(0, Math.min(2, Math.round(nextLevel * 100) / 100));
    volumeRef.current = clamped;
    mutedRef.current = clamped === 0;
    setVolume(clamped);
    setMuted(clamped === 0);

    if (isUsingMkvAudio()) {
      silenceNativeVideo(videoRef.current, clamped === 0);
      mkvEngineRef.current?.setGain(clamped);
    } else if (isUsingExternalAudio()) {
      silenceNativeVideo(videoRef.current, clamped === 0);
      if (extBoostRef.current) {
        extBoostRef.current.setLevel(clamped);
      } else if (extAudioRef.current) {
        extAudioRef.current.muted = clamped === 0;
        extAudioRef.current.volume = Math.min(1, clamped);
      }
    } else {
      releaseNativeVideoSilence();
      const boost = boostRef.current;
      if (boost) {
        boost.setLevel(clamped);
      } else if (videoRef.current) {
        videoRef.current.muted = clamped === 0;
        videoRef.current.volume = Math.min(1, clamped);
      }
    }
    if (announce) {
      const pct = Math.round(clamped * 100);
      showOsd(pct > 100 ? `Volume ${pct}% (Boost)` : `Volume ${pct}%`);
    }
  };

  const toggleMute = () => {
    if (isUsingMkvAudio()) {
      const nextMuted = !mutedRef.current;
      const restoreVol = volumeRef.current > 0 ? volumeRef.current : 1;
      mutedRef.current = nextMuted;
      setMuted(nextMuted);
      if (!nextMuted && volumeRef.current === 0) {
        volumeRef.current = restoreVol;
        setVolume(restoreVol);
      }
      silenceNativeVideo(videoRef.current, nextMuted);
      mkvEngineRef.current?.setGain(nextMuted ? 0 : restoreVol);
      showOsd(nextMuted ? 'Muted' : `Volume ${Math.round(restoreVol * 100)}%`);
      return;
    }
    if (isUsingExternalAudio()) {
      const nextMuted = !mutedRef.current;
      const restoreVol = volumeRef.current > 0 ? volumeRef.current : 1;
      mutedRef.current = nextMuted;
      setMuted(nextMuted);
      if (!nextMuted && volumeRef.current === 0) {
        volumeRef.current = restoreVol;
        setVolume(restoreVol);
      }
      silenceNativeVideo(videoRef.current, nextMuted);
      if (extBoostRef.current) {
        extBoostRef.current.setLevel(nextMuted ? 0 : restoreVol);
      } else if (extAudioRef.current) {
        extAudioRef.current.muted = nextMuted;
        extAudioRef.current.volume = Math.min(1, restoreVol);
      }
      showOsd(nextMuted ? 'Muted' : `Volume ${Math.round(restoreVol * 100)}%`);
      return;
    }
    const activeBoost = boostRef.current;
    if (activeBoost) {
      const nextMuted = activeBoost.toggleMute();
      mutedRef.current = nextMuted;
      volumeRef.current = activeBoost.getLevel();
      setMuted(nextMuted);
      setVolume(activeBoost.getLevel());
      showOsd(nextMuted ? 'Muted' : `Volume ${Math.round(activeBoost.getLevel() * 100)}%`);
      return;
    }
    const media = videoRef.current;
    if (!media) return;
    const nextMuted = !media.muted;
    mutedRef.current = nextMuted;
    media.muted = nextMuted;
    setMuted(nextMuted);
    showOsd(nextMuted ? 'Muted' : `Volume ${Math.round(media.volume * 100)}%`);
  };

  const triggerBurst = (kind: 'play' | 'pause') => {
    setBurstIcon({ id: Date.now(), kind });
    if (burstTimer.current) window.clearTimeout(burstTimer.current);
    burstTimer.current = window.setTimeout(() => setBurstIcon(null), 400);
  };

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      triggerBurst('play');
      void vid.play().catch(() => undefined);
    } else {
      triggerBurst('pause');
      vid.pause();
    }
    wakeHud();
  };

  const seekBy = (delta: number) => {
    const vid = videoRef.current;
    if (!vid) return;
    const max = Number.isFinite(vid.duration) ? vid.duration : vid.currentTime + Math.abs(delta);
    const next = Math.max(0, Math.min(max, vid.currentTime + delta));
    vid.currentTime = next;
    syncTimelineDom(next);
    showOsd(`${delta > 0 ? '+' : ''}${delta}s · ${formatTime(next)}`);
    wakeHud();
  };

  const applySpeed = (nextRate: number) => {
    const clamped = clampRate(Math.round(nextRate * 100) / 100);
    speedRef.current = clamped;
    if (videoRef.current) videoRef.current.playbackRate = clamped;
    setSpeed(clamped);
    showOsd(`Speed ${clamped}×`);
  };

  const selectSubtitleTrack = (id: string | null, persist = true) => {
    activeSubIdRef.current = id;
    setActiveSubId(id);
    syncActiveCue();
    const vid = videoRef.current;
    if (vid?.textTracks) {
      for (let i = 0; i < vid.textTracks.length; i += 1) {
        const track = vid.textTracks[i];
        if (track && !isSyntheticPipTrack(track)) {
          track.mode = id === `native-${i}` ? 'showing' : 'disabled';
        }
      }
    }
    if (id?.startsWith('mkv-sub-')) {
      const num = Number(id.replace('mkv-sub-', ''));
      mkvEngineRef.current?.setSubtitleStreaming(true, Number.isFinite(num) ? num : null);
      void mkvEngineRef.current?.primeSubtitlesAt(vid?.currentTime ?? 0);
      const matched = mkvMetaRef.current?.subtitleTracks.find((s) => s.trackNumber === num);
      if (persist && activeItemRef.current) {
        saveFileTrackPreference(activeItemRef.current, {
          subtitle: {
            id,
            lang: matched?.language,
            label: matched?.displayLabel,
          },
        });
        void upsertRecentFile({
          name: activeItemRef.current.name,
          size: activeItemRef.current.size,
          subtitleLabel: matched?.displayLabel ?? 'Embedded',
        }).then(setRecentFiles);
      }
      showOsd(`Subtitles: ${matched?.displayLabel ?? 'Embedded'}`);
      return;
    }
    mkvEngineRef.current?.setSubtitleStreaming(false, null);
    const matchedParsed = subTracksRef.current.find((t) => t.id === id);
    if (persist && activeItemRef.current) {
      if (id === null) {
        saveFileTrackPreference(activeItemRef.current, { subtitle: null });
        void upsertRecentFile({
          name: activeItemRef.current.name,
          size: activeItemRef.current.size,
          subtitleLabel: 'Off',
        }).then(setRecentFiles);
      } else if (id.startsWith('native-')) {
        const idx = Number(id.replace('native-', ''));
        const nativeTrack = Number.isFinite(idx) ? vid?.textTracks?.[idx] : undefined;
        saveFileTrackPreference(activeItemRef.current, {
          subtitle: {
            id,
            lang: nativeTrack?.language || undefined,
            label: nativeTrack?.label || undefined,
          },
        });
        void upsertRecentFile({
          name: activeItemRef.current.name,
          size: activeItemRef.current.size,
          subtitleLabel: nativeTrack?.label || nativeTrack?.language || 'On',
        }).then(setRecentFiles);
      } else if (matchedParsed) {
        saveFileTrackPreference(activeItemRef.current, {
          subtitle: {
            id,
            label: matchedParsed.label,
          },
        });
        void upsertRecentFile({
          name: activeItemRef.current.name,
          size: activeItemRef.current.size,
          subtitleLabel: matchedParsed.label,
        }).then(setRecentFiles);
      }
    }
    if (id === null) showOsd('Subtitles Off');
    else if (matchedParsed) showOsd(`Subtitles: ${matchedParsed.label}`);
    else showOsd('Subtitles On');
  };

  const buildSubtitleOptions = (): SubtitleTrackOption[] => {
    const opts: SubtitleTrackOption[] = subTracksRef.current.map((t) => ({
      id: t.id,
      label: `${t.label} (.${t.format})`,
      active: activeSubIdRef.current === t.id,
    }));

    if (mkvMetaRef.current) {
      for (const s of mkvMetaRef.current.subtitleTracks) {
        if (!isTextSubtitleCodec(s.codecId)) continue;
        const id = `mkv-sub-${s.trackNumber}`;
        opts.push({
          id,
          label: s.displayLabel,
          lang: s.badge,
          active: activeSubIdRef.current === id,
        });
      }
    }

    const vid = videoRef.current;
    if (vid?.textTracks) {
      for (let i = 0; i < vid.textTracks.length; i += 1) {
        const t = vid.textTracks[i];
        if (!t || isSyntheticPipTrack(t)) continue;
        if (t.kind !== 'subtitles' && t.kind !== 'captions') continue;
        const id = `native-${i}`;
        opts.push({
          id,
          label: t.label || t.language || `Embedded Track ${i + 1}`,
          lang: t.language || undefined,
          active: activeSubIdRef.current === id || t.mode === 'showing',
        });
      }
    }
    return opts;
  };

  const cycleSubtitles = () => {
    const opts = buildSubtitleOptions();
    if (opts.length === 0) {
      showOsd('No subtitle tracks loaded');
      return;
    }
    const curIdx = opts.findIndex((o) => o.active);
    const first = opts[0];
    const nextOpt = opts[curIdx + 1];
    if (curIdx === -1 && first) {
      selectSubtitleTrack(first.id);
    } else if (nextOpt) {
      selectSubtitleTrack(nextOpt.id);
    } else {
      selectSubtitleTrack(null);
    }
  };

  const adjustSubDelay = (delta: number) => {
    setSubDelay((prev) => {
      const next = Math.round((prev + delta) * 10) / 10;
      subDelayRef.current = next;
      syncActiveCue();
      showOsd(`Sub delay ${next >= 0 ? '+' : ''}${next.toFixed(1)}s`);
      return next;
    });
  };

  const syncNativeTracks = () => {
    const vid = videoRef.current as ExtendedMediaElement | null;
    if (!vid) return;

    if (vid.textTracks) {
      let count = 0;
      for (let i = 0; i < vid.textTracks.length; i += 1) {
        const t = vid.textTracks[i];
        if (t && !isSyntheticPipTrack(t) && (t.kind === 'subtitles' || t.kind === 'captions')) {
          count += 1;
        }
      }
      setNativeSubCount(count);
    }

    if (vid.audioTracks && vid.audioTracks.length > 0) {
      const nextAudio: AudioTrackItem[] = [];
      for (let i = 0; i < vid.audioTracks.length; i += 1) {
        const t = vid.audioTracks[i];
        if (!t) continue;
        nextAudio.push({
          index: i,
          label: t.label || t.language || `Audio Track ${i + 1}`,
          enabled: Boolean(t.enabled),
        });
      }
      setAudioTracks(nextAudio);
    } else {
      setAudioTracks([]);
    }
  };

  const buildAudioOptions = (): AudioTrackOption[] => {
    const opts: AudioTrackOption[] = [];
    if (mkvMetaRef.current && mkvMetaRef.current.audioTracks.length > 0) {
      for (const t of mkvMetaRef.current.audioTracks) {
        const id = `mkv-audio-${t.trackNumber}`;
        opts.push({
          id,
          label: t.displayLabel,
          lang: t.badge,
          active: activeAudioIdRef.current === id,
        });
      }
    } else if (audioTracksRef.current.length > 0) {
      for (const t of audioTracksRef.current) {
        const id = `native-${t.index}`;
        opts.push({
          id,
          label: t.label,
          active: activeAudioIdRef.current === id,
        });
      }
    } else {
      opts.push({
        id: 'native-0',
        label: 'Original (Embedded)',
        active: activeAudioIdRef.current === 'native-0',
      });
    }

    for (const ext of extAudioTracksRef.current) {
      opts.push({
        id: ext.id,
        label: ext.label,
        lang: 'External',
        active: activeAudioIdRef.current === ext.id,
      });
    }
    return opts;
  };

  const selectAudioTrackById = (trackId: string, persist = true) => {
    activeAudioIdRef.current = trackId;
    setActiveAudioId(trackId);
    const vid = videoRef.current as ExtendedMediaElement | null;
    const aud = extAudioRef.current;

    if (trackId.startsWith('mkv-audio-')) {
      if (aud) aud.pause();
      const trackNum = Number(trackId.replace('mkv-audio-', ''));
      const meta = mkvMetaRef.current;
      const engine = mkvEngineRef.current;
      const track = meta?.audioTracks.find((t) => t.trackNumber === trackNum);
      if (track && engine && meta) {
        if (persist && activeItemRef.current) {
          saveFileTrackPreference(activeItemRef.current, {
            audio: {
              id: trackId,
              lang: track.language,
              label: track.displayLabel,
            },
          });
          void upsertRecentFile({
            name: activeItemRef.current.name,
            size: activeItemRef.current.size,
            audioLabel: track.displayLabel,
          }).then(setRecentFiles);
        }
        const defTrack = meta.audioTracks.find((t) => t.isDefault) ?? meta.audioTracks[0];
        const backend = classifyMkvAudioBackend(track.codecId);
        const needsEngine =
          backend === 'eac3-wasm' || backend === 'pcm' || trackNum !== defTrack?.trackNumber;

        if (needsEngine) {
          mkvEngineWantedRef.current = true;
          silenceNativeVideo(vid, mutedRef.current);
          engine.setGain(mutedRef.current ? 0 : volumeRef.current);
          engine.setAudioDelay(audioDelayRef.current);
          void engine.selectAudioTrack(trackNum).then((ok) => {
            if (ok) {
              silenceNativeVideo(vid, mutedRef.current);
              engine.setGain(mutedRef.current ? 0 : volumeRef.current);
              showOsd(`Audio: ${track.displayLabel} (${track.badge})`);
            } else {
              mkvEngineWantedRef.current = false;
              releaseNativeVideoSilence();
            }
          });
        } else {
          mkvEngineWantedRef.current = false;
          void engine.selectAudioTrack(null);
          releaseNativeVideoSilence();
          if (vid) applyVolume(mutedRef.current ? 0 : volumeRef.current, false);
          showOsd(`Audio: ${track.displayLabel}`);
        }
      }
      setOpenMenu('none');
      return;
    }

    if (trackId.startsWith('ext-audio-')) {
      mkvEngineWantedRef.current = false;
      void mkvEngineRef.current?.selectAudioTrack(null);
      const ext = extAudioTracksRef.current.find((t) => t.id === trackId);
      if (persist && activeItemRef.current && ext) {
        saveFileTrackPreference(activeItemRef.current, {
          audio: { id: trackId, label: ext.label },
        });
      }
      silenceNativeVideo(vid, mutedRef.current);
      if (aud && ext) {
        if (aud.src !== ext.url) aud.src = ext.url;
        syncExternalAudio(true);
        if (extBoostRef.current) {
          extBoostRef.current.setLevel(mutedRef.current ? 0 : volumeRef.current);
        } else {
          aud.muted = mutedRef.current;
          aud.volume = Math.min(1, volumeRef.current);
        }
        showOsd(`Audio: ${ext.label}`);
      }
    } else {
      mkvEngineWantedRef.current = false;
      void mkvEngineRef.current?.selectAudioTrack(null);
      releaseNativeVideoSilence();
      if (aud) aud.pause();
      const idx = Number(trackId.replace('native-', '')) || 0;
      let nativeLang: string | undefined;
      let nativeLabel: string | undefined;
      if (vid?.audioTracks && vid.audioTracks.length > 0) {
        for (let i = 0; i < vid.audioTracks.length; i += 1) {
          const t = vid.audioTracks[i];
          if (t) {
            t.enabled = i === idx;
            if (i === idx) {
              nativeLang = t.language || undefined;
              nativeLabel = t.label || undefined;
            }
          }
        }
        syncNativeTracks();
      }
      if (vid) {
        applyVolume(mutedRef.current ? 0 : volumeRef.current, false);
      }
      const chosen = buildAudioOptions().find((o) => o.id === trackId);
      if (persist && activeItemRef.current) {
        saveFileTrackPreference(activeItemRef.current, {
          audio: {
            id: trackId,
            lang: nativeLang,
            label: nativeLabel || chosen?.label,
          },
        });
        void upsertRecentFile({
          name: activeItemRef.current.name,
          size: activeItemRef.current.size,
          audioLabel: nativeLabel || chosen?.label,
        }).then(setRecentFiles);
      }
      showOsd(`Audio: ${chosen?.label ?? 'Original (Embedded)'}`);
    }
    setOpenMenu('none');
  };

  const cycleAudioTracks = () => {
    const opts = buildAudioOptions();
    if (opts.length < 2) {
      showOsd('1 audio track · Load external audio via Audio menu');
      return;
    }
    const curIdx = opts.findIndex((o) => o.active);
    const next = opts[(curIdx + 1) % opts.length];
    if (next) selectAudioTrackById(next.id);
  };

  const adjustAudioDelay = (delta: number) => {
    setAudioDelay((prev) => {
      const next = Math.round((prev + delta) * 10) / 10;
      audioDelayRef.current = next;
      syncExternalAudio(true);
      mkvEngineRef.current?.setAudioDelay(next);
      showOsd(`Audio sync ${next >= 0 ? '+' : ''}${next.toFixed(1)}s`);
      return next;
    });
  };

  const addExternalAudioFiles = (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    const added: ExternalAudioTrack[] = files.map((f) => ({
      id: `ext-audio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: f.name.replace(/\.[^.]+$/, '') || f.name,
      url: URL.createObjectURL(f),
    }));
    const first = added[0];
    if (!first) return;
    const nextList = [...extAudioTracksRef.current, ...added];
    extAudioTracksRef.current = nextList;
    setExtAudioTracks(nextList);
    selectAudioTrackById(first.id);
  };

  const ingestEntries = async (entries: IngestEntry[], focusFirstNew = false) => {
    if (entries.length === 0) return;

    const addedMedia: LocalMediaItem[] = [];
    const addedMediaHandles = new Map<string, StoredFileHandle | undefined>();
    const addedSubs: ParsedSubtitleTrack[] = [];

    for (const { file, handle } of entries) {
      if (isSubtitleFilename(file.name)) {
        const text = await file.text();
        const parsed = parseSubtitleFile(file.name, text);
        if (parsed.cues.length > 0) {
          addedSubs.push(parsed);
        }
      } else if (isMediaFilename(file.name, file.type)) {
        const item: LocalMediaItem = {
          id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          url: URL.createObjectURL(file),
          file,
          size: file.size,
          isAudioOnly: isAudioFile(file),
        };
        addedMedia.push(item);
        addedMediaHandles.set(item.id, handle);
      }
    }

    const firstSub = addedSubs[0];
    if (firstSub) {
      setSubTracks((prev) => [...prev, ...addedSubs]);
      activeSubIdRef.current = firstSub.id;
      setActiveSubId(firstSub.id);
      if (activeItemRef.current && addedMedia.length === 0) {
        saveFileTrackPreference(activeItemRef.current, {
          subtitle: { id: firstSub.id, label: firstSub.label },
        });
        void upsertRecentFile({
          name: activeItemRef.current.name,
          size: activeItemRef.current.size,
          subtitleLabel: firstSub.label,
        }).then(setRecentFiles);
      }
      showOsd(`Loaded ${addedSubs.length === 1 ? firstSub.label : `${addedSubs.length} subtitle tracks`}`);
    }

    if (addedMedia.length > 0) {
      setErrorMsg(null);
      const prevLen = playlistRef.current.length;
      setPlaylist((prev) => {
        const next = [...prev, ...addedMedia];
        if (prev.length === 0) {
          setActiveIndex(0);
        } else if (focusFirstNew) {
          setActiveIndex(prev.length);
        }
        return next;
      });
      if (focusFirstNew && prevLen > 0) {
        lastDisplayedSecRef.current = -1;
        syncTimelineDom(0, 0);
      }
      if (!focusFirstNew && prevLen > 0) {
        showOsd(
          `Added ${addedMedia.length} file${addedMedia.length === 1 ? '' : 's'} to queue (${prevLen + addedMedia.length})`,
        );
      } else if (addedMedia.length > 1) {
        showOsd(`Queued ${addedMedia.length} files`);
      }

      // Persist opened files (including FileSystemFileHandle when available) into Recent (max 10)
      for (const item of addedMedia) {
        const savedPref = readFileTrackPreference(item);
        const savedResume = readResumeTime(item);
        void upsertRecentFile({
          name: item.name,
          size: item.size,
          isAudioOnly: item.isAudioOnly,
          lastTime: savedResume > 0 ? savedResume : undefined,
          audioLabel: savedPref?.audio?.label,
          subtitleLabel:
            savedPref && 'subtitle' in savedPref
              ? savedPref.subtitle === null
                ? 'Off'
                : savedPref.subtitle?.label
              : undefined,
          handle: addedMediaHandles.get(item.id),
        }).then(setRecentFiles);
      }
    }
  };

  const ingestFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    await ingestEntries(files.map((file) => ({ file })));
  };

  const openMediaPicker = async (focusNew = false) => {
    const pickerWin = window as PickerWindow;
    if (typeof pickerWin.showOpenFilePicker === 'function') {
      try {
        const handles = await pickerWin.showOpenFilePicker({
          multiple: true,
          excludeAcceptAllOption: false,
          types: [
            {
              description: 'Media & Subtitles',
              accept: {
                'video/*': ['.mkv', '.mp4', '.webm', '.mov', '.m4v', '.ogv'],
                'audio/*': ['.mp3', '.flac', '.wav', '.m4a', '.aac', '.ogg', '.opus'],
                'text/plain': ['.srt', '.vtt', '.ass', '.ssa'],
              },
            },
          ],
        });
        const entries: IngestEntry[] = [];
        for (const handle of handles) {
          try {
            const file = await handle.getFile();
            entries.push({ file, handle });
          } catch {
            // Skip unreadable entry
          }
        }
        if (entries.length > 0) {
          await ingestEntries(entries, focusNew);
        }
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // Fall through to native <input type="file"> on security/picker errors
      }
    }
    mediaInputRef.current?.click();
  };

  const openRecentRecord = async (record: RecentFileRecord) => {
    // If already queued in the current session, jump straight to it
    const existingIdx = playlistRef.current.findIndex((i) => mediaFileKey(i) === record.key);
    if (existingIdx !== -1) {
      playIndex(existingIdx);
      setPlaylistOpen(false);
      return;
    }

    const file = await reopenRecentFileHandle(record);
    if (file) {
      await ingestEntries([{ file, handle: record.handle }], true);
      setPlaylistOpen(false);
      return;
    }

    showOsd(`Locate "${record.name}" to reopen`);
    void openMediaPicker(true);
  };

  const toggleSelectRecentForQueue = (key: string) => {
    setSelectedRecentKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const enqueueRecentRecord = async (record: RecentFileRecord) => {
    if (!activeItemRef.current) {
      toggleSelectRecentForQueue(record.key);
      return;
    }

    if (playlistRef.current.some((i) => mediaFileKey(i) === record.key)) {
      showOsd('Already in queue');
      return;
    }

    const file = await reopenRecentFileHandle(record);
    if (file) {
      await ingestEntries([{ file, handle: record.handle }], false);
      return;
    }

    showOsd(`Locate "${record.name}" to add to queue`);
    void openMediaPicker(false);
  };

  const playSelectedRecentQueue = async () => {
    const chosen = selectedRecentKeys
      .map((key) => recentFiles.find((r) => r.key === key))
      .filter((r): r is RecentFileRecord => Boolean(r));
    if (chosen.length === 0) return;

    const entries: IngestEntry[] = [];
    for (const rec of chosen) {
      const file = await reopenRecentFileHandle(rec);
      if (file) {
        entries.push({ file, handle: rec.handle });
      }
    }

    if (entries.length === 0) {
      showOsd('Select those files from disk to build the queue');
      void openMediaPicker(false);
      return;
    }

    setSelectedRecentKeys([]);
    await ingestEntries(entries, false);
    if (entries.length > 1) {
      setDrawerTab('queue');
      setPlaylistOpen(true);
    }
  };

  const moveQueueItem = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    setPlaylist((prev) => {
      if (fromIdx < 0 || toIdx < 0 || fromIdx >= prev.length || toIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      if (!moved) return prev;
      next.splice(toIdx, 0, moved);

      // Keep activeIndex pinned to the currently playing item without reloading
      setActiveIndex((cur) => {
        if (cur === fromIdx) return toIdx;
        if (fromIdx < cur && toIdx >= cur) return cur - 1;
        if (fromIdx > cur && toIdx <= cur) return cur + 1;
        return cur;
      });
      return next;
    });
  };

  const clearUpcomingQueue = () => {
    setPlaylist((prev) => {
      const current = prev[activeIndexRef.current];
      if (!current) return prev;
      for (const item of prev) {
        if (item.id !== current.id) {
          URL.revokeObjectURL?.(item.url);
        }
      }
      setActiveIndex(0);
      return [current];
    });
    showOsd('Cleared upcoming queue');
  };

  const playNextInQueue = () => {
    const list = playlistRef.current;
    if (list.length < 2) return;
    const cur = activeIndexRef.current;
    if (shuffleRef.current) {
      const candidates = list.map((_, idx) => idx).filter((idx) => idx !== cur);
      const picked = candidates[Math.floor(Math.random() * candidates.length)];
      if (picked !== undefined) playIndex(picked);
      return;
    }
    if (cur + 1 < list.length) {
      playIndex(cur + 1);
    }
  };

  const playPrevInQueue = () => {
    const cur = activeIndexRef.current;
    if (cur > 0) {
      playIndex(cur - 1);
    }
  };

  const handleRemoveRecent = (key: string) => {
    setSelectedRecentKeys((prev) => prev.filter((k) => k !== key));
    void removeRecentFile(key).then(setRecentFiles);
  };

  const handleClearRecent = () => {
    setSelectedRecentKeys([]);
    void clearRecentFiles().then(() => {
      setRecentFiles([]);
      showOsd('Cleared recent history');
    });
  };

  const captureThumbnailForRecent = (vid: HTMLVideoElement, item: LocalMediaItem) => {
    if (item.isAudioOnly || thumbCapturedForRef.current === item.id) return;
    if (vid.videoWidth < 32 || vid.videoHeight < 32 || vid.readyState < 2) return;
    thumbCapturedForRef.current = item.id;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 192;
      canvas.height = 108;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const srcRatio = vid.videoWidth / vid.videoHeight;
      const dstRatio = canvas.width / canvas.height;
      let sx = 0;
      let sy = 0;
      let sw = vid.videoWidth;
      let sh = vid.videoHeight;
      if (srcRatio > dstRatio) {
        sw = vid.videoHeight * dstRatio;
        sx = (vid.videoWidth - sw) / 2;
      } else {
        sh = vid.videoWidth / dstRatio;
        sy = (vid.videoHeight - sh) / 2;
      }
      ctx.drawImage(vid, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.68);
      if (dataUrl && dataUrl.startsWith('data:image/jpeg') && dataUrl.length < 32_000) {
        void upsertRecentFile({
          name: item.name,
          size: item.size,
          thumbnail: dataUrl,
          duration: Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : undefined,
        }).then((list) => {
          if (playlistOpenRef.current || !activeItemRef.current) {
            setRecentFiles(list);
          }
        });
      }
    } catch {
      // Ignore canvas taint/headless errors
    }
  };

  const playIndex = (idx: number) => {
    if (idx < 0 || idx >= playlistRef.current.length) return;
    setErrorMsg(null);
    setActiveIndex(idx);
    lastDisplayedSecRef.current = -1;
    syncTimelineDom(0, 0);
  };

  const removeMediaItem = (id: string) => {
    setPlaylist((prev) => {
      const idx = prev.findIndex((i) => i.id === id);
      const removed = idx === -1 ? undefined : prev[idx];
      if (!removed) return prev;
      URL.revokeObjectURL(removed.url);
      const next = prev.filter((i) => i.id !== id);
      if (next.length === 0) {
        setActiveIndex(0);
        durationRef.current = 0;
        lastDisplayedSecRef.current = -1;
        syncTimelineDom(0, 0);
        setDuration(0);
        void closeFramelessPiP();
      } else {
        setActiveIndex((cur) => {
          if (idx < cur) return cur - 1;
          if (cur >= next.length) return next.length - 1;
          return cur;
        });
      }
      return next;
    });
  };

  const captureSnapshot = () => {
    const vid = videoRef.current;
    if (!vid || vid.videoWidth === 0 || vid.videoHeight === 0) {
      showOsd('No video frame available');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth;
    canvas.height = vid.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    const base = (activeItemRef.current?.name ?? 'frame').replace(/\.[^.]+$/, '');
    const filename = `${base}-${Math.floor(vid.currentTime)}s.png`;
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = filename;
        link.href = url;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showOsd('Frame saved as PNG');
      }, 'image/png');
    } else {
      const link = document.createElement('a');
      link.download = filename;
      link.href = canvas.toDataURL('image/png');
      link.click();
      showOsd('Frame saved as PNG');
    }
  };

  const closeFramelessPiP = async () => {
    openedByAutoPiPRef.current = false;
    await videoPiPRef.current?.close();
    setFloating(false);
  };

  const openFramelessPiP = async (fromAuto = false): Promise<boolean> => {
    const vid = videoRef.current;
    const item = activeItemRef.current;
    if (!vid || !item || openingPiPRef.current) return false;
    if (document.pictureInPictureElement === vid) {
      setFloating(true);
      return true;
    }
    openingPiPRef.current = true;
    try {
      const ok = await videoPiPRef.current?.open(
        vid,
        {
          adapterId: 'universal',
          presentation: 'video-pip-only',
          title: item.name,
          video: vid,
          seek: (d) => seekBy(d),
        },
        settingsRef.current.seekSeconds,
        () => {
          openedByAutoPiPRef.current = false;
          setFloating(false);
        },
      );
      if (ok) {
        openedByAutoPiPRef.current = fromAuto;
        setFloating(true);
        if (!fromAuto) showOsd('Picture-in-Picture');
        return true;
      }
    } catch {
      // Auto-PiP requests without browser permission fail silently
    } finally {
      openingPiPRef.current = false;
    }
    return false;
  };

  const toggleFramelessPiP = async () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (floatingRef.current || document.pictureInPictureElement === vid) {
      await closeFramelessPiP();
      return;
    }
    await openFramelessPiP(false);
  };

  // Sync MediaSession metadata, playbackState, and Auto-PiP on tab switch
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!activeItem) {
      ms.playbackState = 'none';
      autoPiPRef.current?.disable();
      return;
    }
    try {
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: activeItem.name,
          artist: 'FloatPane Player',
        });
      }
      ms.playbackState = paused ? 'paused' : 'playing';
      ms.setActionHandler('play', () => {
        void videoRef.current?.play().catch(() => undefined);
      });
      ms.setActionHandler('pause', () => {
        videoRef.current?.pause();
      });
      ms.setActionHandler('seekbackward', (details) => {
        seekBy(-(details.seekOffset ?? settingsRef.current.seekSeconds));
      });
      ms.setActionHandler('seekforward', (details) => {
        seekBy(details.seekOffset ?? settingsRef.current.seekSeconds);
      });
    } catch {
      // Ignore unsupported MediaSession APIs
    }
  }, [activeItem?.id, paused]);

  useEffect(() => {
    if (!settings.autoPiP || !activeItem) {
      autoPiPRef.current?.disable();
      return;
    }
    autoPiPRef.current?.enable(async () => {
      const vid = videoRef.current;
      if (!vid || vid.paused || document.pictureInPictureElement === vid) return;
      await openFramelessPiP(true);
    });
    return () => {
      autoPiPRef.current?.disable();
    };
  }, [settings.autoPiP, Boolean(activeItem)]);

  // Sync native <video> volumechange & PiP lifecycle events via explicit lowercase DOM listeners
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;

    const handleVolumeChange = () => {
      if (isUsingMkvAudio()) {
        if (!passthroughSilencedRef.current) return;
        const nextMuted = vid.muted || vid.volume === 0;
        if (nextMuted === mutedRef.current) return;
        const restoreVol = volumeRef.current > 0 ? volumeRef.current : 1;
        mutedRef.current = nextMuted;
        setMuted(nextMuted);
        if (!nextMuted) {
          if (volumeRef.current === 0) {
            volumeRef.current = restoreVol;
            setVolume(restoreVol);
          }
          if (vid.volume === 0) vid.volume = 1;
        }
        mkvEngineRef.current?.setGain(nextMuted ? 0 : restoreVol);
        return;
      }
      if (isUsingExternalAudio()) {
        if (!passthroughSilencedRef.current) return;
        const nextMuted = vid.muted || vid.volume === 0;
        if (nextMuted === mutedRef.current) return;
        const restoreVol = volumeRef.current > 0 ? volumeRef.current : 1;
        mutedRef.current = nextMuted;
        setMuted(nextMuted);
        if (!nextMuted) {
          if (volumeRef.current === 0) {
            volumeRef.current = restoreVol;
            setVolume(restoreVol);
          }
          if (vid.volume === 0) vid.volume = 1;
        }
        if (extBoostRef.current) {
          extBoostRef.current.setLevel(nextMuted ? 0 : restoreVol);
        } else if (extAudioRef.current) {
          extAudioRef.current.muted = nextMuted;
          extAudioRef.current.volume = Math.min(1, restoreVol);
        }
        return;
      }
      const nextMuted = vid.muted || vid.volume === 0;
      if (nextMuted !== mutedRef.current) {
        mutedRef.current = nextMuted;
        setMuted(nextMuted);
        if (!nextMuted && volumeRef.current === 0) {
          const restoreVol = vid.volume > 0 ? vid.volume : 1;
          volumeRef.current = restoreVol;
          setVolume(restoreVol);
        }
      }
    };

    const handleEnterPiP = () => setFloating(true);
    const handleLeavePiP = () => {
      openedByAutoPiPRef.current = false;
      setFloating(false);
    };

    vid.addEventListener('volumechange', handleVolumeChange);
    vid.addEventListener('enterpictureinpicture', handleEnterPiP);
    vid.addEventListener('leavepictureinpicture', handleLeavePiP);
    return () => {
      vid.removeEventListener('volumechange', handleVolumeChange);
      vid.removeEventListener('enterpictureinpicture', handleEnterPiP);
      vid.removeEventListener('leavepictureinpicture', handleLeavePiP);
    };
  }, [Boolean(activeItem)]);

  // Auto-enter PiP on tab switch (when browser permits) and auto-return when coming back
  useEffect(() => {
    const onVisibilityChange = () => {
      const vid = videoRef.current;
      if (document.visibilityState === 'hidden') {
        if (!settingsRef.current.autoPiP || !activeItemRef.current) return;
        if (!vid || vid.paused || document.pictureInPictureElement) return;
        void openFramelessPiP(true);
      } else if (document.visibilityState === 'visible') {
        if (openedByAutoPiPRef.current && document.pictureInPictureElement) {
          openedByAutoPiPRef.current = false;
          void closeFramelessPiP();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const toggleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void el.requestFullscreen?.().catch(() => undefined);
    }
  };

  // VLC + YouTube Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && k === 'o') {
        e.preventDefault();
        void openMediaPicker();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!activeItemRef.current) return;
      if (e.key === ' ' || k === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft' || k === 'j') {
        e.preventDefault();
        seekBy(-settingsRef.current.seekSeconds);
      } else if (e.key === 'ArrowRight' || k === 'l') {
        e.preventDefault();
        seekBy(settingsRef.current.seekSeconds);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        applyVolume((mutedRef.current ? 0 : volumeRef.current) + 0.05, true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        applyVolume((mutedRef.current ? 0 : volumeRef.current) - 0.05, true);
      } else if (k === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (k === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (k === 'p' && e.shiftKey) {
        e.preventDefault();
        playPrevInQueue();
      } else if (k === 'n' && e.shiftKey) {
        e.preventDefault();
        playNextInQueue();
      } else if (k === 'p') {
        e.preventDefault();
        void toggleFramelessPiP();
      } else if (k === 'v' || k === 'c') {
        e.preventDefault();
        cycleSubtitles();
      } else if (k === 'b') {
        e.preventDefault();
        cycleAudioTracks();
      } else if (k === 'g') {
        e.preventDefault();
        adjustSubDelay(-0.1);
      } else if (k === 'h') {
        e.preventDefault();
        adjustSubDelay(0.1);
      } else if (e.key === ',' || e.key === '.') {
        const vid = videoRef.current;
        if (vid && vid.paused) {
          e.preventDefault();
          const step = e.key === '.' ? 1 / 24 : -1 / 24;
          const maxTime = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : Infinity;
          const next = Math.max(0, Math.min(maxTime, vid.currentTime + step));
          vid.currentTime = next;
          syncTimelineDom(next);
          mkvEngineRef.current?.onVideoSeeked();
          showOsd(e.key === '.' ? '+1 frame' : '-1 frame');
        }
      } else if (/^[0-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const vid = videoRef.current;
        if (vid && Number.isFinite(vid.duration) && vid.duration > 0) {
          e.preventDefault();
          const pct = Number(e.key) * 10;
          const next = (pct / 100) * vid.duration;
          vid.currentTime = next;
          syncTimelineDom(next, vid.duration);
          syncExternalAudio(true);
          mkvEngineRef.current?.onVideoSeeked();
          showOsd(pct === 0 ? 'Restart · 0:00' : `${pct}% · ${formatTime(next)}`);
        }
      } else if (e.key === '[') {
        e.preventDefault();
        applySpeed(Math.max(0.25, speedRef.current - 0.25));
      } else if (e.key === ']') {
        e.preventDefault();
        applySpeed(Math.min(3, speedRef.current + 0.25));
      } else if (k === 'a') {
        e.preventDefault();
        setFitMode((prev) => {
          const next = FIT_MODES[(FIT_MODES.indexOf(prev) + 1) % FIT_MODES.length] ?? 'contain';
          showOsd(`Aspect: ${FIT_LABELS[next]}`);
          return next;
        });
      } else if (k === 'r') {
        e.preventDefault();
        setDrawerTab('recent');
        setPlaylistOpen((v) => {
          const nextOpen = !v;
          if (nextOpen) {
            void loadRecentFiles().then(setRecentFiles).catch(() => undefined);
          }
          return nextOpen;
        });
      } else if (k === 's') {
        e.preventDefault();
        captureSnapshot();
      } else if (e.key === 'Escape') {
        setOpenMenu('none');
        setPlaylistOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Global drag-and-drop listeners
  useEffect(() => {
    let depth = 0;
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      depth += 1;
      setDraggingFiles(true);
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDraggingFiles(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDraggingFiles(false);
      const dt = e.dataTransfer;
      if (!dt) return;
      const items = dt.items ? Array.from(dt.items) : [];
      const hasHandleApi = items.some(
        (it) => it.kind === 'file' && typeof (it as DataTransferItemWithHandle).getAsFileSystemHandle === 'function',
      );
      if (hasHandleApi) {
        void (async () => {
          const entries: IngestEntry[] = [];
          for (const item of items) {
            if (item.kind !== 'file') continue;
            const handleFn = (item as DataTransferItemWithHandle).getAsFileSystemHandle;
            if (typeof handleFn === 'function') {
              try {
                const handle = await handleFn.call(item);
                if (handle && typeof handle.getFile === 'function') {
                  const file = await handle.getFile();
                  entries.push({ file, handle });
                  continue;
                }
              } catch {
                // Fall back to getAsFile below
              }
            }
            const fallbackFile = item.getAsFile();
            if (fallbackFile) entries.push({ file: fallbackFile });
          }
          if (entries.length > 0) {
            await ingestEntries(entries);
          }
        })();
        return;
      }
      if (dt.files?.length) {
        void ingestFiles(dt.files);
      }
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  const subtitleOptions = useMemo(
    () => buildSubtitleOptions(),
    [subTracks, mkvMeta, activeSubId, nativeSubCount],
  );
  const audioOptions = useMemo(
    () => buildAudioOptions(),
    [mkvMeta, audioTracks, extAudioTracks, activeAudioId],
  );
  const hasAnySubActive = subtitleOptions.some((s) => s.active);
  const progressRatio =
    duration > 0 ? Math.max(0, Math.min(1, currentTimeRef.current / duration)) : 0;
  const volPct = Math.round((muted ? 0 : volume) * 100);

  return (
    <div
      class={`fp-player-shell ${activeItem && !hudVisible && !paused ? 'cursor-hidden' : ''}`}
      onClick={() => {
        mkvEngineRef.current?.resumeAudio();
        setOpenMenu('none');
      }}
    >
      {/* Hidden native file pickers */}
      <input
        ref={mediaInputRef}
        type="file"
        multiple
        hidden
        accept="video/*,audio/*,.mkv,.mp4,.webm,.mov,.m4v,.mp3,.flac,.wav,.m4a,.srt,.vtt,.ass,.ssa"
        onChange={(e) => {
          const files = (e.currentTarget as HTMLInputElement).files;
          if (files?.length) void ingestFiles(files);
          (e.currentTarget as HTMLInputElement).value = '';
        }}
      />
      <input
        ref={subInputRef}
        type="file"
        multiple
        hidden
        accept=".srt,.vtt,.ass,.ssa"
        onChange={(e) => {
          const files = (e.currentTarget as HTMLInputElement).files;
          if (files?.length) void ingestFiles(files);
          (e.currentTarget as HTMLInputElement).value = '';
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        multiple
        hidden
        accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus"
        onChange={(e) => {
          const files = (e.currentTarget as HTMLInputElement).files;
          if (files?.length) addExternalAudioFiles(files);
          (e.currentTarget as HTMLInputElement).value = '';
        }}
      />
      <audio ref={extAudioRef} preload="auto" style={{ display: 'none' }} />

      {draggingFiles && activeItem && (
        <div class="fp-drop-overlay">
          <strong>Drop to open or load subtitles</strong>
          <span>Video, audio, .srt, .vtt, .ass</span>
        </div>
      )}

      <div
        ref={stageRef}
        class={`fp-stage ${hudVisible || paused || floating || openMenu !== 'none' ? 'hud-visible' : ''}`}
        onMouseMove={wakeHud}
        onWheel={(e) => {
          if (!activeItem) return;
          if ((e.target as HTMLElement | null)?.closest('.fp-popover')) return;
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.05 : -0.05;
          applyVolume((mutedRef.current ? 0 : volumeRef.current) + delta, true);
          wakeHud();
        }}
      >
        {!activeItem ? (
          <section class="fp-empty-stage" aria-label="Open local media">
            <header class="fp-empty-bar">
              <div class="fp-empty-brand">
                <img src="/icon/logo-dark.svg" alt="" width={20} height={20} />
                <span class="fp-brand-name">FloatPane</span>
                <span class="fp-brand-sep" aria-hidden="true">/</span>
                <span class="fp-brand-sub">Player</span>
              </div>
              <button
                type="button"
                class="fp-empty-sub-btn"
                onClick={() => subInputRef.current?.click()}
              >
                Load subtitles
              </button>
            </header>

            <div class={`fp-empty-center ${recentFiles.length > 0 ? 'has-recent' : ''}`}>
              <button
                type="button"
                class={`fp-aperture ${draggingFiles ? 'dragging' : ''} ${recentFiles.length > 0 ? 'compact' : ''}`}
                onClick={() => void openMediaPicker()}
                onPointerMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
                  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
                }}
              >
                <div class="fp-aperture-left">
                  <span class="fp-aperture-play" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />
                    </svg>
                  </span>
                  <div class="fp-aperture-copy">
                    <span class="fp-aperture-title">
                      {draggingFiles ? 'Drop to play' : 'Drop a video or audio file'}
                    </span>
                    <span class="fp-aperture-hint">
                      {draggingFiles
                        ? 'Video, audio, or external subtitles'
                        : 'MKV, MP4, FLAC, or subtitles · select multiple to queue'}
                    </span>
                  </div>
                </div>
                <span class="fp-aperture-cta" aria-hidden="true">
                  <span>Browse</span>
                  <kbd class="fp-keycap">{isMacOS() ? '⌘O' : 'Ctrl+O'}</kbd>
                </span>
              </button>

              {recentFiles.length > 0 && (
                <section class="fp-recent-panel" aria-label="Recent media">
                  <div class="fp-recent-head">
                    <span class="fp-recent-label">
                      Recent <span class="fp-recent-count">{recentFiles.length}</span>
                    </span>
                    <button type="button" class="fp-recent-clear" onClick={handleClearRecent}>
                      Clear
                    </button>
                  </div>
                  <div class="fp-recent-list">
                    {recentFiles.map((rec) => {
                      const queueOrder = selectedRecentKeys.indexOf(rec.key);
                      const isSelectedForQueue = queueOrder !== -1;
                      const pct =
                        rec.duration && rec.duration > 0 && rec.lastTime
                          ? Math.max(2, Math.min(100, Math.round((rec.lastTime / rec.duration) * 100)))
                          : 0;
                      const metaParts: string[] = [];
                      if (rec.duration && rec.duration > 0) {
                        metaParts.push(
                          rec.lastTime && rec.lastTime > 12
                            ? `${formatTime(rec.lastTime)} / ${formatTime(rec.duration)}`
                            : formatTime(rec.duration),
                        );
                      }
                      if (rec.size) metaParts.push(formatBytes(rec.size));
                      if (rec.audioLabel) metaParts.push(rec.audioLabel);
                      if (rec.subtitleLabel) {
                        metaParts.push(
                          rec.subtitleLabel === 'Off' ? 'Subs Off' : `CC ${rec.subtitleLabel}`,
                        );
                      }
                      return (
                        <div
                          key={rec.key}
                          class={`fp-recent-row ${isSelectedForQueue ? 'queued' : ''}`}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            if (selectedRecentKeys.length > 0) {
                              toggleSelectRecentForQueue(rec.key);
                            } else {
                              void openRecentRecord(rec);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              if (selectedRecentKeys.length > 0) {
                                toggleSelectRecentForQueue(rec.key);
                              } else {
                                void openRecentRecord(rec);
                              }
                            }
                          }}
                        >
                          <div class="fp-recent-thumb">
                            {rec.thumbnail ? (
                              <img src={rec.thumbnail} alt="" />
                            ) : rec.isAudioOnly ? (
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                                <path d="M9 18V5l12-2v13" />
                                <circle cx="6" cy="18" r="3" />
                                <circle cx="18" cy="16" r="3" />
                              </svg>
                            ) : (
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />
                              </svg>
                            )}
                            {pct > 0 && (
                              <span class="fp-recent-prog" aria-hidden="true">
                                <span style={{ width: `${pct}%` }} />
                              </span>
                            )}
                          </div>
                          <div class="fp-recent-info">
                            {renderRevealName(rec.name)}
                            <div class="fp-recent-meta">{metaParts.join(' · ') || 'Local media'}</div>
                          </div>
                          <div class="fp-recent-actions">
                            <button
                              type="button"
                              class={`fp-queue-add-btn ${isSelectedForQueue ? 'selected' : ''}`}
                              aria-label={
                                isSelectedForQueue
                                  ? `Remove ${rec.name} from queue selection`
                                  : `Add ${rec.name} to queue`
                              }
                              aria-pressed={isSelectedForQueue}
                              title={isSelectedForQueue ? `Queued #${queueOrder + 1}` : 'Add to queue'}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelectRecentForQueue(rec.key);
                              }}
                            >
                              {isSelectedForQueue ? queueOrder + 1 : '+'}
                            </button>
                            <button
                              type="button"
                              class="fp-remove-btn fp-recent-del"
                              aria-label={`Remove ${rec.name} from recent`}
                              title="Remove from recent"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveRecent(rec.key);
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {selectedRecentKeys.length > 0 && (
                    <div class="fp-queue-stage-bar">
                      <span class="fp-queue-stage-count">
                        {selectedRecentKeys.length} file{selectedRecentKeys.length === 1 ? '' : 's'} queued
                      </span>
                      <div class="fp-queue-stage-actions">
                        <button
                          type="button"
                          class="fp-recent-clear"
                          onClick={() => setSelectedRecentKeys([])}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          class="fp-queue-play-btn"
                          onClick={() => void playSelectedRecentQueue()}
                        >
                          Play Queue
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>

            <footer class="fp-empty-foot">
              <span class="fp-formats">MP4 · MKV · WEBM · MOV · MP3 · FLAC · SRT · VTT · ASS</span>
              <div class="fp-shortcuts" aria-label="Keyboard shortcuts">
                <span><kbd>Space</kbd>Play</span>
                <span><kbd>↑↓</kbd>Vol</span>
                <span><kbd>V</kbd>Sub</span>
                <span><kbd>B</kbd>Audio</span>
                <span><kbd>P</kbd>PiP</span>
                <span><kbd>F</kbd>Full</span>
              </div>
            </footer>
          </section>
        ) : (
          <>
            <video
              ref={videoRef}
              class={`fp-video fit-${fitMode}`}
              src={activeItem.url}
              autoPlay
              loop={loop}
              playsInline
              onClick={(e) => {
                e.stopPropagation();
                if (openMenu !== 'none') {
                  setOpenMenu('none');
                  return;
                }
                togglePlay();
              }}
              onDblClick={toggleFullscreen}
              onLoadedMetadata={(e) => {
                const vid = e.currentTarget as ExtendedMediaElement;
                const dur = Number.isFinite(vid.duration) ? vid.duration : 0;
                durationRef.current = dur;
                setDuration(dur);
                vid.playbackRate = speed;
                applyVolume(mutedRef.current ? 0 : volumeRef.current, false);
                syncNativeTracks();

                // Restore remembered audio & subtitle tracks for non-MKV files (last 10 files)
                if (!mkvMetaRef.current) {
                  const savedPref = readFileTrackPreference(activeItem, true);
                  if (savedPref?.audio) {
                    if (vid.audioTracks && vid.audioTracks.length > 0) {
                      const nativeAudioList: Array<{
                        id: string;
                        index: number;
                        lang?: string;
                        label?: string;
                      }> = [];
                      for (let i = 0; i < vid.audioTracks.length; i += 1) {
                        const t = vid.audioTracks[i];
                        if (!t) continue;
                        nativeAudioList.push({
                          id: `native-${i}`,
                          index: i,
                          lang: t.language || undefined,
                          label: t.label || t.language || `Audio Track ${i + 1}`,
                        });
                      }
                      const matchedAudio = matchSavedTrack(nativeAudioList, savedPref.audio, (t) => t);
                      if (matchedAudio) {
                        for (let i = 0; i < vid.audioTracks.length; i += 1) {
                          const t = vid.audioTracks[i];
                          if (t) t.enabled = i === matchedAudio.index;
                        }
                        activeAudioIdRef.current = matchedAudio.id;
                        setActiveAudioId(matchedAudio.id);
                        syncNativeTracks();
                      }
                    } else if (extAudioTracksRef.current.length > 0) {
                      const matchedExt = matchSavedTrack(
                        extAudioTracksRef.current,
                        savedPref.audio,
                        (t) => ({ id: t.id, label: t.label }),
                      );
                      if (matchedExt) {
                        selectAudioTrackById(matchedExt.id, false);
                      }
                    }
                  }

                  if (savedPref && 'subtitle' in savedPref) {
                    if (savedPref.subtitle === null) {
                      activeSubIdRef.current = null;
                      setActiveSubId(null);
                      if (vid.textTracks) {
                        for (let i = 0; i < vid.textTracks.length; i += 1) {
                          const t = vid.textTracks[i];
                          if (t && !isSyntheticPipTrack(t)) t.mode = 'disabled';
                        }
                      }
                    } else if (savedPref.subtitle) {
                      const matchedExtSub = matchSavedTrack(
                        subTracksRef.current,
                        savedPref.subtitle,
                        (t) => ({ id: t.id, label: t.label }),
                      );
                      if (matchedExtSub) {
                        activeSubIdRef.current = matchedExtSub.id;
                        setActiveSubId(matchedExtSub.id);
                      } else if (vid.textTracks) {
                        const nativeSubs: Array<{
                          id: string;
                          index: number;
                          lang?: string;
                          label?: string;
                        }> = [];
                        for (let i = 0; i < vid.textTracks.length; i += 1) {
                          const t = vid.textTracks[i];
                          if (!t || isSyntheticPipTrack(t)) continue;
                          if (t.kind !== 'subtitles' && t.kind !== 'captions') continue;
                          nativeSubs.push({
                            id: `native-${i}`,
                            index: i,
                            lang: t.language || undefined,
                            label: t.label || t.language || `Embedded Track ${i + 1}`,
                          });
                        }
                        const matchedNativeSub = matchSavedTrack(
                          nativeSubs,
                          savedPref.subtitle,
                          (t) => t,
                        );
                        if (matchedNativeSub) {
                          activeSubIdRef.current = matchedNativeSub.id;
                          setActiveSubId(matchedNativeSub.id);
                          for (let i = 0; i < vid.textTracks.length; i += 1) {
                            const t = vid.textTracks[i];
                            if (t && !isSyntheticPipTrack(t)) {
                              t.mode = i === matchedNativeSub.index ? 'showing' : 'disabled';
                            }
                          }
                        }
                      }
                    }
                  }
                }

                const saved = readResumeTime(activeItem);
                if (saved > 12 && dur > 30 && saved < dur - 20) {
                  vid.currentTime = saved;
                  lastDisplayedSecRef.current = -1;
                  syncTimelineDom(saved, dur);
                  showOsd(`Resumed at ${formatTime(saved)} · Press 0 to restart`);
                } else {
                  lastDisplayedSecRef.current = -1;
                  syncTimelineDom(vid.currentTime, dur);
                }
                if (dur > 0) {
                  void upsertRecentFile({
                    name: activeItem.name,
                    size: activeItem.size,
                    duration: dur,
                    lastTime: saved > 12 ? saved : 0,
                  }).then(setRecentFiles);
                }
              }}
              onTimeUpdate={(e) => {
                const vid = e.currentTarget as HTMLVideoElement;
                const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : durationRef.current;
                syncTimelineDom(vid.currentTime, dur);
                syncExternalAudio(false);
                if (vid.currentTime >= 1.2) {
                  captureThumbnailForRecent(vid, activeItem);
                }
                const now = Date.now();
                if (now - lastResumeSaveRef.current > 15_000) {
                  lastResumeSaveRef.current = now;
                  saveResumeTime(activeItem, vid.currentTime, vid.duration);
                  if (Number.isFinite(vid.duration) && vid.duration > 0) {
                    void upsertRecentFile({
                      name: activeItem.name,
                      size: activeItem.size,
                      duration: vid.duration,
                      lastTime:
                        vid.currentTime < 12 || vid.duration - vid.currentTime < 15
                          ? 0
                          : Math.floor(vid.currentTime),
                    }).then((list) => {
                      if (playlistOpenRef.current) setRecentFiles(list);
                    });
                  }
                }
              }}
              onPlay={() => {
                setPaused(false);
                boostRef.current?.resume();
                syncExternalAudio(true);
                mkvEngineRef.current?.onVideoPlay();
                wakeHud();
              }}
              onPause={(e) => {
                setPaused(true);
                syncExternalAudio(false);
                mkvEngineRef.current?.onVideoPause();
                const vid = e.currentTarget as HTMLVideoElement;
                saveResumeTime(activeItem, vid.currentTime, vid.duration);
                captureThumbnailForRecent(vid, activeItem);
                if (Number.isFinite(vid.duration) && vid.duration > 0) {
                  void upsertRecentFile({
                    name: activeItem.name,
                    size: activeItem.size,
                    duration: vid.duration,
                    lastTime:
                      vid.currentTime < 12 || vid.duration - vid.currentTime < 15
                        ? 0
                        : Math.floor(vid.currentTime),
                  }).then(setRecentFiles);
                }
                setHudVisible(true);
              }}
              onWaiting={() => mkvEngineRef.current?.onVideoPause()}
              onPlaying={() => mkvEngineRef.current?.onVideoPlay()}
              onSeeked={() => {
                syncExternalAudio(true);
                mkvEngineRef.current?.onVideoSeeked();
              }}
              onRateChange={() => {
                syncExternalAudio(false);
                mkvEngineRef.current?.onVideoRateChange();
              }}
              onEnded={(e) => {
                mkvEngineRef.current?.onVideoPause();
                const vid = e.currentTarget as HTMLVideoElement;
                saveResumeTime(activeItem, vid.duration, vid.duration);
                if (Number.isFinite(vid.duration) && vid.duration > 0) {
                  void upsertRecentFile({
                    name: activeItem.name,
                    size: activeItem.size,
                    duration: vid.duration,
                    lastTime: 0,
                  }).then(setRecentFiles);
                }
                if (!loop && playlist.length > 1) {
                  playNextInQueue();
                }
              }}
              onError={() => {
                setErrorMsg(
                  'Your browser could not decode this file or audio codec (e.g., AC-3/DTS in MKV). Standard H.264/VP9/AV1 with AAC/Opus/MP3 play natively.',
                );
              }}
            />

            {activeItem.isAudioOnly && (
              <div class="fp-audio-card">
                <div class="fp-audio-disc">
                  <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                    <path d="M9 18V5l12-2v13" />
                    <circle cx="6" cy="18" r="3" />
                    <circle cx="18" cy="16" r="3" />
                  </svg>
                </div>
                <div class="fp-audio-name">{activeItem.name}</div>
              </div>
            )}

            {/* Minimal Top HUD */}
            <header class="fp-top-hud" onClick={(e) => e.stopPropagation()}>
              <div class="fp-top-left">
                <img src="/icon/logo-dark.svg" alt="FloatPane" />
                <span class="fp-file-title" title={activeItem.name}>
                  {activeItem.name}
                </span>
              </div>
              <div class="fp-top-right">
                <button
                  type="button"
                  class="fp-icon-btn"
                  aria-label="Open media files"
                  title={`Add files to queue (${isMacOS() ? '⌘O' : 'Ctrl+O'})`}
                  onClick={() => void openMediaPicker(false)}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                </button>
                <button
                  type="button"
                  class={`fp-icon-btn fp-queue-toggle ${playlistOpen ? 'open' : ''}`}
                  aria-label="Queue and recent files"
                  title="Queue & Recent (R)"
                  onClick={() => {
                    if (!playlistOpen) {
                      setDrawerTab(playlist.length > 1 ? 'queue' : 'recent');
                      void loadRecentFiles().then(setRecentFiles).catch(() => undefined);
                    }
                    setPlaylistOpen((v) => !v);
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <line x1="4" y1="7" x2="20" y2="7" />
                    <line x1="4" y1="12" x2="20" y2="12" />
                    <line x1="4" y1="17" x2="14" y2="17" />
                  </svg>
                  {playlist.length > 1 && <span class="fp-queue-count-badge">{playlist.length}</span>}
                </button>
              </div>
            </header>

            {/* Transient OSD pill */}
            <div class={`fp-osd ${osdVisible ? 'on' : ''}`} role="status" aria-live="polite">
              {osdText}
            </div>

            {errorMsg && (
              <div class="fp-error-banner" role="alert">
                <span>{errorMsg}</span>
                <button type="button" onClick={() => setErrorMsg(null)} aria-label="Dismiss">
                  ✕
                </button>
              </div>
            )}

            {floating && (
              <div class="fp-pip-placeholder" onClick={() => void closeFramelessPiP()}>
                <strong>Playing in Picture-in-Picture</strong>
                <span>Click anywhere to return</span>
              </div>
            )}

            {/* Tactile Center Play/Pause Burst */}
            {burstIcon && (
              <div key={burstIcon.id} class="fp-center-burst" aria-hidden="true">
                {burstIcon.kind === 'play' ? (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M7 4.8v14.4a1 1 0 0 0 1.52.85l11.4-7.2a1 1 0 0 0 0-1.7L8.52 3.95A1 1 0 0 0 7 4.8z" />
                  </svg>
                ) : (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="6" y="4" width="4" height="16" rx="1.2" />
                    <rect x="14" y="4" width="4" height="16" rx="1.2" />
                  </svg>
                )}
              </div>
            )}

            {/* Live Parsed Subtitles Overlay */}
            {activeCueText && !floating && (
              <div class="fp-subtitle-stage" aria-live="polite">
                <span
                  class="fp-subtitle-pill"
                  style={{ fontSize: `${Math.max(14, settings.captionFontSize + 4)}px` }}
                >
                  {activeCueText}
                </span>
              </div>
            )}

            {/* Clean Minimal Bottom Controls */}
            <div class="fp-bottom-hud" onClick={(e) => e.stopPropagation()}>
              {/* Pointer-Capture Drag Scrubber (ref-driven compositor updates, zero full-tree re-renders) */}
              <div
                ref={seekWrapRef}
                class={`fp-seek-wrap ${scrubbing ? 'scrubbing' : ''}`}
                role="slider"
                aria-label="Seek timeline"
                aria-valuemin={0}
                aria-valuemax={Math.round(duration)}
                aria-valuenow={Math.round(currentTimeRef.current)}
                onPointerEnter={(e) => {
                  seekRectRef.current = e.currentTarget.getBoundingClientRect();
                }}
                onPointerDown={(e) => {
                  if (!videoRef.current || durationRef.current <= 0) return;
                  e.preventDefault();
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  scrubbingRef.current = true;
                  setScrubbing(true);
                  mkvEngineRef.current?.onVideoPause();
                  const rect = e.currentTarget.getBoundingClientRect();
                  seekRectRef.current = rect;
                  applySeekPointerAt(e.clientX, rect);
                }}
                onPointerMove={(e) => {
                  if (durationRef.current <= 0) return;
                  if (!seekRectRef.current || seekRectRef.current.width <= 0) {
                    seekRectRef.current = e.currentTarget.getBoundingClientRect();
                  }
                  pendingHoverXRef.current = e.clientX;
                  if (scrubRafRef.current === null) {
                    scrubRafRef.current = requestAnimationFrame(() => {
                      scrubRafRef.current = null;
                      const x = pendingHoverXRef.current;
                      const rect = seekRectRef.current;
                      if (x !== null && rect) {
                        applySeekPointerAt(x, rect);
                      }
                    });
                  }
                }}
                onPointerUp={(e) => {
                  if (!scrubbingRef.current) return;
                  e.currentTarget.releasePointerCapture?.(e.pointerId);
                  scrubbingRef.current = false;
                  setScrubbing(false);
                  hideSeekTip();
                  mkvEngineRef.current?.onVideoSeeked();
                  syncExternalAudio(true);
                }}
                onPointerCancel={(e) => {
                  if (!scrubbingRef.current) return;
                  e.currentTarget.releasePointerCapture?.(e.pointerId);
                  scrubbingRef.current = false;
                  setScrubbing(false);
                  hideSeekTip();
                  mkvEngineRef.current?.onVideoSeeked();
                }}
                onPointerLeave={() => {
                  seekRectRef.current = null;
                  if (!scrubbingRef.current) hideSeekTip();
                }}
              >
                <span ref={seekTipRef} class="fp-seek-tip" aria-hidden="true" />
                <div class="fp-seek-track">
                  <div
                    ref={seekFillRef}
                    class="fp-seek-fill"
                    style={{ transform: `scaleX(${progressRatio})` }}
                  />
                </div>
                <span
                  ref={seekThumbPosRef}
                  class="fp-seek-thumb-pos"
                  style={{ transform: `translateX(${progressRatio * 100}%)` }}
                  aria-hidden="true"
                >
                  <span class="fp-seek-thumb" />
                </span>
              </div>

              <div class="fp-ctrl-row">
                <div class="fp-ctrl-group">
                  <button
                    type="button"
                    class="fp-icon-btn fp-play-btn"
                    aria-label={paused ? 'Play' : 'Pause'}
                    title="Play / Pause (Space)"
                    onClick={togglePlay}
                  >
                    {paused ? (
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M7 4.8v14.4a1 1 0 0 0 1.52.85l11.4-7.2a1 1 0 0 0 0-1.7L8.52 3.95A1 1 0 0 0 7 4.8z" />
                      </svg>
                    ) : (
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                        <rect x="6" y="4" width="4" height="16" rx="1.2" />
                        <rect x="14" y="4" width="4" height="16" rx="1.2" />
                      </svg>
                    )}
                  </button>

                  {playlist.length > 1 && (
                    <>
                      <button
                        type="button"
                        class="fp-icon-btn"
                        aria-label="Previous file"
                        title="Previous in queue (Shift+P)"
                        disabled={activeIndex <= 0}
                        onClick={playPrevInQueue}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                          <rect x="4" y="5" width="2.5" height="14" rx="1" />
                          <polygon points="19 5 9 12 19 19 19 5" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        class="fp-icon-btn"
                        aria-label="Next file"
                        title="Next in queue (Shift+N)"
                        disabled={!shuffle && activeIndex >= playlist.length - 1}
                        onClick={playNextInQueue}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="5 5 15 12 5 19 5 5" />
                          <rect x="17.5" y="5" width="2.5" height="14" rx="1" />
                        </svg>
                      </button>
                    </>
                  )}

                  {/* Volume 0-200% */}
                  <div class="fp-vol-cluster">
                    <button
                      type="button"
                      class="fp-icon-btn"
                      aria-label={muted ? 'Unmute' : 'Mute'}
                      title="Mute / Unmute (M)"
                      onClick={toggleMute}
                    >
                      {muted || volPct === 0 ? (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
                          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                          <line x1="23" y1="9" x2="17" y2="15" />
                          <line x1="17" y1="9" x2="23" y2="15" />
                        </svg>
                      ) : (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
                          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                          {volPct > 100 && <path d="M19.07 4.93a10 10 0 0 1 0 14.14" stroke="#fbbf24" />}
                        </svg>
                      )}
                    </button>
                    <input
                      type="range"
                      class={`fp-vol-range ${volPct > 100 ? 'boosted' : ''}`}
                      aria-label="Volume (0 to 200 percent)"
                      min="0"
                      max="2"
                      step="0.05"
                      value={muted ? 0 : volume}
                      style={{ '--vol-pct': `${Math.min(100, (volPct / 200) * 100)}%` } as Record<string, string>}
                      onInput={(e) => applyVolume(Number((e.currentTarget as HTMLInputElement).value), false)}
                      onChange={(e) => applyVolume(Number((e.currentTarget as HTMLInputElement).value), false)}
                    />
                    <span class={`fp-vol-readout ${volPct > 100 ? 'boosted' : ''}`}>{volPct}%</span>
                  </div>

                  <span class="fp-time">
                    <span ref={timeCurRef}>{formatTime(currentTimeRef.current)}</span>{' '}
                    <span class="fp-time-sep">/</span> {formatTime(duration)}
                  </span>
                </div>

                <div class="fp-ctrl-group">
                  {/* Audio Track Selector */}
                  <div class="fp-menu-anchor">
                    <button
                      type="button"
                      class={`fp-icon-btn ${openMenu === 'audio' ? 'open' : ''}`}
                      aria-label="Audio tracks"
                      title="Audio tracks (B)"
                      onClick={() => setOpenMenu((m) => (m === 'audio' ? 'none' : 'audio'))}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
                        <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                        <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
                      </svg>
                    </button>
                    {openMenu === 'audio' && (
                      <div class="fp-popover">
                        <div class="fp-popover-title">
                          Audio ({audioOptions.length})
                        </div>
                        {audioOptions.map((track) => (
                          <button
                            key={track.id}
                            type="button"
                            class={`fp-menu-item ${track.active ? 'active' : ''}`}
                            onClick={() => selectAudioTrackById(track.id)}
                          >
                            <span class="left">
                              <span class="label">{track.label}</span>
                            </span>
                            <span class="right">
                              {track.lang && <span class="fp-menu-badge">{track.lang}</span>}
                              {track.active && (
                                <svg class="fp-menu-check" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                              )}
                            </span>
                          </button>
                        ))}
                        {(isUsingExternalAudio() || isUsingMkvAudio()) && (
                          <>
                            <div class="fp-menu-divider" />
                            <div class="fp-delay-row">
                              <span>Sync {audioDelay >= 0 ? `+${audioDelay.toFixed(1)}s` : `${audioDelay.toFixed(1)}s`}</span>
                              <div class="fp-delay-btns">
                                <button type="button" class="fp-delay-btn" onClick={() => adjustAudioDelay(-0.5)}>
                                  -0.5
                                </button>
                                <button
                                  type="button"
                                  class="fp-delay-btn"
                                  onClick={() => {
                                    setAudioDelay(0);
                                    audioDelayRef.current = 0;
                                    syncExternalAudio(true);
                                    mkvEngineRef.current?.setAudioDelay(0);
                                    showOsd('Audio sync 0.0s');
                                  }}
                                >
                                  0
                                </button>
                                <button type="button" class="fp-delay-btn" onClick={() => adjustAudioDelay(0.5)}>
                                  +0.5
                                </button>
                              </div>
                            </div>
                          </>
                        )}
                        <div class="fp-menu-divider" />
                        <button
                          type="button"
                          class="fp-menu-item"
                          onClick={() => {
                            setOpenMenu('none');
                            audioInputRef.current?.click();
                          }}
                        >
                          <span class="left">
                            <span class="label">+ Load audio file…</span>
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Subtitle Track Picker */}
                  <div class="fp-menu-anchor">
                    <button
                      type="button"
                      class={`fp-icon-btn ${openMenu === 'subs' ? 'open' : ''}`}
                      aria-label="Subtitle tracks"
                      title="Subtitles (V)"
                      onClick={() => setOpenMenu((m) => (m === 'subs' ? 'none' : 'subs'))}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
                        <rect x="2" y="4" width="20" height="16" rx="3" />
                        <path d="M10 9.5a2.5 2.5 0 1 0 0 5M17 9.5a2.5 2.5 0 1 0 0 5" />
                      </svg>
                    </button>
                    {openMenu === 'subs' && (
                      <div class="fp-popover">
                        <div class="fp-popover-title">
                          Subtitles ({subtitleOptions.length})
                        </div>
                        <button
                          type="button"
                          class={`fp-menu-item ${!hasAnySubActive ? 'active' : ''}`}
                          onClick={() => {
                            selectSubtitleTrack(null);
                            setOpenMenu('none');
                          }}
                        >
                          <span class="left">
                            <span class="label">Off</span>
                          </span>
                          {!hasAnySubActive && (
                            <span class="right">
                              <svg class="fp-menu-check" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            </span>
                          )}
                        </button>
                        {subtitleOptions.map((track) => (
                          <button
                            key={track.id}
                            type="button"
                            class={`fp-menu-item ${track.active ? 'active' : ''}`}
                            onClick={() => {
                              selectSubtitleTrack(track.id);
                              setOpenMenu('none');
                            }}
                          >
                            <span class="left">
                              <span class="label">{track.label}</span>
                            </span>
                            <span class="right">
                              {track.lang && <span class="fp-menu-badge">{track.lang}</span>}
                              {track.active && (
                                <svg class="fp-menu-check" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                              )}
                            </span>
                          </button>
                        ))}
                        <div class="fp-menu-divider" />
                        <div class="fp-delay-row">
                          <span>Sync {subDelay >= 0 ? `+${subDelay.toFixed(1)}s` : `${subDelay.toFixed(1)}s`}</span>
                          <div class="fp-delay-btns">
                            <button type="button" class="fp-delay-btn" onClick={() => adjustSubDelay(-0.5)}>
                              -0.5
                            </button>
                            <button type="button" class="fp-delay-btn" onClick={() => { setSubDelay(0); showOsd('Sub delay 0.0s'); }}>
                              0
                            </button>
                            <button type="button" class="fp-delay-btn" onClick={() => adjustSubDelay(0.5)}>
                              +0.5
                            </button>
                          </div>
                        </div>
                        <div class="fp-menu-divider" />
                        <button
                          type="button"
                          class="fp-menu-item"
                          onClick={() => {
                            setOpenMenu('none');
                            subInputRef.current?.click();
                          }}
                        >
                          <span class="left">
                            <span class="label">+ Load subtitle file…</span>
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* More Playback Options (Speed, Aspect, Loop, Snapshot) */}
                  <div class="fp-menu-anchor">
                    <button
                      type="button"
                      class={`fp-icon-btn ${openMenu === 'more' ? 'open' : ''}`}
                      aria-label="Playback options"
                      title="Speed, aspect, loop & frame capture"
                      onClick={() => setOpenMenu((m) => (m === 'more' ? 'none' : 'more'))}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                        <circle cx="5" cy="12" r="1.7" />
                        <circle cx="12" cy="12" r="1.7" />
                        <circle cx="19" cy="12" r="1.7" />
                      </svg>
                    </button>
                    {openMenu === 'more' && (() => {
                      const speedOptions = settings.speedPresets.length
                        ? settings.speedPresets
                        : [0.5, 1, 1.25, 1.5, 2];
                      const speedIdx = Math.max(
                        0,
                        speedOptions.findIndex((p) => Math.abs(speed - p) < 0.01),
                      );
                      const fitIdx = Math.max(0, FIT_MODES.indexOf(fitMode));
                      return (
                      <div class="fp-popover fp-popover-more">
                        <div class="fp-more-group">
                          <span class="fp-more-label">Speed</span>
                          <div
                            class="fp-seg-row"
                            style={{
                              '--seg-count': String(speedOptions.length),
                              '--seg-idx': String(speedIdx),
                            } as Record<string, string>}
                          >
                            <span class="fp-seg-thumb" aria-hidden="true" />
                            {speedOptions.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                class={`fp-seg-opt ${Math.abs(speed - preset) < 0.01 ? 'active' : ''}`}
                                onClick={() => applySpeed(preset)}
                              >
                                {preset}×
                              </button>
                            ))}
                          </div>
                        </div>

                        <div class="fp-more-group">
                          <span class="fp-more-label">Aspect</span>
                          <div
                            class="fp-seg-row"
                            style={{
                              '--seg-count': String(FIT_MODES.length),
                              '--seg-idx': String(fitIdx),
                            } as Record<string, string>}
                          >
                            <span class="fp-seg-thumb" aria-hidden="true" />
                            {FIT_MODES.map((mode) => (
                              <button
                                key={mode}
                                type="button"
                                class={`fp-seg-opt ${fitMode === mode ? 'active' : ''}`}
                                onClick={() => {
                                  setFitMode(mode);
                                  showOsd(`Aspect: ${FIT_LABELS[mode]}`);
                                }}
                              >
                                {FIT_LABELS[mode]}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div class="fp-menu-divider" />

                        <button
                          type="button"
                          class="fp-menu-item"
                          role="switch"
                          aria-checked={loop}
                          onClick={() => {
                            setLoop((prev) => {
                              showOsd(!prev ? 'Loop On' : 'Loop Off');
                              return !prev;
                            });
                          }}
                        >
                          <span class="label">Loop playback</span>
                          <span class={`fp-mini-switch ${loop ? 'on' : ''}`} aria-hidden="true">
                            <span class="fp-mini-thumb" />
                          </span>
                        </button>

                        <button
                          type="button"
                          class="fp-menu-item"
                          onClick={() => {
                            setOpenMenu('none');
                            captureSnapshot();
                          }}
                        >
                          <span class="label">Save frame as PNG</span>
                          <span class="fp-menu-badge">S</span>
                        </button>
                      </div>
                      );
                    })()}
                  </div>

                  {/* Frameless Picture-in-Picture (Only PiP Mode) */}
                  <button
                    type="button"
                    class={`fp-icon-btn ${floating ? 'open' : ''}`}
                    aria-label={floating ? 'Exit Picture-in-Picture' : 'Picture-in-Picture'}
                    title="Frameless Picture-in-Picture (P)"
                    onClick={() => void toggleFramelessPiP()}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
                      <rect x="11.5" y="10.5" width="7.5" height="6" rx="1.2" fill="currentColor" stroke="none" />
                    </svg>
                  </button>

                  {/* Fullscreen */}
                  <button
                    type="button"
                    class="fp-icon-btn"
                    aria-label="Fullscreen"
                    title="Fullscreen (F)"
                    onClick={toggleFullscreen}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
                      <polyline points="15 3 21 3 21 9" />
                      <polyline points="9 21 3 21 3 15" />
                      <line x1="21" y1="3" x2="14" y2="10" />
                      <line x1="3" y1="21" x2="10" y2="14" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* VLC-style Floating Rounded Expandable Library Drawer (Queue & Recent) */}
      {playlistOpen && activeItem && (
        <aside
          ref={drawerRef}
          class={`fp-playlist ${drawerExpanded ? 'expanded' : ''} ${drawerResizing ? 'resizing' : ''}`}
          style={drawerWidth !== null ? ({ '--drawer-w': `${drawerWidth}px` } as Record<string, string>) : undefined}
          aria-label="Media library"
          onClick={(e) => e.stopPropagation()}
        >
          <div
            class="fp-drawer-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize media library drawer"
            title="Drag to resize drawer"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const startW = drawerRef.current?.getBoundingClientRect().width || 324;
              drawerDragRef.current = { startX: e.clientX, startW };
              setDrawerResizing(true);
              e.currentTarget.setPointerCapture?.(e.pointerId);
            }}
            onPointerMove={(e) => {
              const drag = drawerDragRef.current;
              if (!drag) return;
              const maxW = Math.min(540, Math.round(window.innerWidth * 0.56));
              const nextW = Math.max(280, Math.min(maxW, Math.round(drag.startW + (drag.startX - e.clientX))));
              setDrawerWidth(nextW);
              setDrawerExpanded(nextW >= 400);
            }}
            onPointerUp={(e) => {
              if (!drawerDragRef.current) return;
              drawerDragRef.current = null;
              setDrawerResizing(false);
              e.currentTarget.releasePointerCapture?.(e.pointerId);
            }}
            onPointerCancel={(e) => {
              if (!drawerDragRef.current) return;
              drawerDragRef.current = null;
              setDrawerResizing(false);
              e.currentTarget.releasePointerCapture?.(e.pointerId);
            }}
          />
          <div class="fp-playlist-head">
            <button
              type="button"
              class="fp-drawer-expand-btn"
              aria-label={drawerExpanded ? 'Collapse drawer width' : 'Expand drawer width'}
              aria-expanded={drawerExpanded}
              title={drawerExpanded ? 'Compact drawer' : 'Expand drawer'}
              onClick={() => {
                setDrawerWidth(null);
                setDrawerExpanded((prev) => {
                  const next = !prev;
                  showOsd(next ? 'Drawer expanded' : 'Drawer compact');
                  return next;
                });
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <div
              class="fp-seg-row fp-drawer-tabs"
              style={{
                '--seg-count': '2',
                '--seg-idx': drawerTab === 'queue' ? '0' : '1',
              } as Record<string, string>}
            >
              <span class="fp-seg-thumb" aria-hidden="true" />
              <button
                type="button"
                class={`fp-seg-opt ${drawerTab === 'queue' ? 'active' : ''}`}
                onClick={() => setDrawerTab('queue')}
              >
                Queue ({playlist.length})
              </button>
              <button
                type="button"
                class={`fp-seg-opt ${drawerTab === 'recent' ? 'active' : ''}`}
                onClick={() => setDrawerTab('recent')}
              >
                Recent ({recentFiles.length})
              </button>
            </div>
            {drawerTab === 'queue' ? (
              <button type="button" class="fp-pill-btn" onClick={() => void openMediaPicker()}>
                + Add
              </button>
            ) : recentFiles.length > 0 ? (
              <button type="button" class="fp-recent-clear" onClick={handleClearRecent}>
                Clear
              </button>
            ) : null}
          </div>

          {drawerTab === 'queue' ? (
            <>
              <div class="fp-queue-toolbar">
                <button
                  type="button"
                  class={`fp-queue-tool-btn ${shuffle ? 'active' : ''}`}
                  aria-pressed={shuffle}
                  title="Shuffle queue"
                  onClick={() => {
                    setShuffle((prev) => {
                      showOsd(!prev ? 'Shuffle On' : 'Shuffle Off');
                      return !prev;
                    });
                  }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline points="16 3 21 3 21 8" />
                    <line x1="4" y1="20" x2="21" y2="3" />
                    <polyline points="21 16 21 21 16 21" />
                    <line x1="15" y1="15" x2="21" y2="21" />
                    <line x1="4" y1="4" x2="9" y2="9" />
                  </svg>
                  <span>Shuffle</span>
                </button>
                {playlist.length > 1 && (
                  <button
                    type="button"
                    class="fp-recent-clear"
                    onClick={clearUpcomingQueue}
                  >
                    Clear others
                  </button>
                )}
              </div>
              <div class="fp-playlist-list">
                {playlist.map((item, idx) => (
                  <div
                    key={item.id}
                    draggable={playlist.length > 1}
                    class={`fp-playlist-item ${idx === activeIndex ? 'active' : ''} ${dragQueueIdx === idx ? 'dragging' : ''} ${dragOverQueueIdx === idx && dragQueueIdx !== idx ? 'drag-over' : ''}`}
                    role="button"
                    tabIndex={0}
                    onDragStart={(e) => {
                      setDragQueueIdx(idx);
                      if (e.dataTransfer) {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(idx));
                      }
                    }}
                    onDragOver={(e) => {
                      if (dragQueueIdx === null) return;
                      e.preventDefault();
                      setDragOverQueueIdx(idx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragQueueIdx !== null && dragQueueIdx !== idx) {
                        moveQueueItem(dragQueueIdx, idx);
                      }
                      setDragQueueIdx(null);
                      setDragOverQueueIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragQueueIdx(null);
                      setDragOverQueueIdx(null);
                    }}
                    onClick={() => playIndex(idx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') playIndex(idx);
                    }}
                  >
                    <span class="fp-queue-idx" aria-hidden="true">
                      {idx === activeIndex ? '▶' : idx + 1}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      {renderRevealName(item.name)}
                      <div class="fp-playlist-meta-row">
                        <span class="fp-playlist-meta">
                          {item.isAudioOnly ? 'Audio' : 'Video'}
                          {item.size ? ` · ${formatBytes(item.size)}` : ''}
                        </span>
                        <span class="fp-queue-order-btns">
                          {playlist.length > 1 && (
                            <>
                              <button
                                type="button"
                                class="fp-order-btn"
                                aria-label={`Move ${item.name} up`}
                                title="Move up"
                                disabled={idx === 0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moveQueueItem(idx, idx - 1);
                                }}
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                class="fp-order-btn"
                                aria-label={`Move ${item.name} down`}
                                title="Move down"
                                disabled={idx === playlist.length - 1}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moveQueueItem(idx, idx + 1);
                                }}
                              >
                                ↓
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            class="fp-remove-btn"
                            aria-label={`Remove ${item.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeMediaItem(item.id);
                            }}
                          >
                            ✕
                          </button>
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div class="fp-playlist-list">
              {recentFiles.length === 0 ? (
                <div class="fp-drawer-empty">Opened files will appear here.</div>
              ) : (
                recentFiles.map((rec) => {
                  const isCurrent = mediaFileKey(activeItem) === rec.key;
                  const alreadyQueued = playlist.some((i) => mediaFileKey(i) === rec.key);
                  const pct =
                    rec.duration && rec.duration > 0 && rec.lastTime
                      ? Math.max(2, Math.min(100, Math.round((rec.lastTime / rec.duration) * 100)))
                      : 0;
                  const metaParts: string[] = [];
                  if (rec.duration && rec.duration > 0) {
                    metaParts.push(
                      rec.lastTime && rec.lastTime > 12
                        ? `${formatTime(rec.lastTime)} / ${formatTime(rec.duration)}`
                        : formatTime(rec.duration),
                    );
                  }
                  if (rec.audioLabel) metaParts.push(rec.audioLabel);
                  if (rec.subtitleLabel) {
                    metaParts.push(
                      rec.subtitleLabel === 'Off' ? 'Subs Off' : `CC ${rec.subtitleLabel}`,
                    );
                  }
                  return (
                    <div
                      key={rec.key}
                      class={`fp-playlist-item fp-drawer-recent ${isCurrent ? 'active' : ''}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => void openRecentRecord(rec)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void openRecentRecord(rec);
                        }
                      }}
                    >
                      <div class="fp-recent-thumb fp-recent-thumb-sm">
                        {rec.thumbnail ? (
                          <img src={rec.thumbnail} alt="" />
                        ) : rec.isAudioOnly ? (
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
                            <path d="M9 18V5l12-2v13" />
                            <circle cx="6" cy="18" r="3" />
                            <circle cx="18" cy="16" r="3" />
                          </svg>
                        ) : (
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />
                          </svg>
                        )}
                        {pct > 0 && (
                          <span class="fp-recent-prog" aria-hidden="true">
                            <span style={{ width: `${pct}%` }} />
                          </span>
                        )}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        {renderRevealName(rec.name)}
                        <div class="fp-playlist-meta-row">
                          <span class="fp-playlist-meta">
                            {metaParts.join(' · ') || formatBytes(rec.size) || 'Local media'}
                          </span>
                          <span class="fp-queue-order-btns">
                            {!alreadyQueued && (
                              <button
                                type="button"
                                class="fp-queue-add-btn"
                                aria-label={`Add ${rec.name} to queue`}
                                title="Add to queue"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void enqueueRecentRecord(rec);
                                }}
                              >
                                +
                              </button>
                            )}
                            <button
                              type="button"
                              class="fp-remove-btn fp-recent-del"
                              aria-label={`Remove ${rec.name} from recent`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveRecent(rec.key);
                              }}
                            >
                              ✕
                            </button>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
