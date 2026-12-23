import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { renderChartRoot } from './chartRootManager';
import { ChartTooltipCard, type ChartTooltipRow } from './ChartTooltipCard';
import { SafeResponsiveChart } from './SafeResponsiveChart';
import { useChartViewport } from './useChartViewport';

export interface DailyRevenuePoint {
  date: string;
  label: string;
  fullLabel: string;
  grainsCa: number;
  epicesCa: number;
  totalCa: number;
  grainsKg: number;
  epicesKg: number;
  grainsCount: number;
  epicesCount: number;
}

export interface DailyRevenueAreaOptions {
  formatAr?: (value: number) => string;
  formatKg?: (value: number) => string;
  formatCompactAr?: (value: number) => string;
  emptyText?: string;
}

const COLORS = {
  grains: '#2563eb',
  epices: '#d97706',
};

const defaultAr = (v: number): string =>
  `${Math.round(v).toLocaleString('fr-FR')} Ar`;

const defaultKg = (v: number): string =>
  `${Math.round(v).toLocaleString('fr-FR')} kg`;

const defaultCompactAr = (v: number): string => {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1e6) {
    return `${sign}${(abs / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M`;
  }
  if (abs >= 1e3) {
    return `${sign}${Math.round(abs / 1e3).toLocaleString('fr-FR')} k`;
  }
  return `${sign}${Math.round(abs).toLocaleString('fr-FR')}`;
};

const formatPct = (part: number, total: number): string => {
  if (!(total > 0)) return '0 %';
  return `${((part / total) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
};

interface AreaTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: DailyRevenuePoint;
  }>;
  coordinate?: { x?: number; y?: number };
  showGrains: boolean;
  showEpices: boolean;
  grainsPeakDate?: string;
  epicesPeakDate?: string;
  formatAr: (v: number) => string;
  formatKg: (v: number) => string;
}

function DailyRevenueTooltip({
  active,
  payload,
  coordinate,
  showGrains,
  showEpices,
  grainsPeakDate,
  epicesPeakDate,
  formatAr,
  formatKg,
}: AreaTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  const visibleTotal =
    (showGrains ? pt.grainsCa : 0) + (showEpices ? pt.epicesCa : 0);
  const isGrainsPeak = showGrains && grainsPeakDate === pt.date && pt.grainsCa > 0;
  const isEpicesPeak = showEpices && epicesPeakDate === pt.date && pt.epicesCa > 0;

  const rows: ChartTooltipRow[] = [];
  if (showGrains) {
    rows.push({
      key: 'grains',
      dotColor: COLORS.grains,
      label: `Grains (${pt.grainsCount} livr. · ${formatKg(pt.grainsKg)})${isGrainsPeak ? ' · Pic 30 j' : ''}`,
      value: formatAr(pt.grainsCa),
    });
  }
  if (showEpices) {
    rows.push({
      key: 'epices',
      dotColor: COLORS.epices,
      label: `Épices (${pt.epicesCount} livr. · ${formatKg(pt.epicesKg)})${isEpicesPeak ? ' · Pic 30 j' : ''}`,
      value: formatAr(pt.epicesCa),
    });
  }

  const summaryRows: ChartTooltipRow[] = [
    {
      key: 'total',
      label: 'Total du jour',
      value: formatAr(visibleTotal),
    },
  ];
  if (showGrains && showEpices && visibleTotal > 0) {
    summaryRows.push({
      key: 'share',
      label: 'Répartition',
      value: `${formatPct(pt.grainsCa, visibleTotal)} Grains · ${formatPct(pt.epicesCa, visibleTotal)} Épices`,
      muted: true,
    });
  }

  return (
    <ChartTooltipCard
      title={pt.fullLabel}
      maxWidth={330}
      coordinate={coordinate}
      rows={rows}
      summaryRows={summaryRows}
    />
  );
}

interface DailyRevenueAreaChartViewProps {
  points: DailyRevenuePoint[];
  options: DailyRevenueAreaOptions;
}

function DailyRevenueAreaChartView({
  points,
  options,
}: DailyRevenueAreaChartViewProps) {
  const [mode, setMode] = useState<'overlay' | 'stacked'>('overlay');
  const [showGrains, setShowGrains] = useState(true);
  const [showEpices, setShowEpices] = useState(true);
  const { ref: wrapRef, isXs, isMobile } = useChartViewport();

  const formatAr = options.formatAr ?? defaultAr;
  const formatKg = options.formatKg ?? defaultKg;
  const formatCompactAr = options.formatCompactAr ?? defaultCompactAr;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const totGrains = points.reduce((a, p) => a + p.grainsCa, 0);
  const totEpices = points.reduce((a, p) => a + p.epicesCa, 0);
  const totGrainsKg = points.reduce((a, p) => a + p.grainsKg, 0);
  const totEpicesKg = points.reduce((a, p) => a + p.epicesKg, 0);
  const totGrainsDeliv = points.reduce((a, p) => a + p.grainsCount, 0);
  const totEpicesDeliv = points.reduce((a, p) => a + p.epicesCount, 0);
  const totAll = totGrains + totEpices;

  const hasAny =
    totAll > 0 || points.some((p) => p.grainsCount > 0 || p.epicesCount > 0);
  if (!points.length || !hasAny) {
    return (
      <div className="ana-line-empty mut">
        {options.emptyText ??
          'Aucune livraison enregistrée sur les 30 derniers jours pour comparer les ventes quotidiennes de Grains et d’Épices.'}
      </div>
    );
  }

  const grainsPeak = points.reduce<DailyRevenuePoint | null>((best, p) => {
    if (!(p.grainsCa > 0)) return best;
    return !best || p.grainsCa > best.grainsCa ? p : best;
  }, null);

  const epicesPeak = points.reduce<DailyRevenuePoint | null>((best, p) => {
    if (!(p.epicesCa > 0)) return best;
    return !best || p.epicesCa > best.epicesCa ? p : best;
  }, null);

  const activeTotal =
    (showGrains ? totGrains : 0) + (showEpices ? totEpices : 0);
  const activeDays = points.filter((p) => {
    const v = (showGrains ? p.grainsCa : 0) + (showEpices ? p.epicesCa : 0);
    return v > 0;
  }).length;
  const avgDaily = points.length ? activeTotal / points.length : 0;

  const peakPoint = points.reduce<DailyRevenuePoint | null>((best, p) => {
    const v = (showGrains ? p.grainsCa : 0) + (showEpices ? p.epicesCa : 0);
    const bestVal = best
      ? (showGrains ? best.grainsCa : 0) + (showEpices ? best.epicesCa : 0)
      : -1;
    return v > bestVal ? p : best;
  }, null);
  const peakVal = peakPoint
    ? (showGrains ? peakPoint.grainsCa : 0) +
      (showEpices ? peakPoint.epicesCa : 0)
    : -1;

  const toggleSeries = (key: 'grains' | 'epices') => {
    if (key === 'grains') {
      if (showGrains && !showEpices) return;
      setShowGrains((v) => !v);
    } else {
      if (showEpices && !showGrains) return;
      setShowEpices((v) => !v);
    }
  };

  const kpiItems = [
    {
      label: 'CA Grains (30 j)',
      value: formatAr(totGrains),
      sub: grainsPeak
        ? `Pic : ${grainsPeak.label} (${formatAr(grainsPeak.grainsCa)}) · ${formatKg(totGrainsKg)}`
        : `${formatPct(totGrains, totAll)} · ${formatKg(totGrainsKg)} (${totGrainsDeliv} livr.)`,
      tone: '',
    },
    {
      label: 'CA Épices (30 j)',
      value: formatAr(totEpices),
      sub: epicesPeak
        ? `Pic : ${epicesPeak.label} (${formatAr(epicesPeak.epicesCa)}) · ${formatKg(totEpicesKg)}`
        : `${formatPct(totEpices, totAll)} · ${formatKg(totEpicesKg)} (${totEpicesDeliv} livr.)`,
      tone: '',
    },
    {
      label: 'Chiffre d’affaires 30 j',
      value: formatAr(activeTotal),
      sub: `Moy. ${formatAr(avgDaily)} / j · ${activeDays} j actif(s) · ${totGrainsDeliv + totEpicesDeliv} livr.`,
      tone: activeTotal > 0 ? 'ok' : '',
    },
    {
      label: 'Pic journalier combiné',
      value: peakPoint && peakVal > 0 ? formatAr(peakVal) : '—',
      sub: peakPoint && peakVal > 0 ? peakPoint.fullLabel : 'Aucune vente',
      tone: '',
    },
  ];

  const epicesPeakY =
    epicesPeak == null
      ? 0
      : mode === 'stacked' && showGrains
        ? epicesPeak.grainsCa + epicesPeak.epicesCa
        : epicesPeak.epicesCa;

  const grainsPeakIdx = grainsPeak
    ? points.findIndex((p) => p.date === grainsPeak.date)
    : -1;
  const epicesPeakIdx = epicesPeak
    ? points.findIndex((p) => p.date === epicesPeak.date)
    : -1;

  const peakLabelPos = (idx: number, fallback: 'top' | 'insideTopRight') => {
    if (idx >= 0 && idx <= 2) return 'insideTopLeft' as const;
    if (idx >= 0 && idx >= points.length - 3) return 'insideTopRight' as const;
    return fallback;
  };

  const stageHeight = isXs ? 245 : isMobile ? 265 : 300;
  const yAxisWidth = isXs ? 46 : isMobile ? 54 : 66;

  return (
    <div className="ana-line-wrap" ref={wrapRef}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          marginBottom: 10,
        }}
      >
        <div
          className="saas-bud-rechart-modes"
          role="tablist"
          aria-label="Mode de superposition des aires"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'overlay'}
            className={`saas-bud-mode-btn${mode === 'overlay' ? ' is-active' : ''}`}
            onClick={() => setMode('overlay')}
          >
            Aires superposées
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'stacked'}
            className={`saas-bud-mode-btn${mode === 'stacked' ? ' is-active' : ''}`}
            onClick={() => setMode('stacked')}
          >
            Aires empilées
          </button>
        </div>
        <span className="mut" style={{ fontSize: 12 }}>
          30 derniers jours glissants · points marqués sur les pics par catégorie
        </span>
      </div>

      <div className="ana-line-kpis">
        {kpiItems.map((d) => (
          <div
            key={d.label}
            className={`ana-line-kpi${d.tone ? ` is-${d.tone}` : ''}`}
          >
            <span className="ana-line-kl">{d.label}</span>
            <b className="ana-line-kv saas-mono">{d.value}</b>
            <small className="ana-line-ks">{d.sub}</small>
          </div>
        ))}
      </div>

      <SafeResponsiveChart
        className="ana-line-stage"
        height={stageHeight}
        role="img"
        aria-label="Évolution quotidienne du chiffre d’affaires sur les 30 derniers jours : Grains et Épices"
      >
        <AreaChart
            data={points}
            margin={{
              top: isMobile ? 22 : 24,
              right: isMobile ? 8 : 18,
              left: isMobile ? 0 : 6,
              bottom: 8,
            }}
          >
            <defs>
              <linearGradient id="anaDailyGrainsGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={COLORS.grains} stopOpacity={0.34} />
                <stop offset="95%" stopColor={COLORS.grains} stopOpacity={0.03} />
              </linearGradient>
              <linearGradient id="anaDailyEpicesGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={COLORS.epices} stopOpacity={0.34} />
                <stop offset="95%" stopColor={COLORS.epices} stopOpacity={0.03} />
              </linearGradient>
            </defs>
            <CartesianGrid
              stroke="var(--saas-bd, #e2e8f0)"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="label"
              tick={{
                fill: 'var(--mut, #64748b)',
                fontSize: isXs ? 10 : 11,
                fontWeight: 600,
              }}
              tickLine={false}
              axisLine={{ stroke: 'var(--saas-bd, #e2e8f0)' }}
              minTickGap={isXs ? 34 : isMobile ? 24 : 18}
            />
            <YAxis
              width={yAxisWidth}
              tick={{
                fill: 'var(--mut, #64748b)',
                fontSize: isXs ? 10 : 11,
                fontWeight: 600,
              }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => formatCompactAr(Number(v))}
            />
            <Tooltip
              allowEscapeViewBox={{ x: false, y: false }}
              wrapperStyle={{ zIndex: 40, pointerEvents: 'none', outline: 'none' }}
              cursor={{
                stroke: 'var(--p, #2563eb)',
                strokeWidth: 1.5,
                strokeDasharray: '3 3',
              }}
              content={
                <DailyRevenueTooltip
                  showGrains={showGrains}
                  showEpices={showEpices}
                  grainsPeakDate={grainsPeak?.date}
                  epicesPeakDate={epicesPeak?.date}
                  formatAr={formatAr}
                  formatKg={formatKg}
                />
              }
            />
            {showGrains && (
              <Area
                type="monotone"
                dataKey="grainsCa"
                name="Grains"
                stackId={mode === 'stacked' ? 'rev' : undefined}
                stroke={COLORS.grains}
                strokeWidth={2.4}
                fill="url(#anaDailyGrainsGrad)"
                fillOpacity={1}
                activeDot={{
                  r: 5.5,
                  fill: COLORS.grains,
                  stroke: 'var(--sf, #ffffff)',
                  strokeWidth: 2,
                }}
                isAnimationActive={!prefersReducedMotion}
                animationDuration={320}
              />
            )}
            {showEpices && (
              <Area
                type="monotone"
                dataKey="epicesCa"
                name="Épices"
                stackId={mode === 'stacked' ? 'rev' : undefined}
                stroke={COLORS.epices}
                strokeWidth={2.4}
                fill="url(#anaDailyEpicesGrad)"
                fillOpacity={1}
                activeDot={{
                  r: 5.5,
                  fill: COLORS.epices,
                  stroke: 'var(--sf, #ffffff)',
                  strokeWidth: 2,
                }}
                isAnimationActive={!prefersReducedMotion}
                animationDuration={320}
              />
            )}
            {showGrains && grainsPeak && (
              <ReferenceDot
                x={grainsPeak.label}
                y={grainsPeak.grainsCa}
                r={5}
                fill={COLORS.grains}
                stroke="var(--sf, #ffffff)"
                strokeWidth={2}
                label={{
                  value: isXs
                    ? `Pic G. ${grainsPeak.label}`
                    : `Pic Grains ${grainsPeak.label}`,
                  position: peakLabelPos(grainsPeakIdx, 'top'),
                  fill: COLORS.grains,
                  fontSize: isMobile ? 9.5 : 10.5,
                  fontWeight: 700,
                }}
              />
            )}
            {showEpices && epicesPeak && (
              <ReferenceDot
                x={epicesPeak.label}
                y={epicesPeakY}
                r={5}
                fill={COLORS.epices}
                stroke="var(--sf, #ffffff)"
                strokeWidth={2}
                label={{
                  value: isXs
                    ? `Pic É. ${epicesPeak.label}`
                    : `Pic Épices ${epicesPeak.label}`,
                  position: peakLabelPos(
                    epicesPeakIdx,
                    grainsPeak &&
                      grainsPeak.date === epicesPeak.date &&
                      mode === 'overlay'
                      ? 'insideTopRight'
                      : 'top',
                  ),
                  fill: COLORS.epices,
                  fontSize: isMobile ? 9.5 : 10.5,
                  fontWeight: 700,
                }}
              />
            )}
        </AreaChart>
      </SafeResponsiveChart>

      <div className="ana-line-legend">
        <button
          type="button"
          onClick={() => toggleSeries('grains')}
          className="ana-line-leg-it"
          style={{ cursor: 'pointer', opacity: showGrains ? 1 : 0.45 }}
          aria-pressed={showGrains}
          title={showGrains ? 'Masquer Grains' : 'Afficher Grains'}
        >
          <i style={{ background: COLORS.grains }} />
          <span>Grains</span>
          <b className="saas-mono">
            {formatAr(totGrains)}
            {grainsPeak ? ` · pic ${grainsPeak.label}` : ''}
          </b>
        </button>
        <button
          type="button"
          onClick={() => toggleSeries('epices')}
          className="ana-line-leg-it"
          style={{ cursor: 'pointer', opacity: showEpices ? 1 : 0.45 }}
          aria-pressed={showEpices}
          title={showEpices ? 'Masquer Épices' : 'Afficher Épices'}
        >
          <i style={{ background: COLORS.epices }} />
          <span>Épices</span>
          <b className="saas-mono">
            {formatAr(totEpices)}
            {epicesPeak ? ` · pic ${epicesPeak.label}` : ''}
          </b>
        </button>
      </div>
    </div>
  );
}

export function renderDailyRevenueAreaChart(
  container: HTMLElement | null,
  points: DailyRevenuePoint[],
  options: DailyRevenueAreaOptions = {},
): void {
  renderChartRoot(container, <DailyRevenueAreaChartView points={points} options={options} />);
}
