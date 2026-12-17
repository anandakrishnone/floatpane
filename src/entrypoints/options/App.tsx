import { useEffect, useRef, useState } from 'preact/hooks';
import { getSettings, resetSiteOverride, saveSettings } from '../../shared/storage';
import { DEFAULT_SETTINGS, type FloatPaneSettings, type SiteOverride } from '../../types/settings';

const SEEK_OPTIONS = [5, 10, 15, 30] as const;

function isMacOS(): boolean {
  return typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);
}

function getShortcutsUrl(): string {
  if (typeof navigator !== 'undefined' && /\bEdg\//.test(navigator.userAgent)) {
    return 'edge://extensions/shortcuts';
  }
  return 'chrome://extensions/shortcuts';
}

function formatOverrideSummary(override: SiteOverride): string {
  const parts: string[] = [];
  if (override.enabled === false) parts.push('Paused');
  if (override.autoPiP !== undefined) parts.push(`Auto-PiP: ${override.autoPiP ? 'on' : 'off'}`);
  if (override.autoScroll !== undefined) {
    parts.push(`Auto-Scroll: ${override.autoScroll ? 'on' : 'off'}`);
  }
  if (override.drmSafeMode !== undefined) {
    parts.push(`DRM Safe: ${override.drmSafeMode ? 'on' : 'off'}`);
  }
  if (override.preferredMode !== undefined) parts.push(`Mode: ${override.preferredMode}`);
  return parts.length > 0 ? parts.join(' · ') : 'Custom site rule';
}

export default function App() {
  const [settings, setSettings] = useState<FloatPaneSettings>(DEFAULT_SETTINGS);
  const captionSaveTimer = useRef<number | null>(null);

  useEffect(() => {
    void getSettings().then(setSettings);
    return () => {
      if (captionSaveTimer.current !== null) {
        window.clearTimeout(captionSaveTimer.current);
      }
    };
  }, []);

  const persist = async (patch: Partial<FloatPaneSettings>) => {
    const next = await saveSettings(patch);
    setSettings(next);
  };

  const handleCaptionSizeInput = (nextSize: number) => {
    setSettings((prev) => ({ ...prev, captionFontSize: nextSize }));
    if (captionSaveTimer.current !== null) {
      window.clearTimeout(captionSaveTimer.current);
    }
    captionSaveTimer.current = window.setTimeout(() => {
      captionSaveTimer.current = null;
      void persist({ captionFontSize: nextSize });
    }, 250);
  };

  const handleCaptionSizeCommit = (nextSize: number) => {
    if (captionSaveTimer.current !== null) {
      window.clearTimeout(captionSaveTimer.current);
      captionSaveTimer.current = null;
    }
    void persist({ captionFontSize: nextSize });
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
              handleCaptionSizeInput(Number((e.target as HTMLInputElement).value))
            }
            onChange={(e) =>
              handleCaptionSizeCommit(Number((e.target as HTMLInputElement).value))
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
                <div class="fp-row-sub">{formatOverrideSummary(override)}</div>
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

      <section class="fp-shortcuts-pill" aria-label="Keyboard shortcuts">
        <span class="fp-shortcut-pair">
          <span>Float</span>
          <span class="fp-kbd">{kbdFloat}</span>
        </span>
        <span class="fp-shortcuts-sep" aria-hidden="true" />
        <span class="fp-shortcut-pair">
          <span>Pick</span>
          <span class="fp-kbd">{kbdPick}</span>
        </span>
      </section>

      <footer class="fp-foot-note">
        Customize keys in <code>{getShortcutsUrl()}</code>
      </footer>
    </main>
  );
}
