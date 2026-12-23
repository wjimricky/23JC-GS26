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

export interface BfrMonthPoint {
  month: string;
  label: string;
  fullLabel: string;
  bfr: number;
  stocks: number;
  creances: number;
  dettes: number;
  cashGap: number;
  activeCount: number;
}

export interface BfrLineChartOptions {
  formatAr?: (value: number) => string;
  formatCompactAr?: (value: number) => string;
  treasuryEstimate?: number;
  onSimulateTreasury?: () => void;
}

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

interface BfrTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: BfrMonthPoint }>;
  coordinate?: { x?: number; y?: number };
  formatAr: (v: number) => string;
}

function BfrChartTooltip({ active, payload, coordinate, formatAr }: BfrTooltipProps) {
  if (!active || !payload || !payload.length) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <ChartTooltipCard
      title={pt.fullLabel}
      maxWidth={320}
      coordinate={coordinate}
      rows={[
        {
          label: 'BFR net',
          value: formatAr(pt.bfr),
          tone: pt.bfr > 0 ? 'wa' : 'ok',
        },
        {
          label: '+ Stocks & encours',
          value: formatAr(pt.stocks),
          dotColor: 'var(--ok, #15803d)',
        },
        {
          label: '+ Créances clients',
          value: formatAr(pt.creances),
          dotColor: 'var(--wa, #b45309)',
        },
        {
          label: '− Dettes fournisseurs',
          value: formatAr(pt.dettes),
          dotColor: 'var(--no, #e5484d)',
        },
      ]}
    />
  );
}

interface BfrLineChartViewProps {
  points: BfrMonthPoint[];
  options: BfrLineChartOptions;
}

function BfrLineChartView({ points, options }: BfrLineChartViewProps) {
  const [mode, setMode] = useState<'bfr' | 'detail'>('bfr');
  const { ref: wrapRef, isXs, isMobile } = useChartViewport();

  const formatAr = options.formatAr ?? defaultAr;
  const formatCompactAr = options.formatCompactAr ?? defaultCompactAr;

  const hasData = points.some(
    (p) =>
      p.bfr !== 0 ||
      p.stocks !== 0 ||
      p.creances !== 0 ||
      p.dettes !== 0 ||
      p.activeCount > 0,
  );

  if (!points.length || !hasData) {
    return (
      <div className="bfr-line-wrap" ref={wrapRef}>
        <div className="bfr-line-head">
          <div>
            <h3>Évolution du BFR (6 derniers mois)</h3>
            <p className="mut">
              Stocks + Créances clients − Dettes fournisseurs pour anticiper vos
              besoins de trésorerie.
            </p>
          </div>
          {typeof options.onSimulateTreasury === 'function' && (
            <button
              type="button"
              className="btn g s"
              onClick={() => options.onSimulateTreasury?.()}
            >
              Simuler trésorerie →
            </button>
          )}
        </div>
        <div className="ana-line-empty mut">
          Enregistrez des commandes, stocks ou livraisons pour suivre
          l’évolution mensuelle de votre BFR sur les 6 derniers mois.
        </div>
      </div>
    );
  }

  const latest = points[points.length - 1];
  const first = points[0];
  const peak = points.reduce(
    (best, cur) => (cur.bfr > best.bfr ? cur : best),
    points[0],
  );
  const avgBfr = points.reduce((acc, p) => acc + p.bfr, 0) / points.length;
  const delta6m = latest.bfr - first.bfr;
  const treEst =
    typeof options.treasuryEstimate === 'number'
      ? options.treasuryEstimate
      : latest.cashGap + latest.bfr;
  const coverageGap = treEst - latest.bfr;

  const allSeriesValues =
    mode === 'detail'
      ? points.flatMap((p) => [p.bfr, p.stocks, p.creances, p.dettes])
      : points.map((p) => p.bfr);
  const hasNeg = allSeriesValues.some((v) => v < 0);

  const stageHeight = isXs ? 220 : isMobile ? 245 : 275;
  const yAxisWidth = isXs ? 48 : isMobile ? 56 : 68;

  const kpiItems: Array<{
    label: string;
    value: string;
    tone?: string;
    sub: string;
  }> = [
    {
      label: 'BFR actuel',
      value: formatAr(latest.bfr),
      tone: latest.bfr > 0 ? 'wa' : 'ok',
      sub: latest.fullLabel,
    },
    {
      label: 'Pic sur 6 mois',
      value: formatAr(peak.bfr),
      tone: peak.bfr > 0 ? 'wa' : 'ok',
      sub: `Atteint en ${peak.fullLabel}`,
    },
    {
      label: 'Moyenne 6 mois',
      value: formatAr(avgBfr),
      tone: '',
      sub: 'Besoin moyen immobilisé',
    },
    {
      label: 'Variation 6 mois',
      value: `${delta6m > 0 ? '+' : ''}${formatAr(delta6m)}`,
      tone: delta6m > 0 ? 'no' : delta6m < 0 ? 'ok' : '',
      sub:
        coverageGap < 0
          ? `Écart trésorerie : ${formatAr(coverageGap)}`
          : 'Marge de trésorerie couverte',
    },
  ];

  return (
    <div className="bfr-line-wrap" ref={wrapRef}>
      <div className="bfr-line-head">
        <div>
          <h3>Évolution du BFR sur les 6 derniers mois</h3>
          <p className="mut">
            Stocks &amp; encours + créances clients − dettes fournisseurs · pour
            anticiper vos pics de trésorerie
          </p>
        </div>
        <div className="bfr-line-ctrls">
          <div
            className="saas-bud-rechart-modes"
            role="tablist"
            aria-label="Affichage de la courbe BFR"
          >
            <button
              type="button"
              role="tab"
              className={`saas-bud-mode-btn${mode === 'bfr' ? ' is-active' : ''}`}
              aria-selected={mode === 'bfr'}
              onClick={() => setMode('bfr')}
            >
              BFR net
            </button>
            <button
              type="button"
              role="tab"
              className={`saas-bud-mode-btn${mode === 'detail' ? ' is-active' : ''}`}
              aria-selected={mode === 'detail'}
              onClick={() => setMode('detail')}
            >
              Composantes
            </button>
          </div>
          {typeof options.onSimulateTreasury === 'function' && (
            <button
              type="button"
              className="btn g s"
              onClick={() => options.onSimulateTreasury?.()}
            >
              Simuler trésorerie →
            </button>
          )}
        </div>
      </div>

      <div className="ana-line-kpis bfr-line-kpis">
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
        aria-label="Graphique linéaire d’évolution du besoin en fonds de roulement sur les 6 derniers mois"
      >
        <LineChart
            data={points}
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
              minTickGap={isXs ? 26 : 14}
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
              content={<BfrChartTooltip formatAr={formatAr} />}
            />
            <Line
              type="monotone"
              dataKey="bfr"
              name="BFR net"
              stroke="var(--p, #4f46e5)"
              strokeWidth={2.75}
              dot={{
                r: isMobile ? 3.5 : 4.2,
                fill: 'var(--p, #4f46e5)',
                stroke: 'var(--sf, #ffffff)',
                strokeWidth: 2,
              }}
              activeDot={{
                r: 6,
                fill: 'var(--p, #4f46e5)',
                stroke: 'var(--sf, #ffffff)',
                strokeWidth: 2,
              }}
              isAnimationActive={false}
            />
            {mode === 'detail' && (
              <>
                <Line
                  type="monotone"
                  dataKey="stocks"
                  name="Stocks & encours"
                  stroke="var(--ok, #15803d)"
                  strokeWidth={1.9}
                  strokeDasharray="5 3"
                  dot={{ r: 2.8, fill: 'var(--ok, #15803d)' }}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="creances"
                  name="Créances clients"
                  stroke="var(--wa, #b45309)"
                  strokeWidth={1.9}
                  strokeDasharray="5 3"
                  dot={{ r: 2.8, fill: 'var(--wa, #b45309)' }}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="dettes"
                  name="Dettes fournisseurs"
                  stroke="var(--no, #e5484d)"
                  strokeWidth={1.9}
                  strokeDasharray="3 3"
                  dot={{ r: 2.8, fill: 'var(--no, #e5484d)' }}
                  isAnimationActive={false}
                />
              </>
            )}
        </LineChart>
      </SafeResponsiveChart>

      {mode === 'detail' && (
        <div className="ana-line-legend">
          <span className="ana-line-leg-it">
            <i style={{ background: 'var(--p, #4f46e5)' }} />
            <span>BFR net</span>
          </span>
          <span className="ana-line-leg-it">
            <i style={{ background: 'var(--ok, #15803d)' }} />
            <span>Stocks &amp; encours</span>
          </span>
          <span className="ana-line-leg-it">
            <i style={{ background: 'var(--wa, #b45309)' }} />
            <span>Créances clients</span>
          </span>
          <span className="ana-line-leg-it">
            <i style={{ background: 'var(--no, #e5484d)' }} />
            <span>Dettes fournisseurs</span>
          </span>
        </div>
      )}
    </div>
  );
}

export function renderBfrLineChart(
  container: HTMLElement | null,
  points: BfrMonthPoint[],
  options: BfrLineChartOptions = {},
): void {
  renderChartRoot(container, <BfrLineChartView points={points} options={options} />);
}
