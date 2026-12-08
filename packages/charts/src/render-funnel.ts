import { computeFunnelStages, formatFunnelPercent, type FunnelStage } from './funnel.js';
import { resolveDatumPointKey, resolvePointSelectionConfig } from './point-selection.js';
import { bindPointSelectionMark } from './point-selection-ui.js';
import {
  annotateAccessibleSvg,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

function truncateSvgText(text: string, maxWidthPx: number, charPx = 6.8): string {
  const maxChars = Math.max(4, Math.floor(maxWidthPx / charPx));
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

export function renderFunnelChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const xField = ctx.options.xField ?? '';
  const yField = ctx.options.yField ?? ctx.options.series?.[0]?.key;
  const funnelOpts = ctx.options.funnel;
  const stages = computeFunnelStages(data, xField, yField, funnelOpts);
  ctx.legendEl.style.display = 'none';

  if (stages.length === 0) return;

  const palette = ctx.getPalette();
  const showConnectors = funnelOpts?.showConnectors !== false;
  const showConversion = funnelOpts?.showConversion !== false;
  const showOverall = funnelOpts?.showOverallConversion !== false;

  const padLeft = 10;
  const padRight = 10;
  const padTop = 12;
  const padBottom = 12;

  const labelW = Math.min(156, Math.max(84, Math.floor(width * 0.24)));
  const metricsW = width >= 400 ? Math.min(204, Math.max(132, Math.floor(width * 0.29))) : 0;
  const funnelX = padLeft + labelW;
  const funnelW = Math.max(56, width - padLeft - padRight - labelW - metricsW);
  const centerX = funnelX + funnelW / 2;
  const plotH = Math.max(60, height - padTop - padBottom);

  const rowStep = plotH / stages.length;
  const connectorGap = showConnectors && stages.length > 1 ? Math.min(10, Math.max(4, rowStep * 0.22)) : Math.min(8, Math.max(3, rowStep * 0.14));
  const barH = Math.max(14, rowStep - connectorGap);

  const psCfg = resolvePointSelectionConfig(ctx.options.pointSelection);
  const selectedPointKeys = ctx.getSelectedPointKeys();
  const hasPointSelection = psCfg.enabled && selectedPointKeys.size > 0;
  const activeSelectedCategory = ctx.getSelectedCategory();
  const hasCategorySelection =
    activeSelectedCategory !== undefined && activeSelectedCategory !== null;

  const lastStage = stages[stages.length - 1]!;
  const zeroCountStages = stages.filter((s) => s.count === 0).length;

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'display:block;width:100%;height:100%;',
  });
  annotateAccessibleSvg(
    svg,
    ctx.options.caption ?? 'Funnel chart',
    `${stages.length} ordered stages (${stages.map((s) => s.stage).join(' to ')}). Overall conversion ${formatFunnelPercent(lastStage.conversionFromFirst)}${zeroCountStages > 0 ? `. ${zeroCountStages} zero-count ${zeroCountStages === 1 ? 'stage' : 'stages'}` : ''}.`
  );

  const g = createSvgEl('g', {
    transform: `translate(0, ${padTop})`,
  });
  svg.appendChild(g);

  const stageWidths = stages.map((s) =>
    s.count > 0 ? Math.max(10, s.widthRatio * funnelW) : 18
  );

  if (showConnectors) {
    for (let i = 0; i < stages.length - 1; i++) {
      const topY = i * rowStep + barH;
      const botY = (i + 1) * rowStep;
      if (botY <= topY) continue;
      const topHalf = stageWidths[i]! / 2;
      const botHalf = stageWidths[i + 1]! / 2;
      const color = palette[i % palette.length]!;
      g.appendChild(
        createSvgEl('polygon', {
          points: `${centerX - topHalf},${topY} ${centerX + topHalf},${topY} ${centerX + botHalf},${botY} ${centerX - botHalf},${botY}`,
          fill: color,
          opacity: 0.16,
          'pointer-events': 'none',
          'data-pc-funnel-connector': 'true',
        })
      );
    }
  }

  const markList: SVGElement[] = [];

  stages.forEach((stage: FunnelStage, idx: number) => {
    const rowY = idx * rowStep;
    const midY = rowY + barH / 2;
    const rectW = stageWidths[idx]!;
    const rectX = centerX - rectW / 2;
    const color = palette[idx % palette.length]!;
    const pointKey = resolveDatumPointKey(stage.datum, idx, psCfg.keyField);
    const isPointSel = psCfg.enabled && selectedPointKeys.has(pointKey);
    const isCatSel = hasCategorySelection && activeSelectedCategory === stage.stage;
    const isSelected = isPointSel || isCatSel;
    const isDimmed = (hasPointSelection || hasCategorySelection) && !isSelected;

    // Left stage label
    const stageLabel = createSvgEl('text', {
      x: funnelX - 10,
      y: midY + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text, #0f172a)',
      'font-size': 11.5,
      'font-weight': isSelected ? 700 : 600,
      opacity: isDimmed ? 0.45 : 1,
    });
    stageLabel.textContent = truncateSvgText(stage.stage, labelW - 14);
    if (stageLabel.textContent !== stage.stage) {
      const tipTitle = createSvgEl('title');
      tipTitle.textContent = stage.stage;
      stageLabel.appendChild(tipTitle);
    }
    g.appendChild(stageLabel);

    const barOpacity = stage.count === 0 ? (isDimmed ? 0.45 : 0.9) : isDimmed ? 0.35 : 0.92;
    const rectAttrs: Record<string, string | number> = {
      x: rectX,
      y: rowY,
      width: rectW,
      height: barH,
      rx: 4,
      fill: stage.count === 0 ? 'transparent' : color,
      stroke: isSelected
        ? 'var(--pd-text, #0f172a)'
        : stage.count === 0
          ? 'var(--pd-text-muted, #64748b)'
          : 'none',
      'stroke-width': isSelected ? 2.5 : stage.count === 0 ? 1.5 : 0,
      opacity: barOpacity,
      'data-pc-funnel-stage': stage.stage,
      'data-pc-stage-index': stage.index,
      'data-pc-stage-count': stage.count,
      style:
        ctx.options.onSelect || psCfg.enabled
          ? 'cursor:pointer;transition:opacity 0.15s ease;'
          : '',
    };
    if (stage.count === 0) {
      rectAttrs['stroke-dasharray'] = '3 2';
      rectAttrs['data-pc-zero-stage'] = 'true';
    }
    const bar = createSvgEl('rect', rectAttrs);

    const overallText = formatFunnelPercent(stage.conversionFromFirst);
    const stepText =
      stage.index === 0
        ? 'Entry stage'
        : stage.conversionFromPrev === null
          ? 'Prev conversion: N/A (previous stage 0)'
          : `${formatFunnelPercent(stage.conversionFromPrev)} from prev, drop-off ${ctx.formatVal(Math.max(0, stage.dropOffCount ?? 0))} (${formatFunnelPercent(stage.dropOffRate)})`;
    const recordsText =
      stage.records.length > 0
        ? `, ${stage.records.length} contributing ${stage.records.length === 1 ? 'record' : 'records'}`
        : '';
    const tooltipText = `${stage.stage}: ${ctx.formatVal(stage.count)} (${overallText} overall). ${stepText}${recordsText}`;
    const ariaLabel = tooltipText;

    bar.addEventListener('mousemove', (ev) => {
      bar.setAttribute('opacity', '1');
      ctx.showTooltip(ev, tooltipText);
    });
    bar.addEventListener('mouseleave', () => {
      bar.setAttribute('opacity', String(barOpacity));
      ctx.hideTooltip();
    });

    const onSingleSelect = ctx.options.onSelect
      ? () => {
          ctx.emitSelect({
            field: xField,
            value: stage.stage,
            seriesKey: yField,
            datum: stage.datum,
            records: stage.records,
          });
        }
      : undefined;
    const onDrillThrough = ctx.options.onDrillThrough
      ? () => {
          ctx.emitDrillThrough({
            field: xField,
            value: stage.stage,
            seriesKey: yField,
            datum: stage.datum,
            records: stage.records,
            chartType: 'funnel',
          });
        }
      : undefined;

    if (psCfg.enabled) {
      bindPointSelectionMark({
        el: bar,
        key: pointKey,
        isSelected,
        ariaLabel,
        ctx,
        markList,
        onSingleSelect,
        onDrillThrough,
      });
      markList.push(bar);
    } else if (ctx.options.onSelect || ctx.options.onDrillThrough) {
      bindSelectableSvg(bar, ariaLabel, () => onSingleSelect?.(), onDrillThrough);
    }

    g.appendChild(bar);

    // Inside-bar compact label when bar is wide enough and container is narrow
    if (metricsW === 0 && rectW >= 46) {
      const insideLbl = createSvgEl('text', {
        x: centerX,
        y: midY + 4,
        'text-anchor': 'middle',
        fill: stage.count === 0 ? 'var(--pd-text, #0f172a)' : '#ffffff',
        'font-size': 11,
        'font-weight': 600,
        'pointer-events': 'none',
      });
      insideLbl.textContent = ctx.formatVal(stage.count);
      g.appendChild(insideLbl);
    }

    // Right conversion & drop-off metrics column
    if (metricsW > 0) {
      const mx = funnelX + funnelW + 12;
      const showSubLine = showConversion && idx > 0 && barH >= 24;
      const line1Y = showSubLine ? midY - 2 : midY + 4;

      const primaryText = createSvgEl('text', {
        x: mx,
        y: line1Y,
        'text-anchor': 'start',
        fill: 'var(--pd-text, #0f172a)',
        'font-size': 11.5,
        'font-weight': 600,
        opacity: isDimmed ? 0.45 : 1,
        'data-pc-funnel-metric': stage.stage,
      });
      const primaryStr = showOverall
        ? `${ctx.formatVal(stage.count)} (${overallText})`
        : ctx.formatVal(stage.count);
      primaryText.textContent = truncateSvgText(primaryStr, metricsW - 16, 6.4);
      g.appendChild(primaryText);

      if (showSubLine) {
        const subText = createSvgEl('text', {
          x: mx,
          y: midY + 11,
          'text-anchor': 'start',
          fill: 'var(--pd-text-muted, #64748b)',
          'font-size': 10.5,
          opacity: isDimmed ? 0.45 : 1,
          'data-pc-funnel-dropoff': stage.stage,
        });
        let subStr: string;
        if (stage.conversionFromPrev === null) {
          subStr = 'N/A (prev 0)';
        } else {
          const dropCount = stage.dropOffCount ?? 0;
          const dropLabel =
            dropCount >= 0
              ? `-${ctx.formatVal(dropCount)} (${formatFunnelPercent(stage.dropOffRate)})`
              : `+${ctx.formatVal(-dropCount)}`;
          subStr = `${formatFunnelPercent(stage.conversionFromPrev)} prev | ${dropLabel}`;
        }
        subText.textContent = truncateSvgText(subStr, metricsW - 16, 5.9);
        g.appendChild(subText);
      }
    }
  });

  ctx.canvasEl.appendChild(svg);
}
