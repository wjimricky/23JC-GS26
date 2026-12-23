import { useCallback, useEffect, useState } from 'react';

export interface ChartViewport {
  width: number;
  viewportWidth: number;
  isXs: boolean;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
}

export function useChartViewport() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const ref = useCallback((node: HTMLDivElement | null) => {
    setEl(node);
  }, []);
  const [sizes, setSizes] = useState<{ cw: number; vw: number }>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    return { cw: vw, vw };
  });

  useEffect(() => {
    const readViewport = () =>
      typeof window !== 'undefined' ? window.innerWidth : 1024;

    const update = (cw?: number) => {
      const vw = readViewport();
      const nextCw =
        cw && cw > 0
          ? cw
          : el && el.clientWidth > 0
            ? el.clientWidth
            : vw;
      setSizes((prev) =>
        Math.abs(prev.cw - nextCw) < 4 && Math.abs(prev.vw - vw) < 4
          ? prev
          : { cw: nextCw, vw },
      );
    };

    update();

    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width;
        update(w);
      });
      ro.observe(el);
    }

    const onWinResize = () => update();
    window.addEventListener('resize', onWinResize);

    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', onWinResize);
    };
  }, [el]);

  const { cw, vw } = sizes;
  const isXs = cw < 420 || vw < 420;
  const isMobile = cw < 560 || vw < 640;
  const isTablet = !isMobile && vw < 1024;
  const isDesktop = vw >= 1024;

  return {
    ref,
    width: cw,
    viewportWidth: vw,
    isXs,
    isMobile,
    isTablet,
    isDesktop,
  };
}
