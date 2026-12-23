import * as d3 from 'd3';
import 'd3-transition';

export interface CategoryProductItem {
  name: string;
  ca: number;
  kg: number;
  count: number;
}

export interface CategorySlice {
  key: 'grains' | 'epices';
  label: string;
  ca: number;
  kg: number;
  count: number;
  items?: CategoryProductItem[];
}

export interface CategoryPieOptions {
  formatAr?: (value: number) => string;
  formatKg?: (value: number) => string;
}

const CATEGORY_COLORS: Record<'grains' | 'epices', string> = {
  grains: '#5b5ce6',
  epices: '#d97706',
};

const defaultAr = (v: number): string =>
  `${Math.round(v).toLocaleString('fr-FR')} Ar`;

const defaultKg = (v: number): string =>
  `${Math.round(v).toLocaleString('fr-FR')} kg`;

/**
 * Renders an interactive D3.js circular (donut) chart visualizing revenue distribution
 * by product category (Grains vs Épices) with smooth arc transitions and interactive tooltips.
 */
export function renderCategoryPieChart(
  container: HTMLElement | null,
  rawData: CategorySlice[],
  options: CategoryPieOptions = {},
): void {
  if (!container) return;

  const formatAr = options.formatAr ?? defaultAr;
  const formatKg = options.formatKg ?? defaultKg;
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const nonZero = rawData.filter((d) => d.ca > 0);
  const totalCa = d3.sum(rawData, (d) => d.ca);
  const totalKg = d3.sum(rawData, (d) => d.kg);

  d3.select(container).selectAll('*').remove();

  if (!nonZero.length || totalCa <= 0) {
    d3.select(container)
      .append('div')
      .attr('class', 'ana-pie-empty mut')
      .text(
        'Aucune vente datée pour répartir le chiffre d’affaires entre Grains et Épices.',
      );
    return;
  }

  const root = d3
    .select(container)
    .append('div')
    .attr('class', 'ana-pie-wrap');

  const stage = root.append('div').attr('class', 'ana-pie-stage');

  const tooltip = stage
    .append('div')
    .attr('class', 'ana-pie-tip')
    .attr('role', 'status')
    .attr('aria-live', 'polite')
    .style('opacity', 0)
    .style('pointer-events', 'none');

  const size = 272;
  const outerRadius = 114;
  const innerRadius = 66;

  const svg = stage
    .append('svg')
    .attr('class', 'ana-pie-svg')
    .attr('viewBox', `${-size / 2} ${-size / 2} ${size} ${size}`)
    .attr('role', 'img')
    .attr(
      'aria-label',
      'Graphique circulaire de répartition du chiffre d’affaires par catégorie : Grains et Épices',
    );

  const pie = d3
    .pie<CategorySlice>()
    .value((d) => d.ca)
    .sort(null)
    .padAngle(nonZero.length > 1 ? 0.032 : 0);

  const arc = d3
    .arc<d3.PieArcDatum<CategorySlice>>()
    .innerRadius(innerRadius)
    .outerRadius(outerRadius)
    .cornerRadius(nonZero.length > 1 ? 6 : 0);

  const hoverArc = d3
    .arc<d3.PieArcDatum<CategorySlice>>()
    .innerRadius(innerRadius)
    .outerRadius(outerRadius + 7)
    .cornerRadius(nonZero.length > 1 ? 6 : 0);

  const labelArc = d3
    .arc<d3.PieArcDatum<CategorySlice>>()
    .innerRadius((innerRadius + outerRadius) / 2)
    .outerRadius((innerRadius + outerRadius) / 2);

  const arcs = pie(nonZero);

  const centerGroup = svg.append('g').attr('class', 'ana-pie-center');
  const centerTitle = centerGroup
    .append('text')
    .attr('class', 'ana-pie-ck')
    .attr('text-anchor', 'middle')
    .attr('dy', '-0.6em')
    .text('CA total');

  const centerValue = centerGroup
    .append('text')
    .attr('class', 'ana-pie-cv')
    .attr('text-anchor', 'middle')
    .attr('dy', '0.72em')
    .text(formatAr(totalCa));

  const centerSub = centerGroup
    .append('text')
    .attr('class', 'ana-pie-cs')
    .attr('text-anchor', 'middle')
    .attr('dy', '2.1em')
    .text(formatKg(totalKg));

  const paths = svg
    .selectAll<SVGPathElement, d3.PieArcDatum<CategorySlice>>('path.ana-pie-slice')
    .data(arcs)
    .enter()
    .append('path')
    .attr('class', 'ana-pie-slice')
    .attr('fill', (d) => CATEGORY_COLORS[d.data.key])
    .attr('stroke', 'var(--sf, #ffffff)')
    .attr('stroke-width', 2)
    .attr('tabindex', 0)
    .attr('aria-label', (d) => {
      const pct = ((d.data.ca / totalCa) * 100).toLocaleString('fr-FR', {
        maximumFractionDigits: 1,
      });
      return `${d.data.label} : ${formatAr(d.data.ca)} (${pct} %)`;
    });

  if (reducedMotion) {
    paths.attr('d', (d) => arc(d) || '');
  } else {
    paths
      .transition()
      .duration(520)
      .ease(d3.easeCubicOut)
      .attrTween('d', (d) => {
        const interp = d3.interpolate(
          { startAngle: d.startAngle, endAngle: d.startAngle },
          d,
        );
        return (t) => arc(interp(t)) || '';
      });
  }

  const pctLabels = svg
    .selectAll<SVGTextElement, d3.PieArcDatum<CategorySlice>>('text.ana-pie-pct')
    .data(arcs)
    .enter()
    .append('text')
    .attr('class', 'ana-pie-pct')
    .attr('transform', (d) => `translate(${labelArc.centroid(d)})`)
    .attr('text-anchor', 'middle')
    .attr('dy', '0.35em')
    .style('opacity', reducedMotion ? 1 : 0)
    .text((d) => {
      const share = (d.data.ca / totalCa) * 100;
      return share >= 7 ? `${Math.round(share)} %` : '';
    });

  if (!reducedMotion) {
    pctLabels.transition().delay(260).duration(220).style('opacity', 1);
  }

  const legend = root.append('div').attr('class', 'ana-pie-legend');

  const rows = legend
    .selectAll<HTMLDivElement, CategorySlice>('div.ana-pie-row')
    .data(rawData)
    .enter()
    .append('div')
    .attr('class', 'ana-pie-row')
    .attr('tabindex', 0)
    .attr('role', 'button')
    .attr('aria-pressed', 'false');

  rows.each(function (d) {
    const row = d3.select(this);
    const share = totalCa > 0 ? (d.ca / totalCa) * 100 : 0;

    const head = row.append('div').attr('class', 'ana-pie-rhd');
    const left = head.append('span').attr('class', 'ana-pie-rnm');
    left
      .append('i')
      .attr('class', 'ana-pie-dot')
      .style('background', CATEGORY_COLORS[d.key]);
    left.append('strong').text(d.label);

    head
      .append('span')
      .attr('class', 'ana-pie-rsh saas-mono')
      .text(`${share.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`);

    const metrics = row.append('div').attr('class', 'ana-pie-rmet');
    metrics.append('b').attr('class', 'saas-mono').text(formatAr(d.ca));
    metrics
      .append('span')
      .attr('class', 'mut')
      .text(`${formatKg(d.kg)} · ${d.count.toLocaleString('fr-FR')} livraison(s)`);

    if (d.items && d.items.length) {
      const sub = row.append('div').attr('class', 'ana-pie-rsub');
      d.items.slice(0, 3).forEach((item) => {
        const itPct = d.ca > 0 ? Math.round((item.ca / d.ca) * 100) : 0;
        const line = sub.append('span').attr('class', 'ana-pie-ritem');
        line.append('span').text(item.name);
        line
          .append('b')
          .attr('class', 'saas-mono')
          .text(`${formatAr(item.ca)} (${itPct} %)`);
      });
    }
  });

  let pinnedKey: 'grains' | 'epices' | null = null;

  type AppTipApi = {
    show: (opts: {
      anchor?: Element | DOMRect | { left: number; top: number; right?: number; bottom?: number; width?: number; height?: number } | null;
      source?: string;
      via?: string;
      title?: string;
      badge?: string;
      rows?: Array<{ label: string; value: string; color?: string; dotColor?: string }>;
      note?: string;
      preferredSide?: 'top' | 'bottom' | 'left' | 'right';
      maxWidth?: number;
      interactive?: boolean;
      allowScrollHide?: boolean;
    }) => void;
    hide: () => void;
    getCurrentSource?: () => string;
  };

  const getAppTip = (): AppTipApi | null => {
    const win = window as unknown as { __AppTooltip?: AppTipApi };
    return win.__AppTooltip && typeof win.__AppTooltip.show === 'function'
      ? win.__AppTooltip
      : null;
  };

  const buildTooltipAnchor = (
    el: Element | null,
    clientPos?: { clientX: number; clientY: number },
  ): DOMRect | Element | null => {
    if (clientPos) {
      return new DOMRect(clientPos.clientX - 4, clientPos.clientY - 4, 8, 8);
    }
    return el;
  };

  const updateTooltip = (
    hit: CategorySlice | null,
    pos?: { x: number; y: number; clientX?: number; clientY?: number },
    anchorEl?: Element | null,
  ): void => {
    const appTip = getAppTip();
    if (!hit) {
      tooltip.style('opacity', 0);
      if (appTip && (!appTip.getCurrentSource || appTip.getCurrentSource() === 'pie')) {
        appTip.hide();
      }
      return;
    }
    const pct = ((hit.ca / totalCa) * 100).toLocaleString('fr-FR', {
      maximumFractionDigits: 1,
    });
    if (appTip) {
      tooltip.style('opacity', 0);
      const anchor = buildTooltipAnchor(
        anchorEl ?? stage.node(),
        pos?.clientX != null && pos?.clientY != null
          ? { clientX: pos.clientX, clientY: pos.clientY }
          : undefined,
      );
      if (anchor) {
        appTip.show({
          anchor,
          source: 'pie',
          via: pos?.clientX != null ? 'hover' : 'focus',
          title: hit.label,
          badge: `${pct} %`,
          rows: [
            {
              label: 'Chiffre d’affaires',
              value: formatAr(hit.ca),
              color: CATEGORY_COLORS[hit.key],
            },
            {
              label: 'Volume livré',
              value: formatKg(hit.kg),
            },
          ],
          note: `${hit.count.toLocaleString('fr-FR')} livraison(s) enregistrée(s)`,
          preferredSide: 'top',
          maxWidth: 300,
        });
      }
      return;
    }
    tooltip.selectAll('*').remove();
    const hd = tooltip.append('div').attr('class', 'app-tip-hd');
    hd.append('strong').text(hit.label);
    hd.append('span').attr('class', 'app-tip-badge').text(`${pct} %`);
    const box = tooltip.append('div').attr('class', 'app-tip-box');
    const r1 = box.append('div').attr('class', 'app-tip-row');
    const nm1 = r1.append('span').attr('class', 'app-tip-nm');
    nm1.append('i').style('background', CATEGORY_COLORS[hit.key]);
    nm1.append('span').text('Chiffre d’affaires');
    r1.append('b').attr('class', 'saas-mono').text(formatAr(hit.ca));
    const r2 = box.append('div').attr('class', 'app-tip-row');
    r2.append('span').text('Volume livré');
    r2.append('b').attr('class', 'saas-mono').text(formatKg(hit.kg));
    tooltip
      .append('p')
      .attr('class', 'app-tip-note')
      .text(`${hit.count.toLocaleString('fr-FR')} livraison(s) enregistrée(s)`);

    if (pos) {
      tooltip
        .style('left', `${pos.x}px`)
        .style('top', `${pos.y}px`);
    } else {
      tooltip.style('left', '50%').style('top', '6px');
    }
    tooltip.style('opacity', 1);
  };

  const highlight = (
    activeKey: 'grains' | 'epices' | null,
    pos?: { x: number; y: number; clientX?: number; clientY?: number },
    anchorEl?: Element | null,
  ): void => {
    const targetKey = activeKey ?? pinnedKey;
    const dur = reducedMotion ? 0 : 160;
    paths
      .transition()
      .duration(dur)
      .attr('d', (d) => (d.data.key === targetKey ? hoverArc(d) : arc(d)) || '')
      .style('opacity', (d) =>
        !targetKey || d.data.key === targetKey ? '1' : '0.42',
      );

    rows
      .classed('is-active', (d) => d.key === targetKey)
      .attr('aria-pressed', (d) => String(d.key === pinnedKey));

    if (targetKey) {
      const hit = rawData.find((d) => d.key === targetKey);
      if (hit) {
        const pct = ((hit.ca / totalCa) * 100).toLocaleString('fr-FR', {
          maximumFractionDigits: 1,
        });
        centerTitle.text(`${hit.label} · ${pct} %`);
        centerValue.text(formatAr(hit.ca));
        centerSub.text(formatKg(hit.kg));
        if (activeKey) updateTooltip(hit, pos, anchorEl);
        else updateTooltip(null);
        return;
      }
    }
    centerTitle.text('CA total');
    centerValue.text(formatAr(totalCa));
    centerSub.text(formatKg(totalKg));
    updateTooltip(null);
  };

  const togglePin = (key: 'grains' | 'epices'): void => {
    pinnedKey = pinnedKey === key ? null : key;
    highlight(pinnedKey);
  };

  const clampTipPos = (rect: DOMRect, clientX: number, clientY: number) => {
    const padX = Math.min(92, Math.max(44, rect.width * 0.28));
    return {
      x: Math.max(padX, Math.min(rect.width - padX, clientX - rect.left)),
      y: Math.max(12, Math.min(rect.height - 20, clientY - rect.top - 14)),
      clientX,
      clientY,
    };
  };

  paths
    .on('pointerenter focus', function (event, d) {
      const stageNode = stage.node();
      let pos: { x: number; y: number; clientX?: number; clientY?: number } | undefined;
      if (stageNode && 'clientX' in event && typeof event.clientX === 'number') {
        pos = clampTipPos(
          stageNode.getBoundingClientRect(),
          event.clientX,
          event.clientY,
        );
      }
      highlight(d.data.key, pos, this);
    })
    .on('pointermove', function (event, d) {
      const stageNode = stage.node();
      if (!stageNode || !('clientX' in event)) return;
      updateTooltip(
        d.data,
        clampTipPos(
          stageNode.getBoundingClientRect(),
          event.clientX,
          event.clientY,
        ),
        this,
      );
    })
    .on('pointerleave blur', () => highlight(null))
    .on('click', function (_event, d) {
      togglePin(d.data.key);
      if (pinnedKey === d.data.key) {
        updateTooltip(d.data, undefined, this);
      }
    })
    .on('keydown', function (event, d) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        togglePin(d.data.key);
        if (pinnedKey === d.data.key) {
          updateTooltip(d.data, undefined, this);
        }
      }
    });

  rows
    .on('pointerenter focus', function (_event, d) {
      highlight(d.key, undefined, this);
    })
    .on('pointerleave blur', () => highlight(null))
    .on('click', function (_event, d) {
      togglePin(d.key);
      if (pinnedKey === d.key) {
        updateTooltip(d, undefined, this);
      }
    })
    .on('keydown', function (event, d) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        togglePin(d.key);
        if (pinnedKey === d.key) {
          updateTooltip(d, undefined, this);
        }
      }
    });
}
