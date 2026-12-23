import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';

export interface ChartTooltipRow {
  key?: string;
  label: string;
  value: string;
  dotColor?: string;
  tone?: 'ok' | 'no' | 'wa' | '';
  muted?: boolean;
}

export interface ChartTooltipCoordinate {
  x?: number;
  y?: number;
}

export interface ChartTooltipCardProps {
  title: string;
  badge?: ReactNode;
  desc?: string;
  rows?: ChartTooltipRow[];
  summaryRows?: ChartTooltipRow[];
  note?: string;
  maxWidth?: number;
  coordinate?: ChartTooltipCoordinate;
}

interface AppTooltipRowPayload {
  label: string;
  value: string;
  color?: string;
  tone?: 'ok' | 'no' | 'wa' | '';
  muted?: boolean;
  separator?: boolean;
}

interface AppTooltipShowConfig {
  anchor?: Element | DOMRect | null;
  point?: { x: number; y: number } | null;
  source?: string;
  instanceId?: string;
  via?: string;
  title?: string;
  badge?: string;
  desc?: string;
  rows?: AppTooltipRowPayload[];
  note?: string;
  preferredSide?: 'top' | 'bottom' | 'left' | 'right' | 'auto';
  maxWidth?: number;
  interactive?: boolean;
}

interface AppTooltipWindowApi {
  show?: (cfg: AppTooltipShowConfig) => void;
  hide?: () => void;
  getCurrentSource?: () => string;
  getCurrentInstanceId?: () => string;
}

function getAppTooltipApi(): AppTooltipWindowApi | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { __AppTooltip?: AppTooltipWindowApi }).__AppTooltip;
  return api && typeof api.show === 'function' ? api : null;
}

export function ChartTooltipCard({
  title,
  badge,
  desc,
  rows = [],
  summaryRows = [],
  note,
  maxWidth = 330,
  coordinate,
}: ChartTooltipCardProps) {
  const probeRef = useRef<HTMLSpanElement | null>(null);
  const instanceId = useId();
  const api = getAppTooltipApi();
  const hasUnifiedApi = !!api;

  useLayoutEffect(() => {
    const tipApi = getAppTooltipApi();
    if (!tipApi || typeof tipApi.show !== 'function') return;
    const probe = probeRef.current;
    if (!probe || !probe.isConnected) return;

    const wrapper =
      probe.closest('.recharts-wrapper') ||
      probe.closest('.recharts-tooltip-wrapper') ||
      probe;
    const wrapperRect = wrapper.getBoundingClientRect();
    let point: { x: number; y: number } | null = null;
    if (
      coordinate &&
      typeof coordinate.x === 'number' &&
      Number.isFinite(coordinate.x) &&
      typeof coordinate.y === 'number' &&
      Number.isFinite(coordinate.y) &&
      wrapperRect.width > 0 &&
      wrapperRect.height > 0
    ) {
      point = {
        x: wrapperRect.left + Math.max(8, Math.min(wrapperRect.width - 8, coordinate.x)),
        y: wrapperRect.top + Math.max(8, Math.min(wrapperRect.height - 8, coordinate.y)),
      };
    }

    const mappedRows: AppTooltipRowPayload[] = [
      ...rows.map((r) => ({
        label: r.label,
        value: r.value,
        color: r.dotColor,
        tone: r.tone,
        muted: r.muted,
      })),
      ...summaryRows.map((r) => ({
        label: r.label,
        value: r.value,
        color: r.dotColor,
        tone: r.tone,
        muted: r.muted,
        separator: true,
      })),
    ];

    tipApi.show({
      anchor: wrapper,
      point,
      source: 'rechart',
      instanceId,
      via: 'hover',
      title,
      badge: typeof badge === 'string' ? badge : badge != null ? String(badge) : undefined,
      desc,
      rows: mappedRows,
      note,
      preferredSide: 'top',
      maxWidth,
      interactive: false,
    });
  }, [title, badge, desc, rows, summaryRows, note, maxWidth, coordinate?.x, coordinate?.y, instanceId]);

  useEffect(() => {
    return () => {
      const tipApi = getAppTooltipApi();
      if (
        tipApi &&
        typeof tipApi.hide === 'function' &&
        tipApi.getCurrentSource?.() === 'rechart' &&
        (!tipApi.getCurrentInstanceId || tipApi.getCurrentInstanceId() === instanceId)
      ) {
        tipApi.hide();
      }
    };
  }, [instanceId]);

  if (hasUnifiedApi) {
    return (
      <span
        ref={probeRef}
        data-app-tip-probe="1"
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: 'none',
          overflow: 'hidden',
        }}
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      className="app-tip app-tip-card is-on"
      data-side="top"
      role="status"
      aria-live="polite"
      style={{
        position: 'static',
        pointerEvents: 'none',
        maxWidth: `min(${maxWidth}px, calc(100vw - 24px))`,
      }}
    >
      <div className="app-tip-body">
        <div className="app-tip-hd">
          <strong>{title}</strong>
          {badge ? <span className="app-tip-badge">{badge}</span> : null}
        </div>
        {desc ? <p className="app-tip-desc">{desc}</p> : null}
        {(rows.length > 0 || summaryRows.length > 0 || note) && (
          <div className="app-tip-box">
            {rows.map((r, idx) => (
              <div className="app-tip-row" key={r.key ?? `${r.label}-${idx}`}>
                <span className={r.dotColor ? 'app-tip-nm' : r.muted ? 'mut' : 'app-tip-nm'}>
                  {r.dotColor ? <i style={{ background: r.dotColor }} aria-hidden="true" /> : null}
                  <span>{r.label}</span>
                </span>
                <b className={`saas-mono${r.tone ? ` ${r.tone}` : ''}`}>{r.value}</b>
              </div>
            ))}
            {summaryRows.map((r, idx) => (
              <div
                className="app-tip-row app-tip-row-sep"
                key={r.key ?? `sum-${r.label}-${idx}`}
              >
                <span className={r.dotColor ? 'app-tip-nm' : r.muted ? 'mut' : 'app-tip-nm'}>
                  {r.dotColor ? <i style={{ background: r.dotColor }} aria-hidden="true" /> : null}
                  <span>{r.label}</span>
                </span>
                <b className={`saas-mono${r.tone ? ` ${r.tone}` : ''}`}>{r.value}</b>
              </div>
            ))}
          </div>
        )}
        {note ? <p className="app-tip-note">{note}</p> : null}
      </div>
    </div>
  );
}
