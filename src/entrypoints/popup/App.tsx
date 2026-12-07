import { useEffect, useState } from 'preact/hooks';
import type { ActionResult, TabStatusResponse } from '../../types/messages';
import type { PiPMode, SiteOverride } from '../../types/settings';
import { sendTabMessage } from '../../shared/messaging';

interface PopupState {
  loading: boolean;
  tabId: number | null;
  status: TabStatusResponse | null;
  error: string | null;
  info: string | null;
}

export default function App() {
  const [state, setState] = useState<PopupState>({
    loading: true,
    tabId: null,
    status: null,
    error: null,
    info: null,
  });

  const refreshStatus = async () => {
    try {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || !tab.url || !/^https?:\/\//i.test(tab.url)) {
        setState({
          loading: false,
          tabId: tab?.id ?? null,
          status: null,
          error: null,
          info: 'Open any website tab (http/https) to float videos, meetings, music, or widgets.',
        });
        return;
      }

      const res = await sendTabMessage<TabStatusResponse>(tab.id, { type: 'GET_TAB_STATUS' }, 0);
      if (!res?.ok) {
        setState({
          loading: false,
          tabId: tab.id,
          status: null,
          error: null,
          info: 'Reload this tab once so FloatPane can attach cleanly.',
        });
        return;
      }

      setState({
        loading: false,
        tabId: tab.id,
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
    await sendTabMessage(
      state.tabId,
      {
        type: 'UPDATE_SITE_OVERRIDE',
        hostname: state.status.hostname,
        override: patch,
      },
      0,
    );
    await refreshStatus();
  };

  const openOptions = () => {
    void browser.runtime.openOptionsPage();
  };

  const { status, loading, error, info } = state;
  const totalVideos = (status?.videoCount ?? 0) + (status?.iframeVideoCount ?? 0);

  return (
    <main class="popup">
      <header class="header">
        <div class="brand">
          <img class="brand-mark" src="/icon/32.png" alt="FloatPane logo" />
          <div>
            <div class="brand-title">FloatPane</div>
            <div class="brand-sub">
              {status
                ? status.capabilities.documentPiP
                  ? 'Document PiP Ready'
                  : 'Classic Video PiP'
                : 'Universal PiP'}
            </div>
          </div>
        </div>
        <button type="button" class="icon-btn" onClick={openOptions}>
          Settings
        </button>
      </header>

      {loading && <div class="notice notice-info">Inspecting active tab…</div>}
      {info && <div class="notice notice-info">{info}</div>}
      {error && <div class="notice">{error}</div>}

      {status && (
        <>
          <section class="card">
            <div class="site-row">
              <span class="site-host" title={status.hostname}>
                {status.hostname}
              </span>
              <span class={`pill ${status.pip.active ? 'pill-live' : ''}`}>
                {status.pip.active ? `Active · ${status.pip.mode}` : status.adapter.name}
              </span>
            </div>
            <div class="meta-line">
              {status.adapter.description}
              {totalVideos > 0
                ? ` · ${totalVideos} video${totalVideos === 1 ? '' : 's'} detected`
                : ''}
            </div>

            <div class="actions-grid">
              <button
                type="button"
                class="btn-primary"
                data-active={String(status.pip.active)}
                disabled={!status.pip.active && !status.canPopMedia}
                onClick={handleTogglePiP}
              >
                <span class="btn-label">
                  {status.pip.active ? 'Return to Tab' : 'Pop Out Now'}
                </span>
                <span class="btn-kbd">Alt+P</span>
              </button>

              <button
                type="button"
                class="btn-secondary"
                disabled={!status.capabilities.documentPiP}
                onClick={handleStartPicker}
              >
                <span class="btn-label">Pick Element</span>
                <span class="btn-kbd">Alt+Shift+P</span>
              </button>
            </div>
          </section>

          {status.presets.length > 0 && (
            <section class="card">
              <div class="section-label">Quick Presets</div>
              <div class="preset-list">
                {status.presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    class="preset-btn"
                    title={preset.description}
                    disabled={!preset.available || !status.capabilities.documentPiP}
                    onClick={() => handlePopPreset(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section class="card">
            <div class="section-label">This Site</div>

            <label class="toggle-row">
              <span>Auto-PiP on tab switch</span>
              <input
                type="checkbox"
                class="switch"
                checked={status.siteConfig.autoPiP}
                onChange={(e) =>
                  handleSiteOverride({ autoPiP: (e.target as HTMLInputElement).checked })
                }
              />
            </label>

            <div class="toggle-row">
              <span>PiP Mode</span>
              <div class="segmented" role="group" aria-label="PiP mode">
                {(['auto', 'document', 'video'] as PiPMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    class="seg-btn"
                    data-selected={String(status.siteConfig.preferredMode === mode)}
                    onClick={() => handleSiteOverride({ preferredMode: mode })}
                  >
                    {mode === 'auto' ? 'Auto' : mode === 'document' ? 'Doc' : 'Video'}
                  </button>
                ))}
              </div>
            </div>

            {(status.adapter.id === 'ott' || status.pip.drmProtected) && (
              <label class="toggle-row">
                <span>DRM Safe Mode (native video)</span>
                <input
                  type="checkbox"
                  class="switch"
                  checked={status.siteConfig.drmSafeMode}
                  onChange={(e) =>
                    handleSiteOverride({ drmSafeMode: (e.target as HTMLInputElement).checked })
                  }
                />
              </label>
            )}
          </section>
        </>
      )}

      <footer class="footer">
        <span>100% Local · Zero Telemetry</span>
        <span>v0.1.0</span>
      </footer>
    </main>
  );
}
