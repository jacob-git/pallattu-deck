import type { GitGraphLayout } from './gitgraph.js';
import type { JourneyDiagramLayout } from './journey.js';
import type { PacketDiagramLayout } from './packet.js';
import type { QuadrantDiagramLayout } from './quadrant.js';
import type { TimelineDiagramLayout } from './timeline.js';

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

export function renderTimelineCanvas(
  doc: Document,
  svg: SVGSVGElement,
  layout: TimelineDiagramLayout
): void {
  if (layout.title && layout.titleY !== undefined) {
    const titleEl = svgEl(doc, 'text', {
      class: 'pf-tl-title',
      x: layout.axisX1 + 8,
      y: layout.titleY,
    });
    titleEl.textContent = layout.title;
    svg.appendChild(titleEl);
  }

  svg.appendChild(
    svgEl(doc, 'line', {
      class: 'pf-tl-axis',
      x1: layout.axisX1,
      y1: layout.axisY,
      x2: layout.axisX2,
      y2: layout.axisY,
    })
  );
  svg.appendChild(
    svgEl(doc, 'path', {
      class: 'pf-tl-arrow',
      d: `M ${layout.axisX2 - 8} ${layout.axisY - 4} L ${layout.axisX2 + 2} ${layout.axisY} L ${layout.axisX2 - 8} ${layout.axisY + 4} z`,
    })
  );

  for (const sec of layout.sections) {
    const sg = svgEl(doc, 'g', { 'data-tl-section': sec.id });
    sg.appendChild(
      svgEl(doc, 'rect', {
        class: 'pf-tl-header',
        x: sec.headerRect.x,
        y: sec.headerRect.y,
        width: sec.headerRect.width,
        height: sec.headerRect.height,
        rx: 6,
        stroke: sec.color,
      })
    );
    const st = svgEl(doc, 'text', {
      class: 'pf-tl-header-text',
      x: sec.headerRect.x + sec.headerRect.width / 2,
      y: sec.headerRect.y + 19.5,
      'text-anchor': 'middle',
    });
    st.textContent = sec.title;
    sg.appendChild(st);

    for (const p of sec.periods) {
      const pg = svgEl(doc, 'g', { 'data-tl-period': p.id });
      pg.appendChild(
        svgEl(doc, 'line', {
          class: 'pf-tl-stem',
          x1: p.centerX,
          y1: p.stemTopY,
          x2: p.centerX,
          y2: p.stemBottomY,
          stroke: p.color,
        })
      );
      pg.appendChild(
        svgEl(doc, 'circle', {
          class: 'pf-tl-dot',
          cx: p.centerX,
          cy: layout.axisY,
          r: 5.5,
          fill: p.color,
        })
      );
      pg.appendChild(
        svgEl(doc, 'rect', {
          class: 'pf-tl-badge',
          x: p.badgeRect.x,
          y: p.badgeRect.y,
          width: p.badgeRect.width,
          height: p.badgeRect.height,
          rx: 15,
          stroke: p.color,
        })
      );
      const pt = svgEl(doc, 'text', {
        class: 'pf-tl-period-text',
        x: p.centerX,
        y: p.badgeRect.y + 19,
        'text-anchor': 'middle',
      });
      pt.textContent = p.label;
      pg.appendChild(pt);

      for (const ev of p.events) {
        const eg = svgEl(doc, 'g', { 'data-tl-event': ev.id });
        eg.appendChild(
          svgEl(doc, 'rect', {
            class: 'pf-tl-event-card',
            x: ev.rect.x,
            y: ev.rect.y,
            width: ev.rect.width,
            height: ev.rect.height,
            rx: 8,
          })
        );
        eg.appendChild(
          svgEl(doc, 'rect', {
            x: ev.rect.x,
            y: ev.rect.y,
            width: 4,
            height: ev.rect.height,
            rx: 2,
            fill: ev.color,
          })
        );
        const et = svgEl(doc, 'text', {
          class: 'pf-tl-event-text',
          x: ev.rect.x + 12,
          y: ev.rect.y + 26,
        });
        et.textContent = ev.text;
        eg.appendChild(et);
        pg.appendChild(eg);
      }

      sg.appendChild(pg);
    }

    svg.appendChild(sg);
  }
}

export function renderJourneyCanvas(
  doc: Document,
  svg: SVGSVGElement,
  layout: JourneyDiagramLayout
): void {
  if (layout.title && layout.titleY !== undefined) {
    const titleEl = svgEl(doc, 'text', {
      class: 'pf-jr-title',
      x: layout.trackRect.x,
      y: layout.titleY,
    });
    titleEl.textContent = layout.title;
    svg.appendChild(titleEl);
  }

  for (const item of layout.actorLegend) {
    const ag = svgEl(doc, 'g', { 'data-jr-actor': item.name });
    ag.appendChild(
      svgEl(doc, 'rect', {
        class: 'pf-jr-pill',
        x: item.pillRect.x,
        y: item.pillRect.y,
        width: item.pillRect.width,
        height: item.pillRect.height,
        rx: 12,
        stroke: item.color,
      })
    );
    ag.appendChild(
      svgEl(doc, 'circle', {
        cx: item.pillRect.x + 12,
        cy: item.pillRect.y + 12,
        r: 5,
        fill: item.color,
      })
    );
    const at = svgEl(doc, 'text', {
      class: 'pf-jr-pill-text',
      x: item.pillRect.x + 22,
      y: item.pillRect.y + 16,
    });
    at.textContent = item.name;
    ag.appendChild(at);
    svg.appendChild(ag);
  }

  svg.appendChild(
    svgEl(doc, 'rect', {
      class: 'pf-jr-track',
      x: layout.trackRect.x,
      y: layout.trackRect.y,
      width: layout.trackRect.width,
      height: layout.trackRect.height,
      rx: 8,
    })
  );
  svg.appendChild(
    svgEl(doc, 'line', {
      class: 'pf-jr-midline',
      x1: layout.trackRect.x + 8,
      y1: layout.midlineY,
      x2: layout.trackRect.x + layout.trackRect.width - 8,
      y2: layout.midlineY,
    })
  );
  if (layout.curvePath) {
    svg.appendChild(
      svgEl(doc, 'path', {
        class: 'pf-jr-curve',
        d: layout.curvePath,
      })
    );
  }

  for (const sec of layout.sections) {
    const sg = svgEl(doc, 'g', { 'data-jr-section': sec.id });
    sg.appendChild(
      svgEl(doc, 'rect', {
        class: 'pf-jr-header',
        x: sec.headerRect.x,
        y: sec.headerRect.y,
        width: sec.headerRect.width,
        height: sec.headerRect.height,
        rx: 6,
        stroke: sec.color,
      })
    );
    const st = svgEl(doc, 'text', {
      class: 'pf-jr-header-text',
      x: sec.headerRect.x + sec.headerRect.width / 2,
      y: sec.headerRect.y + 19.5,
      'text-anchor': 'middle',
    });
    st.textContent = sec.title;
    sg.appendChild(st);

    for (const task of sec.tasks) {
      const tg = svgEl(doc, 'g', {
        'data-jr-task': task.id,
        'data-jr-score': task.score,
      });
      tg.appendChild(
        svgEl(doc, 'rect', {
          class: 'pf-jr-card',
          x: task.cardRect.x,
          y: task.cardRect.y,
          width: task.cardRect.width,
          height: task.cardRect.height,
          rx: 8,
        })
      );
      tg.appendChild(
        svgEl(doc, 'rect', {
          x: task.cardRect.x,
          y: task.cardRect.y,
          width: task.cardRect.width,
          height: 4,
          rx: 2,
          fill: task.color,
        })
      );
      const tt = svgEl(doc, 'text', {
        class: 'pf-jr-task-text',
        x: task.cardRect.x + 12,
        y: task.cardRect.y + 26,
      });
      tt.textContent = task.label;
      tg.appendChild(tt);

      task.actors.slice(0, 4).forEach((actorName, idx) => {
        const ac = layout.actorColorByName[actorName] ?? '#0284c7';
        tg.appendChild(
          svgEl(doc, 'circle', {
            cx: task.cardRect.x + 14 + idx * 14,
            cy: task.cardRect.y + 56,
            r: 4.5,
            fill: ac,
          })
        );
      });

      const sc = svgEl(doc, 'text', {
        class: 'pf-jr-score-text',
        x: task.cardRect.x + task.cardRect.width - 12,
        y: task.cardRect.y + 60,
        'text-anchor': 'end',
      });
      sc.textContent = `${task.score}/5`;
      tg.appendChild(sc);

      tg.appendChild(
        svgEl(doc, 'line', {
          class: 'pf-jr-stem',
          x1: task.markerX,
          y1: task.cardRect.y + task.cardRect.height,
          x2: task.markerX,
          y2: task.markerY - 12,
        })
      );
      tg.appendChild(
        svgEl(doc, 'circle', {
          class: 'pf-jr-mood',
          'data-sentiment': task.sentiment,
          cx: task.markerX,
          cy: task.markerY,
          r: 12,
        })
      );
      tg.appendChild(
        svgEl(doc, 'circle', {
          class: 'pf-jr-face-feature',
          cx: task.markerX - 4,
          cy: task.markerY - 3,
          r: 1.4,
        })
      );
      tg.appendChild(
        svgEl(doc, 'circle', {
          class: 'pf-jr-face-feature',
          cx: task.markerX + 4,
          cy: task.markerY - 3,
          r: 1.4,
        })
      );
      const mouthPath =
        task.sentiment === 'positive'
          ? `M ${task.markerX - 5} ${task.markerY + 2} Q ${task.markerX} ${task.markerY + 7} ${task.markerX + 5} ${task.markerY + 2}`
          : task.sentiment === 'negative'
            ? `M ${task.markerX - 5} ${task.markerY + 6} Q ${task.markerX} ${task.markerY + 1} ${task.markerX + 5} ${task.markerY + 6}`
            : `M ${task.markerX - 5} ${task.markerY + 4} L ${task.markerX + 5} ${task.markerY + 4}`;
      tg.appendChild(
        svgEl(doc, 'path', {
          class: 'pf-jr-mouth',
          d: mouthPath,
        })
      );

      sg.appendChild(tg);
    }

    svg.appendChild(sg);
  }
}

export function renderPacketCanvas(
  doc: Document,
  svg: SVGSVGElement,
  layout: PacketDiagramLayout
): void {
  if (layout.title && layout.titleY !== undefined) {
    const titleEl = svgEl(doc, 'text', {
      class: 'pf-pkt-title',
      x: layout.gridLeft + layout.gridWidth / 2,
      y: layout.titleY,
      'text-anchor': 'middle',
    });
    titleEl.textContent = layout.title;
    svg.appendChild(titleEl);
  }

  const rulerG = svgEl(doc, 'g', { 'data-pkt-bit-ruler': 'true' });
  for (const tick of layout.rulerTicks) {
    rulerG.appendChild(
      svgEl(doc, 'line', {
        class: 'pf-pkt-tick',
        x1: tick.x,
        y1: layout.gridTop - 6,
        x2: tick.x,
        y2: layout.gridTop - 1,
      })
    );
    if (tick.showLabel) {
      const lbl = svgEl(doc, 'text', {
        class: 'pf-pkt-ruler-text',
        x: tick.x,
        y: layout.gridTop - 10,
        'text-anchor': 'middle',
      });
      lbl.textContent = String(tick.bit);
      rulerG.appendChild(lbl);
    }
  }
  svg.appendChild(rulerG);

  for (const rowOffset of layout.rowOffsets) {
    const rowText = svgEl(doc, 'text', {
      class: 'pf-pkt-ruler-text',
      'data-pkt-row': rowOffset.row,
      x: layout.gridLeft - 10,
      y: rowOffset.y,
      'text-anchor': 'end',
    });
    rowText.textContent = String(rowOffset.bitOffset);
    svg.appendChild(rowText);
  }

  for (const blk of layout.blocks) {
    const fg = svgEl(doc, 'g', {
      'data-pkt-field': blk.fieldId,
      'data-pkt-bits': `${blk.segStartBit}-${blk.segEndBit}`,
    });
    const titleTooltip = svgEl(doc, 'title');
    titleTooltip.textContent = `${blk.label} (bits ${blk.startBit}-${blk.endBit}, ${blk.bitCount}b)`;
    fg.appendChild(titleTooltip);

    fg.appendChild(
      svgEl(doc, 'rect', {
        class: 'pf-pkt-box',
        x: blk.rect.x,
        y: blk.rect.y,
        width: blk.rect.width,
        height: blk.rect.height,
        rx: 4,
        stroke: blk.color,
      })
    );
    fg.appendChild(
      svgEl(doc, 'rect', {
        x: blk.rect.x,
        y: blk.rect.y,
        width: blk.rect.width,
        height: 4,
        rx: 2,
        fill: blk.color,
      })
    );
    const cx = blk.rect.x + blk.rect.width / 2;
    const displayLabel =
      blk.rect.width < 42 && blk.label.length > 3 ? `${blk.label.slice(0, 3)}.` : blk.label;
    const lblEl = svgEl(doc, 'text', {
      class: 'pf-pkt-label',
      x: cx,
      y: blk.rect.y + 26,
      'text-anchor': 'middle',
      ...(blk.rect.width < 64 ? { 'font-size': 10 } : {}),
    });
    lblEl.textContent = displayLabel;
    fg.appendChild(lblEl);

    const rangeLabel =
      blk.segStartBit === blk.segEndBit ? `${blk.segStartBit}` : `${blk.segStartBit}-${blk.segEndBit}`;
    const rangeEl = svgEl(doc, 'text', {
      class: 'pf-pkt-range',
      x: cx,
      y: blk.rect.y + 42,
      'text-anchor': 'middle',
    });
    rangeEl.textContent = rangeLabel;
    fg.appendChild(rangeEl);
    svg.appendChild(fg);
  }
}

export function renderQuadrantCanvas(
  doc: Document,
  svg: SVGSVGElement,
  layout: QuadrantDiagramLayout
): void {
  if (layout.title && layout.titleY !== undefined) {
    const titleEl = svgEl(doc, 'text', {
      class: 'pf-quad-title',
      x: layout.plotRect.x + layout.plotRect.width / 2,
      y: layout.titleY,
      'text-anchor': 'middle',
    });
    titleEl.textContent = layout.title;
    svg.appendChild(titleEl);
  }

  for (const cell of layout.cells) {
    const cg = svgEl(doc, 'g', { 'data-quad-cell': `q${cell.index}` });
    cg.appendChild(
      svgEl(doc, 'rect', {
        class: `pf-quad-cell pf-quad-q${cell.index}`,
        x: cell.rect.x,
        y: cell.rect.y,
        width: cell.rect.width,
        height: cell.rect.height,
      })
    );
    const lbl = svgEl(doc, 'text', {
      class: 'pf-quad-cell-label',
      x: cell.labelX,
      y: cell.labelY,
      'text-anchor': cell.textAnchor,
    });
    lbl.textContent = cell.label;
    cg.appendChild(lbl);
    svg.appendChild(cg);
  }

  svg.appendChild(
    svgEl(doc, 'rect', {
      class: 'pf-quad-frame',
      x: layout.plotRect.x,
      y: layout.plotRect.y,
      width: layout.plotRect.width,
      height: layout.plotRect.height,
    })
  );
  svg.appendChild(
    svgEl(doc, 'line', {
      class: 'pf-quad-crosshair',
      x1: layout.midX,
      y1: layout.plotRect.y,
      x2: layout.midX,
      y2: layout.plotRect.y + layout.plotRect.height,
    })
  );
  svg.appendChild(
    svgEl(doc, 'line', {
      class: 'pf-quad-crosshair',
      x1: layout.plotRect.x,
      y1: layout.midY,
      x2: layout.plotRect.x + layout.plotRect.width,
      y2: layout.midY,
    })
  );

  const axisSpecs: Array<{ text: string; x: number; y: number; anchor?: string }> = [
    { text: layout.xAxis[0], x: layout.plotRect.x + 6, y: layout.plotRect.y + layout.plotRect.height + 22 },
    { text: layout.xAxis[1], x: layout.plotRect.x + layout.plotRect.width - 6, y: layout.plotRect.y + layout.plotRect.height + 22, anchor: 'end' },
    { text: layout.yAxis[0], x: layout.plotRect.x - 10, y: layout.plotRect.y + layout.plotRect.height - 6, anchor: 'end' },
    { text: layout.yAxis[1], x: layout.plotRect.x - 10, y: layout.plotRect.y + 14, anchor: 'end' },
  ];
  for (const ax of axisSpecs) {
    const t = svgEl(doc, 'text', {
      class: 'pf-quad-axis-label',
      x: ax.x,
      y: ax.y,
      ...(ax.anchor ? { 'text-anchor': ax.anchor } : {}),
    });
    t.textContent = ax.text;
    svg.appendChild(t);
  }

  for (const pt of layout.points) {
    const pg = svgEl(doc, 'g', { 'data-quad-point': pt.id });
    const tip = svgEl(doc, 'title');
    tip.textContent = `${pt.label} (${pt.normX.toFixed(2)}, ${pt.normY.toFixed(2)})`;
    pg.appendChild(tip);
    pg.appendChild(
      svgEl(doc, 'circle', {
        class: 'pf-quad-dot',
        cx: pt.x,
        cy: pt.y,
        r: pt.radius,
        fill: pt.color,
      })
    );
    const ptLbl = svgEl(doc, 'text', {
      class: 'pf-quad-point-label',
      x: pt.x,
      y: pt.labelY,
      'text-anchor': 'middle',
    });
    ptLbl.textContent = pt.label;
    pg.appendChild(ptLbl);
    svg.appendChild(pg);
  }
}
