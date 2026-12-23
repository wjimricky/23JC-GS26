import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { renderChartRoot } from './chartRootManager';
import { ChartTooltipCard } from './ChartTooltipCard';
import { SafeResponsiveChart } from './SafeResponsiveChart';
import { useChartViewport } from './useChartViewport';

export interface LotCostBreakdownData {
  lotId: number;
  lotName: string;
  product: string;
  supplier: string;
  date: string;
  kgBrut: number;
  kgNet: number;
  soldKg: number;
  stockKg: number;
  decOff: boolean;
  costs: {
    achat: number;
    decorticage: number;
    transport: number;
    triage: number;
    autres: number;
    totalLotCost: number;
    revientPerKg: number;
  };
  sales: {
    caLivre: number;
    cmvSold: number;
    fraisLivraison: number;
    margeNetteReelle: number;
    margeNettePct: number | null;
    stockValue: number;
    encaisse: number;
    creance: number;
    delivCount: number;
  };
}

export interface LotCostBreakdownOptions {
  formatAr?: (value: number) => string;
  formatCompactAr?: (value: number) => string;
  formatKg?: (value: number) => string;
}

type UnitMode = 'total' | 'perKg';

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

const defaultKg = (v: number): string =>
  `${Math.round(v).toLocaleString('fr-FR')} kg`;

interface CostPostDatum {
  key: string;
  label: string;
  amount: number;
  perKg: number;
  displayVal: number;
  sharePct: number;
  color: string;
  note?: string;
}

interface MarginDatum {
  key: string;
  label: string;
  amount: number;
  perKg: number;
  displayVal: number;
  color: string;
  detail: string;
}

function CostTooltip({
  active,
  payload,
  coordinate,
  unitMode,
  formatAr,
}: {
  active?: boolean;
  payload?: Array<{ payload?: CostPostDatum }>;
  coordinate?: { x?: number; y?: number };
  unitMode: UnitMode;
  formatAr: (v: number) => string;
}) {
  if (!active || !payload || !payload.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;

  const notes = [
    d.note,
    unitMode === 'perKg' ? 'Affichage rapporté au kg net' : undefined,
  ].filter(Boolean);

  return (
    <ChartTooltipCard
      title={d.label}
      badge={`${d.sharePct.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`}
      maxWidth={310}
      coordinate={coordinate}
      rows={[
        {
          label: 'Montant total',
          value: formatAr(d.amount),
          dotColor: d.color,
        },
        {
          label: 'Coût par kg net',
          value: `${formatAr(d.perKg)}/kg`,
        },
      ]}
      note={notes.length ? notes.join(' · ') : undefined}
    />
  );
}

function MarginTooltip({
  active,
  payload,
  coordinate,
  formatAr,
}: {
  active?: boolean;
  payload?: Array<{ payload?: MarginDatum }>;
  coordinate?: { x?: number; y?: number };
  formatAr: (v: number) => string;
}) {
  if (!active || !payload || !payload.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;

  return (
    <ChartTooltipCard
      title={d.label}
      maxWidth={310}
      coordinate={coordinate}
      rows={[
        {
          label: 'Montant',
          value: formatAr(d.amount),
          dotColor: d.color,
          tone: d.key === 'marge' ? (d.amount >= 0 ? 'ok' : 'no') : '',
        },
        {
          label: 'Par kg vendu',
          value: d.perKg !== 0 ? `${formatAr(d.perKg)}/kg` : '—',
        },
      ]}
      note={d.detail}
    />
  );
}

function LotCostBreakdownView({
  data,
  options,
}: {
  data: LotCostBreakdownData | null;
  options: LotCostBreakdownOptions;
}) {
  const [unitMode, setUnitMode] = useState<UnitMode>('total');
  const { ref: wrapRef, isXs, isMobile } = useChartViewport();
  const formatAr = options.formatAr ?? defaultAr;
  const formatCompactAr = options.formatCompactAr ?? defaultCompactAr;
  const formatKg = options.formatKg ?? defaultKg;

  const costPosts: CostPostDatum[] = useMemo(() => {
    if (!data) return [];
    const total = Math.max(0, data.costs.totalLotCost);
    const kgBase = Math.max(0, data.kgNet);
    const makeRow = (
      key: string,
      label: string,
      amount: number,
      color: string,
      note?: string,
    ): CostPostDatum => {
      const rounded = Math.round(amount);
      const perKg = kgBase > 0 ? Math.round(amount / kgBase) : 0;
      return {
        key,
        label,
        amount: rounded,
        perKg,
        displayVal: unitMode === 'perKg' ? perKg : rounded,
        sharePct: total > 0 ? (amount / total) * 100 : 0,
        color,
        note,
      };
    };

    const rows: CostPostDatum[] = [
      makeRow(
        'achat',
        "Prix d'achat",
        data.costs.achat,
        '#4f46e5',
        `${formatKg(data.kgBrut)} bruts commandés`,
      ),
      makeRow(
        'decorticage',
        'Décorticage',
        data.costs.decorticage,
        '#d97706',
        data.decOff ? 'Sans décorticage sur ce lot' : undefined,
      ),
      makeRow('transport', 'Transport', data.costs.transport, '#0284c7'),
      makeRow(
        'triage',
        'Triage',
        data.costs.triage,
        '#7c3aed',
        data.costs.triage <= 0 ? 'Triage non activé ou à 0 Ar' : undefined,
      ),
    ];

    if (data.costs.autres > 0) {
      rows.push(
        makeRow(
          'autres',
          'Docker & processus',
          data.costs.autres,
          '#0d9488',
          'Chargement, déchargement et manutention ajoutés',
        ),
      );
    }

    return rows;
  }, [data, unitMode, formatKg]);

  const marginData: MarginDatum[] = useMemo(() => {
    if (!data) return [];
    const soldBase = Math.max(0, data.soldKg);
    const perSold = (v: number) => (soldBase > 0 ? Math.round(v / soldBase) : 0);
    const makeM = (
      key: string,
      label: string,
      amount: number,
      color: string,
      detail: string,
    ): MarginDatum => {
      const rounded = Math.round(amount);
      const perKg = perSold(amount);
      return {
        key,
        label,
        amount: rounded,
        perKg,
        displayVal: unitMode === 'perKg' ? perKg : rounded,
        color,
        detail,
      };
    };
    const isPos = data.sales.margeNetteReelle >= 0;
    return [
      makeM(
        'ca',
        'CA livré',
        data.sales.caLivre,
        '#4f46e5',
        `${data.sales.delivCount} livraison(s) · ${formatKg(data.soldKg)}`,
      ),
      makeM(
        'cmv',
        'CMV vendu',
        data.sales.cmvSold,
        '#64748b',
        `${formatKg(data.soldKg)} × ${formatAr(data.costs.revientPerKg)}/kg`,
      ),
      makeM(
        'fl',
        'Frais livr.',
        data.sales.fraisLivraison,
        '#0284c7',
        'Quote-part transport & manutention client',
      ),
      makeM(
        'marge',
        'Marge nette',
        data.sales.margeNetteReelle,
        isPos ? '#16a34a' : '#dc2626',
        'CA livré − CMV vendu − frais de livraison',
      ),
    ];
  }, [data, unitMode, formatAr, formatKg]);

  if (!data) {
    return (
      <div className="ana-line-empty mut">
        Sélectionnez ou créez une commande pour afficher la décomposition graphique des coûts et la marge nette réelle du lot.
      </div>
    );
  }

  const mPct = data.sales.margeNettePct;
  const isNegMargin = data.sales.margeNetteReelle < 0;
  const horizYWidth = isXs ? 78 : isMobile ? 90 : 106;
  const vertYWidth = isXs ? 46 : isMobile ? 54 : 68;

  return (
    <div className="saas-lotcost-rechart" ref={wrapRef}>
      <div className="saas-bud-rechart-bar" style={{ marginBottom: 10 }}>
        <div
          className="saas-bud-rechart-modes"
          role="tablist"
          aria-label="Unité d’affichage des coûts du lot"
        >
          <button
            type="button"
            role="tab"
            aria-selected={unitMode === 'total'}
            className={`saas-bud-mode-btn${unitMode === 'total' ? ' is-active' : ''}`}
            onClick={() => setUnitMode('total')}
          >
            Montants totaux (Ar)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={unitMode === 'perKg'}
            className={`saas-bud-mode-btn${unitMode === 'perKg' ? ' is-active' : ''}`}
            onClick={() => setUnitMode('perKg')}
          >
            Par kg (Ar/kg net)
          </button>
        </div>

        <div className="saas-lotcost-meta-inline mut">
          <span>
            Coût total lot :{' '}
            <b className="saas-mono" style={{ color: 'var(--ink)' }}>
              {formatAr(data.costs.totalLotCost)}
            </b>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Revient :{' '}
            <b className="saas-mono" style={{ color: 'var(--ink)' }}>
              {formatAr(data.costs.revientPerKg)}/kg
            </b>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Marge nette réelle :{' '}
            <b
              className={`saas-mono ${
                data.sales.delivCount === 0
                  ? ''
                  : isNegMargin
                    ? 'no'
                    : 'ok'
              }`}
            >
              {data.sales.delivCount > 0
                ? `${formatAr(data.sales.margeNetteReelle)}${
                    mPct != null
                      ? ` (${mPct.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %)`
                      : ''
                  }`
                : 'En attente de livraison'}
            </b>
          </span>
        </div>
      </div>

      <div className="saas-lotcost-grid">
        {/* Panneau 1 : Décomposition des coûts */}
        <div className="saas-lotcost-panel">
          <div className="saas-lotcost-panel-hd">
            <div>
              <h4>Décomposition des coûts du lot</h4>
              <small className="mut">
                Achat, décorticage, transport, triage
                {data.costs.autres > 0 ? ' et Docker/processus' : ''}
              </small>
            </div>
            <span className="saas-mono saas-lotcost-panel-tot">
              {unitMode === 'perKg'
                ? `${formatAr(data.costs.revientPerKg)}/kg`
                : formatAr(data.costs.totalLotCost)}
            </span>
          </div>

          <div
            className="saas-lotcost-stack"
            role="img"
            aria-label="Répartition proportionnelle des coûts du lot"
          >
            {costPosts.map((p) =>
              p.sharePct > 0 ? (
                <span
                  key={p.key}
                  style={{
                    width: `${Math.max(1.5, p.sharePct).toFixed(2)}%`,
                    background: p.color,
                  }}
                  tabIndex={0}
                  data-app-tip={`${p.label} : ${formatAr(p.amount)} (${p.sharePct.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %)`}
                />
              ) : null,
            )}
          </div>

          <SafeResponsiveChart
            height={costPosts.length > 4 ? 235 : 205}
            role="img"
            aria-label="Graphique en barres des postes de coût du lot"
          >
            <BarChart
                data={costPosts}
                layout="vertical"
                margin={{
                  top: 8,
                  right: isMobile ? 10 : 20,
                  left: isMobile ? 0 : 6,
                  bottom: 4,
                }}
                barCategoryGap="24%"
              >
                <CartesianGrid
                  stroke="var(--saas-bd, #e2e8f0)"
                  strokeDasharray="3 3"
                  horizontal={false}
                />
                <XAxis
                  type="number"
                  tick={{
                    fill: 'var(--mut, #64748b)',
                    fontSize: isXs ? 10 : 11,
                    fontWeight: 600,
                  }}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--saas-bd, #e2e8f0)' }}
                  tickFormatter={(v) => formatCompactAr(Number(v))}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={horizYWidth}
                  tick={{
                    fill: 'var(--ink, #0f172a)',
                    fontSize: isXs ? 10.5 : 11.5,
                    fontWeight: 600,
                  }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  allowEscapeViewBox={{ x: false, y: false }}
                  wrapperStyle={{ zIndex: 40, pointerEvents: 'none', outline: 'none' }}
                  cursor={{
                    fill: 'color-mix(in srgb, var(--p, #4f46e5) 6%, transparent)',
                  }}
                  content={
                    <CostTooltip unitMode={unitMode} formatAr={formatAr} />
                  }
                />
                <Bar
                  dataKey="displayVal"
                  radius={[0, 4, 4, 0]}
                  isAnimationActive={false}
                >
                  {costPosts.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Bar>
            </BarChart>
          </SafeResponsiveChart>

          <div className="saas-bud-legend">
            {costPosts.map((p) => (
              <span key={p.key}>
                <i style={{ background: p.color }} />
                {p.label} ({p.sharePct.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %)
              </span>
            ))}
          </div>
        </div>

        {/* Panneau 2 : Rentabilité & Marge nette réelle */}
        <div className="saas-lotcost-panel">
          <div className="saas-lotcost-panel-hd">
            <div>
              <h4>Rentabilité &amp; marge nette réelle</h4>
              <small className="mut">
                {data.sales.delivCount > 0
                  ? `${data.sales.delivCount} livraison(s) · ${formatKg(data.soldKg)} vendus · ${formatKg(data.stockKg)} en stock`
                  : `Aucune livraison client · ${formatKg(data.stockKg)} en stock`}
              </small>
            </div>
            {data.sales.delivCount > 0 && (
              <span
                className={`saas-mono saas-lotcost-panel-tot ${
                  isNegMargin ? 'no' : 'ok'
                }`}
              >
                {mPct != null
                  ? `${mPct.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
                  : formatAr(data.sales.margeNetteReelle)}
              </span>
            )}
          </div>

          {data.sales.delivCount > 0 ? (
            <>
              <SafeResponsiveChart
                height={isXs ? 215 : 222}
                role="img"
                aria-label="Comparaison graphique CA livré, CMV vendu, frais de livraison et marge nette réelle"
              >
                <BarChart
                    data={marginData}
                    margin={{
                      top: 14,
                      right: isMobile ? 8 : 16,
                      left: isMobile ? 0 : 4,
                      bottom: isXs ? 12 : 8,
                    }}
                    barCategoryGap={isMobile ? '22%' : '28%'}
                  >
                    <CartesianGrid
                      stroke="var(--saas-bd, #e2e8f0)"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      interval={0}
                      angle={isXs ? -20 : 0}
                      textAnchor={isXs ? 'end' : 'middle'}
                      height={isXs ? 42 : 30}
                      tick={{
                        fill: 'var(--mut, #64748b)',
                        fontSize: isXs ? 10 : 11,
                        fontWeight: 600,
                      }}
                      tickLine={false}
                      axisLine={{ stroke: 'var(--saas-bd, #e2e8f0)' }}
                    />
                    <YAxis
                      width={vertYWidth}
                      tick={{
                        fill: 'var(--mut, #64748b)',
                        fontSize: isXs ? 10 : 11,
                        fontWeight: 600,
                      }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => formatCompactAr(Number(v))}
                    />
                    <ReferenceLine
                      y={0}
                      stroke="var(--mut, #64748b)"
                      strokeOpacity={0.6}
                    />
                    <Tooltip
                      allowEscapeViewBox={{ x: false, y: false }}
                      wrapperStyle={{ zIndex: 40, pointerEvents: 'none', outline: 'none' }}
                      cursor={{
                        fill: 'color-mix(in srgb, var(--p, #4f46e5) 6%, transparent)',
                      }}
                      content={<MarginTooltip formatAr={formatAr} />}
                    />
                    <Bar
                      dataKey="displayVal"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    >
                      {marginData.map((m) => (
                        <Cell key={m.key} fill={m.color} />
                      ))}
                    </Bar>
                </BarChart>
              </SafeResponsiveChart>
              <div className="saas-bud-legend">
                <span>
                  <i style={{ background: '#4f46e5' }} />
                  CA livré
                </span>
                <span>
                  <i style={{ background: '#64748b' }} />
                  CMV vendu
                </span>
                <span>
                  <i style={{ background: '#0284c7' }} />
                  Frais livr.
                </span>
                <span>
                  <i
                    style={{
                      background: isNegMargin ? '#dc2626' : '#16a34a',
                    }}
                  />
                  Marge nette réelle
                </span>
              </div>
            </>
          ) : (
            <div className="saas-lotcost-nodeliv">
              <div className="saas-lotcost-nodeliv-box">
                <strong>Aucune livraison client enregistrée sur ce lot</strong>
                <p className="mut">
                  La marge nette réelle sera calculée automatiquement dès la
                  première vente/livraison à partir du prix de revient unitaire
                  de{' '}
                  <b className="saas-mono" style={{ color: 'var(--ink)' }}>
                    {formatAr(data.costs.revientPerKg)}/kg
                  </b>
                  .
                </p>
                {data.stockKg > 0 && (
                  <div className="saas-lotcost-nodeliv-kpi">
                    <span>Stock disponible</span>
                    <b className="saas-mono">{formatKg(data.stockKg)}</b>
                    <span>Valeur au revient</span>
                    <b className="saas-mono">{formatAr(data.sales.stockValue)}</b>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function renderLotCostBreakdownChart(
  container: HTMLElement | null,
  data: LotCostBreakdownData | null,
  options: LotCostBreakdownOptions = {},
): void {
  renderChartRoot(container, <LotCostBreakdownView data={data} options={options} />);
}
