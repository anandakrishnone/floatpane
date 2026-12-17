import { findBestVideo, findPlayableVideos } from '../core/video-finder';
import { VideoPiPEngine } from '../core/video-pip';
import { sendRuntimeMessage } from '../shared/messaging';
import type { RuntimeMessage } from '../types/messages';

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  runAt: 'document_idle',

  main(ctx) {
    // Top frame is managed by content.ts; this scout only runs in embedded subframes.
    if (window === window.top) return;

    const videoPiP = new VideoPiPEngine(document);
    let lastReportSignature = '';

    const reportVideos = () => {
      const videos = findPlayableVideos(document, window);
      const best = findBestVideo(document, window);
      const count = videos.length;
      const playing = Boolean(best?.playing);
      const score = best?.score ?? 0;

      const sig = `${count}:${playing}:${Math.round(score / 500)}`;
      if (sig === lastReportSignature) return;
      lastReportSignature = sig;

      void sendRuntimeMessage({
        type: 'FRAME_VIDEO_REPORT',
        count,
        playing,
        score,
      });
    };

    reportVideos();

    const observer = new MutationObserver(() => {
      reportVideos();
    });

    if (document.documentElement) {
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
      });
    }

    const onPlayState = () => reportVideos();
    document.addEventListener('play', onPlayState, true);
    document.addEventListener('pause', onPlayState, true);

    const handleMessage = (rawMessage: unknown) => {
      const message = rawMessage as RuntimeMessage | undefined;
      if (!message || message.type !== 'FRAME_TRIGGER_VIDEO_PIP') return;

      if (videoPiP.isActive()) {
        return videoPiP
          .close()
          .then(() => ({ ok: true }))
          .catch(() => ({ ok: false }));
      }

      const best = findBestVideo(document, window);
      if (!best) return Promise.resolve({ ok: false });

      return videoPiP
        .open(best.video, null, 10, () => {
          void sendRuntimeMessage({ type: 'PIP_STATE_CHANGED', active: false, mode: 'none' });
        })
        .then((ok) => ({ ok }))
        .catch(() => ({ ok: false }));
    };

    browser.runtime.onMessage.addListener(handleMessage);

    ctx.onInvalidated(() => {
      observer.disconnect();
      document.removeEventListener('play', onPlayState, true);
      document.removeEventListener('pause', onPlayState, true);
      browser.runtime.onMessage.removeListener(handleMessage);
      void videoPiP.close();
    });
  },
});
