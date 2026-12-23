import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { renderChartRoot } from './chartRootManager';
import { ChartTooltipCard, type ChartTooltipRow } from './ChartTooltipCard';
import { SafeResponsiveChart } from './SafeResponsiveChart';
import { useChartViewport } from './useChartViewport';

export interface BudgetStackedRow {
  key: string;
  name: string;
  cat: string;
  budget: number;
  depenses: number;
  ach: number;
  fl: number;
  reste: number | null;
  ecart: number | null;
  pct: number | null;
  statusKey: 'ok' | 'warn' | 'over' | 'none';
  statusLabel: string;
}

export interface BudgetStackedChartOptions {
  formatAr?: (value: number) => string;
  formatCompactAr?: (value: number) => string;
  onSelectProduct?: (name: string) => void;
  emptyText?: string;
  isFiltered?: boolean;
}

type ChartMode = 'consumption' | 'breakdown';

const defaultAr = (v: number): string =>
  `${Math.round(v).toLocaleString('fr-FR')} Ar`;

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

interface StackedDatum {
  key: string;
  name: string;
  shortName: string;
  cat: string;
  budget: number;
  depenses: number;
  ach: number;
  fl: number;
  reste: number | null;
  ecart: number | null;
  pct: number | null;
  statusKey: 'ok' | 'warn' | 'over' | 'none';
  statusLabel: string;
  depCovered: number;
  budRemaining: number;
  overrun: number;
  barColor: string;
  isAlert90: boolean;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: StackedDatum }>;
  coordinate?: { x?: number; y?: number };
  mode: ChartMode;
  formatAr: (v: number) => string;
}

function BudgetStackedTooltip({
  active,
  payload,
  coordinate,
  mode,
  formatAr,
}: CustomTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;

  const pctStr =
    d.pct != null
      ? `${d.pct.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
      : 'Non défini';

  const rows: ChartTooltipRow[] = [
    {
      label: 'Budget prévu',
      value: d.budget > 0 ? formatAr(d.budget) : 'Non défini',
    },
    {
      label: 'Dépenses réelles',
      value: formatAr(d.depenses),
    },
    ...(mode === 'breakdown'
      ? [
          {
            label: 'Achats & coûts',
            value: formatAr(d.ach),
            dotColor: '#4f46e5',
          },
          {
            label: 'Frais livraison',
            value: formatAr(d.fl),
            dotColor: '#0e7490',
          },
        ]
      : [
          {
            label: 'Dont achats / livr.',
            value: `${formatAr(d.ach)} / ${formatAr(d.fl)}`,
          },
        ]),
  ];

  const summaryRows: ChartTooltipRow[] =
    d.budget > 0
      ? [
          {
            label: d.overrun > 0 ? 'Dépassement' : 'Reste à dépenser',
            value:
              d.overrun > 0
                ? `+${formatAr(d.overrun)}`
                : formatAr(d.budRemaining),
            tone: d.overrun > 0 ? 'no' : 'ok',
          },
          {
            label: 'Consommation',
            value: `${pctStr}${
              d.pct != null && d.pct > 100
                ? ' · Dépassé'
                : d.isAlert90
                  ? ' · Alerte > 90 %'
                  : ''
            }`,
            tone:
              d.pct != null && d.pct > 100
                ? 'no'
                : d.isAlert90
                  ? 'wa'
                  : 'ok',
          },
        ]
      : [];

  return (
    <ChartTooltipCard
      title={`${d.name} · ${d.cat}`}
      maxWidth={330}
      coordinate={coordinate}
      rows={rows}
      summaryRows={summaryRows}
    />
  );
}

interface BudgetStackedBarViewProps {
  rows: BudgetStackedRow[];
  options: BudgetStackedChartOptions;
}

function BudgetStackedBarView({ rows, options }: BudgetStackedBarViewProps) {
  const [mode, setMode] = useState<ChartMode>('consumption');
  const [showAll, setShowAll] = useState<boolean>(false);
  const { ref: wrapRef, isXs, isMobile } = useChartViewport();

  const formatAr = options.formatAr ?? defaultAr;
  const formatCompactAr = options.formatCompactAr ?? defaultCompactAr;

  const activeRows = useMemo(() => {
    const relevant = rows.filter((r) => r.budget > 0 || r.depenses > 0);
    const list = relevant.length ? relevant : rows;
    return [...list].sort(
      (a, b) =>
        Math.max(b.budget, b.depenses) - Math.max(a.budget, a.depenses) ||
        a.name.localeCompare(b.name, 'fr'),
    );
  }, [rows]);

  const limit = 10;
  const hasMore = activeRows.length > limit;
  const displayed = showAll ? activeRows : activeRows.slice(0, limit);

  const chartData: StackedDatum[] = useMemo(
    () =>
      displayed.map((r) => {
        const hasBud = r.budget > 0;
        const pct = r.pct;
        const isOver = hasBud && r.depenses > r.budget + 1e-6;
        const isAlert90 = hasBud && pct != null && pct > 90;
        const depCovered = hasBud ? Math.min(r.depenses, r.budget) : r.depenses;
        const budRemaining = hasBud ? Math.max(0, r.budget - r.depenses) : 0;
        const overrun = hasBud ? Math.max(0, r.depenses - r.budget) : 0;

        let barColor = '#64748b';
        if (hasBud) {
          if (isOver) barColor = '#4f46e5';
          else if (isAlert90) barColor = '#d97706';
          else barColor = '#16a34a';
        }

        const maxChars = isXs ? 9 : isMobile ? 11 : 14;
        const shortName =
          r.name.length > maxChars ? `${r.name.slice(0, maxChars - 1)}…` : r.name;

        return {
          key: r.key,
          name: r.name,
          shortName,
          cat: r.cat,
          budget: r.budget,
          depenses: r.depenses,
          ach: r.ach,
          fl: r.fl,
          reste: r.reste,
          ecart: r.ecart,
          pct,
          statusKey: r.statusKey,
          statusLabel: r.statusLabel,
          depCovered,
          budRemaining,
          overrun,
          barColor,
          isAlert90,
        };
      }),
    [displayed, isXs, isMobile],
  );

  if (!chartData.length) {
    return (
      <div className="ana-line-empty mut">
        {options.emptyText ??
          'Aucun budget prévu ni dépense enregistrée pour afficher le graphique.'}
      </div>
    );
  }

  const handleBarClick = (entry: unknown) => {
    if (!options.onSelectProduct || !entry || typeof entry !== 'object') return;
    const item = entry as { name?: string; payload?: StackedDatum };
    const nm = item.payload?.name ?? item.name;
    if (nm) options.onSelectProduct(nm);
  };

  const stageHeight = isXs ? 260 : isMobile ? 280 : 310;
  const yAxisWidth = isXs ? 46 : isMobile ? 56 : 72;
  const rotateTicks = isMobile ? chartData.length > 3 : chartData.length > 6;
  const tickAngle = isXs && rotateTicks ? -35 : isMobile && rotateTicks ? -28 : rotateTicks ? -18 : 0;

  return (
    <div className="saas-bud-rechart-wrap" ref={wrapRef}>
      <div className="saas-bud-rechart-bar">
        <div
          className="saas-bud-rechart-modes"
          role="tablist"
          aria-label="Mode du graphique budgétaire"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'consumption'}
            className={`saas-bud-mode-btn${mode === 'consumption' ? ' is-active' : ''}`}
            onClick={() => setMode('consumption')}
          >
            Consommation empilée
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'breakdown'}
            className={`saas-bud-mode-btn${mode === 'breakdown' ? ' is-active' : ''}`}
            onClick={() => setMode('breakdown')}
          >
            Achats + Livraison vs Budget
          </button>
        </div>

        <div className="saas-bud-rechart-right">
          {hasMore && (
            <button
              type="button"
              className="btn g s"
              onClick={() => setShowAll((v) => !v)}
            >
              {showAll
                ? `Limiter au top ${limit.toLocaleString('fr-FR')}`
                : `Tout afficher (${activeRows.length.toLocaleString('fr-FR')})`}
            </button>
          )}
        </div>
      </div>

      <SafeResponsiveChart
        className="saas-bud-rechart-stage"
        height={stageHeight}
        role="img"
        aria-label="Graphique en barres empilées des dépenses réelles par rapport au budget par produit"
      >
        <BarChart
            data={chartData}
            margin={{
              top: 12,
              right: isMobile ? 8 : 16,
              left: isMobile ? 0 : 4,
              bottom: rotateTicks ? 18 : 12,
            }}
            barCategoryGap={isMobile ? '18%' : '24%'}
          >
            <CartesianGrid
              stroke="var(--saas-bd, #e2e8f0)"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="shortName"
              tick={{
                fill: 'var(--mut, #64748b)',
                fontSize: isXs ? 10 : 11,
                fontWeight: 600,
              }}
              tickLine={false}
              axisLine={{ stroke: 'var(--saas-bd, #e2e8f0)' }}
              interval={0}
              angle={tickAngle}
              textAnchor={rotateTicks ? 'end' : 'middle'}
              height={rotateTicks ? (isMobile ? 54 : 48) : 30}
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
              cursor={{ fill: 'color-mix(in srgb, var(--p, #4f46e5) 6%, transparent)' }}
              content={
                <BudgetStackedTooltip mode={mode} formatAr={formatAr} />
              }
            />

            {mode === 'consumption' ? (
              <>
                <Bar
                  dataKey="depCovered"
                  stackId="budget"
                  name="Dépenses réelles (≤ budget)"
                  radius={[0, 0, 4, 4]}
                  isAnimationActive={false}
                  onClick={handleBarClick}
                  style={{ cursor: 'pointer' }}
                >
                  {chartData.map((d) => (
                    <Cell key={d.key} fill={d.barColor} />
                  ))}
                </Bar>
                <Bar
                  dataKey="budRemaining"
                  stackId="budget"
                  name="Reste à dépenser"
                  fill="rgba(148, 163, 184, 0.34)"
                  stroke="rgba(100, 116, 139, 0.45)"
                  strokeWidth={1}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                  onClick={handleBarClick}
                  style={{ cursor: 'pointer' }}
                />
                <Bar
                  dataKey="overrun"
                  stackId="budget"
                  name="Dépassement (> 100 %)"
                  fill="#dc2626"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                  onClick={handleBarClick}
                  style={{ cursor: 'pointer' }}
                />
              </>
            ) : (
              <>
                <Bar
                  dataKey="ach"
                  stackId="dep"
                  name="Achats & coûts"
                  fill="#4f46e5"
                  radius={[0, 0, 4, 4]}
                  isAnimationActive={false}
                  onClick={handleBarClick}
                  style={{ cursor: 'pointer' }}
                />
                <Bar
                  dataKey="fl"
                  stackId="dep"
                  name="Frais livraison"
                  fill="#0e7490"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                  onClick={handleBarClick}
                  style={{ cursor: 'pointer' }}
                />
                <Bar
                  dataKey="budget"
                  stackId="bud"
                  name="Budget prévu"
                  fill="rgba(148, 163, 184, 0.36)"
                  stroke="rgba(79, 70, 229, 0.55)"
                  strokeWidth={1}
                  radius={[4, 4, 4, 4]}
                  isAnimationActive={false}
                  onClick={handleBarClick}
                  style={{ cursor: 'pointer' }}
                />
              </>
            )}
        </BarChart>
      </SafeResponsiveChart>

      <div className="saas-bud-legend" style={{ marginTop: 6 }}>
        {mode === 'consumption' ? (
          <>
            <span>
              <i style={{ background: '#16a34a' }} />
              Dépenses ≤ 90 %
            </span>
            <span>
              <i style={{ background: '#d97706' }} />
              Alerte &gt; 90 %
            </span>
            <span>
              <i style={{ background: '#4f46e5' }} />
              Budget saturé (100 %)
            </span>
            <span>
              <i
                style={{
                  background: 'rgba(148, 163, 184, 0.45)',
                  border: '1px solid rgba(100, 116, 139, 0.6)',
                }}
              />
              Budget restant
            </span>
            <span>
              <i style={{ background: '#dc2626' }} />
              Dépassement (&gt; 100 %)
            </span>
          </>
        ) : (
          <>
            <span>
              <i style={{ background: '#4f46e5' }} />
              Achats &amp; coûts
            </span>
            <span>
              <i style={{ background: '#0e7490' }} />
              Frais livraison
            </span>
            <span>
              <i
                style={{
                  background: 'rgba(148, 163, 184, 0.45)',
                  border: '1px solid rgba(79, 70, 229, 0.6)',
                }}
              />
              Budget prévu
            </span>
          </>
        )}
      </div>
    </div>
  );
}

export function renderBudgetStackedChart(
  container: HTMLElement | null,
  rows: BudgetStackedRow[],
  options: BudgetStackedChartOptions = {},
): void {
  renderChartRoot(container, <BudgetStackedBarView rows={rows} options={options} />);
}
