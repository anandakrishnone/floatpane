import type { BrowserCapabilities } from '../types/messages';

export function detectCapabilities(win: Window = window): BrowserCapabilities {
  const documentPiP = Boolean(
    win.documentPictureInPicture &&
      typeof win.documentPictureInPicture.requestWindow === 'function',
  );

  const videoPiP = Boolean(
    typeof HTMLVideoElement !== 'undefined' &&
      'requestPictureInPicture' in HTMLVideoElement.prototype &&
      (typeof document === 'undefined' || document.pictureInPictureEnabled !== false),
  );

  let mediaSessionAutoPiP = false;
  try {
    mediaSessionAutoPiP = Boolean(
      typeof navigator !== 'undefined' &&
        'mediaSession' in navigator &&
        typeof navigator.mediaSession?.setActionHandler === 'function',
    );
  } catch {
    mediaSessionAutoPiP = false;
  }

  return {
    documentPiP,
    videoPiP,
    mediaSessionAutoPiP,
  };
}
