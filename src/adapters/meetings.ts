import type { AdapterContext, AdapterSession, PiPAction, SiteAdapter } from '../types/adapter';
import { findBestVideo } from '../core/video-finder';
import { queryFirst, safeClick } from '../shared/dom';
import { extractPageTitle, findButtonByAriaPattern, isButtonActive } from './base';

type MeetingPlatform = 'meet' | 'zoom' | 'teams';

export function detectMeetingPlatform(url: URL): MeetingPlatform | null {
  const host = url.hostname.toLowerCase();
  if (host === 'meet.google.com') return 'meet';
  if ((host === 'zoom.us' || host.endsWith('.zoom.us')) && url.pathname.includes('/wc/')) {
    return 'zoom';
  }
  if (host === 'teams.microsoft.com' || host === 'teams.live.com') return 'teams';
  return null;
}

function findMeetingControls(doc: Document, platform: MeetingPlatform) {
  if (platform === 'meet') {
    return {
      mic:
        queryFirst<HTMLElement>(doc, [
          'button[aria-label*="microphone" i]',
          'button[data-tooltip*="microphone" i]',
          'button[data-is-muted][aria-label*="mic" i]',
        ]) ?? findButtonByAriaPattern(doc, [/turn (off|on) microphone|mute|unmute/i]),
      camera:
        queryFirst<HTMLElement>(doc, [
          'button[aria-label*="camera" i]',
          'button[data-tooltip*="camera" i]',
        ]) ?? findButtonByAriaPattern(doc, [/turn (off|on) camera/i]),
      hand:
        queryFirst<HTMLElement>(doc, ['button[aria-label*="raise hand" i]', 'button[aria-label*="lower hand" i]']) ??
        findButtonByAriaPattern(doc, [/(raise|lower) hand/i]),
      leave:
        queryFirst<HTMLElement>(doc, ['button[aria-label*="leave call" i]']) ??
        findButtonByAriaPattern(doc, [/leave call|end call/i]),
    };
  }

  if (platform === 'zoom') {
    return {
      mic:
        queryFirst<HTMLElement>(doc, ['.join-audio-container button', 'button[aria-label*="mute" i]']) ??
        findButtonByAriaPattern(doc, [/mute|unmute|audio/i]),
      camera:
        queryFirst<HTMLElement>(doc, ['button[aria-label*="video" i]']) ??
        findButtonByAriaPattern(doc, [/(start|stop) video/i]),
      hand: findButtonByAriaPattern(doc, [/(raise|lower) hand/i]),
      leave:
        queryFirst<HTMLElement>(doc, ['button.footer__leave-btn', 'button[aria-label*="leave" i]']) ??
        findButtonByAriaPattern(doc, [/leave|end meeting/i]),
    };
  }

  // Microsoft Teams
  return {
    mic:
      queryFirst<HTMLElement>(doc, ['#microphone-button', 'button[data-tid="toggle-mute"]']) ??
      findButtonByAriaPattern(doc, [/mute|unmute|mic/i]),
    camera:
      queryFirst<HTMLElement>(doc, ['#video-button', 'button[data-tid="toggle-video"]']) ??
      findButtonByAriaPattern(doc, [/camera|turn (on|off) video/i]),
    hand:
      queryFirst<HTMLElement>(doc, ['#raisehand-button', 'button[data-tid="raise-hand-button"]']) ??
      findButtonByAriaPattern(doc, [/(raise|lower) hand/i]),
    leave:
      queryFirst<HTMLElement>(doc, ['#hangup-button', 'button[data-tid="call-hangup"]']) ??
      findButtonByAriaPattern(doc, [/leave|hang up/i]),
  };
}

export const meetingsAdapter: SiteAdapter = {
  id: 'meetings',
  name: 'Meetings',
  category: 'meetings',
  description:
    'Google Meet, Zoom Web & Microsoft Teams — floating call video with live Mic, Camera, Raise Hand, and Leave Call controls.',
  priority: 90,

  matches(url: URL): boolean {
    return detectMeetingPlatform(url) !== null;
  },

  canAutoPiP(doc: Document): boolean {
    const best = findBestVideo(doc);
    return Boolean(best?.video && (best.playing || best.video.srcObject));
  },

  createSession(ctx: AdapterContext): AdapterSession | null {
    const platform = detectMeetingPlatform(ctx.url);
    if (!platform) return null;

    const best = ctx.bestVideo !== undefined ? ctx.bestVideo : findBestVideo(ctx.doc, ctx.win);
    const controls = findMeetingControls(ctx.doc, platform);
    const hasControls = Boolean(controls.mic || controls.camera || controls.leave);

    if (!best && !hasControls) return null;

    const platformNames: Record<MeetingPlatform, string> = {
      meet: 'Google Meet',
      zoom: 'Zoom Web',
      teams: 'Microsoft Teams',
    };

    const buildActions = (): PiPAction[] => {
      const live = findMeetingControls(ctx.doc, platform);
      const actions: PiPAction[] = [];

      if (live.mic) {
        const muted = isButtonActive(live.mic) || /unmute|turn on/i.test(live.mic.getAttribute('aria-label') ?? '');
        actions.push({
          id: 'mic',
          label: muted ? 'Mic Off' : 'Mic On',
          icon: muted ? '🔇' : '🎙',
          active: !muted,
          danger: muted,
          run: () => {
            safeClick(live.mic);
          },
        });
      }

      if (live.camera) {
        const off = isButtonActive(live.camera) || /turn on|start video/i.test(live.camera.getAttribute('aria-label') ?? '');
        actions.push({
          id: 'camera',
          label: off ? 'Cam Off' : 'Cam On',
          icon: '📷',
          active: !off,
          run: () => {
            safeClick(live.camera);
          },
        });
      }

      if (live.hand) {
        const raised = isButtonActive(live.hand) || /lower hand/i.test(live.hand.getAttribute('aria-label') ?? '');
        actions.push({
          id: 'hand',
          label: raised ? 'Lower' : 'Hand',
          icon: '✋',
          active: raised,
          run: () => {
            safeClick(live.hand);
          },
        });
      }

      if (live.leave) {
        actions.push({
          id: 'leave',
          label: 'Leave',
          icon: '📞',
          danger: true,
          run: () => {
            safeClick(live.leave);
          },
        });
      }

      return actions;
    };

    return {
      adapterId: 'meetings',
      presentation:
        ctx.siteConfig.preferredMode === 'video' && best?.video
          ? 'video-pip-only'
          : 'reparent-video',
      title: extractPageTitle(ctx.doc, platformNames[platform]),
      targetElement: best?.video ?? undefined,
      video: best?.video ?? null,
      actions: buildActions,
      defaultSize: { width: 420, height: 280 },
    };
  },
};
