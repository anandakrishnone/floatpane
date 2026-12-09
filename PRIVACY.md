# FloatPane Privacy Policy

**Effective Date:** December 9, 2026

FloatPane ("the Extension") is an open-source, 100% local browser extension built by Ananda Krishnan P S.

## Data Collection

**FloatPane does not collect, store, transmit, sell, or share any personal data, browsing history, page content, or telemetry.**

- **Zero network requests:** FloatPane makes no outbound network requests and embeds no analytics, tracking scripts, crash reporters, or remote code.
- **100% local storage:** Your settings (such as Auto-PiP, seek interval, caption size, remembered window dimensions, and per-site preferences) are saved strictly inside your browser's local extension storage (`chrome.storage.local` / `browser.storage.local`) and never leave your device.

## Permissions Explained

FloatPane requests only the minimum browser permissions required to float videos and webpage elements:

- **`storage`:** Saves your local preferences and per-site settings on your device.
- **`activeTab`:** Lets the toolbar popup and keyboard shortcuts inspect and toggle Picture-in-Picture on the tab you are actively viewing.
- **`<all_urls>` (host access):** Required so FloatPane's local content scripts can detect playing `<video>` elements (including inside Shadow DOM and embedded iframes), apply site adapters (YouTube, Netflix, Prime Video, JioHotstar, ZEE5, Google Meet, Zoom, Teams, Twitch, Kick, Spotify, YouTube Music, and more), and power the Element Picker on any website you choose. All inspection happens transiently in memory on your device.

## Open Source & Contact

FloatPane's full source code is publicly auditable at:
https://github.com/anandakrishnone/floatpane

For questions or privacy inquiries, please open an issue at:
https://github.com/anandakrishnone/floatpane/issues
