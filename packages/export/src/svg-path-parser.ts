export type SvgPathCommand =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: 'Z' };

export type AffineMatrix = [number, number, number, number, number, number];

export const IDENTITY_MATRIX: AffineMatrix = [1, 0, 0, 1, 0, 0];

export function multiplyMatrices(a: AffineMatrix, b: AffineMatrix): AffineMatrix {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

export function applyMatrixToPoint(m: AffineMatrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function parseSvgTransform(raw: string | undefined): AffineMatrix {
  if (!raw) return IDENTITY_MATRIX;
  let result: AffineMatrix = IDENTITY_MATRIX;
  const re = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(raw)) !== null) {
    const fn = match[1]!.toLowerCase();
    const nums = match[2]!
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number)
      .filter(Number.isFinite);
    let next: AffineMatrix = IDENTITY_MATRIX;
    if (fn === 'translate' && nums.length >= 1) {
      next = [1, 0, 0, 1, nums[0]!, nums[1] ?? 0];
    } else if (fn === 'scale' && nums.length >= 1) {
      next = [nums[0]!, 0, 0, nums[1] ?? nums[0]!, 0, 0];
    } else if (fn === 'rotate' && nums.length >= 1) {
      const rad = (nums[0]! * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      if (nums.length >= 3) {
        const cx = nums[1]!;
        const cy = nums[2]!;
        next = multiplyMatrices(
          [1, 0, 0, 1, cx, cy],
          multiplyMatrices([cos, sin, -sin, cos, 0, 0], [1, 0, 0, 1, -cx, -cy])
        );
      } else {
        next = [cos, sin, -sin, cos, 0, 0];
      }
    } else if (fn === 'matrix' && nums.length >= 6) {
      next = [nums[0]!, nums[1]!, nums[2]!, nums[3]!, nums[4]!, nums[5]!];
    }
    result = multiplyMatrices(result, next);
  }
  return result;
}

function vectorAngle(ux: number, uy: number, vx: number, vy: number): number {
  const sign = ux * vy - uy * vx < 0 ? -1 : 1;
  const dot = ux * vx + uy * vy;
  const len = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy)) || 1;
  return sign * Math.acos(Math.max(-1, Math.min(1, dot / len)));
}

/** Converts an SVG elliptical arc segment into absolute cubic Bezier curve commands. */
function arcToCubicBeziers(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  phiDeg: number,
  largeArcFlag: number,
  sweepFlag: number,
  x2: number,
  y2: number
): Array<{ x1: number; y1: number; x2: number; y2: number; x: number; y: number }> {
  if (x1 === x2 && y1 === y2) return [];
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) return [];

  const phi = (phiDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;

  const rxSq = rx * rx;
  const rySq = ry * ry;
  const x1pSq = x1p * x1p;
  const y1pSq = y1p * y1p;
  const lambda = x1pSq / rxSq + y1pSq / rySq;
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const num = Math.max(0, rx2 * ry2 - rx2 * y1pSq - ry2 * x1pSq);
  const den = rx2 * y1pSq + ry2 * x1pSq || 1;
  const factor = (largeArcFlag === sweepFlag ? -1 : 1) * Math.sqrt(num / den);
  const cxp = (factor * rx * y1p) / ry;
  const cyp = (factor * -ry * x1p) / rx;

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const startAng = vectorAngle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dAng = vectorAngle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (sweepFlag === 0 && dAng > 0) dAng -= 2 * Math.PI;
  if (sweepFlag === 1 && dAng < 0) dAng += 2 * Math.PI;

  const segments = Math.max(1, Math.ceil(Math.abs(dAng) / (Math.PI / 2)));
  const step = dAng / segments;
  const out: Array<{ x1: number; y1: number; x2: number; y2: number; x: number; y: number }> = [];

  for (let i = 0; i < segments; i++) {
    const t1 = startAng + i * step;
    const t2 = t1 + step;
    const alpha = (4 / 3) * Math.tan(step / 4);
    const sin1 = Math.sin(t1);
    const cos1 = Math.cos(t1);
    const sin2 = Math.sin(t2);
    const cos2 = Math.cos(t2);

    const p1x = cos1 - alpha * sin1;
    const p1y = sin1 + alpha * cos1;
    const p2x = cos2 + alpha * sin2;
    const p2y = sin2 - alpha * cos2;

    const mapPt = (px: number, py: number): [number, number] => [
      cosPhi * (rx * px) - sinPhi * (ry * py) + cx,
      sinPhi * (rx * px) + cosPhi * (ry * py) + cy,
    ];
    const [c1x, c1y] = mapPt(p1x, p1y);
    const [c2x, c2y] = mapPt(p2x, p2y);
    const [ex, ey] = mapPt(cos2, sin2);
    out.push({ x1: c1x, y1: c1y, x2: c2x, y2: c2y, x: ex, y: ey });
  }
  return out;
}

/** Parses an SVG path `d` string into transformed absolute M/L/C/Z commands. */
export function parseSvgPathData(d: string, matrix: AffineMatrix): SvgPathCommand[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g);
  if (!tokens || tokens.length === 0) return [];

  const cmds: SvgPathCommand[] = [];
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastC2x = 0;
  let lastC2y = 0;
  let lastCmd = '';

  const nextNum = (): number => Number(tokens[i++] ?? 0);
  const hasNum = (): boolean => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]!);

  const pushM = (x: number, y: number) => {
    const [tx, ty] = applyMatrixToPoint(matrix, x, y);
    cmds.push({ type: 'M', x: tx, y: ty });
  };
  const pushL = (x: number, y: number) => {
    const [tx, ty] = applyMatrixToPoint(matrix, x, y);
    cmds.push({ type: 'L', x: tx, y: ty });
  };
  const pushC = (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => {
    const [tx1, ty1] = applyMatrixToPoint(matrix, x1, y1);
    const [tx2, ty2] = applyMatrixToPoint(matrix, x2, y2);
    const [tx, ty] = applyMatrixToPoint(matrix, x, y);
    cmds.push({ type: 'C', x1: tx1, y1: ty1, x2: tx2, y2: ty2, x: tx, y: ty });
  };

  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i]!)) {
      cmd = tokens[i++]!;
      if (cmd === 'Z' || cmd === 'z') {
        cmds.push({ type: 'Z' });
        cx = sx;
        cy = sy;
        lastCmd = cmd;
        continue;
      }
    } else if (!cmd) {
      i += 1;
      continue;
    }

    const isRel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();
    const ox = isRel ? cx : 0;
    const oy = isRel ? cy : 0;

    if (upper === 'M' && hasNum()) {
      const nx = ox + nextNum();
      const ny = oy + nextNum();
      cx = nx;
      cy = ny;
      sx = nx;
      sy = ny;
      pushM(nx, ny);
      cmd = isRel ? 'l' : 'L';
      lastCmd = 'M';
    } else if (upper === 'L' && hasNum()) {
      cx = ox + nextNum();
      cy = oy + nextNum();
      pushL(cx, cy);
      lastCmd = 'L';
    } else if (upper === 'H' && hasNum()) {
      cx = ox + nextNum();
      pushL(cx, cy);
      lastCmd = 'H';
    } else if (upper === 'V' && hasNum()) {
      cy = oy + nextNum();
      pushL(cx, cy);
      lastCmd = 'V';
    } else if (upper === 'C' && hasNum()) {
      const x1 = ox + nextNum();
      const y1 = oy + nextNum();
      const x2 = ox + nextNum();
      const y2 = oy + nextNum();
      const x = ox + nextNum();
      const y = oy + nextNum();
      pushC(x1, y1, x2, y2, x, y);
      lastC2x = x2;
      lastC2y = y2;
      cx = x;
      cy = y;
      lastCmd = 'C';
    } else if (upper === 'S' && hasNum()) {
      const x1 = lastCmd === 'C' || lastCmd === 'S' ? 2 * cx - lastC2x : cx;
      const y1 = lastCmd === 'C' || lastCmd === 'S' ? 2 * cy - lastC2y : cy;
      const x2 = ox + nextNum();
      const y2 = oy + nextNum();
      const x = ox + nextNum();
      const y = oy + nextNum();
      pushC(x1, y1, x2, y2, x, y);
      lastC2x = x2;
      lastC2y = y2;
      cx = x;
      cy = y;
      lastCmd = 'S';
    } else if (upper === 'Q' && hasNum()) {
      const qx = ox + nextNum();
      const qy = oy + nextNum();
      const x = ox + nextNum();
      const y = oy + nextNum();
      pushC(cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy), x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), x, y);
      lastC2x = qx;
      lastC2y = qy;
      cx = x;
      cy = y;
      lastCmd = 'Q';
    } else if (upper === 'A' && hasNum()) {
      const rx = nextNum();
      const ry = nextNum();
      const rot = nextNum();
      const large = nextNum();
      const sweep = nextNum();
      const x = ox + nextNum();
      const y = oy + nextNum();
      const cubics = arcToCubicBeziers(cx, cy, rx, ry, rot, large, sweep, x, y);
      if (cubics.length === 0) {
        pushL(x, y);
      } else {
        for (const c of cubics) pushC(c.x1, c.y1, c.x2, c.y2, c.x, c.y);
      }
      cx = x;
      cy = y;
      lastCmd = 'A';
    } else {
      i += 1;
    }
  }

  return cmds;
}
