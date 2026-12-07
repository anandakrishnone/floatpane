import type { RuntimeMessage } from '../types/messages';

export async function sendRuntimeMessage<T = unknown>(message: RuntimeMessage): Promise<T | null> {
  try {
    return (await browser.runtime.sendMessage(message)) as T;
  } catch {
    return null;
  }
}

export async function sendTabMessage<T = unknown>(
  tabId: number,
  message: RuntimeMessage,
  frameId?: number,
): Promise<T | null> {
  try {
    if (typeof frameId === 'number') {
      return (await browser.tabs.sendMessage(tabId, message, { frameId })) as T;
    }
    return (await browser.tabs.sendMessage(tabId, message)) as T;
  } catch {
    return null;
  }
}
