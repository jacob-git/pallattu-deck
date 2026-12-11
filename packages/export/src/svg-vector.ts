import {
  IDENTITY_MATRIX,
  applyMatrixToPoint,
  multiplyMatrices,
  parseSvgPathData,
  parseSvgTransform,
  type AffineMatrix,
  type SvgPathCommand,
} from './svg-path-parser.js';
import type { ResolvedExportTheme } from './theme-format.js';

export type { SvgPathCommand };

export interface SvgVectorPathPrimitive {
  kind: 'path';
  commands: SvgPathCommand[];
  fillHex: string | null;
  fillOpacity: number;
  strokeHex: string | null;
  strokeWidth: number;
  strokeOpacity: number;
  dashArray?: number[];
}

export interface SvgVectorTextPrimitive {
  kind: 'text';
  x: number;
  y: number;
  text: string;
  colorHex: string;
  opacity: number;
  fontSize: number;
  bold: boolean;
  anchor: 'start' | 'middle' | 'end';
}

export type SvgVectorPrimitive = SvgVectorPathPrimitive | SvgVectorTextPrimitive;

export interface SvgVectorScene {
  width: number;
  height: number;
  primitives: SvgVectorPrimitive[];
}

const NAMED_COLORS: Record<string, string> = {
  black: '000000',
  white: 'FFFFFF',
  red: 'EF4444',
  blue: '2563EB',
  green: '10B981',
  amber: 'F59E0B',
  orange: 'F97316',
  slate: '64748B',
  gray: '64748B',
  grey: '64748B',
};

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(rawAttrs)) !== null) {
    attrs[m[1]!] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  if (attrs.style) {
    for (const decl of attrs.style.split(';')) {
      const idx = decl.indexOf(':');
      if (idx <= 0) continue;
      const prop = decl.slice(0, idx).trim();
      const val = decl.slice(idx + 1).trim();
      if (prop && val && attrs[prop] === undefined) {
        attrs[prop] = val;
      }
    }
  }
  return attrs;
}

function resolveCssColor(
  raw: string | undefined,
  gradients: Map<string, string>,
  theme?: ResolvedExportTheme
): { hex: string | null; alpha: number } {
  if (!raw) return { hex: null, alpha: 1 };
  let trimmed = raw.trim();
  if (trimmed === 'none' || trimmed === 'transparent') return { hex: null, alpha: 0 };

  const urlMatch = /^url\(#([^)]+)\)$/i.exec(trimmed);
  if (urlMatch) {
    const gradHex = gradients.get(urlMatch[1]!);
    return gradHex ? { hex: gradHex, alpha: 1 } : { hex: '3B82F6', alpha: 1 };
  }

  const varMatch = /^var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)$/i.exec(trimmed);
  if (varMatch) {
    const varName = varMatch[1]!.toLowerCase();
    if (theme) {
      if (varName.includes('surface-subtle')) return { hex: theme.surfaceAlt, alpha: 1 };
      if (varName.includes('surface')) return { hex: theme.surface, alpha: 1 };
      if (varName.includes('text-muted') || varName.includes('muted')) return { hex: theme.mutedText, alpha: 1 };
      if (varName.includes('text')) return { hex: theme.text, alpha: 1 };
      if (varName.includes('border')) return { hex: theme.border, alpha: 1 };
      if (varName.includes('accent')) return { hex: theme.accent, alpha: 1 };
    }
    trimmed = (varMatch[2] ?? '#0F172A').trim();
  }

  const hex6 = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (hex6) return { hex: hex6[1]!.toUpperCase(), alpha: 1 };
  const hex3 = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (hex3) {
    const [r, g, b] = hex3[1]!.toUpperCase().split('');
    return { hex: `${r}${r}${g}${g}${b}${b}`, alpha: 1 };
  }
  const rgbaMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(trimmed);
  if (rgbaMatch) {
    const hex = [rgbaMatch[1], rgbaMatch[2], rgbaMatch[3]]
      .map((c) => Math.max(0, Math.min(255, Number(c))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    const a = rgbaMatch[4] !== undefined ? Math.max(0, Math.min(1, Number(rgbaMatch[4]))) : 1;
    return { hex, alpha: a };
  }
  const named = NAMED_COLORS[trimmed.toLowerCase()];
  if (named) return { hex: named, alpha: 1 };
  return { hex: theme?.text ?? '0F172A', alpha: 1 };
}

interface InheritedStyle {
  matrix: AffineMatrix;
  fill?: string;
  stroke?: string;
  strokeWidth: number;
  fillOpacity: number;
  strokeOpacity: number;
  opacity: number;
  fontSize: number;
  bold: boolean;
  textAnchor: 'start' | 'middle' | 'end';
  dashArray?: number[];
  hidden: boolean;
}

function buildRectCommands(
  x: number,
  y: number,
  w: number,
  h: number,
  rxIn: number,
  ryIn: number,
  matrix: AffineMatrix
): SvgPathCommand[] {
  if (w <= 0 || h <= 0) return [];
  const rx = Math.min(w / 2, Math.max(0, rxIn || ryIn || 0));
  const ry = Math.min(h / 2, Math.max(0, ryIn || rxIn || 0));
  if (rx <= 0 || ry <= 0) {
    return parseSvgPathData(`M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`, matrix);
  }
  const k = 0.5522847498;
  const kx = rx * k;
  const ky = ry * k;
  const d = [
    `M ${x + rx} ${y}`,
    `L ${x + w - rx} ${y}`,
    `C ${x + w - rx + kx} ${y} ${x + w} ${y + ry - ky} ${x + w} ${y + ry}`,
    `L ${x + w} ${y + h - ry}`,
    `C ${x + w} ${y + h - ry + ky} ${x + w - rx + kx} ${y + h} ${x + w - rx} ${y + h}`,
    `L ${x + rx} ${y + h}`,
    `C ${x + rx - kx} ${y + h} ${x} ${y + h - ry + ky} ${x} ${y + h - ry}`,
    `L ${x} ${y + ry}`,
    `C ${x} ${y + ry - ky} ${x + rx - kx} ${y} ${x + rx} ${y}`,
    'Z',
  ].join(' ');
  return parseSvgPathData(d, matrix);
}

/** Parses inline SVG markup into vector path and text primitives without DOM dependencies. */
export function parseSvgToVectorScene(
  markup: string,
  theme?: ResolvedExportTheme
): SvgVectorScene | null {
  if (!markup || !/<svg\b/i.test(markup)) return null;

  // Pre-collect gradient representative hex colors
  const gradients = new Map<string, string>();
  const gradRe = /<(?:linear|radial)Gradient\b([^>]*)>([\s\S]*?)<\/(?:linear|radial)Gradient>/gi;
  let gm: RegExpExecArray | null;
  while ((gm = gradRe.exec(markup)) !== null) {
    const gAttrs = parseAttributes(gm[1]!);
    if (!gAttrs.id) continue;
    const stopMatches = [...gm[2]!.matchAll(/<stop\b([^>]*)\/?>/gi)];
    if (stopMatches.length > 0) {
      const pick = stopMatches[stopMatches.length - 1]!;
      const sAttrs = parseAttributes(pick[1]!);
      const col = resolveCssColor(sAttrs['stop-color'], gradients, theme);
      if (col.hex) gradients.set(gAttrs.id, col.hex);
    }
  }

  let width = 600;
  let height = 360;
  const primitives: SvgVectorPrimitive[] = [];
  const skipTags = new Set(['title', 'desc', 'defs', 'clippath', 'style', 'metadata', 'lineargradient', 'radialgradient']);

  const stack: Array<{ tag: string; style: InheritedStyle; skip: boolean }> = [
    {
      tag: 'root',
      skip: false,
      style: {
        matrix: IDENTITY_MATRIX,
        fill: '#0F172A',
        stroke: 'none',
        strokeWidth: 1,
        fillOpacity: 1,
        strokeOpacity: 1,
        opacity: 1,
        fontSize: 12,
        bold: false,
        textAnchor: 'start',
        hidden: false,
      },
    },
  ];

  let activeText: { attrs: Record<string, string>; style: InheritedStyle; buf: string } | null = null;
  const cleaned = markup.replace(/<!--[\s\S]*?-->/g, '');
  const tokenRe = /<(\/?)([a-zA-Z0-9:-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let tok: RegExpExecArray | null;

  const inheritStyle = (parent: InheritedStyle, attrs: Record<string, string>): InheritedStyle => {
    const fontWeightRaw = attrs['font-weight'];
    const fontSizeRaw = attrs['font-size'] ? parseFloat(attrs['font-size']) : NaN;
    const swRaw = attrs['stroke-width'] ? parseFloat(attrs['stroke-width']) : NaN;
    const foRaw = attrs['fill-opacity'] !== undefined ? Number(attrs['fill-opacity']) : NaN;
    const soRaw = attrs['stroke-opacity'] !== undefined ? Number(attrs['stroke-opacity']) : NaN;
    const opRaw = attrs.opacity !== undefined ? Number(attrs.opacity) : NaN;
    const dashRaw = attrs['stroke-dasharray'];
    const dashArray =
      dashRaw && dashRaw !== 'none'
        ? dashRaw
            .split(/[\s,]+/)
            .map(Number)
            .filter((n) => Number.isFinite(n) && n > 0)
        : parent.dashArray;

    return {
      matrix: attrs.transform
        ? multiplyMatrices(parent.matrix, parseSvgTransform(attrs.transform))
        : parent.matrix,
      fill: attrs.fill ?? parent.fill,
      stroke: attrs.stroke ?? parent.stroke,
      strokeWidth: Number.isFinite(swRaw) && swRaw > 0 ? swRaw : parent.strokeWidth,
      fillOpacity: Number.isFinite(foRaw) ? Math.max(0, Math.min(1, foRaw)) : parent.fillOpacity,
      strokeOpacity: Number.isFinite(soRaw) ? Math.max(0, Math.min(1, soRaw)) : parent.strokeOpacity,
      opacity: parent.opacity * (Number.isFinite(opRaw) ? Math.max(0, Math.min(1, opRaw)) : 1),
      fontSize: Number.isFinite(fontSizeRaw) && fontSizeRaw > 0 ? fontSizeRaw : parent.fontSize,
      bold: fontWeightRaw
        ? fontWeightRaw === 'bold' || fontWeightRaw === '700' || fontWeightRaw === '600' || Number(fontWeightRaw) >= 600
        : parent.bold,
      textAnchor:
        attrs['text-anchor'] === 'middle' || attrs['text-anchor'] === 'end' || attrs['text-anchor'] === 'start'
          ? attrs['text-anchor']
          : parent.textAnchor,
      dashArray,
      hidden: parent.hidden || attrs.display === 'none' || attrs.visibility === 'hidden',
    };
  };

  while ((tok = tokenRe.exec(cleaned)) !== null) {
    if (tok[5] !== undefined) {
      if (activeText) {
        activeText.buf += decodeXmlEntities(tok[5]);
      }
      continue;
    }

    const isClose = tok[1] === '/';
    const tag = tok[2]!.toLowerCase();
    const rawAttrs = tok[3] ?? '';
    const selfClose = tok[4] === '/';

    if (isClose) {
      if (tag === 'text' && activeText) {
        const textVal = activeText.buf.replace(/\s+/g, ' ').trim();
        if (textVal && !activeText.style.hidden && activeText.style.opacity > 0) {
          const x = parseFloat(activeText.attrs.x ?? '0') || 0;
          const y = parseFloat(activeText.attrs.y ?? '0') || 0;
          const [tx, ty] = applyMatrixToPoint(activeText.style.matrix, x, y);
          const col = resolveCssColor(activeText.style.fill ?? '#0F172A', gradients, theme);
          if (col.hex) {
            primitives.push({
              kind: 'text',
              x: tx,
              y: ty,
              text: textVal,
              colorHex: col.hex,
              opacity: activeText.style.opacity * activeText.style.fillOpacity * col.alpha,
              fontSize: activeText.style.fontSize,
              bold: activeText.style.bold,
              anchor: activeText.style.textAnchor,
            });
          }
        }
        activeText = null;
      }
      if (stack.length > 1) stack.pop();
      continue;
    }

    const parentEntry = stack[stack.length - 1]!;
    const attrs = parseAttributes(rawAttrs);
    const shouldSkip = parentEntry.skip || skipTags.has(tag);
    const style = inheritStyle(parentEntry.style, attrs);

    if (tag === 'svg') {
      const vb = attrs.viewBox?.trim().split(/[\s,]+/).map(Number);
      if (vb && vb.length === 4 && Number.isFinite(vb[2]) && vb[2]! > 0 && Number.isFinite(vb[3]) && vb[3]! > 0) {
        width = vb[2]!;
        height = vb[3]!;
        if (vb[0] !== 0 || vb[1] !== 0) {
          style.matrix = multiplyMatrices(style.matrix, [1, 0, 0, 1, -vb[0]!, -vb[1]!]);
        }
      } else {
        const aw = parseFloat(attrs.width ?? '');
        const ah = parseFloat(attrs.height ?? '');
        if (Number.isFinite(aw) && aw > 0) width = aw;
        if (Number.isFinite(ah) && ah > 0) height = ah;
      }
    }

    if (!selfClose) {
      stack.push({ tag, style, skip: shouldSkip });
    }
    if (shouldSkip || style.hidden || style.opacity <= 0) {
      continue;
    }

    if (tag === 'text') {
      if (!selfClose) {
        activeText = { attrs, style, buf: '' };
      }
      continue;
    }

    let commands: SvgPathCommand[] | null = null;
    if (tag === 'rect') {
      commands = buildRectCommands(
        parseFloat(attrs.x ?? '0') || 0,
        parseFloat(attrs.y ?? '0') || 0,
        parseFloat(attrs.width ?? '0') || 0,
        parseFloat(attrs.height ?? '0') || 0,
        parseFloat(attrs.rx ?? '0') || 0,
        parseFloat(attrs.ry ?? '0') || 0,
        style.matrix
      );
    } else if (tag === 'circle' || tag === 'ellipse') {
      const cx = parseFloat(attrs.cx ?? '0') || 0;
      const cy = parseFloat(attrs.cy ?? '0') || 0;
      const rx = tag === 'circle' ? parseFloat(attrs.r ?? '0') || 0 : parseFloat(attrs.rx ?? '0') || 0;
      const ry = tag === 'circle' ? rx : parseFloat(attrs.ry ?? '0') || 0;
      if (rx > 0 && ry > 0) {
        const k = 0.5522847498;
        const kx = rx * k;
        const ky = ry * k;
        commands = parseSvgPathData(
          `M ${cx} ${cy - ry} C ${cx + kx} ${cy - ry} ${cx + rx} ${cy - ky} ${cx + rx} ${cy} ` +
            `C ${cx + rx} ${cy + ky} ${cx + kx} ${cy + ry} ${cx} ${cy + ry} ` +
            `C ${cx - kx} ${cy + ry} ${cx - rx} ${cy + ky} ${cx - rx} ${cy} ` +
            `C ${cx - rx} ${cy - ky} ${cx - kx} ${cy - ry} ${cx} ${cy - ry} Z`,
          style.matrix
        );
      }
    } else if (tag === 'line') {
      const x1 = parseFloat(attrs.x1 ?? '0') || 0;
      const y1 = parseFloat(attrs.y1 ?? '0') || 0;
      const x2 = parseFloat(attrs.x2 ?? '0') || 0;
      const y2 = parseFloat(attrs.y2 ?? '0') || 0;
      commands = parseSvgPathData(`M ${x1} ${y1} L ${x2} ${y2}`, style.matrix);
    } else if ((tag === 'polyline' || tag === 'polygon') && attrs.points) {
      const coords = attrs.points.trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
      if (coords.length >= 4) {
        const segs = [`M ${coords[0]} ${coords[1]}`];
        for (let k = 2; k + 1 < coords.length; k += 2) {
          segs.push(`L ${coords[k]} ${coords[k + 1]}`);
        }
        if (tag === 'polygon') segs.push('Z');
        commands = parseSvgPathData(segs.join(' '), style.matrix);
      }
    } else if (tag === 'path' && attrs.d) {
      commands = parseSvgPathData(attrs.d, style.matrix);
    }

    if (commands && commands.length > 0) {
      const fillCol = resolveCssColor(style.fill, gradients, theme);
      const strokeCol = resolveCssColor(style.stroke, gradients, theme);
      const isLineOnly = tag === 'line' || tag === 'polyline';
      const fillHex = isLineOnly ? null : fillCol.hex;
      const strokeHex = strokeCol.hex;
      const fillAlpha = style.opacity * style.fillOpacity * fillCol.alpha;
      const strokeAlpha = style.opacity * style.strokeOpacity * strokeCol.alpha;

      if ((fillHex && fillAlpha > 0) || (strokeHex && strokeAlpha > 0 && style.strokeWidth > 0)) {
        primitives.push({
          kind: 'path',
          commands,
          fillHex: fillAlpha > 0 ? fillHex : null,
          fillOpacity: fillAlpha,
          strokeHex: strokeAlpha > 0 ? strokeHex : null,
          strokeWidth: style.strokeWidth,
          strokeOpacity: strokeAlpha,
          ...(style.dashArray && style.dashArray.length > 0 ? { dashArray: style.dashArray } : {}),
        });
      }
    }
  }

  if (primitives.length === 0) return null;
  return { width, height, primitives };
}
