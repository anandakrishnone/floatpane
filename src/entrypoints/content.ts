import { FloatPaneController } from '../core/controller';
import { sendRuntimeMessage } from '../shared/messaging';
import type { RuntimeMessage } from '../types/messages';

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: false,
  runAt: 'document_idle',

  async main(ctx) {
    if (window !== window.top) return;

    const controller = new FloatPaneController(window, document, {
      onStateChange: (state) => {
        void sendRuntimeMessage({
          type: 'PIP_STATE_CHANGED',
          active: state.active,
          mode: state.mode,
        });
      },
      getIframeVideoCount: async () => {
        const res = await sendRuntimeMessage<{ count: number }>({
          type: 'GET_IFRAME_VIDEO_COUNT',
        });
        return res?.count ?? 0;
      },
      requestIframeVideoPiP: async () => {
        const res = await sendRuntimeMessage<{ ok: boolean }>({
          type: 'REQUEST_IFRAME_VIDEO_PIP',
        });
        return Boolean(res?.ok);
      },
    });

    await controller.init();

    const handleMessage = (rawMessage: unknown) => {
      const message = rawMessage as RuntimeMessage | undefined;
      if (!message || typeof message !== 'object' || !('type' in message)) return;

      switch (message.type) {
        case 'GET_TAB_STATUS':
          return controller.getStatus();
        case 'TOGGLE_PIP':
          return controller.togglePiP(message.mode, message.presetId);
        case 'CLOSE_PIP':
          return controller.closePiP().then(() => ({ ok: true, mode: 'closed' as const }));
        case 'START_PICKER':
          return controller.startElementPicker();
        case 'STOP_PICKER':
          controller.stopElementPicker();
          return Promise.resolve({ ok: true });
        case 'POP_PRESET':
          return controller.openPreset(message.presetId);
        case 'UPDATE_SITE_OVERRIDE':
          return controller.updateOverride(message.hostname, message.override).then(() => ({
            ok: true,
          }));
        default:
          return undefined;
      }
    };

    browser.runtime.onMessage.addListener(handleMessage);

    ctx.onInvalidated(() => {
      browser.runtime.onMessage.removeListener(handleMessage);
      controller.destroy();
    });
  },
});
