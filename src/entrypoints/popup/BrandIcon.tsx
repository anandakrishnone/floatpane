import type { SiteBrandId } from '../../types/messages';

interface BrandIconProps {
  brand: SiteBrandId;
  favIconUrl?: string;
  size?: number;
}

export function BrandIcon({ brand, favIconUrl, size = 17 }: BrandIconProps) {
  if (brand === 'youtube' || brand === 'ytmusic') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        {brand === 'ytmusic' ? (
          <>
            <circle cx="14" cy="14" r="12" fill="#FF0000" />
            <circle cx="14" cy="14" r="7.2" stroke="#FFFFFF" stroke-width="1.4" />
            <polygon points="12,10.5 18,14 12,17.5" fill="#FFFFFF" />
          </>
        ) : (
          <>
            <rect x="1.5" y="5" width="25" height="18" rx="5.5" fill="#FF0000" />
            <polygon points="11.5,10 19,14 11.5,18" fill="#FFFFFF" />
          </>
        )}
      </svg>
    );
  }

  if (brand === 'netflix') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="6" fill="#141414" />
        <path d="M9.5 21V7h2.8v14H9.5zM15.7 21V7h2.8v14h-2.8z" fill="#B1060F" />
        <path d="M9.5 7h2.9l6.1 14h-2.9L9.5 7z" fill="#E50914" />
      </svg>
    );
  }

  if (brand === 'prime') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="6" fill="#00A8E1" />
        <polygon points="11,9.5 19,14 11,18.5" fill="#FFFFFF" />
      </svg>
    );
  }

  if (brand === 'hotstar') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="fp-jh-bg" x1="2" y1="2" x2="26" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#0B5CFF" />
            <stop offset="100%" stop-color="#D90479" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="24" height="24" rx="6" fill="url(#fp-jh-bg)" />
        <path
          d="M14 6.5l1.9 4.8 5.1.4-3.9 3.3 1.2 5-4.3-2.7-4.3 2.7 1.2-5-3.9-3.3 5.1-.4L14 6.5z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }

  if (brand === 'zee5') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="6" fill="#0F0617" />
        <circle cx="14" cy="14" r="9.2" stroke="#A855F7" stroke-width="1.5" stroke-dasharray="38 15" stroke-linecap="round" />
        <path
          d="M9.2 10.5H14.2L9.2 17.5H14.4M20.0 10.5H16.8V13.6H18.7C19.8 13.6 20.3 14.3 20.3 15.5C20.3 16.7 19.4 17.5 18.2 17.5C17.3 17.5 16.7 17.1 16.4 16.6"
          stroke="#FFFFFF"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    );
  }

  if (brand === 'meet') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d="M16 14v5.5a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2V14H16z" fill="#00832D" />
        <path d="M16 8.5V14H4.5V8.5a2 2 0 0 1 2-2H14a2 2 0 0 1 2 2z" fill="#0066DA" />
        <path d="M16 14l6.5-5.2a1 1 0 0 1 1.6.8v8.8a1 1 0 0 1-1.6.8L16 14z" fill="#00AC47" />
        <path d="M16 14v5.5h-4.5V14H16z" fill="#FFBA00" />
        <path d="M4.5 14h7v7.5H6.5a2 2 0 0 1-2-2V14z" fill="#2684FC" />
      </svg>
    );
  }

  if (brand === 'zoom') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="6" fill="#2D8CFF" />
        <rect x="6.5" y="10" width="10.5" height="8" rx="2" fill="#FFFFFF" />
        <polygon points="18,12.2 22,9.8 22,18.2 18,15.8" fill="#FFFFFF" />
      </svg>
    );
  }

  if (brand === 'teams') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="6" fill="#505AC9" />
        <path d="M9 10h10v2.4h-3.7V20h-2.6v-7.6H9V10z" fill="#FFFFFF" />
      </svg>
    );
  }

  if (brand === 'twitch') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="6" fill="#9146FF" />
        <path d="M8.5 7h12v9.5l-3.2 3.2h-3l-2.3 2.3v-2.3H8.5V7z" fill="#FFFFFF" />
        <rect x="13" y="10" width="1.8" height="4.2" fill="#9146FF" />
        <rect x="16.8" y="10" width="1.8" height="4.2" fill="#9146FF" />
      </svg>
    );
  }

  if (brand === 'kick') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="6" fill="#0B0E0F" />
        <path d="M9 7h3.8v4.5L16.5 7H20l-4.8 6.5L20.5 21h-3.8l-3.9-5.5V21H9V7z" fill="#53FC18" />
      </svg>
    );
  }

  if (brand === 'spotify') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <circle cx="14" cy="14" r="12" fill="#1DB954" />
        <path d="M8.5 11.2c3.8-1 8.4-.7 11.5 1" stroke="#0B0D12" stroke-width="2" stroke-linecap="round" />
        <path d="M9.4 14.8c3.1-.8 6.8-.5 9.4.9" stroke="#0B0D12" stroke-width="1.8" stroke-linecap="round" />
        <path d="M10.4 18.2c2.3-.5 5.1-.3 7.1.7" stroke="#0B0D12" stroke-width="1.6" stroke-linecap="round" />
      </svg>
    );
  }

  if (brand === 'chatgpt') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="7" fill="#10A37F" />
        <circle cx="14" cy="14" r="5" stroke="#FFFFFF" stroke-width="1.8" />
        <path d="M14 6.5v2.8M14 18.7v2.8M6.5 14h2.8M18.7 14h2.8" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    );
  }

  if (brand === 'claude') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="7" fill="#D97757" />
        <path d="M14 7v14M7 14h14M9 9l10 10M19 9L9 19" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" />
      </svg>
    );
  }

  if (brand === 'gemini') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="7" fill="#1A73E8" />
        <path d="M14 6c.9 4.5 3.5 7.1 8 8-4.5.9-7.1 3.5-8 8-.9-4.5-3.5-7.1-8-8 4.5-.9 7.1-3.5 8-8z" fill="#FFFFFF" />
      </svg>
    );
  }

  if (brand === 'github') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path
          fill-rule="evenodd"
          clip-rule="evenodd"
          d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.72-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.05 1.53 1.05.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.35 9.35 0 0 1 12 6.84c.85 0 1.71.12 2.51.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.64 1.03 2.76 0 3.94-2.34 4.81-4.57 5.06.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.6.69.49A10.22 10.22 0 0 0 22 12.23C22 6.58 17.52 2 12 2z"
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
