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

export interface VideoScanResult {
  playable: HTMLVideoElement[];
  best: ScoredVideo | null;
}

type CheckVisibilityElement = Element & {
  checkVisibility?: (options?: {
    checkOpacity?: boolean;
    checkVisibilityCSS?: boolean;
    contentVisibilityAuto?: boolean;
  }) => boolean;
};

export function isElementHidden(el: Element, win: Window = window): boolean {
  const checkVis = (el as CheckVisibilityElement).checkVisibility;
  if (typeof checkVis === 'function') {
    try {
      return !checkVis.call(el, { checkOpacity: false, checkVisibilityCSS: true });
    } catch {
      // Fall through to ancestor walk
    }
  }

  let node: Element | null = el;
  let checkedSelfVisibility = false;
  while (node) {
    if (node instanceof HTMLElement && (node.hidden || node.hasAttribute('hidden'))) {
      return true;
    }
    try {
      const style = win.getComputedStyle(node);
      if (style.display === 'none') {
        return true;
      }
      if (!checkedSelfVisibility) {
        checkedSelfVisibility = true;
        if (style.visibility === 'hidden' || style.visibility === 'collapse') {
          return true;
        }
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

function evaluateVideo(
  video: HTMLVideoElement,
  win: Window,
): { playable: boolean; scored: ScoredVideo } {
  const hasLoadedMedia = video.readyState >= 1 || Boolean(video.srcObject);
  if (!hasLoadedMedia) {
    return { playable: false, scored: { video, score: -1, playing: false, area: 0 } };
  }

  const playing = !video.paused && !video.ended && video.readyState >= 2;
  const hidden = isElementHidden(video, win);

  if (!playing && hidden) {
    return { playable: false, scored: { video, score: -1, playing: false, area: 0 } };
  }

  const rect = video.getBoundingClientRect();

  if (!playing) {
    const hasRenderedBox = rect.width > 0 && rect.height > 0;
    const hasIntrinsicSize = (video.videoWidth || 0) > 0 && (video.videoHeight || 0) > 0;
    if (!hasRenderedBox && !hasIntrinsicSize && !video.srcObject) {
      return { playable: false, scored: { video, score: -1, playing: false, area: 0 } };
    }
  }

  const visibleWidth = Math.max(0, Math.min(rect.right, win.innerWidth) - Math.max(rect.left, 0));
  const visibleHeight = Math.max(0, Math.min(rect.bottom, win.innerHeight) - Math.max(rect.top, 0));
  const visibleArea = visibleWidth * visibleHeight;
  const fallbackArea = Math.max(0, rect.width * rect.height);
  const intrinsicArea = (video.videoWidth || 0) * (video.videoHeight || 0);
  const area = visibleArea || fallbackArea || intrinsicArea;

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
  if (hidden) {
    score -= 3_000;
  }

  return { playable: true, scored: { video, score, playing, area } };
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
  return evaluateVideo(video, win).scored;
}

export function findAllVideos(doc: Document = document): HTMLVideoElement[] {
  return collectElementsDeep<HTMLVideoElement>(doc, 'video');
}

export function scanVideos(doc: Document = document, win: Window = window): VideoScanResult {
  const videos = findAllVideos(doc);
  if (videos.length === 0) return { playable: [], best: null };

  const playable: HTMLVideoElement[] = [];
  let best: ScoredVideo | null = null;

  for (const video of videos) {
    const res = evaluateVideo(video, win);
    if (!res.playable) continue;
    playable.push(video);
    if (res.scored.score >= 0 && (!best || res.scored.score > best.score)) {
      best = res.scored;
    }
  }

  if (best) {
    unlockVideoForPiP(best.video);
  }
  return { playable, best };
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
  return scanVideos(doc, win).best;
}
