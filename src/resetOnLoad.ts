// Starts the prototype from scratch on every page load.
//
// The prototype has no backend, so it keeps its work in this browser's storage: the agent
// setup, requests made from visit notes, preferences, the notes themselves. All of that used
// to come back after a refresh. Now none of it does.
//
// main.tsx imports this file first, so it runs before anything reads storage.

// Every key the prototype and the chart package store starts with one of these. Anything else
// stored at this address belongs to something else and is left alone.
const OWNED_PREFIXES = ['prior-auth:', 'patient-chart:', 'charge-capture-'];

// The version picked in the prototype's version menu is kept, so a refresh restarts the
// version on screen and not the default one. The second key is the copy the chart package
// reads. Both are set in prototypeVersion.tsx.
const KEPT_KEYS = ['prior-auth:prototype-version-selected', 'prior-auth:prototype-version'];

function clearStoredWork() {
  try {
    const storage = window.localStorage;
    const owned: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key || KEPT_KEYS.includes(key)) continue;
      if (OWNED_PREFIXES.some((prefix) => key.startsWith(prefix))) owned.push(key);
    }
    for (const key of owned) storage.removeItem(key);
  } catch {
    // Storage can be unavailable in private browsing; then nothing was kept to begin with.
  }
}

// The Visits page keeps its design and state in the address bar. A refresh drops them. A link
// opened with them still shows what it asks for.
function clearAddressOnRefresh() {
  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  if (navigation?.type !== 'reload' || !window.location.search) return;
  window.history.replaceState(null, '', window.location.pathname + window.location.hash);
}

clearStoredWork();
clearAddressOnRefresh();
