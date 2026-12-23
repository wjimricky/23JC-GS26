import React, { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { renderChartRoot } from './chartRootManager';
import { ChartTooltipCard } from './ChartTooltipCard';
import { SafeResponsiveChart } from './SafeResponsiveChart';
import { useChartViewport } from './useChartViewport';

export interface MarginMonthPoint {
  month: string;
  label: string;
  fullLabel: string;
  margin: number;
  ca: number;
  cg: number;
  kg: number;
  rate: number;
  count: number;
}

export interface MarginSeries {
  id: string;
  name: string;
  color?: string;
  points: MarginMonthPoint[];
}

export interface MarginLineOptions {
  formatAr?: (value: number) => string;
  formatKg?: (value: number) => string;
  formatCompactAr?: (value: number) => string;
  emptyText?: string;
}

const SERIES_PALETTE = [
  '#4f46e5',
  '#15803d',
  '#b45309',
  '#0e7490',
  '#7c3aed',
  '#be123c',
  '#0f766e',
  '#c2410c',
];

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

const formatPct = (r: number): string =>
  `${(r * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;

interface ColoredSeries extends MarginSeries {
  color: string;
  totalMargin: number;
  totalCa: number;
}

interface MarginChartDatum {
  month: string;
  label: string;
  fullLabel: string;
  [key: string]: string | number | MarginMonthPoint | undefined;
}

interface MarginTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: MarginChartDatum;
  }>;
  coordinate?: { x?: number; y?: number };
  seriesList: ColoredSeries[];
  isMulti: boolean;
  metric: 'margin' | 'rate';
  formatAr: (v: number) => string;
  formatKg: (v: number) => string;
}

function MarginChartTooltip({
  active,
  payload,
  coordinate,
  seriesList,
  isMulti,
  metric,
  formatAr,
  formatKg,
}: MarginTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const entries = seriesList
    .map((s, idx) => {
      const pt = row[`__meta_${idx}`] as MarginMonthPoint | undefined;
      if (!pt) return null;
      return { series: s, point: pt };
    })
    .filter((x): x is { series: ColoredSeries; point: MarginMonthPoint } => x !== null);

  if (!entries.length) return null;

  const rows =
    !isMulti && entries[0]
      ? [
          {
            label: 'Marge brute',
            value: formatAr(entries[0].point.margin),
            tone: (entries[0].point.margin < 0
              ? 'no'
              : entries[0].point.margin > 0
                ? 'ok'
                : '') as 'ok' | 'no' | '',
          },
          {
            label: 'Taux de marge',
            value:
              entries[0].point.ca > 0 ? formatPct(entries[0].point.rate) : '—',
          },
          {
            label: 'Chiffre d’affaires',
            value: formatAr(entries[0].point.ca),
          },
          {
            label: 'Coût de revient',
            value: formatAr(entries[0].point.cg),
          },
          {
            label: 'Volume',
            value: `${formatKg(entries[0].point.kg)} · ${entries[0].point.count} livr.`,
          },
        ]
      : entries
          .slice()
          .sort((a, b) =>
            metric === 'rate'
              ? b.point.rate - a.point.rate
              : b.point.margin - a.point.margin,
          )
          .map(({ series, point }) => ({
            key: series.id,
            dotColor: series.color,
            label: series.name,
            value:
              metric === 'rate'
                ? point.ca > 0
                  ? formatPct(point.rate)
                  : '—'
                : formatAr(point.margin),
            tone: (point.margin < 0 ? 'no' : point.margin > 0 ? 'ok' : '') as
              | 'ok'
              | 'no'
              | '',
          }));

  return <ChartTooltipCard title={row.fullLabel} maxWidth={330} coordinate={coordinate} rows={rows} />;
}

interface MarginLineChartViewProps {
  seriesList: MarginSeries[];
  options: MarginLineOptions;
}

function MarginLineChartView({
  seriesList,
  options,
}: MarginLineChartViewProps) {
  const [metric, setMetric] = useState<'margin' | 'rate'>('margin');
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const { ref: wrapRef, isXs, isMobile } = useChartViewport();

  const formatAr = options.formatAr ?? defaultAr;
  const formatKg = options.formatKg ?? defaultKg;
  const formatCompactAr = options.formatCompactAr ?? defaultCompactAr;

  const validSeries = seriesList.filter((s) => s.points.length > 0);
  const hasAnyActivity = validSeries.some((s) =>
    s.points.some((p) => p.count > 0 || p.ca !== 0 || p.margin !== 0),
  );

  if (!validSeries.length || !hasAnyActivity) {
    return (
      <div className="ana-line-empty mut">
        {options.emptyText ??
          'Aucune livraison enregistrée pour calculer l’évolution mensuelle de la marge brute de ce produit.'}
      </div>
    );
  }

  const coloredSeries: ColoredSeries[] = validSeries.map((s, idx) => ({
    ...s,
    color: s.color ?? SERIES_PALETTE[idx % SERIES_PALETTE.length],
    totalMargin: s.points.reduce((acc, p) => acc + p.margin, 0),
    totalCa: s.points.reduce((acc, p) => acc + p.ca, 0),
  }));

  const visibleSeries = coloredSeries.filter((s) => !hiddenIds.includes(s.id));
  const activeSeries = visibleSeries.length ? visibleSeries : coloredSeries;
  const isMulti = coloredSeries.length > 1;
  const months = coloredSeries[0].points.map((p) => ({
    month: p.month,
    label: p.label,
    fullLabel: p.fullLabel,
  }));

  const allPoints = activeSeries.flatMap((s) => s.points);
  const byMonthAgg = months.map((m, i) => {
    let margin = 0;
    let ca = 0;
    let count = 0;
    activeSeries.forEach((s) => {
      const pt = s.points[i];
      if (pt) {
        margin += pt.margin;
        ca += pt.ca;
        count += pt.count;
      }
    });
    return { ...m, margin, ca, count };
  });

  const totalMargin = allPoints.reduce((acc, p) => acc + p.margin, 0);
  const totalCa = allPoints.reduce((acc, p) => acc + p.ca, 0);
  const totalCount = allPoints.reduce((acc, p) => acc + p.count, 0);
  const activeMonths = byMonthAgg.filter((m) => m.count > 0 || m.margin !== 0);
  const avgMonthly = activeMonths.length ? totalMargin / activeMonths.length : 0;
  const avgRate = totalCa > 0 ? totalMargin / totalCa : 0;
  const bestMonth = activeMonths.length
    ? activeMonths.reduce(
        (best, cur) => (cur.margin > best.margin ? cur : best),
        activeMonths[0],
      )
    : null;

  const chartData: MarginChartDatum[] = months.map((m, idx) => {
    const row: MarginChartDatum = {
      month: m.month,
      label: m.label,
      fullLabel: m.fullLabel,
    };
    activeSeries.forEach((s, sIdx) => {
      const pt = s.points[idx];
      if (pt) {
        row[`s_${sIdx}`] =
          metric === 'rate'
            ? pt.ca > 0
              ? Number((pt.rate * 100).toFixed(1))
              : 0
            : Math.round(pt.margin);
        row[`__meta_${sIdx}`] = pt;
      }
    });
    return row;
  });

  const allVals = activeSeries.flatMap((s) =>
    s.points.map((p) =>
      metric === 'rate' ? (p.ca > 0 ? p.rate * 100 : 0) : p.margin,
    ),
  );
  const hasNeg = allVals.some((v) => v < 0);

  const toggleSeries = (id: string) => {
    setHiddenIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= coloredSeries.length - 1) return prev;
      return [...prev, id];
    });
  };

  const kpiItems: Array<{ label: string; value: string; tone?: string; sub: string }> = [
    {
      label: isMulti ? 'Marge brute cumulée' : 'Marge brute totale',
      value: formatAr(totalMargin),
      tone: totalMargin < 0 ? 'no' : totalMargin > 0 ? 'ok' : '',
      sub: `${totalCount.toLocaleString('fr-FR')} livraison(s)`,
    },
    {
      label: 'Moyenne / mois actif',
      value: formatAr(avgMonthly),
      tone: avgMonthly < 0 ? 'no' : '',
      sub: `${activeMonths.length.toLocaleString('fr-FR')} mois actif(s)`,
    },
    {
      label: 'Meilleur mois',
      value: bestMonth ? formatAr(bestMonth.margin) : '—',
      tone: bestMonth && bestMonth.margin > 0 ? 'ok' : '',
      sub: bestMonth ? bestMonth.fullLabel : 'Aucune vente',
    },
    {
      label: 'Taux de marge moyen',
      value: totalCa > 0 ? formatPct(avgRate) : '—',
      tone: avgRate < 0 ? 'no' : avgRate >= 0.15 ? 'ok' : '',
      sub: totalCa > 0 ? `CA : ${formatAr(totalCa)}` : 'Aucun CA',
    },
  ];

  const stageHeight = isXs ? 240 : isMobile ? 260 : 290;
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
        <div className="saas-bud-rechart-modes" role="tablist" aria-label="Unité du graphique des marges">
          <button
            type="button"
            role="tab"
            className={`saas-bud-mode-btn${metric === 'margin' ? ' is-active' : ''}`}
            aria-selected={metric === 'margin'}
            onClick={() => setMetric('margin')}
          >
            Marge brute (Ar)
          </button>
          <button
            type="button"
            role="tab"
            className={`saas-bud-mode-btn${metric === 'rate' ? ' is-active' : ''}`}
            aria-selected={metric === 'rate'}
            onClick={() => setMetric('rate')}
          >
            Taux de marge (%)
          </button>
        </div>
        {isMulti && (
          <span className="mut" style={{ fontSize: 12 }}>
            Cliquez sur un produit dans la légende pour masquer ou comparer sa courbe
          </span>
        )}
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
        aria-label={`Évolution mensuelle de la marge brute : ${activeSeries.map((s) => s.name).join(', ')}`}
      >
        <LineChart
            data={chartData}
            margin={{
              top: 16,
              right: isMobile ? 8 : 18,
              left: isMobile ? 0 : 6,
              bottom: 8,
            }}
          >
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
              minTickGap={isXs ? 30 : isMobile ? 22 : 16}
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
              tickFormatter={(v) =>
                metric === 'rate'
                  ? `${Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 0 })} %`
                  : formatCompactAr(Number(v))
              }
            />
            {hasNeg && (
              <ReferenceLine
                y={0}
                stroke="var(--no, #e5484d)"
                strokeDasharray="4 3"
                strokeOpacity={0.75}
              />
            )}
            <Tooltip
              allowEscapeViewBox={{ x: false, y: false }}
              wrapperStyle={{ zIndex: 40, pointerEvents: 'none', outline: 'none' }}
              cursor={{
                stroke: 'var(--p, #4f46e5)',
                strokeWidth: 1.5,
                strokeDasharray: '3 3',
              }}
              content={
                <MarginChartTooltip
                  seriesList={activeSeries}
                  isMulti={isMulti}
                  metric={metric}
                  formatAr={formatAr}
                  formatKg={formatKg}
                />
              }
            />
            {activeSeries.map((s, idx) => (
              <Line
                key={s.id}
                type="monotone"
                dataKey={`s_${idx}`}
                name={s.name}
                stroke={s.color}
                strokeWidth={isMulti ? 2.3 : 2.8}
                dot={{
                  r: months.length <= 1 ? 5.5 : isMulti ? 3.5 : 4.2,
                  fill: s.color,
                  stroke: 'var(--sf, #ffffff)',
                  strokeWidth: 2,
                }}
                activeDot={{
                  r: 6,
                  fill: s.color,
                  stroke: 'var(--sf, #ffffff)',
                  strokeWidth: 2,
                }}
                isAnimationActive={false}
              />
            ))}
        </LineChart>
      </SafeResponsiveChart>

      {isMulti && (
        <div className="ana-line-legend">
          {coloredSeries.map((s) => {
            const isHidden = hiddenIds.includes(s.id);
            const rateTxt =
              s.totalCa > 0 ? formatPct(s.totalMargin / s.totalCa) : '—';
            return (
              <button
                type="button"
                key={s.id}
                onClick={() => toggleSeries(s.id)}
                className="ana-line-leg-it"
                style={{
                  cursor: 'pointer',
                  opacity: isHidden ? 0.45 : 1,
                }}
                aria-pressed={!isHidden}
                title={isHidden ? `Afficher ${s.name}` : `Masquer ${s.name}`}
              >
                <i style={{ background: s.color }} />
                <span>{s.name}</span>
                <b className={`saas-mono ${s.totalMargin < 0 ? 'no' : ''}`}>
                  {metric === 'rate' ? rateTxt : formatAr(s.totalMargin)}
                </b>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function renderMarginLineChart(
  container: HTMLElement | null,
  seriesList: MarginSeries[],
  options: MarginLineOptions = {},
): void {
  renderChartRoot(container, <MarginLineChartView seriesList={seriesList} options={options} />);
}
