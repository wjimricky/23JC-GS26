import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const activeRoots = new Map<HTMLElement, Root>();
let observerStarted = false;
let cleanupScheduled = false;

export function cleanupDetachedChartRoots(): void {
  cleanupScheduled = false;
  for (const [container, root] of activeRoots.entries()) {
    if (!container.isConnected) {
      activeRoots.delete(container);
      try {
        root.unmount();
      } catch {
        // Ignore errors when unmounting already torn-down containers.
      }
    }
  }
}

function scheduleDetachedCleanup(): void {
  if (cleanupScheduled || typeof queueMicrotask !== 'function') return;
  cleanupScheduled = true;
  queueMicrotask(cleanupDetachedChartRoots);
}

function ensureObserver(): void {
  if (
    observerStarted ||
    typeof MutationObserver === 'undefined' ||
    typeof document === 'undefined'
  ) {
    return;
  }
  observerStarted = true;
  const target = document.body || document.documentElement;
  if (!target) return;
  const mo = new MutationObserver(() => {
    if (activeRoots.size > 0) {
      scheduleDetachedCleanup();
    }
  });
  mo.observe(target, { childList: true, subtree: true });
}

export function renderChartRoot(
  container: HTMLElement | null,
  node: ReactNode,
): void {
  if (!container) return;
  ensureObserver();
  cleanupDetachedChartRoots();
  let root = activeRoots.get(container);
  if (!root) {
    container.innerHTML = '';
    root = createRoot(container);
    activeRoots.set(container, root);
  }
  root.render(node);
}
