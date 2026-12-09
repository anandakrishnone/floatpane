import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { DocumentPiPEngine } from '../../core/document-pip';
import { VideoPiPEngine } from '../../core/video-pip';
import { AudioBoostController } from '../../shared/audio-boost';
import {
  classifyMkvAudioBackend,
  isTextSubtitleCodec,
  MkvStreamEngine,
} from '../../shared/mkv-audio-engine';
import { parseMkvMetadata, type MkvMetadata } from '../../shared/mkv-demuxer';
import { getSettings } from '../../shared/storage';
import {
  findActiveCueText,
  isMediaFilename,
  isSubtitleFilename,
  parseSubtitleFile,
  type ParsedSubtitleTrack,
} from '../../shared/subtitles';
import { clampRate, formatTime } from '../../shared/time';
import type {
  AdapterSession,
  AudioTrackOption,
  PiPAction,
  SubtitleTrackOption,
} from '../../types/adapter';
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

export default function App() {
  const [settings, setSettings] = useState<FloatPaneSettings>(DEFAULT_SETTINGS);
  const [playlist, setPlaylist] = useState<LocalMediaItem[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [subTracks, setSubTracks] = useState<ParsedSubtitleTrack[]>([]);
  const [activeSubId, setActiveSubId] = useState<string | null>(null);
  const [subDelay, setSubDelay] = useState<number>(0);
  const [, setNativeSubCount] = useState<number>(0);
  const [audioTracks, setAudioTracks] = useState<AudioTrackItem[]>([]);
  const [extAudioTracks, setExtAudioTracks] = useState<ExternalAudioTrack[]>([]);
  const [activeAudioId, setActiveAudioId] = useState<string>('native-0');
  const [audioDelay, setAudioDelay] = useState<number>(0);
  const [mkvMeta, setMkvMeta] = useState<MkvMetadata | null>(null);
  const [mkvSubVersion, setMkvSubVersion] = useState<number>(0);

  const [paused, setPaused] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [volume, setVolume] = useState<number>(1);
  const [muted, setMuted] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1);
  const [loop, setLoop] = useState<boolean>(false);
  const [fitMode, setFitMode] = useState<FitMode>('contain');
  const [floatingMode, setFloatingMode] = useState<'none' | 'document' | 'video'>('none');

  const [hudVisible, setHudVisible] = useState<boolean>(true);
  const [playlistOpen, setPlaylistOpen] = useState<boolean>(false);
  const [openMenu, setOpenMenu] = useState<'none' | 'subs' | 'audio'>('none');
  const [draggingFiles, setDraggingFiles] = useState<boolean>(false);
  const [hoverSeek, setHoverSeek] = useState<{ x: number; time: number } | null>(null);
  const [osdText, setOsdText] = useState<string>('');
  const [osdVisible, setOsdVisible] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const extAudioRef = useRef<HTMLAudioElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const subInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const boostRef = useRef<AudioBoostController | null>(null);
  const extBoostRef = useRef<AudioBoostController | null>(null);
  const mkvEngineRef = useRef<MkvStreamEngine | null>(null);
  const docPiPRef = useRef<DocumentPiPEngine | null>(null);
  const videoPiPRef = useRef<VideoPiPEngine | null>(null);
  const hideHudTimer = useRef<number | null>(null);
  const osdTimer = useRef<number | null>(null);
  const captionListenersRef = useRef<Set<(text: string) => void>>(new Set());

  // Keep refs synced for live PiP callbacks
  const subTracksRef = useRef<ParsedSubtitleTrack[]>(subTracks);
  const activeSubIdRef = useRef<string | null>(activeSubId);
  const subDelayRef = useRef<number>(subDelay);
  const playlistRef = useRef<LocalMediaItem[]>(playlist);
  const activeIndexRef = useRef<number>(activeIndex);
  const settingsRef = useRef<FloatPaneSettings>(settings);
  const audioTracksRef = useRef<AudioTrackItem[]>(audioTracks);
  const extAudioTracksRef = useRef<ExternalAudioTrack[]>(extAudioTracks);
  const activeAudioIdRef = useRef<string>(activeAudioId);
  const audioDelayRef = useRef<number>(audioDelay);
  const mkvMetaRef = useRef<MkvMetadata | null>(mkvMeta);
  const volumeRef = useRef<number>(volume);
  const mutedRef = useRef<boolean>(muted);

  subTracksRef.current = subTracks;
  activeSubIdRef.current = activeSubId;
  subDelayRef.current = subDelay;
  playlistRef.current = playlist;
  activeIndexRef.current = activeIndex;
  settingsRef.current = settings;
  audioTracksRef.current = audioTracks;
  extAudioTracksRef.current = extAudioTracks;
  activeAudioIdRef.current = activeAudioId;
  audioDelayRef.current = audioDelay;
  mkvMetaRef.current = mkvMeta;
  volumeRef.current = volume;
  mutedRef.current = muted;

  const activeItem = playlist[activeIndex] ?? null;

  const showOsd = (msg: string) => {
    setOsdText(msg);
    setOsdVisible(true);
    if (osdTimer.current) window.clearTimeout(osdTimer.current);
    osdTimer.current = window.setTimeout(() => setOsdVisible(false), 1400);
  };

  const wakeHud = () => {
    setHudVisible(true);
    if (hideHudTimer.current) window.clearTimeout(hideHudTimer.current);
    hideHudTimer.current = window.setTimeout(() => {
      const vid = videoRef.current;
      if (vid && !vid.paused && openMenu === 'none') {
        setHudVisible(false);
      }
    }, 2400);
  };

  // Load saved FloatPane settings & initialize PiP engines
  useEffect(() => {
    void getSettings().then(setSettings).catch(() => undefined);
    docPiPRef.current = new DocumentPiPEngine(window, document);
    videoPiPRef.current = new VideoPiPEngine(document);

    return () => {
      docPiPRef.current?.close();
      void videoPiPRef.current?.close();
      mkvEngineRef.current?.destroy();
      mkvEngineRef.current = null;
      boostRef.current?.destroy();
      extBoostRef.current?.destroy();
      for (const item of playlistRef.current) {
        URL.revokeObjectURL(item.url);
      }
      for (const track of extAudioTracksRef.current) {
        URL.revokeObjectURL(track.url);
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
    mkvMetaRef.current = null;
    setMkvMeta(null);
    setMkvSubVersion(0);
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
          onSubtitlesUpdated: () => setMkvSubVersion((v) => v + 1),
          onError: (msg) => setErrorMsg(msg),
        });
        mkvEngineRef.current = engine;

        // Auto-select default embedded audio track
        const defAudio = meta.audioTracks.find((t) => t.isDefault) ?? meta.audioTracks[0];
        if (defAudio) {
          const trackId = `mkv-audio-${defAudio.trackNumber}`;
          activeAudioIdRef.current = trackId;
          setActiveAudioId(trackId);
          const backend = classifyMkvAudioBackend(defAudio.codecId);
          if (backend === 'eac3-wasm' || backend === 'pcm') {
            vid.muted = true;
            engine.setGain(mutedRef.current ? 0 : volumeRef.current);
            engine.setAudioDelay(audioDelayRef.current);
            const ok = await engine.selectAudioTrack(defAudio.trackNumber);
            if (!cancelled && ok) {
              const countNote =
                meta.audioTracks.length > 1 ? ` · ${meta.audioTracks.length} audio tracks` : '';
              showOsd(`${defAudio.displayLabel} (${defAudio.badge})${countNote}`);
            }
          } else if (meta.audioTracks.length > 1) {
            showOsd(`${meta.audioTracks.length} embedded audio tracks`);
          }
        }

        // Auto-select default embedded text subtitle if user hasn't picked one already
        const defSub = meta.subtitleTracks.find(
          (s) => isTextSubtitleCodec(s.codecId) && s.isDefault,
        );
        if (defSub && !activeSubIdRef.current && !cancelled) {
          const subId = `mkv-sub-${defSub.trackNumber}`;
          activeSubIdRef.current = subId;
          setActiveSubId(subId);
          engine.setSubtitleStreaming(true);
          void engine.primeSubtitlesAt(vid.currentTime);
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

  // Compute live caption text from active parsed track or embedded MKV subtitle stream
  const activeCueText = useMemo(() => {
    void mkvSubVersion;
    return getActiveCueTextAt(currentTime);
  }, [activeSubId, subTracks, currentTime, subDelay, mkvSubVersion]);

  // Notify floating Document PiP caption observers whenever subtitle cue changes
  useEffect(() => {
    for (const cb of captionListenersRef.current) {
      cb(activeCueText);
    }
  }, [activeCueText]);

  const isUsingExternalAudio = () => activeAudioIdRef.current.startsWith('ext-audio-');
  const isUsingMkvAudio = () => Boolean(mkvEngineRef.current?.isAudioActive());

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
    if (isUsingMkvAudio()) {
      if (videoRef.current) videoRef.current.muted = true;
      mkvEngineRef.current?.setGain(clamped);
    } else if (isUsingExternalAudio()) {
      if (videoRef.current) videoRef.current.muted = true;
      if (extBoostRef.current) {
        extBoostRef.current.setLevel(clamped);
      } else if (extAudioRef.current) {
        extAudioRef.current.muted = clamped === 0;
        extAudioRef.current.volume = Math.min(1, clamped);
      }
    } else {
      const boost = boostRef.current;
      if (boost) {
        boost.setLevel(clamped);
      } else if (videoRef.current) {
        videoRef.current.muted = clamped === 0;
        videoRef.current.volume = Math.min(1, clamped);
      }
    }
    volumeRef.current = clamped;
    mutedRef.current = clamped === 0;
    setVolume(clamped);
    setMuted(clamped === 0);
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
      mkvEngineRef.current?.setGain(nextMuted ? 0 : restoreVol);
      showOsd(nextMuted ? 'Muted' : `Volume ${Math.round(restoreVol * 100)}%`);
      return;
    }
    const activeBoost = isUsingExternalAudio() ? extBoostRef.current : boostRef.current;
    if (activeBoost) {
      const nextMuted = activeBoost.toggleMute();
      mutedRef.current = nextMuted;
      volumeRef.current = activeBoost.getLevel();
      setMuted(nextMuted);
      setVolume(activeBoost.getLevel());
      showOsd(nextMuted ? 'Muted' : `Volume ${Math.round(activeBoost.getLevel() * 100)}%`);
      return;
    }
    const media = isUsingExternalAudio() ? extAudioRef.current : videoRef.current;
    if (!media) return;
    media.muted = !media.muted;
    mutedRef.current = media.muted;
    setMuted(media.muted);
    showOsd(media.muted ? 'Muted' : `Volume ${Math.round(media.volume * 100)}%`);
  };

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play().catch(() => undefined);
    } else {
      vid.pause();
    }
    wakeHud();
  };

  const seekBy = (delta: number) => {
    const vid = videoRef.current;
    if (!vid) return;
    const max = Number.isFinite(vid.duration) ? vid.duration : vid.currentTime + Math.abs(delta);
    vid.currentTime = Math.max(0, Math.min(max, vid.currentTime + delta));
    showOsd(`${delta > 0 ? '+' : ''}${delta}s · ${formatTime(vid.currentTime)}`);
    wakeHud();
  };

  const applySpeed = (nextRate: number) => {
    const clamped = clampRate(Math.round(nextRate * 100) / 100);
    if (videoRef.current) videoRef.current.playbackRate = clamped;
    setSpeed(clamped);
    showOsd(`Speed ${clamped}×`);
  };

  const selectSubtitleTrack = (id: string | null) => {
    activeSubIdRef.current = id;
    setActiveSubId(id);
    const vid = videoRef.current;
    if (vid?.textTracks) {
      for (let i = 0; i < vid.textTracks.length; i += 1) {
        const track = vid.textTracks[i];
        if (track) track.mode = id === `native-${i}` ? 'showing' : 'disabled';
      }
    }
    if (id?.startsWith('mkv-sub-')) {
      mkvEngineRef.current?.setSubtitleStreaming(true);
      void mkvEngineRef.current?.primeSubtitlesAt(vid?.currentTime ?? 0);
      const num = Number(id.replace('mkv-sub-', ''));
      const matched = mkvMetaRef.current?.subtitleTracks.find((s) => s.trackNumber === num);
      showOsd(`Subtitles: ${matched?.displayLabel ?? 'Embedded'}`);
      return;
    }
    mkvEngineRef.current?.setSubtitleStreaming(false);
    const matchedParsed = subTracksRef.current.find((t) => t.id === id);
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
        if (!t || (t.kind !== 'subtitles' && t.kind !== 'captions')) continue;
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
        if (t && (t.kind === 'subtitles' || t.kind === 'captions')) count += 1;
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

  const selectAudioTrackById = (trackId: string) => {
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
        const defTrack = meta.audioTracks.find((t) => t.isDefault) ?? meta.audioTracks[0];
        const backend = classifyMkvAudioBackend(track.codecId);
        const needsEngine =
          backend === 'eac3-wasm' || backend === 'pcm' || trackNum !== defTrack?.trackNumber;

        if (needsEngine) {
          if (vid) vid.muted = true;
          engine.setGain(mutedRef.current ? 0 : volumeRef.current);
          engine.setAudioDelay(audioDelayRef.current);
          void engine.selectAudioTrack(trackNum).then((ok) => {
            if (ok) showOsd(`Audio: ${track.displayLabel} (${track.badge})`);
          });
        } else {
          void engine.selectAudioTrack(null);
          if (vid) applyVolume(mutedRef.current ? 0 : volumeRef.current, false);
          showOsd(`Audio: ${track.displayLabel}`);
        }
      }
      setOpenMenu('none');
      return;
    }

    if (trackId.startsWith('ext-audio-')) {
      void mkvEngineRef.current?.selectAudioTrack(null);
      const ext = extAudioTracksRef.current.find((t) => t.id === trackId);
      if (vid) vid.muted = true;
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
      void mkvEngineRef.current?.selectAudioTrack(null);
      if (aud) aud.pause();
      const idx = Number(trackId.replace('native-', '')) || 0;
      if (vid?.audioTracks && vid.audioTracks.length > 0) {
        for (let i = 0; i < vid.audioTracks.length; i += 1) {
          const t = vid.audioTracks[i];
          if (t) t.enabled = i === idx;
        }
        syncNativeTracks();
      }
      if (vid) {
        applyVolume(mutedRef.current ? 0 : volumeRef.current, false);
      }
      const chosen = buildAudioOptions().find((o) => o.id === trackId);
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

  const ingestFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const addedMedia: LocalMediaItem[] = [];
    const addedSubs: ParsedSubtitleTrack[] = [];

    for (const file of files) {
      if (isSubtitleFilename(file.name)) {
        const text = await file.text();
        const parsed = parseSubtitleFile(file.name, text);
        if (parsed.cues.length > 0) {
          addedSubs.push(parsed);
        }
      } else if (isMediaFilename(file.name, file.type)) {
        addedMedia.push({
          id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          url: URL.createObjectURL(file),
          file,
          size: file.size,
          isAudioOnly: isAudioFile(file),
        });
      }
    }

    const firstSub = addedSubs[0];
    if (firstSub) {
      setSubTracks((prev) => [...prev, ...addedSubs]);
      setActiveSubId(firstSub.id);
      showOsd(`Loaded ${addedSubs.length === 1 ? firstSub.label : `${addedSubs.length} subtitle tracks`}`);
    }

    if (addedMedia.length > 0) {
      setErrorMsg(null);
      setPlaylist((prev) => {
        const next = [...prev, ...addedMedia];
        if (prev.length === 0) {
          setActiveIndex(0);
        }
        return next;
      });
      if (playlistRef.current.length + addedMedia.length > 1) {
        showOsd(`Queued ${addedMedia.length} file${addedMedia.length === 1 ? '' : 's'}`);
      }
    }
  };

  const playIndex = (idx: number) => {
    if (idx < 0 || idx >= playlistRef.current.length) return;
    setErrorMsg(null);
    setActiveIndex(idx);
    setCurrentTime(0);
  };

  const removeMediaItem = (id: string) => {
    setPlaylist((prev) => {
      const idx = prev.findIndex((i) => i.id === id);
      const removed = idx === -1 ? undefined : prev[idx];
      if (!removed) return prev;
      URL.revokeObjectURL(removed.url);
      const next = prev.filter((i) => i.id !== id);
      if (activeIndex >= next.length) {
        setActiveIndex(Math.max(0, next.length - 1));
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
    const link = document.createElement('a');
    const base = (activeItem?.name ?? 'frame').replace(/\.[^.]+$/, '');
    link.download = `${base}-${Math.floor(vid.currentTime)}s.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showOsd('Frame saved as PNG');
  };

  const closeAnyPiP = async () => {
    docPiPRef.current?.close();
    await videoPiPRef.current?.close();
    setFloatingMode('none');
  };

  const openFramelessPiP = async () => {
    const vid = videoRef.current;
    if (!vid) return;
    await closeAnyPiP();
    const ok = await videoPiPRef.current?.open(vid, {
      adapterId: 'universal',
      presentation: 'video-pip-only',
      title: activeItem?.name ?? 'FloatPane Player',
      video: vid,
      seek: (d) => seekBy(d),
    });
    if (ok) {
      setFloatingMode('video');
      showOsd('Floating in Frameless PiP');
    }
  };

  const openEnhancedDocPiP = async () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (floatingMode !== 'none') {
      await closeAnyPiP();
      return;
    }

    const buildPiPActions = (): PiPAction[] => {
      const acts: PiPAction[] = [];
      if (playlistRef.current.length > 1) {
        acts.push(
          {
            id: 'prev',
            label: 'Previous',
            icon: '⏮',
            disabled: activeIndexRef.current <= 0,
            run: () => playIndex(activeIndexRef.current - 1),
          },
          {
            id: 'next',
            label: 'Next',
            icon: '⏭',
            disabled: activeIndexRef.current >= playlistRef.current.length - 1,
            run: () => playIndex(activeIndexRef.current + 1),
          },
        );
      }
      return acts;
    };

    const session: AdapterSession = {
      adapterId: 'universal',
      presentation: 'reparent-video',
      title: activeItem?.name ?? 'FloatPane Player',
      targetElement: vid,
      video: vid,
      maxVolume: 2,
      getVolume: () => (mutedRef.current ? 0 : volumeRef.current),
      setVolume: (v) => applyVolume(v, false),
      toggleMute: () => toggleMute(),
      togglePlay: () => togglePlay(),
      seek: (d) => seekBy(d),
      setPlaybackRate: (r) => applySpeed(r),
      actions: buildPiPActions,
      subtitleTracks: () => buildSubtitleOptions(),
      selectSubtitleTrack: (id) => selectSubtitleTrack(id),
      audioTracks: () => buildAudioOptions(),
      selectAudioTrack: (id) => selectAudioTrackById(id),
      captionObserver: (onChange) => {
        captionListenersRef.current.add(onChange);
        onChange(getActiveCueTextAt(vid.currentTime));
        return () => {
          captionListenersRef.current.delete(onChange);
        };
      },
    };

    const opened = await docPiPRef.current?.open({
      session,
      settings: settingsRef.current,
      sizeKey: 'local-player:video',
      onClose: () => setFloatingMode('none'),
      onSwitchToVideoPiP: () => {
        void openFramelessPiP();
      },
    });

    if (opened) {
      setFloatingMode('document');
    } else {
      await openFramelessPiP();
    }
  };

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
        mediaInputRef.current?.click();
        return;
      }
      if (!activeItem) return;
      if (e.key === ' ' || k === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-settingsRef.current.seekSeconds);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekBy(settingsRef.current.seekSeconds);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        applyVolume((boostRef.current?.getLevel() ?? volume) + 0.05, true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        applyVolume((boostRef.current?.getLevel() ?? volume) - 0.05, true);
      } else if (k === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (k === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (k === 'p') {
        e.preventDefault();
        void openEnhancedDocPiP();
      } else if (k === 'v') {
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
      } else if (e.key === '[') {
        e.preventDefault();
        applySpeed(Math.max(0.25, speed - 0.25));
      } else if (e.key === ']') {
        e.preventDefault();
        applySpeed(Math.min(3, speed + 0.25));
      } else if (k === 'a') {
        e.preventDefault();
        setFitMode((prev) => {
          const next = FIT_MODES[(FIT_MODES.indexOf(prev) + 1) % FIT_MODES.length] ?? 'contain';
          showOsd(`Aspect: ${FIT_LABELS[next]}`);
          return next;
        });
      } else if (k === 's') {
        e.preventDefault();
        captureSnapshot();
      } else if (e.key === 'Escape') {
        setOpenMenu('none');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeItem, volume, speed, floatingMode]);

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
      if (e.dataTransfer?.files?.length) {
        void ingestFiles(e.dataTransfer.files);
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

  const subtitleOptions = buildSubtitleOptions();
  const hasAnySubActive = subtitleOptions.some((s) => s.active);
  const progressPct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;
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
        class={`fp-stage ${hudVisible || paused || openMenu !== 'none' ? 'hud-visible' : ''}`}
        onMouseMove={wakeHud}
        onWheel={(e) => {
          if (!activeItem) return;
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.05 : -0.05;
          applyVolume((boostRef.current?.getLevel() ?? volume) + delta, true);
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

            <div class="fp-empty-center">
              <button
                type="button"
                class={`fp-aperture ${draggingFiles ? 'dragging' : ''}`}
                onClick={() => mediaInputRef.current?.click()}
              >
                <span class="fp-corner tl" aria-hidden="true" />
                <span class="fp-corner tr" aria-hidden="true" />
                <span class="fp-corner bl" aria-hidden="true" />
                <span class="fp-corner br" aria-hidden="true" />

                <span class="fp-aperture-play" aria-hidden="true">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />
                  </svg>
                </span>
                <span class="fp-aperture-title">
                  {draggingFiles ? 'Drop to play' : 'Drop a video or audio file'}
                </span>
                <span class="fp-aperture-hint">
                  {draggingFiles ? (
                    'Video, audio, or external subtitles'
                  ) : (
                    <>
                      Click to browse <span class="fp-hint-key">⌘O</span>
                    </>
                  )}
                </span>
              </button>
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
                const vid = e.currentTarget as HTMLVideoElement;
                setDuration(Number.isFinite(vid.duration) ? vid.duration : 0);
                vid.playbackRate = speed;
                applyVolume(volume, false);
                syncNativeTracks();
              }}
              onTimeUpdate={(e) => {
                setCurrentTime((e.currentTarget as HTMLVideoElement).currentTime);
                syncExternalAudio(false);
              }}
              onPlay={() => {
                setPaused(false);
                syncExternalAudio(true);
                mkvEngineRef.current?.onVideoPlay();
                wakeHud();
              }}
              onPause={() => {
                setPaused(true);
                syncExternalAudio(false);
                mkvEngineRef.current?.onVideoPause();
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
              onEnded={() => {
                mkvEngineRef.current?.onVideoPause();
                if (!loop && activeIndex + 1 < playlist.length) {
                  playIndex(activeIndex + 1);
                }
              }}
              onError={() => {
                setErrorMsg(
                  'Your browser could not decode this file or audio codec (e.g., AC-3/DTS in MKV). Standard H.264/VP9/AV1 with AAC/Opus/MP3 play natively.',
                );
              }}
              onLeavePictureInPicture={() => setFloatingMode('none')}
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

            {/* Top HUD */}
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
                  class="fp-pill-btn"
                  onClick={() => mediaInputRef.current?.click()}
                >
                  + Add Media
                </button>
                <button
                  type="button"
                  class={`fp-pill-btn ${playlistOpen ? 'active' : ''}`}
                  onClick={() => setPlaylistOpen((v) => !v)}
                >
                  Queue ({playlist.length})
                </button>
                <button
                  type="button"
                  class="fp-pill-btn"
                  title="Save current frame as PNG (S)"
                  onClick={captureSnapshot}
                >
                  Snapshot
                </button>
                <button
                  type="button"
                  class="fp-pill-btn"
                  title="Float in 0px-bar Frameless Native Video PiP"
                  onClick={() => void openFramelessPiP()}
                >
                  Frameless
                </button>
                <button
                  type="button"
                  class={`fp-pill-btn ${floatingMode !== 'none' ? 'active' : ''}`}
                  title="Float in Document PiP with volume & subtitle controls (P)"
                  onClick={() => void openEnhancedDocPiP()}
                >
                  {floatingMode !== 'none' ? 'Return to Tab' : 'Float PiP'}
                </button>
              </div>
            </header>

            {/* Transient VLC OSD pill */}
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

            {floatingMode !== 'none' && (
              <div class="fp-pip-placeholder" onClick={() => void closeAnyPiP()}>
                <strong>
                  Floating in {floatingMode === 'document' ? 'Enhanced Document PiP' : 'Frameless Native PiP'}
                </strong>
                <span>Click anywhere here to return playback to this tab</span>
              </div>
            )}

            {/* Live Parsed Subtitles Overlay */}
            {activeCueText && floatingMode === 'none' && (
              <div class="fp-subtitle-stage" aria-live="polite">
                <span
                  class="fp-subtitle-pill"
                  style={{ fontSize: `${Math.max(14, settings.captionFontSize + 4)}px` }}
                >
                  {activeCueText}
                </span>
              </div>
            )}

            {/* Bottom VLC Controls Bar */}
            <div class="fp-bottom-hud" onClick={(e) => e.stopPropagation()}>
              {/* Scrubber */}
              <div
                class="fp-seek-wrap"
                role="slider"
                aria-label="Seek timeline"
                aria-valuemin={0}
                aria-valuemax={Math.round(duration)}
                aria-valuenow={Math.round(currentTime)}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  setHoverSeek({ x: e.clientX - rect.left, time: ratio * duration });
                }}
                onMouseLeave={() => setHoverSeek(null)}
                onClick={(e) => {
                  if (!videoRef.current || duration <= 0) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  videoRef.current.currentTime = ratio * duration;
                }}
              >
                {hoverSeek && duration > 0 && (
                  <span class="fp-seek-tip" style={{ left: `${hoverSeek.x}px` }}>
                    {formatTime(hoverSeek.time)}
                  </span>
                )}
                <div class="fp-seek-track">
                  <div class="fp-seek-fill" style={{ width: `${progressPct}%` }} />
                </div>
              </div>

              <div class="fp-ctrl-row">
                <div class="fp-ctrl-group">
                  <button
                    type="button"
                    class="fp-icon-btn"
                    aria-label={paused ? 'Play' : 'Pause'}
                    title="Play / Pause (Space)"
                    onClick={togglePlay}
                  >
                    {paused ? (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                        <polygon points="6 4 20 12 6 20 6 4" />
                      </svg>
                    ) : (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                        <rect x="6" y="4" width="4" height="16" rx="1" />
                        <rect x="14" y="4" width="4" height="16" rx="1" />
                      </svg>
                    )}
                  </button>

                  {playlist.length > 1 && (
                    <>
                      <button
                        type="button"
                        class="fp-icon-btn"
                        aria-label="Previous file"
                        disabled={activeIndex <= 0}
                        onClick={() => playIndex(activeIndex - 1)}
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
                        disabled={activeIndex >= playlist.length - 1}
                        onClick={() => playIndex(activeIndex + 1)}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="5 5 15 12 5 19 5 5" />
                          <rect x="17.5" y="5" width="2.5" height="14" rx="1" />
                        </svg>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    class="fp-icon-btn mono"
                    title={`Back ${settings.seekSeconds}s (←)`}
                    onClick={() => seekBy(-settings.seekSeconds)}
                  >
                    -{settings.seekSeconds}s
                  </button>
                  <button
                    type="button"
                    class="fp-icon-btn mono"
                    title={`Forward ${settings.seekSeconds}s (→)`}
                    onClick={() => seekBy(settings.seekSeconds)}
                  >
                    +{settings.seekSeconds}s
                  </button>

                  {/* VLC Volume 0-200% Cluster */}
                  <div class="fp-vol-cluster">
                    <button
                      type="button"
                      class="fp-icon-btn"
                      aria-label={muted ? 'Unmute' : 'Mute'}
                      title="Mute / Unmute (M)"
                      onClick={toggleMute}
                    >
                      {muted || volPct === 0 ? (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                          <line x1="23" y1="9" x2="17" y2="15" />
                          <line x1="17" y1="9" x2="23" y2="15" />
                        </svg>
                      ) : (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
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
                      onInput={(e) => applyVolume(Number((e.currentTarget as HTMLInputElement).value), false)}
                    />
                    <span class={`fp-vol-readout ${volPct > 100 ? 'boosted' : ''}`}>{volPct}%</span>
                  </div>

                  <span class="fp-time">
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </span>
                </div>

                <div class="fp-ctrl-group">
                  {/* Audio Track Selector (embedded multi-audio + external synced audio tracks) */}
                  <div class="fp-menu-anchor">
                    <button
                      type="button"
                      class={`fp-icon-btn ${openMenu === 'audio' || isUsingExternalAudio() || (mkvMeta && mkvMeta.audioTracks.length > 1) ? 'active' : ''}`}
                      aria-label="Audio tracks"
                      title="Audio tracks & sync (B to cycle)"
                      onClick={() => setOpenMenu((m) => (m === 'audio' ? 'none' : 'audio'))}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                        <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                        <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
                      </svg>
                    </button>
                    {openMenu === 'audio' && (
                      <div class="fp-popover">
                        <div class="fp-popover-title">
                          Audio Tracks ({buildAudioOptions().length})
                        </div>
                        {buildAudioOptions().map((track) => (
                          <button
                            key={track.id}
                            type="button"
                            class={`fp-menu-item ${track.active ? 'active' : ''}`}
                            onClick={() => selectAudioTrackById(track.id)}
                          >
                            <span class="left">
                              <span class="fp-menu-dot" />
                              <span class="label">{track.label}</span>
                            </span>
                            {track.lang && <span class="fp-menu-badge">{track.lang}</span>}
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
                            <span class="label">+ Load audio track (.mp3 / .m4a)…</span>
                          </span>
                        </button>
                        {!mkvMeta && audioTracks.length <= 1 && (
                          <div class="fp-popover-note">
                            MKV multi-audio & Dolby E-AC-3 tracks are detected automatically. For MP4 multi-audio, load an external track above.
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Subtitle Track Picker + Delay Sync + Load .srt/.vtt/.ass */}
                  <div class="fp-menu-anchor">
                    <button
                      type="button"
                      class={`fp-icon-btn ${hasAnySubActive || openMenu === 'subs' ? 'active' : ''}`}
                      aria-label="Subtitle tracks"
                      title="Subtitle tracks & sync (V to cycle, G/H delay)"
                      onClick={() => setOpenMenu((m) => (m === 'subs' ? 'none' : 'subs'))}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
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
                            <span class="fp-menu-dot" />
                            <span class="label">Off</span>
                          </span>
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
                              <span class="fp-menu-dot" />
                              <span class="label">{track.label}</span>
                            </span>
                            {track.lang && <span class="fp-menu-badge">{track.lang}</span>}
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
                            <span class="label">+ Load .srt / .vtt / .ass…</span>
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Playback Speed */}
                  <button
                    type="button"
                    class="fp-icon-btn mono"
                    title="Cycle playback speed ([ / ])"
                    onClick={() => {
                      const presets = settings.speedPresets.length ? settings.speedPresets : [0.5, 1, 1.25, 1.5, 2];
                      const next = presets.find((p) => p > speed + 0.01) ?? presets[0] ?? 1;
                      applySpeed(next);
                    }}
                  >
                    {speed}×
                  </button>

                  {/* Aspect / Fit mode */}
                  <button
                    type="button"
                    class="fp-icon-btn mono"
                    title="Cycle aspect ratio / fit mode (A)"
                    onClick={() => {
                      const next = FIT_MODES[(FIT_MODES.indexOf(fitMode) + 1) % FIT_MODES.length] ?? 'contain';
                      setFitMode(next);
                      showOsd(`Aspect: ${FIT_LABELS[next]}`);
                    }}
                  >
                    {FIT_LABELS[fitMode]}
                  </button>

                  {/* Loop toggle */}
                  <button
                    type="button"
                    class={`fp-icon-btn ${loop ? 'active' : ''}`}
                    aria-label="Toggle loop"
                    title="Loop current file"
                    onClick={() => {
                      setLoop((prev) => {
                        showOsd(!prev ? 'Loop On' : 'Loop Off');
                        return !prev;
                      });
                    }}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                      <polyline points="17 1 21 5 17 9" />
                      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                      <polyline points="7 23 3 19 7 15" />
                      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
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
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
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

      {/* Collapsible Playlist Drawer */}
      {playlistOpen && activeItem && (
        <aside class="fp-playlist" onClick={(e) => e.stopPropagation()}>
          <div class="fp-playlist-head">
            <strong>Playlist ({playlist.length})</strong>
            <button type="button" class="fp-pill-btn" onClick={() => mediaInputRef.current?.click()}>
              + Add
            </button>
          </div>
          <div class="fp-playlist-list">
            {playlist.map((item, idx) => (
              <div
                key={item.id}
                class={`fp-playlist-item ${idx === activeIndex ? 'active' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => playIndex(idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') playIndex(idx);
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div class="fp-playlist-name">{item.name}</div>
                  <div class="fp-playlist-meta">
                    {item.isAudioOnly ? 'Audio' : 'Video'}
                    {item.size ? ` · ${formatBytes(item.size)}` : ''}
                  </div>
                </div>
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
              </div>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}
