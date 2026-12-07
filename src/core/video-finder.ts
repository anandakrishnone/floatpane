import { collectElementsDeep } from '../shared/dom';

export interface ScoredVideo {
  video: HTMLVideoElement;
  score: number;
  playing: boolean;
  area: number;
}

export function unlockVideoForPiP(video: HTMLVideoElement): void {
  try {
    if (video.hasAttribute('disablepictureinpicture')) {
      video.removeAttribute('disablepictureinpicture');
    }
    if ('disablePictureInPicture' in video && video.disablePictureInPicture) {
      video.disablePictureInPicture = false;
    }
  } catch {
    // Some locked players define non-writable descriptors; ignore safely
  }
}

export function scoreVideoElement(video: HTMLVideoElement, win: Window = window): ScoredVideo {
  const rect = video.getBoundingClientRect();
  const visibleWidth = Math.max(0, Math.min(rect.right, win.innerWidth) - Math.max(rect.left, 0));
  const visibleHeight = Math.max(0, Math.min(rect.bottom, win.innerHeight) - Math.max(rect.top, 0));
  const visibleArea = visibleWidth * visibleHeight;
  const fallbackArea = Math.max(0, rect.width * rect.height);
  const intrinsicArea = (video.videoWidth || 0) * (video.videoHeight || 0);
  const area = visibleArea || fallbackArea || intrinsicArea;

  const hasSource = Boolean(
    video.currentSrc ||
      video.src ||
      video.srcObject ||
      video.querySelector('source') ||
      video.readyState > 0,
  );

  const playing = !video.paused && !video.ended && video.readyState >= 2;
  const audible = !video.muted && video.volume > 0;

  let score = 0;
  if (!hasSource && area === 0) {
    return { video, score: -1, playing: false, area: 0 };
  }

  if (playing) score += 10_000;
  if (audible) score += 2_500;
  if (video.readyState >= 2) score += 1_500;
  if (video.srcObject) score += 2_000; // WebRTC meeting streams
  if (visibleArea > 0) score += 1_000;

  // Normalize area into 0..2000 range so large main players outrank thumbnail previews
  score += Math.min(2_000, Math.round(area / 400));

  // Penalize tiny decorative/ad previews
  if (rect.width > 0 && rect.height > 0 && (rect.width < 120 || rect.height < 80)) {
    score -= 1_200;
  }

  // Penalize hidden videos unless nothing else is available
  try {
    const computed = win.getComputedStyle(video);
    if (computed.display === 'none' || computed.visibility === 'hidden') {
      score -= 3_000;
    }
  } catch {
    // Ignore detached element style read
  }

  return { video, score, playing, area };
}

export function findAllVideos(doc: Document = document): HTMLVideoElement[] {
  return collectElementsDeep<HTMLVideoElement>(doc, 'video');
}

export function findBestVideo(
  doc: Document = document,
  win: Window = window,
): ScoredVideo | null {
  const videos = findAllVideos(doc);
  if (videos.length === 0) return null;

  const scored = videos
    .map((video) => scoreVideoElement(video, win))
    .filter((item) => item.score >= 0)
    .sort((a, b) => b.score - a.score);

  const best = scored[0] ?? null;
  if (best) {
    unlockVideoForPiP(best.video);
  }
  return best;
}
