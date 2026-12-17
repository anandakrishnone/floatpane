import { findBestVideo, scanVideos } from '../core/video-finder';
import { VideoPiPEngine } from '../core/video-pip';
import { sendRuntimeMessage } from '../shared/messaging';
import type { RuntimeMessage } from '../types/messages';

function nodeMayAffectVideos(node: Node): boolean {
  if (!(node instanceof Element)) return false;
  if (node.tagName === 'VIDEO') return true;
  if (node.shadowRoot || node.tagName.includes('-')) return true;
  return node.childElementCount > 0 && node.getElementsByTagName('video').length > 0;
}

function mutationsMayAffectVideos(records: MutationRecord[]): boolean {
  for (const rec of records) {
    for (let i = 0; i < rec.addedNodes.length; i += 1) {
      if (nodeMayAffectVideos(rec.addedNodes[i]!)) return true;
    }
    for (let i = 0; i < rec.removedNodes.length; i += 1) {
      if (nodeMayAffectVideos(rec.removedNodes[i]!)) return true;
    }
  }
  return false;
}

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  runAt: 'document_idle',

  main(ctx) {
    // Top frame is managed by content.ts; this scout only runs in embedded subframes.
    if (window === window.top) return;

    const videoPiP = new VideoPiPEngine(document);
    // Start at the empty-frame signature so frames with 0 videos never wake the MV3 service worker
    let lastReportSignature = '0:false:0';
    let reportTimer: number | null = null;

    const reportVideos = () => {
      const { playable, best } = scanVideos(document, window);
      const count = playable.length;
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

    const scheduleReport = () => {
      if (reportTimer !== null) return;
      reportTimer = window.setTimeout(() => {
        reportTimer = null;
        reportVideos();
      }, 300);
    };

    reportVideos();

    const observer = new MutationObserver((records) => {
      if (mutationsMayAffectVideos(records)) {
        scheduleReport();
      }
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
      if (reportTimer !== null) {
        window.clearTimeout(reportTimer);
        reportTimer = null;
      }
      document.removeEventListener('play', onPlayState, true);
      document.removeEventListener('pause', onPlayState, true);
      browser.runtime.onMessage.removeListener(handleMessage);
      void videoPiP.close();
    });
  },
});
