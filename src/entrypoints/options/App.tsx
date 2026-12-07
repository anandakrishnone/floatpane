import { useEffect, useState } from 'preact/hooks';
import { BUILTIN_ADAPTERS } from '../../adapters/registry';
import { getSettings, resetSiteOverride, saveSettings } from '../../shared/storage';
import {
  DEFAULT_SETTINGS,
  type FloatPaneSettings,
  type PiPMode,
  type ToggleableAdapterId,
} from '../../types/settings';

const TOGGLEABLE_ADAPTERS = BUILTIN_ADAPTERS.filter((a) => a.id !== 'universal');

export default function App() {
  const [settings, setSettings] = useState<FloatPaneSettings>(DEFAULT_SETTINGS);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    void getSettings().then(setSettings);
  }, []);

  const persist = async (patch: Partial<FloatPaneSettings>) => {
    const next = await saveSettings(patch);
    setSettings(next);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1400);
  };

  const toggleAdapter = (id: ToggleableAdapterId, enabled: boolean) => {
    void persist({
      enabledAdapters: {
        ...settings.enabledAdapters,
        [id]: enabled,
      },
    });
  };

  const handleResetSite = async (hostname: string) => {
    const next = await resetSiteOverride(hostname);
    setSettings(next);
  };

  const overrideEntries = Object.entries(settings.siteOverrides);

  return (
    <main class="options-page">
      <header class="hero">
        <div class="hero-brand">
          <img src="/icon/48.png" alt="FloatPane" />
          <div>
            <h1>FloatPane Settings</h1>
            <p>Universal Picture-in-Picture &amp; Site Adapters · 100% Local</p>
          </div>
        </div>
        {savedNotice && <span class="save-badge">Saved</span>}
      </header>

      <section class="panel">
        <h2>General &amp; Playback</h2>

        <div class="row">
          <div>
            <div class="row-title">Default PiP Engine</div>
            <div class="row-desc">
              Auto uses Document PiP when supported and falls back to native Video PiP.
            </div>
          </div>
          <select
            class="control-select"
            value={settings.preferredMode}
            onChange={(e) =>
              void persist({ preferredMode: (e.target as HTMLSelectElement).value as PiPMode })
            }
          >
            <option value="auto">Auto (Recommended)</option>
            <option value="document">Document PiP</option>
            <option value="video">Classic Video PiP</option>
          </select>
        </div>

        <div class="row">
          <div>
            <div class="row-title">Auto-PiP on tab switch</div>
            <div class="row-desc">
              Registers the Media Session enterpictureinpicture handler for active playback.
            </div>
          </div>
          <input
            type="checkbox"
            class="switch"
            checked={settings.autoPiP}
            onChange={(e) => void persist({ autoPiP: (e.target as HTMLInputElement).checked })}
          />
        </div>

        <div class="row">
          <div>
            <div class="row-title">Seek jump interval</div>
            <div class="row-desc">Step size used for ± seek buttons and arrow keys.</div>
          </div>
          <select
            class="control-select"
            value={String(settings.seekSeconds)}
            onChange={(e) =>
              void persist({ seekSeconds: Number((e.target as HTMLSelectElement).value) })
            }
          >
            <option value="5">5 seconds</option>
            <option value="10">10 seconds</option>
            <option value="15">15 seconds</option>
            <option value="30">30 seconds</option>
          </select>
        </div>

        <div class="row">
          <div>
            <div class="row-title">Caption text size ({settings.captionFontSize}px)</div>
            <div class="row-desc">Size of mirrored subtitles inside Document PiP.</div>
          </div>
          <input
            type="range"
            min="12"
            max="24"
            step="1"
            value={settings.captionFontSize}
            onInput={(e) =>
              void persist({ captionFontSize: Number((e.target as HTMLInputElement).value) })
            }
          />
        </div>

        <div class="row">
          <div>
            <div class="row-title">Remember floating window size</div>
            <div class="row-desc">Reopens each adapter at your last resized dimensions.</div>
          </div>
          <input
            type="checkbox"
            class="switch"
            checked={settings.rememberWindowSize}
            onChange={(e) =>
              void persist({ rememberWindowSize: (e.target as HTMLInputElement).checked })
            }
          />
        </div>

        <div class="row">
          <div>
            <div class="row-title">Copy page styles when picking elements</div>
            <div class="row-desc">
              Mirrors CSS stylesheets &amp; theme tokens into Document PiP for picked widgets.
            </div>
          </div>
          <input
            type="checkbox"
            class="switch"
            checked={settings.copyPageStylesOnPick}
            onChange={(e) =>
              void persist({ copyPageStylesOnPick: (e.target as HTMLInputElement).checked })
            }
          />
        </div>

        <div class="row">
          <div>
            <div class="row-title">Default OTT DRM-Safe Mode</div>
            <div class="row-desc">
              Use browser-native Video PiP by default on Netflix, Prime Video, and JioHotstar if
              your display uses hardware DRM output protection.
            </div>
          </div>
          <input
            type="checkbox"
            class="switch"
            checked={settings.drmSafeModeDefault}
            onChange={(e) =>
              void persist({ drmSafeModeDefault: (e.target as HTMLInputElement).checked })
            }
          />
        </div>
      </section>

      <section class="panel">
        <h2>Site Adapters</h2>
        {TOGGLEABLE_ADAPTERS.map((adapter) => {
          const id = adapter.id as ToggleableAdapterId;
          return (
            <div class="row" key={id}>
              <div>
                <div class="row-title">{adapter.name}</div>
                <div class="row-desc">{adapter.description}</div>
              </div>
              <input
                type="checkbox"
                class="switch"
                checked={settings.enabledAdapters[id]}
                onChange={(e) => toggleAdapter(id, (e.target as HTMLInputElement).checked)}
              />
            </div>
          );
        })}
      </section>

      {overrideEntries.length > 0 && (
        <section class="panel">
          <h2>Per-Site Overrides</h2>
          {overrideEntries.map(([hostname, override]) => (
            <div class="row" key={hostname}>
              <div>
                <div class="row-title">{hostname}</div>
                <div class="row-desc">
                  Mode: {override.preferredMode ?? 'inherit'} · Auto-PiP:{' '}
                  {override.autoPiP === undefined ? 'inherit' : override.autoPiP ? 'on' : 'off'}
                  {override.drmSafeMode !== undefined
                    ? ` · DRM Safe: ${override.drmSafeMode ? 'on' : 'off'}`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                class="btn-ghost"
                onClick={() => void handleResetSite(hostname)}
              >
                Reset
              </button>
            </div>
          ))}
        </section>
      )}

      <section class="panel">
        <h2>Shortcuts &amp; Privacy</h2>
        <div class="row">
          <div>
            <div class="row-title">Keyboard Shortcuts</div>
            <div class="row-desc">
              Toggle PiP: <span class="kbd">Alt+P</span> · Pick Element:{' '}
              <span class="kbd">Alt+Shift+P</span> — customize anytime in{' '}
              <code>chrome://extensions/shortcuts</code>.
            </div>
          </div>
        </div>
        <div class="privacy-box">
          <strong>Zero Telemetry Pledge:</strong> FloatPane runs 100% locally in your browser. It
          makes zero external network calls, collects zero analytics, and stores preferences only in
          your browser&apos;s own extension storage.
        </div>
      </section>
    </main>
  );
}
