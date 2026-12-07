const SVG_NS = 'http://www.w3.org/2000/svg';

export type PiPIconName =
  | 'play'
  | 'pause'
  | 'back10'
  | 'fwd10'
  | 'volume'
  | 'muted'
  | 'cc'
  | 'prev'
  | 'next'
  | 'skip'
  | 'chat'
  | 'frameless'
  | 'return'
  | 'mic'
  | 'micOff'
  | 'cam'
  | 'camOff'
  | 'hand'
  | 'leave'
  | 'clip';

interface SvgNodeSpec {
  tag: 'path' | 'rect' | 'circle' | 'line';
  attrs: Record<string, string>;
}

const ICON_SPECS: Record<PiPIconName, { filled?: boolean; nodes: SvgNodeSpec[] }> = {
  play: {
    filled: true,
    nodes: [
      {
        tag: 'path',
        attrs: {
          d: 'M4.3 3.1a.85.85 0 0 1 1.3-.72l7.4 4.9a.85.85 0 0 1 0 1.44l-7.4 4.9a.85.85 0 0 1-1.3-.72V3.1Z',
        },
      },
    ],
  },
  pause: {
    filled: true,
    nodes: [
      { tag: 'rect', attrs: { x: '3.6', y: '2.8', width: '3.1', height: '10.4', rx: '1' } },
      { tag: 'rect', attrs: { x: '9.3', y: '2.8', width: '3.1', height: '10.4', rx: '1' } },
    ],
  },
  back10: {
    nodes: [
      { tag: 'path', attrs: { d: 'M3.5 6.4A5 5 0 1 1 4.2 11.2' } },
      { tag: 'path', attrs: { d: 'M3.5 3.2v3.2h3.2' } },
    ],
  },
  fwd10: {
    nodes: [
      { tag: 'path', attrs: { d: 'M12.5 6.4A5 5 0 1 0 11.8 11.2' } },
      { tag: 'path', attrs: { d: 'M12.5 3.2v3.2H9.3' } },
    ],
  },
  volume: {
    nodes: [
      { tag: 'path', attrs: { d: 'M2.5 6.2h2.6L8.5 3.4v9.2L5.1 9.8H2.5V6.2Z' } },
      { tag: 'path', attrs: { d: 'M11.1 5.6a3.4 3.4 0 0 1 0 4.8' } },
    ],
  },
  muted: {
    nodes: [
      { tag: 'path', attrs: { d: 'M2.5 6.2h2.6L8.5 3.4v9.2L5.1 9.8H2.5V6.2Z' } },
      { tag: 'path', attrs: { d: 'm11 6 3 4' } },
      { tag: 'path', attrs: { d: 'm14 6-3 4' } },
    ],
  },
  cc: {
    nodes: [
      { tag: 'rect', attrs: { x: '1.8', y: '3.2', width: '12.4', height: '9.6', rx: '2' } },
      { tag: 'path', attrs: { d: 'M6.8 6.8a1.4 1.4 0 1 0 0 2.4' } },
      { tag: 'path', attrs: { d: 'M10.6 6.8a1.4 1.4 0 1 0 0 2.4' } },
    ],
  },
  prev: {
    nodes: [
      { tag: 'path', attrs: { d: 'M4 3.8v8.4' } },
      { tag: 'path', attrs: { d: 'M12 3.8 6.6 8 12 12.2V3.8Z', fill: 'currentColor', stroke: 'none' } },
    ],
  },
  next: {
    nodes: [
      { tag: 'path', attrs: { d: 'M12 3.8v8.4' } },
      { tag: 'path', attrs: { d: 'M4 3.8 9.4 8 4 12.2V3.8Z', fill: 'currentColor', stroke: 'none' } },
    ],
  },
  skip: {
    nodes: [
      { tag: 'path', attrs: { d: 'M3.2 4.2 8.2 8l-5 3.8V4.2Z', fill: 'currentColor', stroke: 'none' } },
      { tag: 'path', attrs: { d: 'M8.4 4.2 13.4 8l-5 3.8V4.2Z', fill: 'currentColor', stroke: 'none' } },
    ],
  },
  chat: {
    nodes: [
      {
        tag: 'path',
        attrs: { d: 'M3 3.4h10a1.5 1.5 0 0 1 1.5 1.5v5.6A1.5 1.5 0 0 1 13 12H7.4L4.2 14v-2H3a1.5 1.5 0 0 1-1.5-1.5V4.9A1.5 1.5 0 0 1 3 3.4Z' },
      },
    ],
  },
  frameless: {
    nodes: [
      { tag: 'rect', attrs: { x: '2', y: '3.2', width: '12', height: '9.6', rx: '1.8' } },
      { tag: 'rect', attrs: { x: '7.6', y: '7.2', width: '4.4', height: '3.4', rx: '0.9', fill: 'currentColor', stroke: 'none' } },
    ],
  },
  return: {
    nodes: [
      { tag: 'path', attrs: { d: 'M6 5.2 2.8 8.4 6 11.6' } },
      { tag: 'path', attrs: { d: 'M3.2 8.4h6.4a3.2 3.2 0 1 0 0-6.4H8' } },
    ],
  },
  mic: {
    nodes: [
      { tag: 'rect', attrs: { x: '5.8', y: '2.2', width: '4.4', height: '7.2', rx: '2.2' } },
      { tag: 'path', attrs: { d: 'M3.5 7.8a4.5 4.5 0 0 0 9 0' } },
      { tag: 'path', attrs: { d: 'M8 12.3v1.8' } },
    ],
  },
  micOff: {
    nodes: [
      { tag: 'rect', attrs: { x: '5.8', y: '2.2', width: '4.4', height: '7.2', rx: '2.2' } },
      { tag: 'path', attrs: { d: 'M3.5 7.8a4.5 4.5 0 0 0 7.6 3.2' } },
      { tag: 'path', attrs: { d: 'm2.6 2.6 10.8 10.8' } },
    ],
  },
  cam: {
    nodes: [
      { tag: 'rect', attrs: { x: '2', y: '4.2', width: '8.5', height: '7.6', rx: '1.6' } },
      { tag: 'path', attrs: { d: 'm10.5 6.8 3.5-1.9v6.2l-3.5-1.9' } },
    ],
  },
  camOff: {
    nodes: [
      { tag: 'rect', attrs: { x: '2', y: '4.2', width: '8.5', height: '7.6', rx: '1.6' } },
      { tag: 'path', attrs: { d: 'm2.5 2.5 11 11' } },
    ],
  },
  hand: {
    nodes: [
      { tag: 'path', attrs: { d: 'M6 8V3.8a.9.9 0 0 1 1.8 0V7' } },
      { tag: 'path', attrs: { d: 'M7.8 7V3a.9.9 0 0 1 1.8 0v4' } },
      { tag: 'path', attrs: { d: 'M9.6 7V4.2a.9.9 0 0 1 1.8 0v4.4' } },
      { tag: 'path', attrs: { d: 'M6 8 4.7 6.8a.9.9 0 0 0-1.3 1.2l2.3 3.9A3.5 3.5 0 0 0 8.7 13.7h.5a3.4 3.4 0 0 0 3.4-3.4V6.4a.9.9 0 0 0-1.2-.8' } },
    ],
  },
  leave: {
    nodes: [
      { tag: 'path', attrs: { d: 'M2.2 9.8c3.2-2.6 8.4-2.6 11.6 0' } },
      { tag: 'path', attrs: { d: 'M4.2 9.4v2' } },
      { tag: 'path', attrs: { d: 'M11.8 9.4v2' } },
    ],
  },
  clip: {
    nodes: [
      { tag: 'circle', attrs: { cx: '4.6', cy: '4.8', r: '1.8' } },
      { tag: 'circle', attrs: { cx: '4.6', cy: '11.2', r: '1.8' } },
      { tag: 'path', attrs: { d: 'm6.2 5.8 7.2 5.4' } },
      { tag: 'path', attrs: { d: 'm6.2 10.2 7.2-5.4' } },
    ],
  },
};

export function createPiPIcon(doc: Document, name: PiPIconName, size = 14): SVGSVGElement {
  const spec = ICON_SPECS[name];
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');

  if (spec.filled) {
    svg.setAttribute('fill', 'currentColor');
  } else {
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
  }

  for (const node of spec.nodes) {
    const el = doc.createElementNS(SVG_NS, node.tag);
    for (const [k, v] of Object.entries(node.attrs)) {
      el.setAttribute(k, v);
    }
    svg.appendChild(el);
  }

  return svg;
}
