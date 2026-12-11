import { escapePdfString, hexToPdfRgb, measureTextWidthPt } from './pdf-core.js';
import type { SvgVectorScene } from './svg-vector.js';

export interface PdfSvgTextCodec {
  measure: (text: string, sizePt: number, bold: boolean) => number;
  encodeTj: (text: string, bold: boolean) => string;
}

export function renderSvgSceneToPdfCommands(
  scene: SvgVectorScene,
  box: { x: number; topY: number; w: number; h: number },
  pageH: number,
  registerExtGState: (fillAlpha: number, strokeAlpha: number) => string | null,
  fontNames: { regular: string; bold: string },
  textCodec?: PdfSvgTextCodec
): string[] {
  const scale = Math.min(box.w / Math.max(1, scene.width), box.h / Math.max(1, scene.height));
  const drawnW = scene.width * scale;
  const drawnH = scene.height * scale;
  const ox = box.x + (box.w - drawnW) / 2;
  const oyTop = box.topY + (box.h - drawnH) / 2;

  const mapX = (sx: number): number => ox + sx * scale;
  const mapY = (sy: number): number => pageH - (oyTop + sy * scale);

  const clipBottomY = pageH - (box.topY + box.h);
  const cmds: string[] = [
    'q',
    `${box.x.toFixed(2)} ${clipBottomY.toFixed(2)} ${box.w.toFixed(2)} ${box.h.toFixed(2)} re W n`,
  ];

  for (const prim of scene.primitives) {
    if (prim.kind === 'path') {
      const hasFill = Boolean(prim.fillHex && prim.fillOpacity > 0);
      const hasStroke = Boolean(prim.strokeHex && prim.strokeOpacity > 0 && prim.strokeWidth > 0);
      if (!hasFill && !hasStroke) continue;

      const gs = registerExtGState(hasFill ? prim.fillOpacity : 1, hasStroke ? prim.strokeOpacity : 1);
      cmds.push('q');
      if (gs) cmds.push(`/${gs} gs`);
      if (hasFill && prim.fillHex) cmds.push(`${hexToPdfRgb(prim.fillHex)} rg`);
      if (hasStroke && prim.strokeHex) {
        cmds.push(`${hexToPdfRgb(prim.strokeHex)} RG ${Math.max(0.25, prim.strokeWidth * scale).toFixed(2)} w`);
        if (prim.dashArray && prim.dashArray.length > 0) {
          const scaledDash = prim.dashArray.map((d) => Math.max(0.5, d * scale).toFixed(2)).join(' ');
          cmds.push(`[${scaledDash}] 0 d`);
        }
      }

      const pathOps: string[] = [];
      for (const c of prim.commands) {
        if (c.type === 'M') {
          pathOps.push(`${mapX(c.x).toFixed(2)} ${mapY(c.y).toFixed(2)} m`);
        } else if (c.type === 'L') {
          pathOps.push(`${mapX(c.x).toFixed(2)} ${mapY(c.y).toFixed(2)} l`);
        } else if (c.type === 'C') {
          pathOps.push(
            `${mapX(c.x1).toFixed(2)} ${mapY(c.y1).toFixed(2)} ` +
              `${mapX(c.x2).toFixed(2)} ${mapY(c.y2).toFixed(2)} ` +
              `${mapX(c.x).toFixed(2)} ${mapY(c.y).toFixed(2)} c`
          );
        } else if (c.type === 'Z') {
          pathOps.push('h');
        }
      }
      if (pathOps.length > 0) {
        cmds.push(...pathOps);
        cmds.push(hasFill && hasStroke ? 'B' : hasFill ? 'f' : 'S');
      }
      cmds.push('Q');
      continue;
    }

    const fontSize = Math.max(5, Math.min(36, prim.fontSize * scale));
    const fontName = prim.bold ? fontNames.bold : fontNames.regular;
    let drawX = mapX(prim.x);
    const drawY = mapY(prim.y);
    if (prim.anchor !== 'start') {
      const tw = textCodec
        ? textCodec.measure(prim.text, fontSize, prim.bold)
        : measureTextWidthPt(prim.text, fontSize, prim.bold);
      drawX -= prim.anchor === 'end' ? tw : tw / 2;
    }
    const gs = registerExtGState(prim.opacity, 1);
    const tjCmd = textCodec ? textCodec.encodeTj(prim.text, prim.bold) : `(${escapePdfString(prim.text)}) Tj`;
    cmds.push('q');
    if (gs) cmds.push(`/${gs} gs`);
    cmds.push(
      `BT /${fontName} ${fontSize.toFixed(1)} Tf ${hexToPdfRgb(prim.colorHex)} rg 1 0 0 1 ${drawX.toFixed(2)} ${drawY.toFixed(2)} Tm ${tjCmd} ET`
    );
    cmds.push('Q');
  }

  cmds.push('Q');
  return cmds;
}
