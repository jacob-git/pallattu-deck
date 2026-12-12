import type { GitGraphLayout } from './gitgraph.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Record<string, string | number> = {}
): SVGElementTagNameMap[K] {
  const el = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export function renderGitGraphCanvas(
  doc: Document,
  svg: SVGSVGElement,
  layout: GitGraphLayout
): void {
  for (const br of layout.branches) {
    const bg = svgEl(doc, 'g', { 'data-git-branch': br.name });
    bg.appendChild(
      svgEl(doc, 'line', {
        class: 'pf-git-rail',
        x1: br.railX1,
        y1: br.railY1,
        x2: br.railX2,
        y2: br.railY2,
      })
    );
    bg.appendChild(
      svgEl(doc, 'rect', {
        class: 'pf-git-branch-box',
        x: br.labelBox.x,
        y: br.labelBox.y,
        width: br.labelBox.width,
        height: br.labelBox.height,
        rx: 8,
        stroke: br.color,
      })
    );
    const bt = svgEl(doc, 'text', {
      class: 'pf-git-branch-text',
      x: br.labelBox.x + br.labelBox.width / 2,
      y: br.labelBox.y + br.labelBox.height / 2 + 4,
      'text-anchor': 'middle',
    });
    bt.textContent = br.name;
    bg.appendChild(bt);
    svg.appendChild(bg);
  }

  for (const edge of layout.edges) {
    const attrs: Record<string, string | number> = {
      class: 'pf-git-edge',
      'data-git-edge': edge.id,
      'data-git-edge-kind': edge.kind,
      d: edge.svgPath,
      stroke: edge.color,
    };
    if (edge.kind === 'cherry-pick') {
      attrs['stroke-dasharray'] = '5 4';
    } else if (edge.kind === 'merge') {
      attrs['stroke-dasharray'] = '8 3';
    }
    svg.appendChild(svgEl(doc, 'path', attrs));
  }

  const labelAnchor = layout.orientation === 'LR' ? 'middle' : 'end';
  for (const c of layout.commits) {
    const cg = svgEl(doc, 'g', {
      'data-git-commit': c.id,
      'data-git-type': c.type,
    });

    if (c.type === 'highlight') {
      const s = c.radius;
      cg.appendChild(
        svgEl(doc, 'rect', {
          class: 'pf-git-commit-dot',
          x: c.x - s,
          y: c.y - s,
          width: s * 2,
          height: s * 2,
          rx: 3,
          fill: c.color,
        })
      );
      cg.appendChild(
        svgEl(doc, 'rect', {
          x: c.x - s - 3,
          y: c.y - s - 3,
          width: (s + 3) * 2,
          height: (s + 3) * 2,
          rx: 5,
          fill: 'none',
          stroke: c.color,
          'stroke-width': 1.5,
        })
      );
    } else if (c.type === 'reverse') {
      const d = 4.5;
      cg.appendChild(
        svgEl(doc, 'circle', {
          class: 'pf-git-commit-reverse',
          cx: c.x,
          cy: c.y,
          r: c.radius,
          stroke: c.color,
        })
      );
      cg.appendChild(
        svgEl(doc, 'path', {
          d: `M ${c.x - d} ${c.y - d} L ${c.x + d} ${c.y + d} M ${c.x + d} ${c.y - d} L ${c.x - d} ${c.y + d}`,
          stroke: c.color,
          'stroke-width': 2,
          'stroke-linecap': 'round',
        })
      );
    } else {
      cg.appendChild(
        svgEl(doc, 'circle', {
          class: 'pf-git-commit-dot',
          cx: c.x,
          cy: c.y,
          r: c.radius,
          fill: c.color,
        })
      );
    }

    if (c.tag && c.tagBox) {
      const tg = svgEl(doc, 'g', { 'data-git-tag': c.tag });
      tg.appendChild(
        svgEl(doc, 'rect', {
          class: 'pf-git-tag-box',
          x: c.tagBox.x,
          y: c.tagBox.y,
          width: c.tagBox.width,
          height: c.tagBox.height,
          rx: 4,
          stroke: c.color,
        })
      );
      const tt = svgEl(doc, 'text', {
        class: 'pf-git-tag-text',
        x: c.tagBox.x + c.tagBox.width / 2,
        y: c.tagBox.y + 13.5,
        'text-anchor': 'middle',
      });
      tt.textContent = c.tag;
      tg.appendChild(tt);
      cg.appendChild(tg);
    }

    const ct = svgEl(doc, 'text', {
      class: 'pf-git-commit-label',
      x: c.labelX,
      y: c.labelY,
      'text-anchor': labelAnchor,
    });
    ct.textContent = c.label;
    cg.appendChild(ct);

    svg.appendChild(cg);
  }
}
