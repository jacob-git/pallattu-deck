import type { FlowNodeIcon } from './types.js';

export const VALID_FLOW_NODE_ICONS: readonly FlowNodeIcon[] = [
  'cloud',
  'region',
  'vpc',
  'cluster',
  'pod',
  'service',
  'gateway',
  'lb',
  'db',
  'cache',
  'queue',
  'storage',
  'cdn',
  'firewall',
  'function',
  'user',
  'actor',
  'start',
  'end',
  'timer',
  'message',
  'error',
  'script',
  'xor',
  'and',
  'or',
] as const;

const ICON_SET = new Set<string>(VALID_FLOW_NODE_ICONS);

const ICON_PATHS: Record<FlowNodeIcon, readonly string[]> = {
  cloud: [
    'M 4.5 12.5 h 7.5 a 2.5 2.5 0 0 0 0.4 -4.95 A 3.75 3.75 0 0 0 5.1 6.6 A 2.75 2.75 0 0 0 4.5 12.5 Z',
  ],
  region: [
    'M 8 2 a 6 6 0 1 0 0 12 a 6 6 0 1 0 0 -12 Z',
    'M 2.5 8 h 11',
    'M 8 2 c 2 2.2 2 9.8 0 12',
    'M 8 2 c -2 2.2 -2 9.8 0 12',
  ],
  vpc: [
    'M 2.5 4 h 11 v 8 h -11 Z',
    'M 5 7 h 6',
    'M 5 9.5 h 4',
  ],
  cluster: [
    'M 8 2 l 5 2.8 v 6.4 l -5 2.8 l -5 -2.8 v -6.4 Z',
    'M 8 8 v 6',
    'M 8 8 l 5 -3.2',
    'M 8 8 l -5 -3.2',
  ],
  pod: [
    'M 8 2.2 l 4.8 2.7 v 6.2 l -4.8 2.7 l -4.8 -2.7 v -6.2 Z',
    'M 3.2 4.9 l 4.8 2.7 l 4.8 -2.7',
    'M 8 7.6 v 6.2',
  ],
  service: [
    'M 8 2.5 l 4.5 2.5 v 6 l -4.5 2.5 l -4.5 -2.5 v -6 Z',
    'M 8 6 a 2 2 0 1 0 0 4 a 2 2 0 1 0 0 -4 Z',
  ],
  gateway: [
    'M 2.5 8 h 7',
    'M 7 5.5 l 2.5 2.5 l -2.5 2.5',
    'M 10.5 3 h 3 v 10 h -3',
  ],
  lb: [
    'M 2.5 8 h 4',
    'M 6.5 8 l 4 -3.5 h 3',
    'M 6.5 8 h 7',
    'M 6.5 8 l 4 3.5 h 3',
  ],
  db: [
    'M 3.5 4.2 c 0 -1.2 2 -2 4.5 -2 s 4.5 0.8 4.5 2 v 7.6 c 0 1.2 -2 2 -4.5 2 s -4.5 -0.8 -4.5 -2 Z',
    'M 3.5 4.2 c 0 1.2 2 2 4.5 2 s 4.5 -0.8 4.5 -2',
    'M 3.5 8 c 0 1.1 2 1.8 4.5 1.8 s 4.5 -0.7 4.5 -1.8',
  ],
  cache: [
    'M 9.2 2 l -5 6.8 h 4.2 l -1.6 5.2 l 5 -6.8 h -4.2 Z',
  ],
  queue: [
    'M 2.5 4 h 11 v 2.2 h -11 Z',
    'M 2.5 7 h 11 v 2.2 h -11 Z',
    'M 2.5 10 h 11 v 2.2 h -11 Z',
  ],
  storage: [
    'M 3 3.5 h 10 l -1 9 h -8 Z',
    'M 3.4 6.5 h 9.2',
  ],
  cdn: [
    'M 8 2.2 a 5.8 5.8 0 1 0 0 11.6 a 5.8 5.8 0 1 0 0 -11.6 Z',
    'M 3 6.2 c 3 1.4 7 1.4 10 0',
    'M 3 9.8 c 3 -1.4 7 -1.4 10 0',
  ],
  firewall: [
    'M 8 2 l 5 2 v 4.2 c 0 3.1 -2.1 5.3 -5 5.8 c -2.9 -0.5 -5 -2.7 -5 -5.8 v -4.2 Z',
    'M 5.5 7.5 h 5',
    'M 8 5.2 v 5.2',
  ],
  function: [
    'M 5 3 l -2.5 5 l 2.5 5',
    'M 11 3 l 2.5 5 l -2.5 5',
    'M 6.8 11 l 2.4 -6',
  ],
  user: [
    'M 8 7.5 a 2.5 2.5 0 1 0 0 -5 a 2.5 2.5 0 1 0 0 5 Z',
    'M 3 13.5 c 0.4 -2.5 2.4 -4 5 -4 s 4.6 1.5 5 4',
  ],
  actor: [
    'M 8 7.5 a 2.5 2.5 0 1 0 0 -5 a 2.5 2.5 0 1 0 0 5 Z',
    'M 3 13.5 c 0.4 -2.5 2.4 -4 5 -4 s 4.6 1.5 5 4',
  ],
  start: [
    'M 5.5 4.2 l 6.5 3.8 l -6.5 3.8 Z',
  ],
  end: [
    'M 4.5 4.5 h 7 v 7 h -7 Z',
  ],
  timer: [
    'M 8 2.2 a 5.8 5.8 0 1 0 0 11.6 a 5.8 5.8 0 1 0 0 -11.6 Z',
    'M 8 4.8 v 3.4 l 2.4 1.6',
  ],
  message: [
    'M 2.5 4.2 h 11 v 7.6 h -11 Z',
    'M 2.5 4.5 l 5.5 4 l 5.5 -4',
  ],
  error: [
    'M 3.5 11.5 l 3 -6.5 l 2.8 4.5 l 3.2 -5 l -2.8 6.5 l -2.8 -4.2 Z',
  ],
  script: [
    'M 3.5 4 h 9',
    'M 3.5 7.5 h 7',
    'M 3.5 11 h 5.5',
    'M 11.5 9.5 l 2 1.8 l -2 1.8',
  ],
  xor: [
    'M 4 4 l 8 8',
    'M 12 4 l -8 8',
  ],
  and: [
    'M 8 3 v 10',
    'M 3 8 h 10',
  ],
  or: [
    'M 8 3.2 a 4.8 4.8 0 1 0 0 9.6 a 4.8 4.8 0 1 0 0 -9.6 Z',
  ],
};

export function isValidFlowNodeIcon(icon: string): icon is FlowNodeIcon {
  return ICON_SET.has(icon);
}

export function getFlowNodeIconPaths(icon: FlowNodeIcon): readonly string[] {
  return ICON_PATHS[icon] ?? [];
}

export function buildFlowNodeIconSvgMarkup(
  icon: FlowNodeIcon,
  x: number,
  y: number,
  size: number,
  stroke: string
): string {
  const paths = getFlowNodeIconPaths(icon);
  if (paths.length === 0) return '';
  const scale = size / 16;
  const pathMarkup = paths
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`
    )
    .join('');
  return `<g transform="translate(${x} ${y}) scale(${scale})">${pathMarkup}</g>`;
}
