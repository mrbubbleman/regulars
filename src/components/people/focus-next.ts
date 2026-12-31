/** Pressing a button that then disappears would drop the keyboard back at the top of the page. */
export function focusNext(find: () => HTMLElement | null | undefined): void {
  requestAnimationFrame(() => {
    const next = find();
    if (!next) return;
    if (!next.hasAttribute("tabindex")) next.tabIndex = -1;
    next.focus({ preventScroll: true });
  });
}
