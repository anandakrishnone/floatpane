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

export function isElementHidden(el: Element, win: Window = window): boolean {
  let node: Element | null = el;
  while (node) {
    if (node instanceof HTMLElement && (node.hidden || node.hasAttribute('hidden'))) {
      return true;
    }
    try {
      const style = win.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return true;
      }
    } catch {
      // Ignore detached element style read
    }
    if (node.parentElement) {
      node = node.parentElement;
    } else {
      const root = node.getRootNode?.();
      node = root instanceof ShadowRoot ? root.host : null;
    }
  }
  return false;
}

export function isVideoPlayable(video: HTMLVideoElement, win: Window = window): boolean {
  const hasLoadedMedia = video.readyState >= 1 || Boolean(video.srcObject);
  if (!hasLoadedMedia) {
    return false;
  }

  const playing = !video.paused && !video.ended && video.readyState >= 2;
  if (playing) {
    return true;
  }

  if (isElementHidden(video, win)) {
    return false;
  }

  const rect = video.getBoundingClientRect();
  const hasRenderedBox = rect.width > 0 && rect.height > 0;
  const hasIntrinsicSize = (video.videoWidth || 0) > 0 && (video.videoHeight || 0) > 0;
  if (!hasRenderedBox && !hasIntrinsicSize && !video.srcObject) {
    return false;
  }

  return true;
}

export function scoreVideoElement(video: HTMLVideoElement, win: Window = window): ScoredVideo {
  if (!isVideoPlayable(video, win)) {
    return { video, score: -1, playing: false, area: 0 };
  }

  const rect = video.getBoundingClientRect();
  const visibleWidth = Math.max(0, Math.min(rect.right, win.innerWidth) - Math.max(rect.left, 0));
  const visibleHeight = Math.max(0, Math.min(rect.bottom, win.innerHeight) - Math.max(rect.top, 0));
  const visibleArea = visibleWidth * visibleHeight;
  const fallbackArea = Math.max(0, rect.width * rect.height);
  const intrinsicArea = (video.videoWidth || 0) * (video.videoHeight || 0);
  const area = visibleArea || fallbackArea || intrinsicArea;

  const playing = !video.paused && !video.ended && video.readyState >= 2;
  const audible = !video.muted && video.volume > 0;

  let score = 0;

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

  // Penalize hidden videos unless actively playing
  if (isElementHidden(video, win)) {
    score -= 3_000;
  }

  return { video, score, playing, area };
}

export function findAllVideos(doc: Document = document): HTMLVideoElement[] {
  return collectElementsDeep<HTMLVideoElement>(doc, 'video');
}

export function findPlayableVideos(
  doc: Document = document,
  win: Window = window,
): HTMLVideoElement[] {
  return findAllVideos(doc).filter((video) => isVideoPlayable(video, win));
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
