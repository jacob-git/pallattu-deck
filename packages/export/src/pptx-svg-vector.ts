import { EMU_PER_PT, type SlideRect, buildTextBoxXml } from './pptx-shapes.js';
import type { SvgVectorPathPrimitive, SvgVectorScene, SvgVectorTextPrimitive } from './svg-vector.js';
import { escapeXml } from './zip.js';

function pathBounds(prim: SvgVectorPathPrimitive): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const visit = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const c of prim.commands) {
    if (c.type === 'M' || c.type === 'L') visit(c.x, c.y);
    else if (c.type === 'C') {
      visit(c.x1, c.y1);
      visit(c.x2, c.y2);
      visit(c.x, c.y);
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 1, maxY: 1 };
  return { minX, minY, maxX, maxY };
}

function buildAlphaTag(opacity: number): string {
  const clamped = Math.max(0, Math.min(1, opacity));
  if (clamped >= 0.999) return '';
  return `<a:alpha val="${Math.round(clamped * 100000)}"/>`;
}

function buildVectorPathShapeXml(
  id: number,
  prim: SvgVectorPathPrimitive,
  scale: number,
  ox: number,
  oy: number
): string {
  const bounds = pathBounds(prim);
  const coordScale = 100;
  const spanX = Math.max(0.5, bounds.maxX - bounds.minX);
  const spanY = Math.max(0.5, bounds.maxY - bounds.minY);
  const pathW = Math.max(10, Math.round(spanX * coordScale));
  const pathH = Math.max(10, Math.round(spanY * coordScale));

  const lx = (x: number) => Math.round((x - bounds.minX) * coordScale);
  const ly = (y: number) => Math.round((y - bounds.minY) * coordScale);

  const pathCmds = prim.commands
    .map((c) => {
      if (c.type === 'M') return `<a:moveTo><a:pt x="${lx(c.x)}" y="${ly(c.y)}"/></a:moveTo>`;
      if (c.type === 'L') return `<a:lnTo><a:pt x="${lx(c.x)}" y="${ly(c.y)}"/></a:lnTo>`;
      if (c.type === 'C') {
        return `<a:cubicBezTo><a:pt x="${lx(c.x1)}" y="${ly(c.y1)}"/><a:pt x="${lx(c.x2)}" y="${ly(c.y2)}"/><a:pt x="${lx(c.x)}" y="${ly(c.y)}"/></a:cubicBezTo>`;
      }
      return '<a:close/>';
    })
    .join('');

  const fillXml =
    prim.fillHex && prim.fillOpacity > 0
      ? `<a:solidFill><a:srgbClr val="${prim.fillHex}">${buildAlphaTag(prim.fillOpacity)}</a:srgbClr></a:solidFill>`
      : '<a:noFill/>';

  const lnXml =
    prim.strokeHex && prim.strokeOpacity > 0 && prim.strokeWidth > 0
      ? `<a:ln w="${Math.max(3175, Math.round(prim.strokeWidth * scale * 0.75 * EMU_PER_PT))}">` +
        `<a:solidFill><a:srgbClr val="${prim.strokeHex}">${buildAlphaTag(prim.strokeOpacity)}</a:srgbClr></a:solidFill>` +
        `${prim.dashArray && prim.dashArray.length > 0 ? '<a:prstDash val="dash"/>' : ''}</a:ln>`
      : '<a:ln><a:noFill/></a:ln>';

  const shapeX = Math.round(ox + bounds.minX * scale);
  const shapeY = Math.round(oy + bounds.minY * scale);
  const shapeW = Math.max(1, Math.round(spanX * scale));
  const shapeH = Math.max(1, Math.round(spanY * scale));

  return `<p:sp>
  <p:nvSpPr><p:cNvPr id="${id}" name="Chart Vector ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
  <p:spPr>
    <a:xfrm><a:off x="${shapeX}" y="${shapeY}"/><a:ext cx="${shapeW}" cy="${shapeH}"/></a:xfrm>
    <a:custGeom>
      <a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/>
      <a:rect l="0" t="0" r="${pathW}" b="${pathH}"/>
      <a:pathLst><a:path w="${pathW}" h="${pathH}">${pathCmds}</a:path></a:pathLst>
    </a:custGeom>
    ${fillXml}
    ${lnXml}
  </p:spPr>
</p:sp>`;
}

function buildVectorTextShapeXml(
  id: number,
  prim: SvgVectorTextPrimitive,
  scale: number,
  ox: number,
  oy: number,
  fontFamily: string
): string {
  const fontSizePt = Math.max(6, Math.min(28, (prim.fontSize * scale) / EMU_PER_PT));
  const estW = Math.max(
    Math.round(fontSizePt * prim.text.length * 0.68 * EMU_PER_PT) + 12000,
    Math.round(0.35 * 914400)
  );
  const estH = Math.round(fontSizePt * 1.45 * EMU_PER_PT);
  const anchorX = ox + prim.x * scale;
  const x =
    prim.anchor === 'end'
      ? Math.round(anchorX - estW)
      : prim.anchor === 'middle'
        ? Math.round(anchorX - estW / 2)
        : Math.round(anchorX);
  const y = Math.round(oy + prim.y * scale - estH * 0.78);

  return buildTextBoxXml({
    id,
    name: `Chart Label ${id}`,
    rect: { x, y, w: estW, h: estH },
    fontFamily,
    paragraphs: [
      {
        text: prim.text,
        fontSizePt: Number(fontSizePt.toFixed(1)),
        bold: prim.bold,
        colorHex: prim.colorHex,
        align: prim.anchor === 'middle' ? 'center' : prim.anchor === 'end' ? 'right' : 'left',
      },
    ],
    paddingEmu: { l: 0, t: 0, r: 0, b: 0 },
    verticalAlign: 'ctr',
  });
}

/** Builds a native DrawingML group shape (<p:grpSp>) preserving vector chart geometry and text. */
export function buildSvgVectorGroupXml(opts: {
  scene: SvgVectorScene;
  rect: SlideRect;
  name: string;
  fontFamily: string;
  nextId: () => number;
}): string {
  const { scene, rect, name, fontFamily, nextId } = opts;
  const scale = Math.min(rect.w / Math.max(1, scene.width), rect.h / Math.max(1, scene.height));
  const drawnW = Math.round(scene.width * scale);
  const drawnH = Math.round(scene.height * scale);
  const ox = rect.x + Math.round((rect.w - drawnW) / 2);
  const oy = rect.y + Math.round((rect.h - drawnH) / 2);

  const childShapes = scene.primitives.map((prim) =>
    prim.kind === 'path'
      ? buildVectorPathShapeXml(nextId(), prim, scale, ox, oy)
      : buildVectorTextShapeXml(nextId(), prim, scale, ox, oy, fontFamily)
  );

  const grpId = nextId();
  return `<p:grpSp>
  <p:nvGrpSpPr>
    <p:cNvPr id="${grpId}" name="${escapeXml(name)}"/>
    <p:cNvGrpSpPr/>
    <p:nvPr/>
  </p:nvGrpSpPr>
  <p:grpSpPr>
    <a:xfrm>
      <a:off x="${ox}" y="${oy}"/>
      <a:ext cx="${drawnW}" cy="${drawnH}"/>
      <a:chOff x="${ox}" y="${oy}"/>
      <a:chExt cx="${drawnW}" cy="${drawnH}"/>
    </a:xfrm>
  </p:grpSpPr>
  ${childShapes.join('\n  ')}
</p:grpSp>`;
}
