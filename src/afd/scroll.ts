/** The closest ancestor that scrolls up and down, or nothing when the element sits in a page that does not scroll. */
function scrollParent(element: Element): HTMLElement | null {
  let node = element.parentElement;
  while (node) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) return node;
    node = node.parentElement;
  }
  return null;
}

/** True when none of an element can be seen: it is off the screen, or scrolled out of the list or page that holds it. */
export function outOfSight(element: Element): boolean {
  const box = element.getBoundingClientRect();
  const margin = 8;
  if (box.bottom < margin || box.top > window.innerHeight - margin) return true;
  const parent = scrollParent(element);
  if (!parent) return false;
  const frame = parent.getBoundingClientRect();
  return box.bottom < frame.top + margin || box.top > frame.bottom - margin;
}

/**
 * Scrolls an element into view inside the list or page that holds it, and nothing else.
 * `scrollIntoView` also moves every clipped ancestor, which shifts the whole app by a few pixels
 * when one of them has room to move.
 */
export function bringIntoView(element: Element, where: 'center' | 'nearest' = 'nearest') {
  const parent = scrollParent(element);
  if (!parent) return;
  const box = element.getBoundingClientRect();
  const frame = parent.getBoundingClientRect();
  const above = box.top - frame.top;
  const below = box.bottom - frame.bottom;
  if (where === 'center') {
    parent.scrollTop += above - Math.max(0, (parent.clientHeight - box.height) / 2);
  } else if (above < 0) {
    parent.scrollTop += above;
  } else if (below > 0) {
    // A row taller than its list is shown from its top.
    parent.scrollTop += Math.min(below, above);
  }
}
