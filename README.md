<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/header-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/header-light.svg" />
  <img src=".github/assets/header-light.svg" alt="FloatPane" width="218" height="56" />
</picture>

<br />

**Universal Picture-in-Picture, floating widget, and local MKV player extension for every website.**

<sub>317 kB zipped &nbsp;·&nbsp; Chrome, Edge, Brave, Arc &amp; Firefox &nbsp;·&nbsp; Offline MKV &amp; Dolby E-AC-3 &nbsp;·&nbsp; Zero telemetry</sub>

<br />

<a href="https://microsoftedge.microsoft.com/addons/detail/pmafpkohkhcgkchdlbpmodlgbbjdmfaa"><picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/Edge%20Add--ons-Install-181A1F?style=flat&amp;labelColor=0B0C0F" /><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/Edge%20Add--ons-Install-101114?style=flat&amp;labelColor=F4F5F7" /><img src="https://img.shields.io/badge/Edge%20Add--ons-Install-101114?style=flat&amp;labelColor=F4F5F7" alt="Install from Microsoft Edge Add-ons" /></picture></a>&nbsp;<a href="LICENSE"><picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/license-MIT-181A1F?style=flat&amp;labelColor=0B0C0F" /><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/license-MIT-101114?style=flat&amp;labelColor=F4F5F7" /><img src="https://img.shields.io/badge/license-MIT-101114?style=flat&amp;labelColor=F4F5F7" alt="MIT License" /></picture></a>&nbsp;<a href="#install"><picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/browsers-Chrome%20%7C%20Edge%20%7C%20Firefox-181A1F?style=flat&amp;labelColor=0B0C0F" /><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/browsers-Chrome%20%7C%20Edge%20%7C%20Firefox-101114?style=flat&amp;labelColor=F4F5F7" /><img src="https://img.shields.io/badge/browsers-Chrome%20%7C%20Edge%20%7C%20Firefox-101114?style=flat&amp;labelColor=F4F5F7" alt="Supported browsers" /></picture></a>&nbsp;<a href="#build"><picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/badge/zip-317%20kB-181A1F?style=flat&amp;labelColor=0B0C0F" /><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/badge/zip-317%20kB-101114?style=flat&amp;labelColor=F4F5F7" /><img src="https://img.shields.io/badge/zip-317%20kB-101114?style=flat&amp;labelColor=F4F5F7" alt="Zipped bundle 317 kB" /></picture></a>&nbsp;<a href="https://github.com/anandakrishnone/floatpane/stargazers"><picture><source media="(prefers-color-scheme: dark)" srcset="https://img.shields.io/github/stars/anandakrishnone/floatpane?style=flat&amp;label=stars&amp;labelColor=0B0C0F&amp;color=181A1F" /><source media="(prefers-color-scheme: light)" srcset="https://img.shields.io/github/stars/anandakrishnone/floatpane?style=flat&amp;label=stars&amp;labelColor=F4F5F7&amp;color=101114" /><img src="https://img.shields.io/github/stars/anandakrishnone/floatpane?style=flat&amp;label=stars&amp;labelColor=F4F5F7&amp;color=101114" alt="GitHub stars" /></picture></a>

<br />

[Install](#install)&nbsp;·&nbsp;[Capabilities](#capabilities)&nbsp;·&nbsp;[Supported Sites](#supported-sites)&nbsp;·&nbsp;[Local Player](#local-media-player)&nbsp;·&nbsp;[Architecture](#architecture)&nbsp;·&nbsp;[Shortcuts](#shortcuts)&nbsp;·&nbsp;[Build](#build)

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

- **Microsoft Edge Add-ons:** [Install FloatPane from Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/pmafpkohkhcgkchdlbpmodlgbbjdmfaa)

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
    <img src=".github/assets/features-grid-light.svg" alt="Six FloatPane capabilities: Frameless Video PiP, Whisper Element Picker, Slim Music Strip, Chapters and Live Chat, Auto-PiP and Iframes, and Local MKV Player with Dolby E-AC-3" width="100%" />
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
    <img src=".github/assets/sites-strip-light.svg" alt="YouTube, Instagram, Netflix, Prime Video, JioHotstar, ZEE5, Google Meet, Twitch, Spotify, YouTube Music, ChatGPT, Claude, and GitHub" width="712" height="56" />
  </picture>
</div>

**All seven site enhancements activate automatically with zero setup** on top of the universal video engine:

| Site Group | Automatic Behavior |
| :--- | :--- |
| **YouTube** | Custom FloatPane PiP with hover volume slider, single `CC` caption toggle (`C`), mirrored live captions, chapter scrubber, speed presets, Skip Ad, playlist prev/next, and Live Chat or Comments pop-out (zero Chrome Live Caption popup). |
| **YouTube Shorts &amp; Instagram Reels** | Auto-detected on-page floating pill (docked inside YouTube's masthead beside `+ Create` and in Instagram's open top-right corner) plus custom 9:16 portrait PiP with expandable volume slider (drag, scroll, or `Shift+↑/↓`), clean `↑`/`↓` arrows, single YouTube Shorts `CC` toggle with mirrored captions, animated in-window Auto-Scroll switch, and zero Live Caption clutter. |
| **Netflix, Prime Video, JioHotstar &amp; ZEE5** | DRM-safe frameless playback by default, exact provider detection (`netflix.com`, `primevideo.com`, `jiohotstar.com`, `hotstar.com`, `jiocinema.com`, `zee5.com`), toggleable Document PiP with live mirrored subtitles, Skip Intro, and Next Episode controls. |
| **Google Meet, Zoom Web &amp; Teams** | Floating call video with live Mic, Camera, Raise Hand, and Leave Call bindings. |
| **Twitch &amp; Kick** | Floating live stream paired with a toggleable Live Chat side drawer and Clip action. |
| **Spotify Web &amp; YouTube Music** | Headerless `380 x 80` Slim Floating Music Strip with album art, transport, active Like heart, and interactive progress hairline. |
| **ChatGPT, Claude, Gemini, GitHub &amp; Docs** | One-click panel presets plus the Whisper Element Picker (`Alt+Shift+P`) to float any DOM region on any site. |

---

## Local Media Player

Open the built-in local player directly from the popup header (`Play` icon) to drop any local `.mkv`, `.mp4`, `.webm`, `.mov`, `.mp3`, or `.flac` file right into your browser:

- **Streaming Matroska (MKV) multi-audio:** Random-access EBML demuxer (`Blob.slice`) discovers all embedded audio and subtitle tracks in milliseconds even on multi-gigabyte files.
- **In-browser Dolby Digital Plus (`E-AC-3` / `AC-3`):** Lazy-loaded WASM decoder plays 2.0, 5.1, and 7.1 Dolby tracks directly in Chrome, Edge, Brave, and Firefox alongside WebCodecs (`AAC`, `Opus`, `Vorbis`, `MP3`, `FLAC`) and `PCM`, plus synced external audio tracks.
- **Embedded &amp; external subtitles:** Auto-extracts embedded MKV `SRT`/`ASS` tracks and supports external `.srt`, `.vtt`, and `.ass` files with `±0.5s` sync delay and live subtitle mirroring in **Frameless PiP**.
- **0–200% volume boost, Queue &amp; Recent Media:** Web Audio soft-limited gain up to 200%, pointer-capture drag scrubbing, local auto-resume, remembered audio and subtitle track decisions for the last 10 files, multi-file VLC-style Queue (drag or button reordering, Shuffle, `Shift+N`/`Shift+P`, append without interrupting playback, and multi-select from Recent) + 1-click Recent Media shelf &amp; slide-over Library drawer (`R`) with frame previews, speed/aspect/loop controls, frame-step (`,`/`.`), PNG snapshot (`S`), and Frameless Picture-in-Picture (`P`).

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
├── shared/       # WXT storage, streaming MKV demuxer & E-AC-3 audio engine, subtitles, audio boost, CSS sync
├── core/         # Video scorer, Video PiP, Document PiP, SVG icons, Whisper Picker, Auto-PiP, SPA watcher
├── adapters/     # AdapterRegistry + YouTube, Shorts/Reels, OTT, Meetings, Live Streams, Music, Productivity, Universal
└── entrypoints/  # MV3/MV2 background worker, content coordinator, iframe scout, Popup, Options & Local Player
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
| Local Player: Open / Audio / Subtitles / PiP | `⌘ O` / `B` / `V` or `C` / `P` | `Ctrl+O` / `B` / `V` or `C` / `P` |
| Local Player: Seek / Jump % / Frame step | `J` `L` / `0`–`9` / `,` `.` | `J` `L` / `0`–`9` / `,` `.` |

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
pnpm test           # Run 17 Vitest unit & component suites (102 tests)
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
