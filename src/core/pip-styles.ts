import pipBaseCss from './pip-styles.css?inline';

export function getDocumentPiPBaseStyles(captionFontSize = 15): string {
  return `${pipBaseCss}:root{--fp-caption-size:${captionFontSize}px}`;
}

export const HOST_PLACEHOLDER_STYLES =
  'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;box-sizing:border-box;border-radius:10px;border:1px solid rgba(255,255,255,0.11);background:#0c0c0f;color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter",sans-serif;font-size:12.5px;padding:16px;text-align:center;cursor:pointer;';
