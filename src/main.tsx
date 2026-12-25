import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {mountWorkflow3DLoader} from './loader/Workflow3DLoader.ts';

mountWorkflow3DLoader();

import {
  renderCategoryPieChart,
  type CategoryPieOptions,
  type CategorySlice,
} from './charts/categoryPieChart.ts';
import {
  renderMarginLineChart,
  type MarginLineOptions,
  type MarginSeries,
} from './charts/MarginLineRechart.tsx';
import {
  renderPurchasePriceChart,
  type PurchasePriceChartOptions,
  type PurchasePriceSeries,
} from './charts/PurchasePriceRechart.tsx';
import {
  renderBudgetStackedChart,
  type BudgetStackedChartOptions,
  type BudgetStackedRow,
} from './charts/BudgetStackedBarRechart.tsx';
import {
  renderDailyRevenueAreaChart,
  type DailyRevenueAreaOptions,
  type DailyRevenuePoint,
} from './charts/DailyRevenueAreaRechart.tsx';
import {
  renderTreasuryStackedChart,
  type TreasuryMonthPoint,
  type TreasuryStackedChartOptions,
} from './charts/TreasuryStackedBarRechart.tsx';
import {
  renderLotCostBreakdownChart,
  type LotCostBreakdownData,
  type LotCostBreakdownOptions,
} from './charts/LotCostBreakdownRechart.tsx';
import {
  renderBfrLineChart,
  type BfrLineChartOptions,
  type BfrMonthPoint,
} from './charts/BfrLineRechart.tsx';
import {
  renderWarehouseFifoChart,
  type WarehouseFifoOptions,
  type WarehouseFifoPayload,
} from './charts/WarehouseFifoD3Chart.ts';

declare global {
  interface Window {
    renderCategoryPieChart?: (
      container: HTMLElement | null,
      data: CategorySlice[],
      options?: CategoryPieOptions,
    ) => void;
    renderMarginLineChart?: (
      container: HTMLElement | null,
      series: MarginSeries[],
      options?: MarginLineOptions,
    ) => void;
    renderPurchasePriceChart?: (
      container: HTMLElement | null,
      series: PurchasePriceSeries[],
      options?: PurchasePriceChartOptions,
    ) => void;
    renderBudgetStackedChart?: (
      container: HTMLElement | null,
      rows: BudgetStackedRow[],
      options?: BudgetStackedChartOptions,
    ) => void;
    renderDailyRevenueAreaChart?: (
      container: HTMLElement | null,
      points: DailyRevenuePoint[],
      options?: DailyRevenueAreaOptions,
    ) => void;
    renderTreasuryStackedChart?: (
      container: HTMLElement | null,
      months: TreasuryMonthPoint[],
      options?: TreasuryStackedChartOptions,
    ) => void;
    renderLotCostBreakdownChart?: (
      container: HTMLElement | null,
      data: LotCostBreakdownData | null,
      options?: LotCostBreakdownOptions,
    ) => void;
    renderBfrLineChart?: (
      container: HTMLElement | null,
      points: BfrMonthPoint[],
      options?: BfrLineChartOptions,
    ) => void;
    renderWarehouseFifoChart?: (
      container: HTMLElement | null,
      payload: WarehouseFifoPayload | null,
      options?: WarehouseFifoOptions,
    ) => void;
    __onD3PieReady?: () => void;
    __onD3MarginReady?: () => void;
    __onD3ProdPriceReady?: () => void;
    __onBudgetChartReady?: () => void;
    __onDailyRevAreaReady?: () => void;
    __onTreasuryChartReady?: () => void;
    __onLotCostChartReady?: () => void;
    __onBfrChartReady?: () => void;
    __onWarehouseFifoReady?: () => void;
    __buildXlsxBlob?: (payload: import('./export/xlsxBuilder.ts').XlsxSheetPayload) => Promise<Blob>;
    __buildMultiSheetXlsxBlob?: (payload: import('./export/xlsxBuilder.ts').XlsxMultiSheetPayload) => Promise<Blob>;
  }
}

window.renderCategoryPieChart = renderCategoryPieChart;
window.renderMarginLineChart = renderMarginLineChart;
window.renderPurchasePriceChart = renderPurchasePriceChart;
window.renderBudgetStackedChart = renderBudgetStackedChart;
window.renderDailyRevenueAreaChart = renderDailyRevenueAreaChart;
window.renderTreasuryStackedChart = renderTreasuryStackedChart;
window.renderLotCostBreakdownChart = renderLotCostBreakdownChart;
window.renderBfrLineChart = renderBfrLineChart;
window.renderWarehouseFifoChart = renderWarehouseFifoChart;
window.__buildXlsxBlob = async (payload) => {
  const mod = await import('./export/xlsxBuilder.ts');
  return mod.buildXlsxBlobFromPayload(payload);
};
window.__buildMultiSheetXlsxBlob = async (payload) => {
  const mod = await import('./export/xlsxBuilder.ts');
  return mod.buildMultiSheetXlsxBlob(payload);
};
if (typeof window.__onD3PieReady === 'function') {
  window.__onD3PieReady();
}
if (typeof window.__onD3MarginReady === 'function') {
  window.__onD3MarginReady();
}
if (typeof window.__onD3ProdPriceReady === 'function') {
  window.__onD3ProdPriceReady();
}
if (typeof window.__onBudgetChartReady === 'function') {
  window.__onBudgetChartReady();
}
if (typeof window.__onDailyRevAreaReady === 'function') {
  window.__onDailyRevAreaReady();
}
if (typeof window.__onTreasuryChartReady === 'function') {
  window.__onTreasuryChartReady();
}
if (typeof window.__onLotCostChartReady === 'function') {
  window.__onLotCostChartReady();
}
if (typeof window.__onBfrChartReady === 'function') {
  window.__onBfrChartReady();
}
if (typeof window.__onWarehouseFifoReady === 'function') {
  window.__onWarehouseFifoReady();
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
