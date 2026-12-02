import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
  // Column layouts persist in localStorage; every test starts from the default.
  if (typeof localStorage !== 'undefined') localStorage.clear();
});

/**
 * jsdom does no layout, so every element measures 0×0 and a virtualized grid
 * would render no rows. Give grids a fixed viewport (1280×800) so tests see
 * the same windowing behaviour as a browser; all other elements keep 0.
 */
export const TEST_GRID_VIEWPORT = { width: 1280, height: 800 };

// Server tests run in the Node environment, where there is no DOM to patch.
const hasDom = typeof HTMLElement !== 'undefined';

for (const [property, size] of hasDom
  ? ([
      ['clientHeight', TEST_GRID_VIEWPORT.height],
      ['clientWidth', TEST_GRID_VIEWPORT.width],
    ] as const)
  : []) {
  const original = Object.getOwnPropertyDescriptor(Element.prototype, property);
  Object.defineProperty(HTMLElement.prototype, property, {
    configurable: true,
    get(this: HTMLElement) {
      if (this.getAttribute('role') === 'grid') return size;
      return (original?.get?.call(this) as number | undefined) ?? 0;
    },
  });
}

// Radix popovers measure their trigger with ResizeObserver, which jsdom lacks.
if (hasDom && !('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
