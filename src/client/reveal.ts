/** Scrolls as little as is needed to have `element` on the screen; at once for whoever asked for less motion. */
export function reveal(element: Pick<Element, 'scrollIntoView'> | null | undefined, block: 'nearest' | 'start' = 'nearest'): void {
  element?.scrollIntoView({ block, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
