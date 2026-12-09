<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/header-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/header-light.svg" />
  <img src=".github/assets/header-light.svg" alt="FloatPane" width="218" height="56" />
</picture>

<br />

**Universal Picture-in-Picture and floating widget extension for every website.**

<sub>188 kB production bundle &nbsp;·&nbsp; Chrome, Edge, Brave, Arc &amp; Firefox &nbsp;·&nbsp; 100% local, zero telemetry</sub>

<br />

<a href="LICENSE"><picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/license-MIT-181A1F?style=flat&amp;labelColor=0B0C0F" /><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/license-MIT-101114?style=flat&amp;labelColor=F4F5F7" /><img src="https://img.shields.io/badge/license-MIT-101114?style=flat&amp;labelColor=F4F5F7" alt="MIT License" /></picture></a>&nbsp;<a href="#install"><picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/browsers-Chrome%20%7C%20Firefox-181A1F?style=flat&amp;labelColor=0B0C0F" /><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/browsers-Chrome%20%7C%20Firefox-101114?style=flat&amp;labelColor=F4F5F7" /><img src="https://img.shields.io/badge/browsers-Chrome%20%7C%20Firefox-101114?style=flat&amp;labelColor=F4F5F7" alt="Supported browsers" /></picture></a>&nbsp;<a href="#build"><picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/bundle-188%20kB-181A1F?style=flat&amp;labelColor=0B0C0F" /><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/bundle-188%20kB-101114?style=flat&amp;labelColor=F4F5F7" /><img src="https://img.shields.io/badge/bundle-188%20kB-101114?style=flat&amp;labelColor=F4F5F7" alt="Bundle size 188 kB" /></picture></a>&nbsp;<a href="https://github.com/anandakrishnone/floatpane/stargazers"><picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/github/stars/anandakrishnone/floatpane?style=flat&amp;label=stars&amp;labelColor=0B0C0F&amp;color=181A1F" /><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/github/stars/anandakrishnone/floatpane?style=flat&amp;label=stars&amp;labelColor=F4F5F7&amp;color=101114" /><img src="https://img.shields.io/github/stars/anandakrishnone/floatpane?style=flat&amp;label=stars&amp;labelColor=F4F5F7&amp;color=101114" alt="GitHub stars" /></picture></a>

<br />

[Install](#install)&nbsp;·&nbsp;[Capabilities](#capabilities)&nbsp;·&nbsp;[Supported Sites](#supported-sites)&nbsp;·&nbsp;[Architecture](#architecture)&nbsp;·&nbsp;[Shortcuts](#shortcuts)&nbsp;·&nbsp;[Build](#build)

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/hero-light.svg" />
  <img src=".github/assets/hero-light.svg" alt="FloatPane spatial popup, frameless floating video with chapter scrubber, slim floating music strip, and whisper element picker" width="100%" />
</picture>

</div>

<br />

FloatPane floats any video, live call, music strip, or picked webpage area into an always-on-top window. Videos default to Chrome's 0px-titlebar frameless native PiP with DRM-safe OTT support built in, while Document PiP powers the Slim Music Strip, Whisper Element Picker, chapter scrubber, and Live Chat drawers. Everything runs locally inside your browser with zero external requests and zero telemetry.

---

## Install

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/icons/chrome-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/icons/chrome-light.svg" />
  <img src=".github/assets/icons/chrome-light.svg" alt="Chrome, Edge, Brave and Arc" width="244" height="24" />
</picture>

```bash
git clone https://github.com/anandakrishnone/floatpane.git
cd floatpane && pnpm install && pnpm build
```

Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `.output/chrome-mv3`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/icons/firefox-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/icons/firefox-light.svg" />
  <img src=".github/assets/icons/firefox-light.svg" alt="Firefox" width="96" height="24" />
</picture>

```bash
pnpm build:firefox
```

Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `.output/firefox-mv2/manifest.json`.

---

## Capabilities

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/features-grid-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/features-grid-light.svg" />
    <img src=".github/assets/features-grid-light.svg" alt="Six FloatPane capabilities: Frameless Video PiP, Whisper Element Picker, Slim Music Strip, Chapters and Live Chat, Auto-PiP and Iframes, and 100% Local 188 kB bundle" width="100%" />
  </picture>
</div>

<details>
<summary>Browser API support &amp; fallback notes</summary>

- **Chrome, Edge, Brave &amp; Arc (116+):** Full support for Frameless Native Video PiP, Document PiP (Slim Music Strip, Whisper Element Picker, Live Chat drawers), and Media Session Auto-PiP.
- **Firefox:** Built as a dedicated `firefox-mv2` bundle with `data_collection_permissions: { required: ["none"] }`. Uses Document PiP when available (Firefox 151+) and falls back cleanly to standard Video PiP.
- **Cross-origin iframes:** `frame-scout.content.ts` runs across embedded frames so videos nested inside third-party players still float cleanly.

</details>

---

## Supported Sites

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/sites-strip-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/sites-strip-light.svg" />
    <img src=".github/assets/sites-strip-light.svg" alt="YouTube, Netflix, Prime Video, JioHotstar, ZEE5, Google Meet, Twitch, Spotify, YouTube Music, ChatGPT, Claude, and GitHub" width="658" height="56" />
  </picture>
</div>

**All six site enhancements activate automatically with zero setup** on top of the universal video engine:

| Site Group | Automatic Behavior |
| :--- | :--- |
| **YouTube** | Chapters on scrubber, speed presets, mirrored captions, Skip Ad, playlist prev/next, Live Chat and Comments pop-out. |
| **Netflix, Prime Video, JioHotstar &amp; ZEE5** | DRM-safe frameless playback by default, exact provider detection (`netflix.com`, `primevideo.com`, `jiohotstar.com`, `hotstar.com`, `jiocinema.com`, `zee5.com`), toggleable Document PiP with live mirrored subtitles, Skip Intro, and Next Episode controls. |
| **Google Meet, Zoom Web &amp; Teams** | Floating call video with live Mic, Camera, Raise Hand, and Leave Call bindings. |
| **Twitch &amp; Kick** | Floating live stream paired with a toggleable Live Chat side drawer and Clip action. |
| **Spotify Web &amp; YouTube Music** | Headerless `380 x 80` Slim Floating Music Strip with album art, transport, active Like heart, and interactive progress hairline. |
| **ChatGPT, Claude, Gemini, GitHub &amp; Docs** | One-click panel presets plus the Whisper Element Picker (`Alt+Shift+P`) to float any DOM region on any site. |

---

## Architecture

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/architecture-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/architecture-light.svg" />
    <img src=".github/assets/architecture-light.svg" alt="FloatPane architecture from source tab content scripts through FloatPane Controller to Frameless Video PiP and Document PiP" width="100%" />
  </picture>
</div>

The top-frame coordinator (`content.ts`) pairs with an all-frames `frame-scout.content.ts` to score videos across open Shadow DOM trees and embedded iframes, automatically overriding `disablePictureInPicture`. Video sessions route to Chrome's 0px-titlebar native Video PiP by default, while Music Mini-Players, picked DOM elements, and Live Chat drawers open inside Document PiP with synced page stylesheets and guaranteed DOM restoration on close.

<details>
<summary>Source tree layout</summary>

```text
src/
├── types/        # Adapter contracts, settings schema, runtime messages, Document PiP types
├── shared/       # WXT storage helpers, Shadow DOM & CSS sync utils, timecodes
├── core/         # Video scorer, Video PiP, Document PiP, SVG icons, Whisper Picker, Auto-PiP, SPA watcher
├── adapters/     # AdapterRegistry + YouTube, OTT, Meetings, Live Streams, Music, Productivity, Universal
└── entrypoints/  # MV3/MV2 background worker, content coordinator, iframe scout, Preact Popup & Options
```

</details>

---

## Shortcuts

| Action | macOS | Windows / Linux |
| :--- | :--- | :--- |
| Float active media / Return to tab | `⌥ P` | `Alt+P` |
| Pick any element on page | `⌥ ⇧ P` | `Alt+Shift+P` |
| Adjust picker scope (parent / child) | `↑` / `↓` or Scroll | `↑` / `↓` or Scroll |
| Play / Pause inside Document PiP | `Space` or `K` | `Space` or `K` |
| Seek back / forward (`5s`–`30s`) | `←` / `→` | `←` / `→` |
| Mute / Return to tab | `M` / `Esc` | `M` / `Esc` |

Customize browser shortcuts anytime at `chrome://extensions/shortcuts`.

---

## Build

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/icons/terminal-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/icons/terminal-light.svg" />
  <img src=".github/assets/icons/terminal-light.svg" alt="Build from Source" width="168" height="24" />
</picture>

Requires Node 22+ and `pnpm`.

```bash
pnpm install        # Install dependencies and prepare WXT types
pnpm dev            # Chrome / Chromium dev build with HMR
pnpm dev:firefox    # Firefox dev build
pnpm compile        # Strict TypeScript check (tsc --noEmit)
pnpm test           # Run 9 Vitest unit & component suites (49 tests)
pnpm build          # Production Chrome MV3 bundle (.output/chrome-mv3)
pnpm build:firefox  # Production Firefox MV2 bundle (.output/firefox-mv2)
pnpm zip            # Package Chrome Web Store submission ZIP
pnpm zip:firefox    # Package Firefox AMO submission ZIP
```

---

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/footer-divider-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/footer-divider-light.svg" />
  <img src=".github/assets/footer-divider-light.svg" alt="" width="112" height="8" />
</picture>

<br />

MIT License · Built with WXT, TypeScript, and Preact by [Ananda Krishnan P S](https://github.com/anandakrishnone)

</div>
