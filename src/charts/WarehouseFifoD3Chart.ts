import * as d3 from 'd3';
import 'd3-transition';

export interface WarehouseFifoZoneSnapshot {
  zone: string;
  kg: number;
  inKg: number;
  outKg: number;
  lossKg: number;
  activeLots: number;
  fifoLotName?: string;
  fifoLotProduct?: string;
  fifoLotKg?: number;
}

export interface WarehouseFifoPoint {
  date: string; // YYYY-MM-DD
  totalKg: number;
  inKg: number;
  outKg: number;
  lossKg: number;
  byZone: Record<string, WarehouseFifoZoneSnapshot>;
}

export interface WarehouseFifoZoneMeta {
  zone: string;
  color?: string;
  currentKg: number;
  sharePct: number;
  activeLots: number;
  fifoLotName?: string;
  fifoLotProduct?: string;
  fifoLotKg?: number;
}

export interface WarehouseFifoPayload {
  zones: WarehouseFifoZoneMeta[];
  points: WarehouseFifoPoint[];
  totalCurrentKg: number;
  totalPeriodInKg: number;
  totalPeriodOutKg: number;
  totalPeriodLossKg: number;
  hasAnyStockedLots?: boolean;
}

export interface WarehouseFifoOptions {
  formatKg?: (value: number) => string;
  formatAr?: (value: number) => string;
}

type ChartMode = 'stacked' | 'lines';
type PeriodFilter = '30' | '90' | '365' | 'all';

interface ParsedPoint {
  dateStr: string;
  dateObj: Date;
  totalKg: number;
  inKg: number;
  outKg: number;
  lossKg: number;
  byZone: Record<string, WarehouseFifoZoneSnapshot>;
  zoneValues: Record<string, number>;
}

const ZONE_PALETTE = [
  '#4f46e5',
  '#0d9488',
  '#d97706',
  '#0284c7',
  '#7c3aed',
  '#059669',
  '#e11d48',
  '#ca8a04',
];

const defaultKg = (v: number): string =>
  `${Math.round(v).toLocaleString('fr-FR')} kg`;

const fmtAxisKg = (v: number): string => {
  if (Math.abs(v) >= 1000) {
    const t = v / 1000;
    return `${t.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} t`;
  }
  return `${Math.round(v).toLocaleString('fr-FR')} kg`;
};

const parseIsoDay = (iso: string): Date => {
  const clean = String(iso || '').slice(0, 10);
  const parts = clean.split('-').map((x) => parseInt(x, 10));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  }
  return new Date();
};

const fmtIsoDay = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const fmtFrLong = (d: Date): string =>
  new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);

const fmtFrTick = (d: Date, spanDays: number): string => {
  if (spanDays > 270) {
    return new Intl.DateTimeFormat('fr-FR', {
      month: 'short',
      year: '2-digit',
    }).format(d);
  }
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
  }).format(d);
};

interface AppTipShowConfig {
  anchor?: Element | DOMRect | null;
  point?: { x: number; y: number } | null;
  source?: string;
  via?: string;
  title?: string;
  badge?: string;
  badgeTone?: 'ok' | 'no' | 'wa' | '';
  desc?: string;
  rows?: Array<{
    label: string;
    value: string;
    color?: string;
    tone?: 'ok' | 'no' | 'wa' | '';
    muted?: boolean;
    separator?: boolean;
  }>;
  note?: string;
  preferredSide?: 'top' | 'bottom' | 'left' | 'right' | 'auto';
  maxWidth?: number;
  interactive?: boolean;
}

interface AppTipWindowApi {
  show?: (cfg: AppTipShowConfig) => void;
  hide?: () => void;
  getCurrentSource?: () => string;
}

function getAppTip(): AppTipWindowApi | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { __AppTooltip?: AppTipWindowApi }).__AppTooltip;
  return api && typeof api.show === 'function' ? api : null;
}

interface PersistChartState {
  mode: ChartMode;
  period: PeriodFilter;
  hiddenZones: Set<string>;
}

const stateStore = new WeakMap<HTMLElement, PersistChartState>();
const roStore = new WeakMap<HTMLElement, ResizeObserver>();

/**
 * Interactive D3.js chart tracking FIFO inventory evolution over time per warehouse/zone.
 */
export function renderWarehouseFifoChart(
  container: HTMLElement | null,
  payload: WarehouseFifoPayload | null,
  options: WarehouseFifoOptions = {},
): void {
  if (!container) return;

  const prevRo = roStore.get(container);
  if (prevRo) {
    prevRo.disconnect();
    roStore.delete(container);
  }

  const formatKg = options.formatKg ?? defaultKg;
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let uiState = stateStore.get(container);
  if (!uiState) {
    uiState = { mode: 'stacked', period: 'all', hiddenZones: new Set<string>() };
    stateStore.set(container, uiState);
  }

  d3.select(container).selectAll('*').remove();

  if (!payload || !payload.zones.length || !payload.points.length) {
    const empty = d3
      .select(container)
      .append('div')
      .attr('class', 'stk-d3-empty mut');
    empty
      .append('strong')
      .text(
        payload?.hasAnyStockedLots
          ? 'Aucun lot stocké ne correspond au filtre actuel.'
          : 'Aucune donnée de stock datée par entrepôt',
      );
    empty
      .append('p')
      .text(
        payload?.hasAnyStockedLots
          ? 'Élargissez la recherche ou ajustez les filtres globaux pour afficher la courbe FIFO des entrepôts.'
          : 'Validez l’étape Stockage d’une commande ou ajoutez un lot en stock avec sa zone pour suivre l’évolution FIFO dans le temps.',
      );
    return;
  }

  const zoneColorMap = new Map<string, string>();
  payload.zones.forEach((z, idx) => {
    zoneColorMap.set(z.zone, z.color || ZONE_PALETTE[idx % ZONE_PALETTE.length]);
  });

  // Prune stale hiddenZones if warehouse list changed
  const validZoneSet = new Set(payload.zones.map((z) => z.zone));
  [...uiState.hiddenZones].forEach((z) => {
    if (!validZoneSet.has(z)) uiState!.hiddenZones.delete(z);
  });

  const root = d3.select(container).append('div').attr('class', 'stk-d3-wrap');

  // Top toolbar: Mode + Period selectors
  const toolbar = root.append('div').attr('class', 'stk-d3-toolbar');

  const modeGrp = toolbar
    .append('div')
    .attr('class', 'stk-d3-seg')
    .attr('role', 'group')
    .attr('aria-label', 'Mode d’affichage de l’évolution FIFO');

  const modeDefs: Array<{ id: ChartMode; label: string }> = [
    { id: 'stacked', label: 'Aires empilées' },
    { id: 'lines', label: 'Courbes par entrepôt' },
  ];

  const periodGrp = toolbar
    .append('div')
    .attr('class', 'stk-d3-seg')
    .attr('role', 'group')
    .attr('aria-label', 'Période affichée');

  const periodDefs: Array<{ id: PeriodFilter; label: string }> = [
    { id: '30', label: '30 j' },
    { id: '90', label: '90 j' },
    { id: '365', label: '1 an' },
    { id: 'all', label: 'Tout' },
  ];

  const kpiStrip = root.append('div').attr('class', 'stk-d3-kpis');
  const stage = root
    .append('div')
    .attr('class', 'stk-d3-stage')
    .attr('tabindex', 0)
    .attr('role', 'region')
    .attr(
      'aria-label',
      'Graphique interactif de l’évolution des stocks FIFO par entrepôt. Utilisez les flèches gauche et droite pour parcourir les dates.',
    );

  const zonesBar = root.append('div').attr('class', 'stk-d3-zones');

  const hideAppTipIfMine = (): void => {
    const api = getAppTip();
    if (api && (!api.getCurrentSource || api.getCurrentSource() === 'stk-d3')) {
      api.hide?.();
    }
  };

  const getFilteredSeriesData = (): {
    activeZones: WarehouseFifoZoneMeta[];
    points: ParsedPoint[];
  } => {
    const activeZones = payload.zones.filter(
      (z) => !uiState!.hiddenZones.has(z.zone),
    );
    const activeNames = activeZones.map((z) => z.zone);

    const rawParsed: ParsedPoint[] = payload.points.map((pt) => {
      const zoneValues: Record<string, number> = {};
      let visTotal = 0;
      let visIn = 0;
      let visOut = 0;
      let visLoss = 0;
      for (const zn of activeNames) {
        const snap = pt.byZone[zn];
        const kg = snap ? Math.max(0, snap.kg) : 0;
        zoneValues[zn] = kg;
        visTotal += kg;
        if (snap) {
          visIn += snap.inKg;
          visOut += snap.outKg;
          visLoss += snap.lossKg;
        }
      }
      return {
        dateStr: pt.date,
        dateObj: parseIsoDay(pt.date),
        totalKg: visTotal,
        inKg: visIn,
        outKg: visOut,
        lossKg: visLoss,
        byZone: pt.byZone,
        zoneValues,
      };
    });

    if (uiState!.period === 'all' || rawParsed.length <= 1) {
      return { activeZones, points: rawParsed };
    }

    const daysBack = parseInt(uiState!.period, 10);
    const maxDate = rawParsed[rawParsed.length - 1].dateObj;
    const cutoff = new Date(maxDate.getTime());
    cutoff.setDate(cutoff.getDate() - daysBack);
    const cutoffStr = fmtIsoDay(cutoff);

    const inWindow = rawParsed.filter((p) => p.dateStr >= cutoffStr);
    const before = rawParsed.filter((p) => p.dateStr < cutoffStr);

    if (before.length > 0 && (!inWindow.length || inWindow[0].dateStr > cutoffStr)) {
      const carry = before[before.length - 1];
      inWindow.unshift({
        dateStr: cutoffStr,
        dateObj: cutoff,
        totalKg: carry.totalKg,
        inKg: 0,
        outKg: 0,
        lossKg: 0,
        byZone: carry.byZone,
        zoneValues: { ...carry.zoneValues },
      });
    }

    if (inWindow.length === 1) {
      const prevDay = new Date(inWindow[0].dateObj.getTime());
      prevDay.setDate(prevDay.getDate() - 1);
      const carry = before.length ? before[before.length - 1] : null;
      const zoneValues: Record<string, number> = {};
      let tot = 0;
      for (const zn of activeNames) {
        const kg = carry ? carry.zoneValues[zn] || 0 : 0;
        zoneValues[zn] = kg;
        tot += kg;
      }
      inWindow.unshift({
        dateStr: fmtIsoDay(prevDay),
        dateObj: prevDay,
        totalKg: tot,
        inKg: 0,
        outKg: 0,
        lossKg: 0,
        byZone: carry ? carry.byZone : {},
        zoneValues,
      });
    }

    return { activeZones, points: inWindow };
  };

  let lastHoverIdx = -1;

  const drawChart = (): void => {
    hideAppTipIfMine();

    // Update control button active states
    modeGrp.selectAll<HTMLButtonElement, { id: ChartMode }>('button')
      .attr('aria-pressed', (d) => String(d.id === uiState!.mode));
    periodGrp.selectAll<HTMLButtonElement, { id: PeriodFilter }>('button')
      .attr('aria-pressed', (d) => String(d.id === uiState!.period));

    const { activeZones, points } = getFilteredSeriesData();
    const activeNames = activeZones.map((z) => z.zone);

    // Update KPI strip for visible zones & period
    const latestPt = points[points.length - 1];
    const currentVisibleKg = latestPt ? latestPt.totalKg : 0;
    const periodIn = d3.sum(points, (p) => p.inKg);
    const periodOut = d3.sum(points, (p) => p.outKg);
    const periodLoss = d3.sum(points, (p) => p.lossKg);
    const topZone = [...activeZones].sort((a, b) => b.currentKg - a.currentKg)[0];

    kpiStrip.selectAll('*').remove();
    const kpiCards: Array<{ label: string; value: string; sub: string; tone?: string }> = [
      {
        label:
          activeZones.length === payload.zones.length
            ? 'Stock actuel entrepôts'
            : `Stock (${activeZones.length}/${payload.zones.length} zones)`,
        value: formatKg(currentVisibleKg),
        sub: `${d3.sum(activeZones, (z) => z.activeLots).toLocaleString('fr-FR')} lot(s) actif(s) en FIFO`,
      },
      {
        label: 'Entrées nettes (période)',
        value: `+${formatKg(periodIn)}`,
        sub: 'Reçu − freinte − pertes',
        tone: 'is-ok',
      },
      {
        label: 'Sorties FIFO & pertes',
        value: `−${formatKg(periodOut + periodLoss)}`,
        sub:
          periodLoss > 0
            ? `Livr. ${formatKg(periodOut)} · Pertes ${formatKg(periodLoss)}`
            : `Livraisons FIFO : ${formatKg(periodOut)}`,
        tone: periodLoss > 0 ? 'is-wa' : '',
      },
      {
        label: 'Entrepôt principal / 1er FIFO',
        value: topZone ? `${topZone.zone} · ${formatKg(topZone.currentKg)}` : '—',
        sub:
          topZone && topZone.fifoLotName
            ? `1er FIFO : ${topZone.fifoLotName} (${formatKg(topZone.fifoLotKg ?? 0)})`
            : 'Aucun lot actif prioritaire',
      },
    ];

    kpiCards.forEach((k) => {
      const card = kpiStrip
        .append('div')
        .attr('class', `stk-d3-kpi${k.tone ? ` ${k.tone}` : ''}`);
      card.append('span').attr('class', 'stk-d3-kl').text(k.label);
      card.append('b').attr('class', 'stk-d3-kv saas-mono').text(k.value);
      card.append('small').attr('class', 'stk-d3-ks').text(k.sub);
    });

    // Render SVG stage
    stage.selectAll('*').remove();

    if (!activeZones.length || !points.length) {
      stage
        .append('div')
        .attr('class', 'stk-d3-empty mut')
        .text('Sélectionnez au moins un entrepôt dans la légende ci-dessous.');
      return;
    }

    const stageEl = stage.node();
    const width = Math.max(300, Math.round(stageEl?.getBoundingClientRect().width || 680));
    const height = width < 520 ? 236 : 272;
    const margin = {
      top: 16,
      right: 16,
      bottom: 30,
      left: width < 520 ? 52 : 64,
    };
    const innerW = Math.max(120, width - margin.left - margin.right);
    const innerH = Math.max(100, height - margin.top - margin.bottom);

    const svg = stage
      .append('svg')
      .attr('class', 'stk-d3-svg')
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', width)
      .attr('height', height)
      .attr('role', 'img')
      .attr(
        'aria-label',
        'Évolution temporelle des stocks FIFO en kg par entrepôt',
      );

    const g = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const xExtent = d3.extent(points, (d) => d.dateObj) as [Date, Date];
    if (xExtent[0].getTime() === xExtent[1].getTime()) {
      const prev = new Date(xExtent[0].getTime());
      prev.setDate(prev.getDate() - 1);
      const next = new Date(xExtent[1].getTime());
      next.setDate(next.getDate() + 1);
      xExtent[0] = prev;
      xExtent[1] = next;
    }
    const spanDays = Math.max(
      1,
      Math.round((xExtent[1].getTime() - xExtent[0].getTime()) / 86400000),
    );

    const xScale = d3.scaleTime().domain(xExtent).range([0, innerW]);

    const yMax =
      uiState!.mode === 'stacked'
        ? d3.max(points, (p) => p.totalKg) ?? 0
        : d3.max(points, (p) =>
            d3.max(activeNames, (zn) => p.zoneValues[zn] || 0) ?? 0,
          ) ?? 0;

    const yScale = d3
      .scaleLinear()
      .domain([0, Math.max(100, yMax * 1.1)])
      .nice(5)
      .range([innerH, 0]);

    // Horizontal gridlines
    const yTicks = yScale.ticks(5);
    g.append('g')
      .attr('class', 'stk-d3-grid')
      .selectAll('line')
      .data(yTicks)
      .enter()
      .append('line')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', (d) => Math.round(yScale(d)) + 0.5)
      .attr('y2', (d) => Math.round(yScale(d)) + 0.5)
      .attr('class', (d) => (d === 0 ? 'stk-d3-axis-base' : 'stk-d3-gl'));

    // Y ticks
    g.append('g')
      .attr('class', 'stk-d3-yaxis')
      .selectAll('text')
      .data(yTicks)
      .enter()
      .append('text')
      .attr('class', 'stk-d3-ytick')
      .attr('x', -10)
      .attr('y', (d) => yScale(d))
      .attr('dy', '0.32em')
      .attr('text-anchor', 'end')
      .text((d) => fmtAxisKg(d));

    // X ticks
    const tickCount = width < 480 ? 4 : width < 760 ? 5 : 7;
    const xTicks = xScale.ticks(tickCount);
    g.append('g')
      .attr('class', 'stk-d3-xaxis')
      .selectAll('text')
      .data(xTicks)
      .enter()
      .append('text')
      .attr('class', 'stk-d3-xtick')
      .attr('x', (d) => xScale(d))
      .attr('y', innerH + 20)
      .attr('text-anchor', 'middle')
      .text((d) => fmtFrTick(d, spanDays));

    const defs = svg.append('defs');
    const clipId = `stk-fifo-clip-${Math.random().toString(36).slice(2, 9)}`;
    const clipRect = defs
      .append('clipPath')
      .attr('id', clipId)
      .append('rect')
      .attr('x', -2)
      .attr('y', -6)
      .attr('height', innerH + 12)
      .attr('width', reducedMotion ? innerW + 6 : 0);

    if (!reducedMotion) {
      clipRect
        .transition()
        .duration(480)
        .ease(d3.easeCubicOut)
        .attr('width', innerW + 6);
    }

    const plotGroup = g.append('g').attr('clip-path', `url(#${clipId})`);

    if (uiState!.mode === 'stacked') {
      const stackGen = d3
        .stack<ParsedPoint>()
        .keys(activeNames)
        .value((d, key) => d.zoneValues[key] || 0);

      const stackedSeries = stackGen(points);

      const areaGen = d3
        .area<d3.SeriesPoint<ParsedPoint>>()
        .x((d) => xScale(d.data.dateObj))
        .y0((d) => yScale(d[0]))
        .y1((d) => yScale(d[1]))
        .curve(d3.curveStepAfter);

      const topLineGen = d3
        .line<d3.SeriesPoint<ParsedPoint>>()
        .x((d) => xScale(d.data.dateObj))
        .y((d) => yScale(d[1]))
        .curve(d3.curveStepAfter);

      const layer = plotGroup
        .selectAll<SVGGElement, d3.Series<ParsedPoint, string>>('g.stk-d3-layer')
        .data(stackedSeries, (d) => d.key)
        .enter()
        .append('g')
        .attr('class', 'stk-d3-layer');

      layer
        .append('path')
        .attr('class', 'stk-d3-area')
        .attr('d', (d) => areaGen(d) || '')
        .attr('fill', (d) => zoneColorMap.get(d.key) || '#4f46e5')
        .attr('fill-opacity', 0.24);

      layer
        .append('path')
        .attr('class', 'stk-d3-stroke')
        .attr('fill', 'none')
        .attr('stroke', (d) => zoneColorMap.get(d.key) || '#4f46e5')
        .attr('stroke-width', 2)
        .attr('d', (d) => topLineGen(d) || '');
    } else {
      type LinePoint = ParsedPoint & { _curVal: number };
      const areaGen = d3
        .area<LinePoint>()
        .x((d) => xScale(d.dateObj))
        .y0(innerH)
        .y1((d) => yScale(d._curVal))
        .curve(d3.curveStepAfter);

      const lineGen = d3
        .line<LinePoint>()
        .x((d) => xScale(d.dateObj))
        .y((d) => yScale(d._curVal))
        .curve(d3.curveStepAfter);

      activeNames.forEach((zn) => {
        const col = zoneColorMap.get(zn) || '#4f46e5';
        const ptsWithVal: LinePoint[] = points.map((p) =>
          Object.assign({}, p, { _curVal: p.zoneValues[zn] || 0 }),
        );

        if (activeNames.length <= 2) {
          plotGroup
            .append('path')
            .datum(ptsWithVal)
            .attr('fill', col)
            .attr('fill-opacity', 0.1)
            .attr('d', areaGen(ptsWithVal) || '');
        }

        plotGroup
          .append('path')
          .datum(ptsWithVal)
          .attr('class', 'stk-d3-stroke')
          .attr('fill', 'none')
          .attr('stroke', col)
          .attr('stroke-width', 2.2)
          .attr('d', lineGen(ptsWithVal) || '');
      });
    }

    if (points.length === 1) {
      const p0 = points[0];
      const cx0 = xScale(p0.dateObj);
      let acc = 0;
      activeNames.forEach((zn) => {
        const val = p0.zoneValues[zn] || 0;
        const yVal = uiState!.mode === 'stacked' ? acc + val : val;
        acc += val;
        if (val > 0 || activeNames.length === 1) {
          plotGroup
            .append('circle')
            .attr('class', 'stk-d3-single-dot')
            .attr('cx', cx0)
            .attr('cy', yScale(yVal))
            .attr('r', 5)
            .attr('fill', zoneColorMap.get(zn) || '#4f46e5')
            .attr('stroke', 'var(--sf, #ffffff)')
            .attr('stroke-width', 2);
        }
      });
    }

    // Hover crosshair & dots
    const guide = g
      .append('line')
      .attr('class', 'stk-d3-guide')
      .attr('y1', 0)
      .attr('y2', innerH)
      .style('opacity', 0);

    const dotsGroup = g.append('g').style('pointer-events', 'none');

    // Compute stacked y1 lookup for dots
    const stackLookup = new Map<string, number[]>();
    if (uiState!.mode === 'stacked') {
      const stackGen = d3
        .stack<ParsedPoint>()
        .keys(activeNames)
        .value((d, key) => d.zoneValues[key] || 0);
      stackGen(points).forEach((ser) => {
        stackLookup.set(
          ser.key,
          ser.map((pt) => pt[1]),
        );
      });
    }

    const bisectDate = d3.bisector<ParsedPoint, Date>((d) => d.dateObj).left;

    const showHoverAtIndex = (
      idx: number,
      via: 'hover' | 'focus',
      clientPos?: { x: number; y: number },
    ): void => {
      if (idx < 0 || idx >= points.length) return;
      lastHoverIdx = idx;
      const pt = points[idx];
      const cx = xScale(pt.dateObj);

      guide.attr('x1', cx).attr('x2', cx).style('opacity', 1);

      dotsGroup.selectAll('*').remove();
      activeNames.forEach((zn) => {
        const yVal =
          uiState!.mode === 'stacked'
            ? stackLookup.get(zn)?.[idx] ?? 0
            : pt.zoneValues[zn] || 0;
        dotsGroup
          .append('circle')
          .attr('cx', cx)
          .attr('cy', yScale(yVal))
          .attr('r', 4.5)
          .attr('fill', zoneColorMap.get(zn) || '#4f46e5')
          .attr('stroke', 'var(--sf, #ffffff)')
          .attr('stroke-width', 2);
      });

      const tipRows: NonNullable<AppTipShowConfig['rows']> = [];
      activeZones.forEach((zMeta) => {
        const snap = pt.byZone[zMeta.zone];
        const kg = snap ? snap.kg : 0;
        const lotsTxt =
          snap && snap.activeLots > 0
            ? ` · ${snap.activeLots} lot${snap.activeLots > 1 ? 's' : ''}`
            : '';
        const fifoTag =
          snap && snap.fifoLotName && kg > 0
            ? ` (1er FIFO : ${snap.fifoLotName})`
            : '';
        tipRows.push({
          label: `${zMeta.zone}${lotsTxt}${fifoTag}`,
          value: formatKg(kg),
          color: zoneColorMap.get(zMeta.zone),
          muted: kg <= 0,
        });
      });

      if (activeZones.length > 1) {
        tipRows.push({
          label: 'Total entrepôts affichés',
          value: formatKg(pt.totalKg),
          separator: true,
        });
      }
      if (pt.inKg > 0) {
        tipRows.push({
          label: 'Entrées nettes ce jour',
          value: `+${formatKg(pt.inKg)}`,
          tone: 'ok',
          separator: activeZones.length <= 1,
        });
      }
      if (pt.outKg > 0) {
        tipRows.push({
          label: 'Sorties livraisons FIFO',
          value: `−${formatKg(pt.outKg)}`,
          tone: 'wa',
        });
      }
      if (pt.lossKg > 0) {
        tipRows.push({
          label: 'Pertes déclarées stock',
          value: `−${formatKg(pt.lossKg)}`,
          tone: 'no',
        });
      }

      const appTip = getAppTip();
      if (appTip) {
        const svgRect = svg.node()?.getBoundingClientRect();
        const anchorRect = clientPos
          ? new DOMRect(clientPos.x - 4, clientPos.y - 4, 8, 8)
          : svgRect
            ? new DOMRect(
                svgRect.left + margin.left + cx - 4,
                svgRect.top + margin.top + innerH * 0.35,
                8,
                8,
              )
            : stageEl;
        appTip.show?.({
          anchor: anchorRect,
          source: 'stk-d3',
          via,
          title: fmtFrLong(pt.dateObj),
          badge: formatKg(pt.totalKg),
          badgeTone: pt.totalKg > 0 ? 'ok' : '',
          desc:
            uiState!.mode === 'stacked'
              ? 'Répartition FIFO cumulée par entrepôt à cette date.'
              : 'Niveau de stock physique FIFO par entrepôt à cette date.',
          rows: tipRows,
          note:
            pt.inKg === 0 && pt.outKg === 0 && pt.lossKg === 0
              ? 'Solde reporté sans nouveau mouvement ce jour.'
              : undefined,
          preferredSide: 'top',
          maxWidth: 360,
          interactive: false,
        });
      }
    };

    const clearHover = (): void => {
      guide.style('opacity', 0);
      dotsGroup.selectAll('*').remove();
      hideAppTipIfMine();
    };

    g.append('rect')
      .attr('class', 'stk-d3-overlay')
      .attr('width', innerW)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .on('pointermove pointerenter', function (event: PointerEvent) {
        const [mx] = d3.pointer(event, this);
        const targetDate = xScale.invert(Math.max(0, Math.min(innerW, mx)));
        const pos = bisectDate(points, targetDate, 1);
        const p0 = points[pos - 1];
        const p1 = points[pos];
        let idx = pos - 1;
        if (p0 && p1) {
          idx =
            targetDate.getTime() - p0.dateObj.getTime() >
            p1.dateObj.getTime() - targetDate.getTime()
              ? pos
              : pos - 1;
        } else if (!p0 && p1) {
          idx = pos;
        }
        showHoverAtIndex(Math.max(0, Math.min(points.length - 1, idx)), 'hover', {
          x: event.clientX,
          y: event.clientY,
        });
      })
      .on('pointerleave', clearHover);

    stage
      .on('focus', () => {
        const idx =
          lastHoverIdx >= 0 && lastHoverIdx < points.length
            ? lastHoverIdx
            : points.length - 1;
        showHoverAtIndex(idx, 'focus');
      })
      .on('blur', clearHover)
      .on('keydown', (event: KeyboardEvent) => {
        if (!points.length) return;
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          const nx = Math.min(
            points.length - 1,
            (lastHoverIdx < 0 ? points.length - 1 : lastHoverIdx) + 1,
          );
          showHoverAtIndex(nx, 'focus');
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          const pv = Math.max(
            0,
            (lastHoverIdx < 0 ? points.length - 1 : lastHoverIdx) - 1,
          );
          showHoverAtIndex(pv, 'focus');
        } else if (event.key === 'Home') {
          event.preventDefault();
          showHoverAtIndex(0, 'focus');
        } else if (event.key === 'End') {
          event.preventDefault();
          showHoverAtIndex(points.length - 1, 'focus');
        } else if (event.key === 'Escape') {
          clearHover();
        }
      });
  };

  // Populate segmented controls once per render
  modeGrp
    .selectAll<HTMLButtonElement, { id: ChartMode; label: string }>('button')
    .data(modeDefs)
    .enter()
    .append('button')
    .attr('type', 'button')
    .attr('class', 'stk-d3-seg-btn')
    .text((d) => d.label)
    .on('click', (_ev, d) => {
      if (uiState!.mode === d.id) return;
      uiState!.mode = d.id;
      drawChart();
    });

  periodGrp
    .selectAll<HTMLButtonElement, { id: PeriodFilter; label: string }>('button')
    .data(periodDefs)
    .enter()
    .append('button')
    .attr('type', 'button')
    .attr('class', 'stk-d3-seg-btn')
    .text((d) => d.label)
    .on('click', (_ev, d) => {
      if (uiState!.period === d.id) return;
      uiState!.period = d.id;
      drawChart();
    });

  // Render interactive warehouse chips
  const renderZonesBar = (): void => {
    zonesBar.selectAll('*').remove();

    const chips = zonesBar
      .selectAll<HTMLButtonElement, WarehouseFifoZoneMeta>('button.stk-d3-zchip')
      .data(payload.zones)
      .enter()
      .append('button')
      .attr('type', 'button')
      .attr('class', (d) =>
        `stk-d3-zchip${uiState!.hiddenZones.has(d.zone) ? ' is-off' : ''}`,
      )
      .attr('aria-pressed', (d) => String(!uiState!.hiddenZones.has(d.zone)))
      .on('click', (_ev, d) => {
        const allVisible = uiState!.hiddenZones.size === 0;
        if (allVisible && payload.zones.length > 1) {
          // Clicking one zone when all are visible isolates that zone
          payload.zones.forEach((z) => {
            if (z.zone !== d.zone) uiState!.hiddenZones.add(z.zone);
          });
        } else if (uiState!.hiddenZones.has(d.zone)) {
          uiState!.hiddenZones.delete(d.zone);
        } else {
          // If only this one is visible, clicking it restores all
          const remaining = payload.zones.filter(
            (z) => z.zone !== d.zone && !uiState!.hiddenZones.has(z.zone),
          );
          if (remaining.length === 0) {
            uiState!.hiddenZones.clear();
          } else {
            uiState!.hiddenZones.add(d.zone);
          }
        }
        renderZonesBar();
        drawChart();
      });

    chips.each(function (d) {
      const btn = d3.select(this);
      const top = btn.append('span').attr('class', 'stk-d3-zchip-top');
      top
        .append('i')
        .attr('class', 'stk-d3-zdot')
        .style('background', zoneColorMap.get(d.zone) || '#4f46e5');
      top.append('strong').text(d.zone);
      top
        .append('span')
        .attr('class', 'stk-d3-zshare saas-mono')
        .text(
          `${d.sharePct.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`,
        );

      const sub = btn.append('span').attr('class', 'stk-d3-zchip-sub');
      sub.append('b').attr('class', 'saas-mono').text(formatKg(d.currentKg));
      sub
        .append('span')
        .attr('class', 'mut')
        .text(
          d.fifoLotName
            ? ` · 1er FIFO ${d.fifoLotName}`
            : ` · ${d.activeLots} lot(s)`,
        );
    });

    if (uiState!.hiddenZones.size > 0) {
      zonesBar
        .append('button')
        .attr('type', 'button')
        .attr('class', 'btn g s stk-d3-zreset')
        .text('Tout afficher')
        .on('click', () => {
          uiState!.hiddenZones.clear();
          renderZonesBar();
          drawChart();
        });
    }
  };

  renderZonesBar();
  drawChart();

  if (typeof ResizeObserver === 'function') {
    let lastW = Math.round(stage.node()?.getBoundingClientRect().width || 0);
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width || 0);
      if (w > 0 && Math.abs(w - lastW) >= 4) {
        lastW = w;
        drawChart();
      }
    });
    const stNode = stage.node();
    if (stNode) ro.observe(stNode);
    roStore.set(container, ro);
  }
}
