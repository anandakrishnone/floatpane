import { defineConfig } from 'wxt';
import preact from '@preact/preset-vite';

export default defineConfig({
  srcDir: 'src',
  publicDir: 'public',
  vite: () => ({
    plugins: [preact()],
  }),
  manifest: ({ browser }) => ({
    name: 'FloatPane - Universal Picture-in-Picture',
    short_name: 'FloatPane',
    description:
      'Float any video, call, music strip, or picked webpage area in Picture-in-Picture across YouTube, Netflix, JioHotstar, ZEE5 & more.',
    version: '0.1.0',
    permissions: ['storage', 'activeTab'],
    host_permissions: ['<all_urls>'],
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    action: {
      default_title: 'FloatPane - Pop out video or element',
      default_icon: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        128: 'icon/128.png',
      },
    },
    commands: {
      'toggle-pip': {
        suggested_key: {
          default: 'Alt+P',
          mac: 'Alt+P',
        },
        description: 'Toggle FloatPane Picture-in-Picture for the active tab',
      },
      'start-picker': {
        suggested_key: {
          default: 'Alt+Shift+P',
          mac: 'Alt+Shift+P',
        },
        description: 'Pick any webpage element to pop out into a floating window',
      },
    },
    ...(browser === 'firefox'
      ? {
          content_security_policy: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
          browser_specific_settings: {
            gecko: {
              id: 'floatpane@anandakrishnone.github.io',
              strict_min_version: '128.0',
              data_collection_permissions: {
                required: ['none'],
              },
            },
          },
        }
      : {
          content_security_policy: {
            extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
          },
        }),
  }),
});
