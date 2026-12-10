// When the demo's two broken connections (the eviCore sign-in and the fax inbox) start failing. It is kept
// apart from the store because nothing a user does changes it: it depends only on how long the page has been open.

const LOADED_AT = Date.now();
let breakDelay = 0;

/**
 * Holds the demo's broken connections back until the prototype has been open this long, so the first thing
 * seen is the work and not two warnings. Zero breaks them from the start, and Infinity never does.
 */
export function delayBrokenConnections(ms: number): void {
  breakDelay = ms;
}

/** How long until the demo's connections break, in milliseconds. Zero once they have. */
export function connectionsBreakIn(): number {
  return Math.max(0, LOADED_AT + breakDelay - Date.now());
}
