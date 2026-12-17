import type { SiteBrandId } from '../../types/messages';

interface BrandIconProps {
  brand: SiteBrandId;
  favIconUrl?: string;
  size?: number;
}

interface FlatIconSpec {
  vb: string;
  paths: ReadonlyArray<readonly [d: string, fill: string]>;
  bgRect?: readonly [w: number, h: number, rx: number, fill: string];
}

const FLAT_ICONS: Partial<Record<SiteBrandId, FlatIconSpec>> = {
  youtube: {
    vb: '0 0 28.6 20',
    paths: [
      [
        'M28 3.1C27.6 1.9 26.7.9 25.4.6C23.2 0 14.3 0 14.3 0C14.3 0 5.4 0 3.1.6C1.9.9.9 1.9.6 3.1C0 5.4 0 10 0 10C0 10 0 14.6.6 16.9C.9 18.1 1.9 19.1 3.1 19.4C5.4 20 14.3 20 14.3 20C14.3 20 23.2 20 25.4 19.4C26.7 19.1 27.6 18.1 28 16.9C28.6 14.6 28.6 10 28.6 10C28.6 10 28.6 5.4 28 3.1Z',
        '#FF0000',
      ],
      ['M11.4 14.3L18.8 10L11.4 5.7V14.3Z', '#FFF'],
    ],
  },
  prime: {
    vb: '0 0 32 32',
    bgRect: [32, 32, 7, '#0779FF'],
    paths: [
      [
        'M14.6 19.8c-2.6-.2-4.7-.8-6.8-1.8-1.4-.7-2.3-1.3-3.2-2.3-.7-.8-1.1-1.3-1.2-1.6-.1-.3.1-.4.3-.4.2 0 .4.2.9.5 2 1.5 4.7 2.7 7.8 3.2 2.9.5 5.8.4 8.7-.2 1-.2 1.8-.4 2.7-.7.7-.2 1.1-.4 1.8-.7.4-.2.6-.3.7-.3.2 0 .2 0 .3.1.1.2.1.3 0 .6-.1.2-.4.5-.7.7-1.9 1.5-4.9 2.6-8.2 2.9-.6.1-2.5.1-3 0zM26.8 18c-.2-.2-.2-.3.2-.8.4-.7.7-1.5.8-2 .1-.4 0-.6-.5-.6-.4-.1-1.4 0-2.1.1-.1 0-.3 0-.5 0-.2 0-.3 0-.3-.1 0 0-.1-.1-.1-.2 0-.1 0-.1.1-.2.1-.2.4-.3.8-.5.6-.3 1.2-.4 1.9-.4.9 0 1.7.2 1.9.6.1.1.1.1.1.6 0 .3 0 .5 0 .7-.1.7-.5 1.4-.9 1.9-.3.3-.8.8-1 .9-.2.1-.3.1-.5 0z',
        '#FFF',
      ],
    ],
  },
  meet: {
    vb: '0 0 87.5 72',
    paths: [
      ['M49.5 36l8.5 9.8 11.5 7.3 2-17-2-16.6-11.7 6.4z', '#00832d'],
      ['M0 51.5V66c0 3.3 2.7 6 6 6h14.5l3-11-3-9.5-9.9-3z', '#0066da'],
      ['M20.5 0L0 20.5l10.6 3 10-3 3-9.4z', '#e94235'],
      ['M20.5 20.5H0v31h20.5z', '#2684fc'],
      [
        'M82.6 8.7L69.5 19.4v33.7l13.2 10.8c2 1.5 4.9.1 4.9-2.4V11c0-2.5-2.9-3.9-4.9-2.3zM49.5 36v15.5h-29V72h43c3.3 0 6-2.7 6-6V53.1z',
        '#00ac47',
      ],
      ['M63.5 0h-43v20.5h29V36l20-16.6V6c0-3.3-2.7-6-6-6z', '#ffba00'],
    ],
  },
  teams: {
    vb: '0 0 24 24',
    paths: [
      [
        'M20.6 8.1q-.5 0-1-.2-.5-.2-.8-.6-.4-.4-.6-.8Q18 6.1 18 5.5q0-.5.2-1t.6-.8q.4-.4.8-.6.5-.2 1-.2.5 0 1 .2t.8.6q.4.4.6.8.2.5.2 1 0 .6-.2 1-.2.5-.6.8-.4.4-.8.6-.5.2-1 .2zm0-3.7q-.5 0-.8.3-.3.3-.3.8 0 .5.3.8.3.3.8.3.5 0 .8-.3.3-.3.3-.8 0-.5-.3-.8-.3-.3-.8-.3zM24 10v5.6q0 .8-.3 1.5-.3.7-.8 1.2-.5.5-1.2.8-.7.3-1.5.3-.4 0-.9-.1-.5-.1-.8-.3-.3 1-.9 1.7-.6.8-1.3 1.3-.8.6-1.7.9-.9.3-1.9.3-1.1 0-2.2-.4-1-.4-1.8-1.1-.8-.7-1.3-1.7t-.7-2.1h-5.8q-.4 0-.7-.3T0 16.9V6.9q0-.4.3-.7t.7-.3h8.6q-.3-.7-.3-1.5 0-.7.3-1.4.3-.6.8-1.1.5-.5 1.1-.7.6-.3 1.4-.3t1.4.3q.6.3 1.1.8.5.5.8 1.1.3.6.3 1.4t-.3 1.4q-.3.6-.7 1.1-.5.5-1.1.8-.6.3-1.4.3-.2 0-.4 0-.2 0-.4-.1v1.1h10.9q.5 0 .8.3.3.3.3.8zM12.8 2.4q-.4 0-.8.2-.4.2-.6.4-.3.3-.4.6-.2.4-.2.8 0 .4.2.8.2.4.4.6.3.3.6.4.4.2.8.2.4 0 .8-.2.4-.2.6-.4.3-.3.4-.6.2-.4.2-.8 0-.4-.2-.8-.2-.4-.4-.6-.3-.3-.6-.4-.4-.2-.8-.2zM6.9 9.8h2.3V7.9H2.8v1.9h2.3v6h1.9zm10.3 7.3v-6.7H12v6.5q0 .4-.3.7t-.7.3H8.3q.2.8.6 1.5.4.7 1 1.2.6.5 1.3.8.7.3 1.6.3.9 0 1.7-.4.8-.4 1.4-1 .6-.6 1-1.4.4-.8.4-1.8zm5.3-1.5v-5.2h-3.7v6.9q.3.3.7.5.4.1.8.1.5 0 .9-.2.4-.2.7-.5.3-.3.5-.7t.2-.9Z',
        '#5B5FC7',
      ],
    ],
  },
  twitch: {
    vb: '0 0 24 28',
    paths: [
      ['M22 13l-4 4h-4l-3.5 3.5V17H6V2h16Z', '#FFF'],
      ['M5 0L0 5v18h6v5l5-5h4l9-9V0H5zm17 13l-4 4h-4l-3.5 3.5V17H6V2h16v11zM17 5.5h2v6h-2zm-5.5 0h2v6h-2z', '#9146FF'],
    ],
  },
  kick: {
    vb: '0 0 24 24',
    paths: [
      ['M1.3 0h8v5.3H12V2.7h2.7V0h8v8H20v2.7h-2.7v2.7H20V16h2.7v8h-8v-2.7H12v-2.7H9.3V24h-8Z', '#53FC18'],
    ],
  },
  spotify: {
    vb: '0 0 256 256',
    paths: [
      [
        'M128 0C57 0 0 57 0 128c0 71 57 128 128 128 71 0 128-57 128-128C256 57 199 0 128 0Zm59 185c-2 4-7 5-11 3-30-18-68-23-112-12a8 8 0 0 1 -10-6 8 8 0 0 1 6-10c49-11 91-6 124 14 4 2 5 7 3 11Zm16-35c-3 5-9 6-14 3-34-21-87-27-128-15-5 2-11-1-12-7-2-5 1-11 7-12 46-14 104-7 144 17 5 3 6 9 3 14Zm1-36C162 89 94 87 55 99c-6 2-13-2-15-8-2-6 2-13 8-15C93 62 168 65 216 93c6 3 8 11 4 16-3 6-11 8-16 4Z',
        '#1ED760',
      ],
    ],
  },
  chatgpt: {
    vb: '0 0 24 24',
    paths: [
      [
        'M22.3 9.8a6 6 0 0 0 -.5-4.9 6 6 0 0 0 -6.5-2.9A6.1 6.1 0 0 0 5 4.2a6 6 0 0 0 -4 2.9 6 6 0 0 0 .7 7.1 6 6 0 0 0 .5 4.9 6.1 6.1 0 0 0 6.5 2.9A6 6 0 0 0 13.3 24a6.1 6.1 0 0 0 5.8-4.2 6 6 0 0 0 4-2.9 6.1 6.1 0 0 0 -.7-7.1zm-9 12.6a4.5 4.5 0 0 1 -2.9-1l.1-.1 4.8-2.8a.8.8 0 0 0 .4-.7v-6.7l2 1.2a.1.1 0 0 1 0 .1v5.6a4.5 4.5 0 0 1 -4.5 4.5zm-9.7-4.1a4.5 4.5 0 0 1 -.5-3l.1.1 4.8 2.8a.8.8 0 0 0 .8 0l5.8-3.4v2.3a.1.1 0 0 1 0 .1L9.7 20a4.5 4.5 0 0 1 -6.1-1.6zM2.3 7.9a4.5 4.5 0 0 1 2.4-2V11.6a.8.8 0 0 0 .4.7l5.8 3.4-2 1.2a.1.1 0 0 1 -.1 0l-4.8-2.8A4.5 4.5 0 0 1 2.3 7.9zm16.6 3.9L13.1 8.4 15.1 7.2a.1.1 0 0 1 .1 0l4.8 2.8a4.5 4.5 0 0 1 -.7 8.1v-5.7a.8.8 0 0 0 -.4-.7zm2-3l-.1-.1-4.8-2.8a.8.8 0 0 0 -.8 0L9.4 9.2V6.9a.1.1 0 0 1 0-.1l4.8-2.8a4.5 4.5 0 0 1 6.7 4.7zM8.3 12.9l-2-1.2a.1.1 0 0 1 0-.1V6.1a4.5 4.5 0 0 1 7.4-3.5l-.1.1L8.7 5.5a.8.8 0 0 0 -.4.7zm1.1-2.4l2.6-1.5 2.6 1.5v3l-2.6 1.5-2.6-1.5Z',
        'currentColor',
      ],
    ],
  },
  claude: {
    vb: '0 0 100 100',
    paths: [
      [
        'm19.6 66.5 19.7-11 .3-1-.3-.5h-1l-3.3-.2-11.2-.3L14 53l-9.5-.5-2.4-.5L0 49l.2-1.5 2-1.3 2.9.2 6.3.5 9.5.6 6.9.4L38 49.1h1.6l.2-.7-.5-.4-.4-.4L29 41l-10.6-7-5.6-4.1-3-2-1.5-2-.6-4.2 2.7-3 3.7.3.9.2 3.7 2.9 8 6.1L37 36l1.5 1.2.6-.4.1-.3-.7-1.1L33 25l-6-10.4-2.7-4.3-.7-2.6c-.3-1-.4-2-.4-3l3-4.2L28 0l4.2.6L33.8 2l2.6 6 4.1 9.3L47 29.9l2 3.8 1 3.4.3 1h.7v-.5l.5-7.2 1-8.7 1-11.2.3-3.2 1.6-3.8 3-2L61 2.6l2 2.9-.3 1.8-1.1 7.7L59 27.1l-1.5 8.2h.9l1-1.1 4.1-5.4 6.9-8.6 3-3.5L77 13l2.3-1.8h4.3l3.1 4.7-1.4 4.9-4.4 5.6-3.7 4.7-5.3 7.1-3.2 5.7.3.4h.7l12-2.6 6.4-1.1 7.6-1.3 3.5 1.6.4 1.6-1.4 3.4-8.2 2-9.6 2-14.3 3.3-.2.1.2.3 6.4.6 2.8.2h6.8l12.6 1 3.3 2 1.9 2.7-.3 2-5.1 2.6-6.8-1.6-16-3.8-5.4-1.3h-.8v.4l4.6 4.5 8.3 7.5L89 80.1l.5 2.4-1.3 2-1.4-.2-9.2-7-3.6-3-8-6.8h-.5v.7l1.8 2.7 9.8 14.7.5 4.5-.7 1.4-2.6 1-2.7-.6-5.8-8-6-9-4.7-8.2-.5.4-2.9 30.2-1.3 1.5-3 1.2-2.5-2-1.4-3 1.4-6.2 1.6-8 1.3-6.4 1.2-7.9.7-2.6v-.2H49L43 72l-9 12.3-7.2 7.6-1.7.7-3-1.5.3-2.8L24 86l10-12.8 6-7.9 4-4.6-.1-.5h-.3L17.2 77.4l-4.7.6-2-2 .2-3 1-1 8-5.5Z',
        '#D97757',
      ],
    ],
  },
  github: {
    vb: '0 0 24 24',
    paths: [
      [
        'M12 .3c-6.6 0-12 5.4-12 12 0 5.3 3.4 9.8 8.2 11.4.6.1.8-.3.8-.6 0-.3 0-1 0-2-3.3.7-4-1.6-4-1.6C4.4 18.1 3.6 17.7 3.6 17.7c-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2 1-.3 2-.4 3-.4 1 0 2 .1 3 .4 2.3-1.6 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2 0 1.6 0 2.9 0 3.3 0 .3.2.7.8.6C20.6 22.1 24 17.6 24 12.3c0-6.6-5.4-12-12-12',
        'currentColor',
      ],
    ],
  },
};

export function BrandIcon({ brand, favIconUrl, size = 17 }: BrandIconProps) {
  const flat = FLAT_ICONS[brand];
  if (flat) {
    return (
      <svg width={size} height={size} viewBox={flat.vb} fill="none" aria-hidden="true">
        {flat.bgRect && (
          <rect
            width={flat.bgRect[0]}
            height={flat.bgRect[1]}
            rx={flat.bgRect[2]}
            fill={flat.bgRect[3]}
          />
        )}
        {flat.paths.map(([d, fill], idx) => (
          <path key={idx} d={d} fill={fill} />
        ))}
      </svg>
    );
  }

  if (brand === 'ytmusic') {
    return (
      <svg width={size} height={size} viewBox="0 0 192 192" fill="none" aria-hidden="true">
        <circle cx="96" cy="96" r="88" fill="#FF0000" />
        <path
          d="M96 50c25 0 46 20 46 46S121 142 96 142 50 121 50 96 71 50 96 50m0-6c-29 0-52 23-52 52 0 29 23 52 52 52s52-23 52-52c0-29-23-52-52-52z"
          fill="#FFF"
        />
        <path d="m79 122 45-26-45-26z" fill="#FFF" />
      </svg>
    );
  }

  if (brand === 'instagram') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <defs>
          <radialGradient id="fp-ig-g" cx="30%" cy="107%" r="150%">
            <stop offset="0%" stop-color="#FDF497" />
            <stop offset="5%" stop-color="#FDF497" />
            <stop offset="45%" stop-color="#FD5949" />
            <stop offset="60%" stop-color="#D6249F" />
            <stop offset="90%" stop-color="#285AEB" />
          </radialGradient>
        </defs>
        <rect x="2" y="2" width="20" height="20" rx="5.5" stroke="url(#fp-ig-g)" stroke-width="2.1" />
        <circle cx="12" cy="12" r="4.6" stroke="url(#fp-ig-g)" stroke-width="2.1" />
        <circle cx="17.6" cy="6.4" r="1.35" fill="url(#fp-ig-g)" />
      </svg>
    );
  }

  if (brand === 'netflix') {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="fp-nf-l" x1="7.8" y1="42.4" x2="22.2" y2="36.5" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="#B1060F" />
            <stop offset="0.55" stop-color="#7B010C" />
            <stop offset="1" stop-color="#E50914" stop-opacity="0" />
          </linearGradient>
          <linearGradient id="fp-nf-r" x1="45.6" y1="52.2" x2="31" y2="58.3" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="#B1060F" />
            <stop offset="0.62" stop-color="#7B010C" />
            <stop offset="1" stop-color="#B1060F" stop-opacity="0" />
          </linearGradient>
        </defs>
        <g transform="translate(22.4,0)">
          <path d="M-.1-.1.2 100.3C7.6 98.9 13.3 99 19.8 98.4V0Z" fill="url(#fp-nf-l)" />
          <path d="m35.4 0h19.9l.2 100-20.3-3.3z" fill="url(#fp-nf-r)" />
          <path d="M.1 0C.6 1.2 34.7 98.2 34.7 98.2c5.6 0 13.1.9 20.5 1.7L19.7 0Z" fill="#E50914" />
        </g>
      </svg>
    );
  }

  if (brand === 'hotstar') {
    return (
      <svg width={size} height={size} viewBox="0 0 26 26" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="fp-jh-bg" x1="0" y1="0" x2="26" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#0051FF" />
            <stop offset="52%" stop-color="#6B21A8" />
            <stop offset="100%" stop-color="#E6007E" />
          </linearGradient>
        </defs>
        <rect width="26" height="26" rx="6" fill="url(#fp-jh-bg)" />
        <path
          d="M14.4 10l-.4-5.2c-.5.5-1.5 3.8-1.8 4.7l-3-1.6 1.5 3-7.5-1.3c.3.1 1.3.6 1.7.8 1.7.9 3.4 1.6 5.2 2.6-.2.3-1.5 1.3-1.8 1.6-.7.6-1.2 1-1.8 1.5 1-.1 3.9-1.2 5.1-1.3l0 6.9c0 0 .1-.1.1-.1 0 0 0-.1.1-.1 0-.1.1-.1.1-.2.1-.1.1-.3.2-.5.1-.3.2-.6.4-.9l2.1-5.4 5.6 1.1c-.9-.9-3.6-2.6-4.3-3.3.1-.3.6-.7.9-1l5.6-6c.3-.3.7-.7.9-1.1-.8.5-6 4.2-7.6 5.3-.2.1-.4.2-.6.4-.2.1-.4.3-.6.2z"
          fill="#FFF"
        />
      </svg>
    );
  }

  if (brand === 'zee5') {
    return (
      <svg width={size} height={size} viewBox="0 0 227 187" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="fp-z5-g" x1="142" y1="109" x2="220" y2="63" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="#1ABED4" />
            <stop offset="0.1" stop-color="#69BC47" />
            <stop offset="0.4" stop-color="#F89422" />
            <stop offset="0.7" stop-color="#F89024" />
            <stop offset="1" stop-color="#EC2B8D" />
          </linearGradient>
        </defs>
        <polygon points="102 2 4 2 4 9 92 9 0 183 129 183 129 177 41 177 133 2" fill="currentColor" opacity="0.82" />
        <path
          d="M147 25l-11 70h8c9-19 36-26 54-15 18 10 21 37 13 54-13 30-64 23-69-9h-9c6 44 75 50 88 7 17-50-39-87-75-49l8-50h60v-8h-67Z"
          fill="url(#fp-z5-g)"
        />
      </svg>
    );
  }

  if (brand === 'zoom') {
    return (
      <svg width={size} height={size} viewBox="0 0 256 256" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="fp-zoom-g" x1="24%" y1="96%" x2="76%" y2="4%">
            <stop offset="0%" stop-color="#0845BF" />
            <stop offset="50%" stop-color="#0B5CFF" />
            <stop offset="100%" stop-color="#4F90EE" />
          </linearGradient>
        </defs>
        <path
          d="M256 128c0 14-1 27-3 40-7 43-41 78-84 84C155 255 142 256 128 256c-14 0-27-1-40-3-43-7-78-41-84-84C1 155 0 142 0 128c0-14 1-27 3-40 7-43 41-78 84-84C101 1 114 0 128 0c14 0 27 1 40 3 43 7 78 41 84 84C255 101 256 114 256 128Z"
          fill="url(#fp-zoom-g)"
        />
        <path
          d="M204 208H75c-8 0-17-5-20-12-5-9-3-19 4-26l90-90H84c-18 0-32-14-32-32h119c8 0 17 5 20 12 5 9 3 19-4 26l-90 90h74c18 0 32 14 32 32Z"
          fill="#FFF"
        />
      </svg>
    );
  }

  if (brand === 'gemini') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="fp-gem-g" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#4285F4" />
            <stop offset="50%" stop-color="#9B72CB" />
            <stop offset="100%" stop-color="#D96570" />
          </linearGradient>
        </defs>
        <path
          d="M11 19.3Q12 21.5 12 24q0-2.5.9-4.7 1-2.2 2.6-3.8t3.8-2.5Q21.5 12 24 12q-2.5 0-4.7-.9a12.3 12.3 0 0 1 -3.8-2.6 12.3 12.3 0 0 1 -2.6-3.8Q12 2.5 12 0q0 2.5-1 4.7-.9 2.2-2.5 3.8a12.3 12.3 0 0 1 -3.8 2.6Q2.5 12 0 12q2.5 0 4.7 1 2.2.9 3.8 2.6t2.6 3.8"
          fill="url(#fp-gem-g)"
        />
      </svg>
    );
  }

  if (favIconUrl && /^https?:\/\//i.test(favIconUrl)) {
    return (
      <img
        src={favIconUrl}
        alt=""
        width={size}
        height={size}
        style={{ borderRadius: '4px', display: 'block', objectFit: 'contain' }}
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </svg>
  );
}
