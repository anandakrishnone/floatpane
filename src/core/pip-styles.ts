export function getDocumentPiPBaseStyles(captionFontSize = 15): string {
  return `
:root {
  --fp-bg: #090b0f;
  --fp-surface-solid: #11141c;
  --fp-border: rgba(255, 255, 255, 0.1);
  --fp-text: #f4f6fa;
  --fp-muted: rgba(244, 246, 250, 0.72);
  --fp-caption-size: ${captionFontSize}px;
  --fp-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --fp-ease-spring: cubic-bezier(0.34, 1.45, 0.64, 1);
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

.fp-stage-track {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  will-change: transform;
  transform: translate3d(0, 0, 0);
}

.fp-stage-track[data-swipe="prep-next"] {
  transform: translate3d(0, 100%, 0);
  transition: none !important;
}

.fp-stage-track[data-swipe="prep-prev"] {
  transform: translate3d(0, -100%, 0);
  transition: none !important;
}

.fp-stage-track[data-swipe="in"] {
  transform: translate3d(0, 0, 0);
  transition: transform 320ms var(--fp-ease-out);
}

.fp-swipe-ghost {
  position: absolute;
  inset: 0;
  z-index: 12;
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: #000;
  pointer-events: none;
  will-change: transform;
  transform: translate3d(0, 0, 0);
}

.fp-swipe-ghost[data-state="anticipate-next"] {
  transform: translate3d(0, -4%, 0);
  transition: transform 180ms var(--fp-ease-out);
}

.fp-swipe-ghost[data-state="anticipate-prev"] {
  transform: translate3d(0, 4%, 0);
  transition: transform 180ms var(--fp-ease-out);
}

.fp-swipe-ghost[data-state="exit-next"] {
  transform: translate3d(0, -100%, 0);
  transition: transform 320ms var(--fp-ease-out);
}

.fp-swipe-ghost[data-state="exit-prev"] {
  transform: translate3d(0, 100%, 0);
  transition: transform 320ms var(--fp-ease-out);
}

.fp-swipe-ghost[data-state="bounce"] {
  transform: translate3d(0, 0, 0);
  transition: transform 220ms var(--fp-ease-out);
}

.fp-stage > video,
.fp-stage-track > video {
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
  transition: bottom 220ms var(--fp-ease-out);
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
  transform: translateY(6px);
  pointer-events: none;
  transition: opacity 200ms var(--fp-ease-out), transform 240ms var(--fp-ease-out);
}

.fp-shell[data-controls-visible="true"] .fp-dock,
.fp-shell:focus-within .fp-dock,
.fp-shell[data-controls-pinned="true"] .fp-dock {
  opacity: 1;
  transform: translateY(0);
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
  flex-shrink: 0;
  min-width: 0;
}

@media (max-width: 380px) {
  .fp-btn-seek {
    display: none;
  }

  .fp-vol-wrap:hover .fp-vol-slider,
  .fp-vol-wrap:focus-within .fp-vol-slider {
    width: 44px;
  }

  .fp-vol-wrap:hover .fp-vol-pct,
  .fp-vol-wrap:focus-within .fp-vol-pct {
    display: none;
  }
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
  transition: background 140ms var(--fp-ease-out), color 140ms var(--fp-ease-out),
    transform 180ms var(--fp-ease-spring);
}

.fp-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.16);
}

.fp-btn:active:not(:disabled) {
  transform: scale(0.9);
  transition-duration: 80ms;
}

.fp-btn svg {
  transition: transform 180ms var(--fp-ease-spring);
}

.fp-btn[data-action-id="prev-short"]:active:not(:disabled) svg {
  transform: translateY(-2.5px);
}

.fp-btn[data-action-id="next-short"]:active:not(:disabled) svg {
  transform: translateY(2.5px);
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

/* Inline Expandable Volume Slider (0-100% or 0-200% boost) */
.fp-vol-wrap {
  display: inline-flex;
  align-items: center;
  gap: 0;
  border-radius: 7px;
  transition: gap 180ms var(--fp-ease-out), background 160ms ease;
}

.fp-vol-wrap:hover,
.fp-vol-wrap:focus-within {
  gap: 5px;
  padding-right: 6px;
  background: rgba(255, 255, 255, 0.1);
}

.fp-vol-slider {
  width: 0;
  opacity: 0;
  margin: 0;
  height: 16px;
  accent-color: #ffffff;
  cursor: pointer;
  pointer-events: none;
  transition: width 200ms var(--fp-ease-out), opacity 160ms ease;
}

.fp-vol-wrap:hover .fp-vol-slider,
.fp-vol-wrap:focus-within .fp-vol-slider {
  width: 58px;
  opacity: 1;
  pointer-events: auto;
}

.fp-vol-slider[data-boost="true"] {
  accent-color: #f59e0b;
}

.fp-vol-pct {
  max-width: 0;
  overflow: hidden;
  opacity: 0;
  font-family: var(--fp-mono);
  font-size: 9.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.82);
  transition: max-width 200ms var(--fp-ease-out), opacity 160ms ease;
}

.fp-vol-wrap:hover .fp-vol-pct,
.fp-vol-wrap:focus-within .fp-vol-pct {
  max-width: 34px;
  opacity: 1;
}

.fp-vol-pct[data-boost="true"] {
  color: #fbbf24;
}

/* Floating Subtitle & Audio Track Picker Menu */
.fp-cc-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.fp-cc-wrap[hidden] {
  display: none;
}

.fp-track-menu {
  position: absolute;
  right: 0;
  bottom: 34px;
  min-width: 158px;
  max-width: 220px;
  max-height: 168px;
  overflow-y: auto;
  padding: 5px;
  border-radius: 10px;
  background: rgba(16, 19, 25, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.65);
  backdrop-filter: blur(16px);
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 20;
}

.fp-track-menu[hidden] {
  display: none;
}

.fp-track-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.8);
  font-family: var(--fp-font);
  font-size: 11px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background 120ms ease, color 120ms ease;
}

.fp-track-item:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}

.fp-track-item[data-active="true"] {
  background: rgba(255, 255, 255, 0.16);
  color: #ffffff;
  font-weight: 600;
}

.fp-track-check {
  margin-left: auto;
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.88);
  flex-shrink: 0;
}

/* Purpose-built Portrait Shorts & Reels Dock + Animated Monochrome Auto-Scroll Switch */
.fp-dock-shorts {
  padding: 26px 10px 10px;
  gap: 6px;
}

.fp-dock-shorts .fp-controls-row {
  gap: 6px;
}

.fp-dock-shorts .fp-controls-group {
  gap: 3px;
}

.fp-dock-shorts .fp-vol-wrap:hover .fp-vol-slider,
.fp-dock-shorts .fp-vol-wrap:focus-within .fp-vol-slider {
  width: 52px;
}

.fp-dock-shorts .fp-vol-pct {
  display: none;
}

@media (max-width: 300px) {
  .fp-dock-shorts .fp-vol-wrap:hover .fp-vol-slider,
  .fp-dock-shorts .fp-vol-wrap:focus-within .fp-vol-slider {
    width: 38px;
  }

  .fp-dock-shorts .fp-auto-switch {
    gap: 5px;
    padding: 0 6px 0 8px;
  }
}

.fp-auto-switch {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 28px;
  padding: 0 7px 0 10px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.8);
  font-family: var(--fp-font);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: -0.01em;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 180ms var(--fp-ease-out), border-color 180ms var(--fp-ease-out),
    color 160ms var(--fp-ease-out), transform 180ms var(--fp-ease-spring);
}

.fp-auto-switch:hover {
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}

.fp-auto-switch:active {
  transform: scale(0.95);
}

.fp-auto-switch[data-active="true"] {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(255, 255, 255, 0.28);
  color: #ffffff;
}

.fp-switch-track {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 28px;
  height: 16px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.14);
  flex-shrink: 0;
  transition: background 180ms var(--fp-ease-out), border-color 180ms var(--fp-ease-out);
}

.fp-auto-switch[data-active="true"] .fp-switch-track {
  background: #f4f4f5;
  border-color: #f4f4f5;
}

.fp-switch-thumb {
  position: absolute;
  top: 1px;
  left: 1px;
  width: 12px;
  height: 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  transition: transform 220ms var(--fp-ease-spring), background 160ms var(--fp-ease-out);
}

.fp-auto-switch[data-active="true"] .fp-switch-thumb {
  transform: translateX(12px);
  background: #09090b;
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

/* ============================================================
   03 · MUSIC MINI-PLAYER (C · Slim Floating Strip · Adaptive)
   ============================================================ */
.fp-mini {
  --fp-mini-bg: #12141b;
  --fp-mini-ink: #f4f6fa;
  --fp-mini-muted: rgba(244, 246, 250, 0.62);
  --fp-mini-hover: rgba(255, 255, 255, 0.12);
  --fp-mini-border: rgba(255, 255, 255, 0.12);
  --fp-mini-play-bg: #ffffff;
  --fp-mini-play-ink: #0f1115;
  --fp-mini-rail-track: rgba(255, 255, 255, 0.14);
  --fp-mini-rail-fill: #ffffff;
  --fp-mini-art-bg: #1c1f29;

  position: relative;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding: 0 12px 3px;
  display: flex;
  align-items: center;
  gap: 11px;
  background: var(--fp-mini-bg);
  color: var(--fp-mini-ink);
  overflow: hidden;
  user-select: none;
}

@media (prefers-color-scheme: light) {
  .fp-mini {
    --fp-mini-bg: #ffffff;
    --fp-mini-ink: #0f1115;
    --fp-mini-muted: #5f6777;
    --fp-mini-hover: rgba(15, 17, 21, 0.08);
    --fp-mini-border: rgba(15, 17, 21, 0.1);
    --fp-mini-play-bg: #101114;
    --fp-mini-play-ink: #ffffff;
    --fp-mini-rail-track: rgba(15, 17, 21, 0.1);
    --fp-mini-rail-fill: #101114;
    --fp-mini-art-bg: #f1f3f7;
  }
}

.fp-mini-art-wrap {
  width: 48px;
  height: 48px;
  border-radius: 8px;
  overflow: hidden;
  flex-shrink: 0;
  background: var(--fp-mini-art-bg);
  border: 1px solid var(--fp-mini-border);
  display: grid;
  place-items: center;
  color: var(--fp-mini-muted);
}

.fp-mini-art {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.fp-mini-meta {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 2.5px;
}

.fp-mini-track {
  font-size: 13px;
  font-weight: 650;
  letter-spacing: -0.01em;
  color: var(--fp-mini-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fp-mini-sub {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 11px;
  color: var(--fp-mini-muted);
}

.fp-mini-brand {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.fp-mini-artist {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fp-mini-controls {
  display: flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.fp-mini-controls .fp-btn {
  width: 28px;
  height: 28px;
  min-width: 28px;
  padding: 0;
  border-radius: 8px;
  color: var(--fp-mini-ink);
}

.fp-mini-controls .fp-btn:hover:not(:disabled) {
  background: var(--fp-mini-hover);
}

@keyframes fp-heart-pop {
  0% {
    transform: scale(0.75);
  }
  55% {
    transform: scale(1.24);
  }
  100% {
    transform: scale(1);
  }
}

.fp-mini-controls .fp-btn[data-action-id="like"][data-active="true"] {
  background: transparent;
  color: #22c55e;
  animation: fp-heart-pop 320ms var(--fp-ease-spring);
}

.fp-mini[data-service="ytmusic"] .fp-mini-controls .fp-btn[data-action-id="like"][data-active="true"] {
  color: #ff4d4d;
}

.fp-mini-play {
  width: 32px;
  height: 32px;
  border-radius: 999px;
  border: none;
  background: var(--fp-mini-play-bg);
  color: var(--fp-mini-play-ink);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.22);
  transition: transform 200ms var(--fp-ease-spring), opacity 140ms var(--fp-ease-out),
    box-shadow 180ms var(--fp-ease-out);
}

.fp-mini-play:hover:not(:disabled) {
  transform: scale(1.07);
}

.fp-mini-play:active:not(:disabled) {
  transform: scale(0.91);
  transition-duration: 80ms;
}

.fp-mini-play:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.fp-mini-rail {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  padding-top: 8px;
  box-sizing: content-box;
  display: flex;
  align-items: flex-end;
  cursor: pointer;
  touch-action: none;
}

.fp-mini-rail[aria-disabled="true"] {
  cursor: default;
}

.fp-mini-rail-track {
  width: 100%;
  height: 3px;
  background: var(--fp-mini-rail-track);
  overflow: hidden;
  transition: height 160ms var(--fp-ease-out);
}

.fp-mini-rail:hover:not([aria-disabled="true"]) .fp-mini-rail-track {
  height: 4.5px;
}

.fp-mini-rail-fill {
  height: 100%;
  width: 0%;
  background: var(--fp-mini-rail-fill);
  pointer-events: none;
  transition: width 260ms linear;
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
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
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: #0c0c0f;
  color: #f4f4f5;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", sans-serif;
  font-size: 12.5px;
  padding: 16px;
  text-align: center;
  cursor: pointer;
`;
