import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ResponsiveContainer } from 'recharts';

export interface SafeResponsiveChartProps {
  height: number | string;
  className?: string;
  role?: string;
  'aria-label'?: string;
  children: React.ReactNode;
}

interface MeasuredSize {
  width: number;
  height: number;
}

const useIsoLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export function SafeResponsiveChart({
  height,
  className,
  role,
  'aria-label': ariaLabel,
  children,
}: SafeResponsiveChartProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<MeasuredSize | null>(null);

  useIsoLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const measure = (w?: number, h?: number) => {
      if (!el.isConnected) {
        setSize((prev) => (prev === null ? prev : null));
        return;
      }
      const rect = el.getBoundingClientRect();
      const nextW = Math.floor(w ?? rect.width);
      const nextH = Math.floor(h ?? rect.height);
      if (nextW > 0 && nextH > 0) {
        setSize((prev) =>
          prev && prev.width === nextW && prev.height === nextH
            ? prev
            : { width: nextW, height: nextH },
        );
      } else {
        setSize((prev) => (prev === null ? prev : null));
      }
    };

    measure();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver((entries) => {
        const cr = entries[0]?.contentRect;
        measure(cr?.width, cr?.height);
      });
      ro.observe(el);
    }

    return () => {
      if (ro) ro.disconnect();
    };
  }, [height]);

  return (
    <div
      ref={stageRef}
      className={className}
      style={{ width: '100%', height }}
      role={role}
      aria-label={ariaLabel}
    >
      {size && size.width > 0 && size.height > 0 ? (
        <ResponsiveContainer
          width={size.width}
          height={size.height}
          minWidth={1}
          minHeight={1}
          initialDimension={size}
        >
          {children}
        </ResponsiveContainer>
      ) : null}
    </div>
  );
}
