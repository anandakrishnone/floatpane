export function getDocumentPiPBaseStyles(captionFontSize = 16): string {
  return `
:root {
  --fp-bg: #0b0e14;
  --fp-surface: rgba(16, 21, 31, 0.88);
  --fp-surface-solid: #121722;
  --fp-border: rgba(255, 255, 255, 0.12);
  --fp-text: #f3f6fc;
  --fp-muted: #9aa7bd;
  --fp-accent: #60a5fa;
  --fp-accent-strong: #3b82f6;
  --fp-danger: #ef4444;
  --fp-caption-size: ${captionFontSize}px;
  --fp-font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
}

html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--fp-bg);
  color: var(--fp-text);
  font-family: var(--fp-font);
  -webkit-font-smoothing: antialiased;
}

.fp-shell {
  position: relative;
  display: flex;
  width: 100%;
  height: 100%;
  background: var(--fp-bg);
  overflow: hidden;
  user-select: none;
}

.fp-main {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #000;
}

.fp-shell[data-presentation="reparent-element"] .fp-main {
  background: var(--fp-bg);
}

.fp-stage {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.fp-shell[data-presentation="reparent-element"] .fp-stage {
  display: block;
  overflow: auto;
  user-select: text;
}

.fp-stage > video {
  width: 100% !important;
  height: 100% !important;
  max-width: 100% !important;
  max-height: 100% !important;
  object-fit: contain !important;
  background: #000 !important;
  position: static !important;
  transform: none !important;
}

.fp-topbar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  background: linear-gradient(180deg, rgba(8, 11, 17, 0.9) 0%, rgba(8, 11, 17, 0) 100%);
  opacity: 0;
  transition: opacity 150ms ease;
}

.fp-shell[data-presentation="reparent-element"] .fp-topbar {
  position: relative;
  opacity: 1;
  background: var(--fp-surface-solid);
  border-bottom: 1px solid var(--fp-border);
  padding: 6px 10px;
}

.fp-shell:hover .fp-topbar,
.fp-shell:focus-within .fp-topbar,
.fp-shell[data-controls-pinned="true"] .fp-topbar {
  opacity: 1;
}

.fp-title-wrap {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
}

.fp-badge {
  flex-shrink: 0;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(96, 165, 250, 0.18);
  color: var(--fp-accent);
  border: 1px solid rgba(96, 165, 250, 0.35);
}

.fp-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--fp-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fp-top-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.fp-captions {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 64px;
  z-index: 20;
  display: flex;
  justify-content: center;
  pointer-events: none;
  transition: bottom 150ms ease;
}

.fp-captions:empty {
  display: none;
}

.fp-captions-text {
  display: inline-block;
  max-width: 92%;
  padding: 5px 10px;
  border-radius: 8px;
  background: rgba(7, 10, 15, 0.82);
  color: #ffffff;
  font-size: var(--fp-caption-size);
  line-height: 1.35;
  text-align: center;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);
  white-space: pre-wrap;
}

.fp-dock {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px 10px 9px;
  background: linear-gradient(0deg, rgba(8, 11, 17, 0.94) 0%, rgba(8, 11, 17, 0.6) 65%, rgba(8, 11, 17, 0) 100%);
  opacity: 0;
  transition: opacity 150ms ease;
}

.fp-shell:hover .fp-dock,
.fp-shell:focus-within .fp-dock,
.fp-shell[data-controls-pinned="true"] .fp-dock {
  opacity: 1;
}

.fp-progress-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.fp-time {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--fp-muted);
  flex-shrink: 0;
}

.fp-range {
  -webkit-appearance: none;
  appearance: none;
  flex: 1;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
  outline: none;
  cursor: pointer;
}

.fp-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--fp-accent);
  border: 2px solid #ffffff;
}

.fp-controls-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}

.fp-controls-group {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.fp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  min-width: 28px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid var(--fp-border);
  background: rgba(20, 26, 38, 0.85);
  color: var(--fp-text);
  font-family: var(--fp-font);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, transform 80ms ease;
}

.fp-btn:hover:not(:disabled) {
  background: rgba(45, 58, 82, 0.92);
  border-color: rgba(255, 255, 255, 0.24);
}

.fp-btn:active:not(:disabled) {
  transform: scale(0.96);
}

.fp-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.fp-btn[data-active="true"] {
  background: rgba(59, 130, 246, 0.28);
  border-color: rgba(96, 165, 250, 0.65);
  color: #dbeafe;
}

.fp-btn[data-danger="true"] {
  background: rgba(239, 68, 68, 0.22);
  border-color: rgba(239, 68, 68, 0.55);
  color: #fecaca;
}

.fp-btn[data-danger="true"]:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.38);
}

.fp-select {
  height: 28px;
  max-width: 148px;
  padding: 0 6px;
  border-radius: 7px;
  border: 1px solid var(--fp-border);
  background: rgba(20, 26, 38, 0.92);
  color: var(--fp-text);
  font-family: var(--fp-font);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
}

.fp-side-panel {
  width: 280px;
  max-width: 45%;
  height: 100%;
  display: flex;
  flex-direction: column;
  border-left: 1px solid var(--fp-border);
  background: var(--fp-surface-solid);
  overflow: hidden;
}

.fp-side-panel[hidden] {
  display: none;
}

.fp-side-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 10px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--fp-muted);
  border-bottom: 1px solid var(--fp-border);
}

.fp-side-panel-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

/* Music Mini-Player presentation */
.fp-mini {
  position: relative;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding: 14px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  background: radial-gradient(circle at top left, #1c2944 0%, #0b0f17 75%);
  overflow: hidden;
}

.fp-mini-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.fp-mini-body {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.fp-mini-art {
  width: 64px;
  height: 64px;
  border-radius: 10px;
  object-fit: cover;
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid var(--fp-border);
}

.fp-mini-meta {
  min-width: 0;
  flex: 1;
}

.fp-mini-track {
  font-size: 14px;
  font-weight: 700;
  color: var(--fp-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fp-mini-artist {
  margin-top: 3px;
  font-size: 12px;
  color: var(--fp-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fp-mini-controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.fp-mini-play {
  width: 38px;
  height: 38px;
  border-radius: 999px;
  border: none;
  background: var(--fp-accent-strong);
  color: #ffffff;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.fp-mini-play:hover {
  background: var(--fp-accent);
}
`;
}

export const HOST_PLACEHOLDER_STYLES = `
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  box-sizing: border-box;
  border-radius: 12px;
  border: 1px dashed rgba(96, 165, 250, 0.45);
  background: rgba(11, 14, 20, 0.92);
  color: #e2e8f0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 13px;
  padding: 16px;
  text-align: center;
  cursor: pointer;
`;
