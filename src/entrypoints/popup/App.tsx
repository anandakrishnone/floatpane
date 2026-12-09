import { useEffect, useState } from 'preact/hooks';
import type { ActionResult, TabStatusResponse } from '../../types/messages';
import type { SiteOverride } from '../../types/settings';
import { sendTabMessage } from '../../shared/messaging';
import { BrandIcon } from './BrandIcon';

interface PopupState {
  loading: boolean;
  tabId: number | null;
  favIconUrl?: string;
  status: TabStatusResponse | null;
  error: string | null;
  info: string | null;
}

function isMacOS(): boolean {
  return typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);
}

function PiPWindowDiagram() {
  return (
    <svg width="56" height="40" viewBox="0 0 56 40" fill="none" aria-hidden="true">
      <rect
        x="2"
        y="3"
        width="42"
        height="29"
        rx="6.5"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-opacity="0.32"
      />
      <circle cx="8.5" cy="9" r="1.4" fill="currentColor" fill-opacity="0.38" />
      <circle cx="13.5" cy="9" r="1.4" fill="currentColor" fill-opacity="0.38" />
      <rect x="25" y="14" width="29" height="22" rx="6" fill="currentColor" />
      <polygon points="37,20.8 44,25 37,29.2" fill="var(--cutout)" />
    </svg>
  );
}

function ReturnDiagram() {
  return (
    <svg width="54" height="38" viewBox="0 0 54 38" fill="none" aria-hidden="true">
      <rect
        x="4"
        y="5"
        width="44"
        height="28"
        rx="6.5"
        stroke="currentColor"
        stroke-width="1.9"
        stroke-opacity="0.45"
      />
      <path
        d="M35 24v-5a4 4 0 0 0-4-4H19"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
      />
      <polyline
        points="23 11 19 15 23 19"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  );
}

function PickAreaDiagram() {
  return (
    <svg width="54" height="40" viewBox="0 0 54 40" fill="none" aria-hidden="true">
      <rect
        x="6"
        y="5"
        width="40"
        height="27"
        rx="6"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-dasharray="4 3.5"
        stroke-opacity="0.58"
      />
      <circle cx="6" cy="5" r="2.2" fill="currentColor" fill-opacity="0.7" />
      <circle cx="46" cy="5" r="2.2" fill="currentColor" fill-opacity="0.7" />
      <circle cx="6" cy="32" r="2.2" fill="currentColor" fill-opacity="0.7" />
      <path d="M29 19.5l12.5 5-5 2.4-2.4 5z" fill="currentColor" />
    </svg>
  );
}

function LocalPlayerIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <rect x="2.5" y="4.5" width="19" height="15" rx="3" />
      <polygon points="10 9 16 12 10 15 10 9" fill="currentColor" stroke="none" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function ChatIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.9"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function FloatPaneLogoMark() {
  return (
    <svg width="17" height="17" viewBox="0 0 128 128" fill="none" aria-hidden="true">
      <path
        d="M64 23 H40 C31.2 23 24 30.2 24 39 V80 H76"
        stroke="currentColor"
        stroke-width="10"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <circle cx="24" cy="102" r="7" fill="currentColor" />
      <rect x="56" y="16" width="53" height="44" rx="13" fill="currentColor" />
      <path d="M77.44 31.19 L89.31 38 L77.44 44.81 Z" fill="var(--bg)" />
    </svg>
  );
}

export default function App() {
  const [state, setState] = useState<PopupState>({
    loading: true,
    tabId: null,
    status: null,
    error: null,
    info: null,
  });

  const mac = isMacOS();
  const kbdPop = mac ? '⌥P' : 'Alt+P';
  const kbdPick = mac ? '⌥⇧P' : 'Alt+Shift+P';

  const refreshStatus = async () => {
    try {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || !tab.url || !/^https?:\/\//i.test(tab.url)) {
        setState({
          loading: false,
          tabId: tab?.id ?? null,
          favIconUrl: tab?.favIconUrl,
          status: null,
          error: null,
          info: 'Open any webpage to float videos, calls, music, or select any area on screen.',
        });
        return;
      }

      const res = await sendTabMessage<TabStatusResponse>(tab.id, { type: 'GET_TAB_STATUS' }, 0);
      if (!res?.ok) {
        setState({
          loading: false,
          tabId: tab.id,
          favIconUrl: tab.favIconUrl,
          status: null,
          error: null,
          info: 'Reload this tab once so FloatPane can attach cleanly.',
        });
        return;
      }

      setState({
        loading: false,
        tabId: tab.id,
        favIconUrl: tab.favIconUrl,
        status: res,
        error: null,
        info: null,
      });
    } catch {
      setState({
        loading: false,
        tabId: null,
        status: null,
        error: 'Unable to inspect the current tab.',
        info: null,
      });
    }
  };

  useEffect(() => {
    void refreshStatus();
  }, []);

  const handleTogglePiP = async () => {
    if (!state.tabId) return;
    const result = await sendTabMessage<ActionResult>(state.tabId, { type: 'TOGGLE_PIP' }, 0);
    if (!result?.ok) {
      setState((prev) => ({ ...prev, error: result?.error ?? 'Could not toggle PiP.' }));
      return;
    }
    await refreshStatus();
  };

  const handleStartPicker = async () => {
    if (!state.tabId) return;
    const result = await sendTabMessage<ActionResult>(state.tabId, { type: 'START_PICKER' }, 0);
    if (result && !result.ok) {
      setState((prev) => ({ ...prev, error: result.error ?? 'Picker unavailable.' }));
      return;
    }
    window.close();
  };

  const handlePopPreset = async (presetId: string) => {
    if (!state.tabId) return;
    const result = await sendTabMessage<ActionResult>(
      state.tabId,
      { type: 'POP_PRESET', presetId },
      0,
    );
    if (!result?.ok) {
      setState((prev) => ({ ...prev, error: result?.error ?? 'Preset unavailable.' }));
      return;
    }
    await refreshStatus();
  };

  const handleSiteOverride = async (patch: Partial<SiteOverride>) => {
    if (!state.tabId || !state.status) return;
    const hostname = state.status.hostname;
    // Optimistically flip switch immediately for zero-latency spring feedback
    setState((prev) =>
      prev.status
        ? {
            ...prev,
            status: {
              ...prev.status,
              siteConfig: { ...prev.status.siteConfig, ...patch },
            },
          }
        : prev,
    );
    await sendTabMessage(
      state.tabId,
      {
        type: 'UPDATE_SITE_OVERRIDE',
        hostname,
        override: patch,
      },
      0,
    );
    await refreshStatus();
  };

  const openOptions = () => {
    void browser.runtime.openOptionsPage();
  };

  const openLocalPlayer = () => {
    const url = browser.runtime.getURL('/player.html');
    void browser.tabs.create({ url });
    window.close();
  };

  const { status, loading, error, info, favIconUrl } = state;
  const isFloating = Boolean(status?.pip.active);
  const canPop = Boolean(status?.canPopMedia);
  const pickPromoted = Boolean(status && !isFloating && !canPop);
  const firstPreset = status?.presets.find((p) => p.available) ?? null;
  const isOtt = Boolean(status && (status.adapter.id === 'ott' || status.pip.drmProtected));
  const isShorts = Boolean(status && status.adapter.id === 'shorts');
  const progressPct =
    status && typeof status.media.progress === 'number'
      ? Math.round(Math.max(0, Math.min(1, status.media.progress)) * 100)
      : null;

  return (
    <main class="fp-popup">
      <header class="fp-header">
        <div class="fp-source">
          <div class={`fp-brand-well ${status?.media.isPlaying ? 'live' : ''}`}>
            {status ? (
              <BrandIcon brand={status.media.brand} favIconUrl={favIconUrl} size={17} />
            ) : (
              <FloatPaneLogoMark />
            )}
          </div>
          <div class="fp-titles">
            <div class="fp-title" title={status?.media.title ?? 'FloatPane'}>
              {status ? status.media.title : 'FloatPane'}
            </div>
            <div class="fp-sub">
              {status ? status.media.subtitle : 'Universal Picture-in-Picture'}
            </div>
          </div>
        </div>
        <div class="fp-header-actions">
          <button
            type="button"
            class="fp-icon-action"
            aria-label="Local Player"
            title="Open Local Media Player (VLC mode)"
            onClick={openLocalPlayer}
          >
            <LocalPlayerIcon />
          </button>
          <button type="button" class="fp-gear" aria-label="Settings" title="Settings" onClick={openOptions}>
            <SettingsIcon />
          </button>
        </div>
      </header>

      {progressPct !== null && (
        <div class="fp-progress-track" aria-label="Playback progress">
          <div class="fp-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      )}

      {loading && <div class="fp-notice">Inspecting tab…</div>}
      {info && (
        <div class="fp-notice-stack">
          <div class="fp-notice">{info}</div>
          <button type="button" class="fp-local-cta" onClick={openLocalPlayer}>
            <LocalPlayerIcon />
            <span>Open Local Media Player</span>
          </button>
        </div>
      )}
      {error && (
        <div class="fp-notice-stack">
          <div class="fp-notice error">{error}</div>
          <button type="button" class="fp-local-cta" onClick={openLocalPlayer}>
            <LocalPlayerIcon />
            <span>Open Local Media Player</span>
          </button>
        </div>
      )}

      {status && (
        <>
          <section class="fp-well" aria-label="Float actions">
            <button
              type="button"
              class={`fp-tile ${isFloating ? 'floating' : !pickPromoted ? 'primary' : ''}`}
              disabled={!isFloating && !canPop}
              onClick={handleTogglePiP}
            >
              <span class="fp-diagram">
                {isFloating ? <ReturnDiagram /> : <PiPWindowDiagram />}
              </span>
              <span class="fp-tile-label">
                {isFloating ? 'Return to Tab' : status.media.ctaLabel}
              </span>
              <span class="fp-tile-kbd">{kbdPop}</span>
            </button>

            <button
              type="button"
              class={`fp-tile ${pickPromoted ? 'primary' : ''}`}
              disabled={!status.capabilities.documentPiP}
              onClick={handleStartPicker}
            >
              <span class="fp-diagram">
                <PickAreaDiagram />
              </span>
              <span class="fp-tile-label">Pick Area</span>
              <span class="fp-tile-kbd">{kbdPick}</span>
            </button>
          </section>

          <section class="fp-dock" aria-label="Quick site options">
            <button
              type="button"
              class={`fp-chip fp-toggle ${status.siteConfig.autoPiP ? 'lit' : ''}`}
              aria-pressed={status.siteConfig.autoPiP}
              onClick={() => void handleSiteOverride({ autoPiP: !status.siteConfig.autoPiP })}
            >
              <span>Auto-PiP</span>
              <span class={`fp-mini-switch ${status.siteConfig.autoPiP ? 'on' : ''}`} aria-hidden="true">
                <span class="fp-mini-thumb" />
              </span>
            </button>

            {isShorts ? (
              <button
                type="button"
                class={`fp-chip fp-toggle ${status.siteConfig.autoScroll ? 'lit' : ''}`}
                aria-pressed={status.siteConfig.autoScroll}
                title="Automatically scroll to the next Short or Reel when playback finishes"
                onClick={() =>
                  void handleSiteOverride({ autoScroll: !status.siteConfig.autoScroll })
                }
              >
                <span>Auto-Scroll</span>
                <span class={`fp-mini-switch ${status.siteConfig.autoScroll ? 'on' : ''}`} aria-hidden="true">
                  <span class="fp-mini-thumb" />
                </span>
              </button>
            ) : isOtt ? (
              <button
                type="button"
                class={`fp-chip fp-toggle ${status.siteConfig.drmSafeMode ? 'lit' : ''}`}
                aria-pressed={status.siteConfig.drmSafeMode}
                title="Switch to native browser Video PiP if DRM blanks frames"
                onClick={() =>
                  void handleSiteOverride({ drmSafeMode: !status.siteConfig.drmSafeMode })
                }
              >
                <span>DRM Safe</span>
                <span class={`fp-mini-switch ${status.siteConfig.drmSafeMode ? 'on' : ''}`} aria-hidden="true">
                  <span class="fp-mini-thumb" />
                </span>
              </button>
            ) : firstPreset ? (
              <button
                type="button"
                class="fp-chip"
                title={firstPreset.description}
                disabled={!status.capabilities.documentPiP}
                onClick={() => void handlePopPreset(firstPreset.id)}
              >
                <ChatIcon />
                <span>{firstPreset.label.replace(/^YouTube\s+/i, '')}</span>
              </button>
            ) : null}
          </section>
        </>
      )}
    </main>
  );
}
