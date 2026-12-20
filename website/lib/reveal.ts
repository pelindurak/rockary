/** Scrolls newly added content into view. Stable, so as a `ref` it runs once, when the element appears. */
export function reveal(element: Element | null): void {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
}
