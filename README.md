# FloatPane

**Universal Picture-in-Picture & floating widget extension** for Chrome, Edge, Brave, Arc, and Firefox — works out of the box on *any* webpage with a clean, pluggable **Site Adapter** architecture.

## Highlights

- **Hybrid PiP Engine:** Uses the modern **Document Picture-in-Picture API** (`window.documentPictureInPicture`) for custom controls, synced overlays, live chat drawers, mini-players, and arbitrary DOM widgets — with seamless **Classic Video PiP** fallback (`HTMLVideoElement.requestPictureInPicture()`) for DRM-safe mode, cross-origin iframe videos, and older browsers.
- **Universal Core (Every Webpage):**
  - Pierces open Shadow DOM and scouts embedded iframes to rank and float the active `<video>` (automatically overrides `disablePictureInPicture`).
  - **Element / Widget Picker (`Alt+Shift+P`):** Shadow DOM-isolated hover picker with parent/child scroll & arrow stepping, automatic stylesheet/theme syncing, layout-preserving host placeholders, and guaranteed DOM restoration on close.
  - **Smart Ergonomics:** Auto-PiP on tab switch via Media Session `enterpictureinpicture`, keyboard controls (`Space`/`K`, `←`/`→`, `M`, `Esc`), `±10s` seek, playback speed cycling, and remembered window sizes.
- **Tailored v1 Site Adapters:**
  - **YouTube:** Chapters jump list, `±10s` seek, speed presets, captions toggle, playlist prev/next, Skip Ad, and toggleable Live Chat drawer.
  - **OTT Streaming (Netflix, Prime Video, JioHotstar):** Synced DOM subtitle mirroring (`MutationObserver`), Skip Intro & Next Episode triggers, plus 1-click **DRM Safe Mode** fallback.
  - **Meetings (Google Meet, Zoom Web, Microsoft Teams):** Floating call video with live Mic Mute, Camera, Raise Hand, and Leave Call controls.
  - **Live Streams (Twitch, Kick):** Live video paired with a toggleable compact Live Chat side panel.
  - **Music Mini-Player (Spotify Web, YouTube Music):** Compact always-on-top mini-player with album artwork, progress bar, and transport controls.
  - **Productivity & AI Chats:** One-click DOM pop-out presets for ChatGPT, Claude, Gemini, GitHub, MDN, Notion, Linear, and Pomodoro timers.
- **100% Local & Zero Telemetry:** No external network requests, no analytics, no tracking.

## Development

```bash
pnpm install
pnpm dev            # Chrome / Chromium dev mode with HMR
pnpm dev:firefox    # Firefox dev mode
pnpm test           # Run Vitest unit & component test suite
pnpm compile        # TypeScript strict type-check
pnpm build          # Production Chrome MV3 bundle (.output/chrome-mv3)
pnpm build:firefox  # Production Firefox bundle (.output/firefox-mv2)
```

### Loading Unpacked in Chrome / Edge / Brave

1. Run `pnpm build`.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select `.output/chrome-mv3`.

## Architecture

```
src/
├── types/        # Adapter contracts, settings schema, runtime messages, Document PiP types
├── shared/       # WXT storage helpers, Shadow DOM & CSS sync utils, timecodes
├── core/         # Capabilities, video scorer, Document PiP, Video PiP, Element Picker, Auto-PiP, SPA watcher
├── adapters/     # AdapterRegistry + YouTube, OTT, Meetings, Live Streams, Music, Productivity, Universal
└── entrypoints/  # MV3 background worker, top-frame coordinator, iframe scout, Preact Popup & Options UIs
```

## License

MIT — © 2026 [Ananda Krishnan P S](https://github.com/anandakrishnone)
