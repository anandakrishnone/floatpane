import { useEffect, useRef, useState } from 'preact/hooks';
import { getSettings, resetSiteOverride, saveSettings } from '../../shared/storage';
import { DEFAULT_SETTINGS, type FloatPaneSettings } from '../../types/settings';

const SEEK_OPTIONS = [5, 10, 15, 30] as const;

function isMacOS(): boolean {
  return typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);
}

export default function App() {
  const [settings, setSettings] = useState<FloatPaneSettings>(DEFAULT_SETTINGS);
  const [savedNotice, setSavedNotice] = useState(false);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    void getSettings().then(setSettings);
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const persist = async (patch: Partial<FloatPaneSettings>) => {
    const next = await saveSettings(patch);
    setSettings(next);
    setSavedNotice(true);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setSavedNotice(false);
    }, 1500);
  };

  const handleResetSite = async (hostname: string) => {
    const next = await resetSiteOverride(hostname);
    setSettings(next);
  };

  const mac = isMacOS();
  const kbdFloat = mac ? '⌥ P' : 'Alt+P';
  const kbdPick = mac ? '⌥ ⇧ P' : 'Alt+Shift+P';
  const overrideEntries = Object.entries(settings.siteOverrides);
  const activeSeekIdx = Math.max(
    0,
    SEEK_OPTIONS.indexOf(settings.seekSeconds as (typeof SEEK_OPTIONS)[number]),
  );
  const captionPct = `${(((settings.captionFontSize - 12) / (24 - 12)) * 100).toFixed(1)}%`;

  return (
    <main class="fp-options">
      <header class="fp-opt-head">
        <div class="fp-opt-brand">
          <img src="/icon/icon-tile.svg" alt="FloatPane" class="fp-opt-mark" />
          <h1 class="fp-opt-title">FloatPane</h1>
        </div>
        <span
          class="fp-opt-status"
          data-visible={String(savedNotice)}
          role="status"
          aria-live="polite"
        >
          <span class="fp-dot" />
          <span>Saved</span>
        </span>
      </header>

      <section class="fp-card" aria-label="Preferences">
        <div class="fp-row">
          <div class="fp-row-meta">
            <label class="fp-row-title" for="opt-autopip">
              Auto-PiP on tab switch
            </label>
            <div class="fp-row-sub">Float playing video automatically when switching tabs</div>
          </div>
          <input
            id="opt-autopip"
            type="checkbox"
            class="fp-switch"
            checked={settings.autoPiP}
            onChange={(e) => void persist({ autoPiP: (e.target as HTMLInputElement).checked })}
          />
        </div>

        <div class="fp-row">
          <div class="fp-row-meta">
            <div class="fp-row-title">Seek step</div>
            <div class="fp-row-sub">Jump interval for skip buttons and arrow keys</div>
          </div>
          <div
            class="fp-seg"
            role="group"
            aria-label="Seek step"
            style={{ '--seg-idx': activeSeekIdx } as Record<string, string | number>}
          >
            <span class="fp-seg-thumb" aria-hidden="true" />
            {SEEK_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                class="fp-seg-btn"
                aria-pressed={settings.seekSeconds === sec}
                onClick={() => void persist({ seekSeconds: sec })}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>

        <div class="fp-row">
          <div class="fp-row-meta">
            <label class="fp-row-title" for="opt-caption-size">
              Caption size
              <span class="fp-mono-val">{settings.captionFontSize}px</span>
            </label>
            <div class="fp-row-sub">Mirrored subtitle text size in floating player</div>
          </div>
          <input
            id="opt-caption-size"
            type="range"
            class="fp-slider"
            min="12"
            max="24"
            step="1"
            value={settings.captionFontSize}
            style={{ '--pct': captionPct } as Record<string, string>}
            onInput={(e) =>
              void persist({ captionFontSize: Number((e.target as HTMLInputElement).value) })
            }
          />
        </div>

        <div class="fp-row">
          <div class="fp-row-meta">
            <label class="fp-row-title" for="opt-remember-size">
              Remember window size
            </label>
            <div class="fp-row-sub">Reopen floating windows at your last resized dimensions</div>
          </div>
          <input
            id="opt-remember-size"
            type="checkbox"
            class="fp-switch"
            checked={settings.rememberWindowSize}
            onChange={(e) =>
              void persist({ rememberWindowSize: (e.target as HTMLInputElement).checked })
            }
          />
        </div>
      </section>

      {overrideEntries.length > 0 && (
        <section class="fp-card" aria-label="Site overrides">
          <div class="fp-card-label">Site Overrides</div>
          {overrideEntries.map(([hostname, override]) => (
            <div class="fp-row" key={hostname}>
              <div class="fp-row-meta">
                <div class="fp-row-title">{hostname}</div>
                <div class="fp-row-sub">
                  {override.autoPiP !== undefined
                    ? `Auto-PiP: ${override.autoPiP ? 'on' : 'off'}`
                    : 'Custom site rule'}
                </div>
              </div>
              <button
                type="button"
                class="fp-reset-btn"
                onClick={() => void handleResetSite(hostname)}
              >
                Reset
              </button>
            </div>
          ))}
        </section>
      )}

      <section class="fp-card" aria-label="Keyboard shortcuts">
        <div class="fp-row">
          <div class="fp-row-title">Shortcuts</div>
          <div class="fp-shortcuts">
            <span class="fp-shortcut-pair">
              <span>Float</span>
              <span class="fp-kbd">{kbdFloat}</span>
            </span>
            <span class="fp-shortcut-pair">
              <span>Pick</span>
              <span class="fp-kbd">{kbdPick}</span>
            </span>
          </div>
        </div>
      </section>

      <footer class="fp-foot-note">
        Customize keys in <code>chrome://extensions/shortcuts</code> · Zero telemetry, stored locally.
      </footer>
    </main>
  );
}
