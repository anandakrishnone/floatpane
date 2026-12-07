export function getDocumentPiPBaseStyles(captionFontSize = 15): string {
  return `
:root {
  --fp-bg: #090b0f;
  --fp-surface-solid: #11141c;
  --fp-border: rgba(255, 255, 255, 0.1);
  --fp-text: #f4f6fa;
  --fp-muted: rgba(244, 246, 250, 0.72);
  --fp-caption-size: ${captionFontSize}px;
  --fp-font: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, sans-serif;
  --fp-mono: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace;
}

*, *::before, *::after {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #000;
  color: var(--fp-text);
  font-family: var(--fp-font);
  -webkit-font-smoothing: antialiased;
}

.fp-shell {
  position: relative;
  display: flex;
  width: 100%;
  height: 100%;
  background: #000;
  overflow: hidden;
  user-select: none;
}

.fp-shell[data-presentation="reparent-element"] {
  background: var(--fp-bg);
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
  background: #000;
}

.fp-shell[data-presentation="reparent-video"] .fp-stage {
  cursor: pointer;
}

.fp-shell[data-presentation="reparent-video"][data-idle="true"] .fp-stage {
  cursor: none;
}

.fp-shell[data-presentation="reparent-element"] .fp-stage {
  display: block;
  overflow: auto;
  background: var(--fp-bg);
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
  display: block !important;
}

/* Slim topbar ONLY for reparent-element (picked DOM widgets) — zero topbar on videos */
.fp-topbar {
  position: relative;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  background: var(--fp-surface-solid);
  border-bottom: 1px solid var(--fp-border);
  flex-shrink: 0;
}

.fp-title-wrap {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
}

.fp-title {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--fp-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fp-top-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

/* Live Caption Overlay — glides smoothly up when hover controls appear */
.fp-captions {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 12px;
  z-index: 20;
  display: flex;
  justify-content: center;
  pointer-events: none;
  transition: bottom 150ms ease;
}

.fp-shell[data-controls-visible="true"] .fp-captions,
.fp-shell:focus-within .fp-captions {
  bottom: 66px;
}

.fp-captions:empty {
  display: none;
}

.fp-captions-text {
  display: inline-block;
  max-width: 92%;
  padding: 4px 10px;
  border-radius: 7px;
  background: rgba(8, 10, 14, 0.82);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  color: #ffffff;
  font-size: var(--fp-caption-size);
  font-weight: 500;
  line-height: 1.35;
  text-align: center;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);
  white-space: pre-wrap;
}

/* ============================================================
   D · PURE EDGE + CHAPTER SCRUBBER (Hover-Only Bottom Scrim)
   ============================================================ */
.fp-dock {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 24px 10px 8px;
  background: linear-gradient(
    0deg,
    rgba(8, 10, 14, 0.92) 0%,
    rgba(8, 10, 14, 0.58) 62%,
    rgba(8, 10, 14, 0) 100%
  );
  opacity: 0;
  pointer-events: none;
  transition: opacity 150ms ease;
}

.fp-shell[data-controls-visible="true"] .fp-dock,
.fp-shell:focus-within .fp-dock,
.fp-shell[data-controls-pinned="true"] .fp-dock {
  opacity: 1;
  pointer-events: auto;
}

/* Meta row: subtle active/hovered chapter title + crisp monospace timecode */
.fp-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 14px;
}

.fp-chapter-label {
  font-size: 10.5px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.84);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.75);
}

.fp-time {
  font-family: var(--fp-mono);
  font-size: 10.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.82);
  flex-shrink: 0;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.75);
}

.fp-time[data-live="true"]::before {
  content: "";
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: #ef4444;
  margin-right: 5px;
  vertical-align: 1px;
}

/* Segmented Chapter Scrubber (with generous 14px vertical hit target) */
.fp-scrubber {
  position: relative;
  display: flex;
  align-items: center;
  gap: 3px;
  width: 100%;
  padding: 5px 0;
  margin: -4px 0;
  cursor: pointer;
  touch-action: none;
}

.fp-scrubber[aria-disabled="true"] {
  opacity: 0.45;
  cursor: default;
}

.fp-chapter-seg {
  position: relative;
  height: 3.5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.26);
  overflow: hidden;
  transition: transform 110ms ease, background 110ms ease;
}

.fp-scrubber:hover .fp-chapter-seg {
  transform: scaleY(1.35);
}

.fp-chapter-seg:hover {
  transform: scaleY(1.75) !important;
  background: rgba(255, 255, 255, 0.4);
}

.fp-chapter-fill {
  height: 100%;
  width: 0%;
  background: #ffffff;
  border-radius: 999px;
  pointer-events: none;
}

/* Bottom action controls row */
.fp-controls-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.fp-controls-group {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-wrap: nowrap;
  min-width: 0;
}

.fp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 26px;
  min-width: 26px;
  padding: 0 6px;
  border-radius: 6.5px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--fp-text);
  font-family: var(--fp-font);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 110ms ease, color 110ms ease, transform 80ms ease;
}

.fp-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.16);
}

.fp-btn:active:not(:disabled) {
  transform: scale(0.94);
}

.fp-btn:focus-visible {
  outline: 1.5px solid rgba(255, 255, 255, 0.72);
  outline-offset: 1px;
}

.fp-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.fp-btn.fp-btn-mono {
  font-family: var(--fp-mono);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  padding: 0 6px;
}

.fp-btn[data-active="true"] {
  background: #ffffff;
  color: #0f1115;
}

.fp-btn[data-active="true"]:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.9);
}

.fp-btn.fp-btn-pill {
  height: 23px;
  padding: 0 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.94);
  color: #0f1115;
  font-size: 10.5px;
  font-weight: 700;
}

.fp-btn.fp-btn-pill:hover:not(:disabled) {
  background: #ffffff;
}

.fp-btn[data-danger="true"] {
  background: rgba(239, 68, 68, 0.24);
  border-color: rgba(239, 68, 68, 0.45);
  color: #fecaca;
}

.fp-btn[data-danger="true"]:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.4);
  color: #ffffff;
}

/* Optional Side Panel (Twitch / YouTube Live Chat) */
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
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--fp-muted);
  border-bottom: 1px solid var(--fp-border);
}

.fp-side-panel-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

/* Music Mini-Player presentation (to be refined in Surface 03) */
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

.fp-badge {
  flex-shrink: 0;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  color: var(--fp-text);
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

.fp-progress-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.fp-range {
  -webkit-appearance: none;
  appearance: none;
  flex: 1;
  height: 3.5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
  outline: none;
  cursor: pointer;
}

.fp-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #ffffff;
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
  background: #ffffff;
  color: #0f1115;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.fp-mini-play:hover {
  background: rgba(255, 255, 255, 0.9);
}
`;
}

export const HOST_PLACEHOLDER_STYLES = `
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  box-sizing: border-box;
  border-radius: 12px;
  border: 1px dashed rgba(255, 255, 255, 0.22);
  background: #101218;
  color: #f4f6fa;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", sans-serif;
  font-size: 12.5px;
  padding: 16px;
  text-align: center;
  cursor: pointer;
`;
