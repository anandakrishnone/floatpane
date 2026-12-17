import type { RuntimeMessage } from '../types/messages';
import { sendTabMessage } from '../shared/messaging';

interface FrameVideoInfo {
  frameId: number;
  count: number;
  playing: boolean;
  score: number;
}

export default defineBackground(() => {
  const iframeVideosByTab = new Map<number, Map<number, FrameVideoInfo>>();

  const clearTabFrames = (tabId: number) => {
    iframeVideosByTab.delete(tabId);
  };

  const actionApi = browser.action ?? browser.browserAction;

  const setBadge = (tabId: number, active: boolean) => {
    if (!actionApi) return;
    void actionApi.setBadgeText({ tabId, text: active ? 'PIP' : '' }).catch(() => undefined);
    if (active) {
      void actionApi
        .setBadgeBackgroundColor({ tabId, color: '#111318' })
        .catch(() => undefined);
      if ('setBadgeTextColor' in actionApi && typeof actionApi.setBadgeTextColor === 'function') {
        void actionApi.setBadgeTextColor({ tabId, color: '#FFFFFF' }).catch(() => undefined);
      }
    }
  };

  browser.tabs.onRemoved.addListener((tabId) => {
    clearTabFrames(tabId);
  });

  browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'loading') {
      clearTabFrames(tabId);
      setBadge(tabId, false);
    }
  });

  browser.commands.onCommand.addListener(async (command) => {
    const [activeTab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!activeTab?.id) return;

    if (command === 'toggle-pip') {
      await sendTabMessage(activeTab.id, { type: 'TOGGLE_PIP' }, 0);
    } else if (command === 'start-picker') {
      await sendTabMessage(activeTab.id, { type: 'START_PICKER' }, 0);
    }
  });

  browser.runtime.onMessage.addListener((rawMessage, sender) => {
    const message = rawMessage as RuntimeMessage | undefined;
    if (!message || typeof message !== 'object' || !('type' in message)) return;

    const tabId = sender.tab?.id;

    if (message.type === 'FRAME_VIDEO_REPORT' && typeof tabId === 'number') {
      const frameId = sender.frameId ?? 0;
      if (frameId === 0) return;

      let frames = iframeVideosByTab.get(tabId);
      if (message.count > 0) {
        if (!frames) {
          frames = new Map();
          iframeVideosByTab.set(tabId, frames);
        }
        frames.set(frameId, {
          frameId,
          count: message.count,
          playing: message.playing,
          score: message.score,
        });
      } else if (frames) {
        frames.delete(frameId);
        if (frames.size === 0) {
          iframeVideosByTab.delete(tabId);
        }
      }
      return;
    }

    if (message.type === 'GET_IFRAME_VIDEO_COUNT' && typeof tabId === 'number') {
      const frames = iframeVideosByTab.get(tabId);
      let total = 0;
      if (frames) {
        for (const info of frames.values()) {
          total += info.count;
        }
      }
      return Promise.resolve({ count: total });
    }

    if (message.type === 'REQUEST_IFRAME_VIDEO_PIP' && typeof tabId === 'number') {
      const frames = iframeVideosByTab.get(tabId);
      if (!frames || frames.size === 0) {
        return Promise.resolve({ ok: false });
      }
      const best = [...frames.values()].sort((a, b) => b.score - a.score)[0];
      if (!best) return Promise.resolve({ ok: false });

      return sendTabMessage<{ ok: boolean }>(
        tabId,
        { type: 'FRAME_TRIGGER_VIDEO_PIP' },
        best.frameId,
      ).then((res) => ({ ok: Boolean(res?.ok) }));
    }

    if (message.type === 'PIP_STATE_CHANGED' && typeof tabId === 'number') {
      setBadge(tabId, message.active);
    }
  });
});
