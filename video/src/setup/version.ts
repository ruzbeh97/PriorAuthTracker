/**
 * Picks the prototype version the walkthrough films: Agent 3.
 *
 * The prototype reads its version from the browser's storage when it starts, which is how the
 * version menu remembers a choice. This sets that value before anything from the prototype is
 * mounted. It is written to the video's own page, not the prototype's.
 */

const SELECTED_VERSION_KEY = "prior-auth:prototype-version-selected";

try {
  window.localStorage.setItem(SELECTED_VERSION_KEY, "Agent 3");
} catch {
  // Without storage the prototype falls back to an earlier version; the stills would show it.
}
