import { createContext, useContext, useState, type ReactNode } from 'react';

// "Agent" starts as a copy of P1: every check in the app is `=== 'P00'`, so it takes the P1 path.
// "Agent 2" is a duplicate of Agent, so the two can change separately later.
// "Agent 3" is Agent 2 with the agents dashboard as the main page.
// "Agent 4" is Agent 3 with the Today page as the main page: what needs attention, why, and what to do.
// "Agent 5" is Agent 3 with the agents list as the main page: each agent opens into a table of its
// requests grouped by whose move it is, and a request opens in place with the steps to take.
// "Shopping Cart" is a duplicate of P1.
// The "AFD" versions redo Agent 3, 4, and 5 in Design System 3.0, each with the fixes its design
// critique asked for. They keep their original's structure and sit in their own group in the picker.
// "AFD Agent 4.2" starts as a copy of "AFD Agent 4" (shown as Agent 4.1) and adds what a design
// review of the three found missing: a Measures tab, the authorization table rebuilt in the same
// look, one helper behind every count, a Denied state, and a queue that holds up on a busy day.
export const PROTOTYPE_VERSIONS = [
  'P00',
  'P0',
  'P1',
  'Shopping Cart',
  'Agent',
  'Agent 2',
  'Agent 3',
  'Agent 4',
  'Agent 5',
  'AFD Agent 3',
  'AFD Agent 4',
  'AFD Agent 5',
  'AFD Agent 4.2',
] as const;

export type PrototypeVersion = (typeof PROTOTYPE_VERSIONS)[number];

export type RedesignVersion = 'AFD Agent 3' | 'AFD Agent 4' | 'AFD Agent 5' | 'AFD Agent 4.2';

/**
 * Versions the picker lists under a heading of their own, with the name each goes by inside it.
 * `short` stands in for the group's name where there is only room for a few letters.
 */
export const VERSION_GROUPS: Array<{
  name: string;
  short: string;
  versions: Array<{ id: PrototypeVersion; label: string }>;
}> = [
  {
    name: 'New Versions',
    short: 'AFD',
    versions: [
      { id: 'AFD Agent 3', label: 'Agent 3.1' },
      { id: 'AFD Agent 4', label: 'Agent 4.1' },
      { id: 'AFD Agent 4.2', label: 'Agent 4.2' },
      { id: 'AFD Agent 5', label: 'Agent 5.1' },
    ],
  },
];

const GROUPED = new Set<PrototypeVersion>(VERSION_GROUPS.flatMap((group) => group.versions.map((entry) => entry.id)));

/** Versions the picker lists on their own, above the groups. */
export const UNGROUPED_VERSIONS: PrototypeVersion[] = PROTOTYPE_VERSIONS.filter((version) => !GROUPED.has(version));

// The patient-chart package reads this key and event, and only knows P00 / P0 / P1.
// It always receives a version it understands. The Agent versions and Shopping Cart are published to it as P1.
const STORAGE_KEY = 'prior-auth:prototype-version';
const EDITION_EVENT = 'prior-auth:prototype-version';
// The version the user actually picked, so Agent survives a reload.
const SELECTED_KEY = 'prior-auth:prototype-version-selected';

/** True for the versions redone in Design System 3.0. */
export function isRedesign(version: PrototypeVersion): version is RedesignVersion {
  return version === 'AFD Agent 3' || version === 'AFD Agent 4' || version === 'AFD Agent 5' || version === 'AFD Agent 4.2';
}

/**
 * True for Agent 4.2 only. It is Agent 4.1 with the fixes from the design review, so wherever the
 * two differ the difference hangs on this, and Agent 3.1, 4.1, and 5.1 stay as they were.
 */
export function hasReviewFixes(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 4.2';
}

/** True for the agent prototypes. */
export function isAgentEdition(version: PrototypeVersion): boolean {
  return (
    version === 'Agent' ||
    version === 'Agent 2' ||
    version === 'Agent 3' ||
    version === 'Agent 4' ||
    version === 'Agent 5' ||
    isRedesign(version)
  );
}

/** Agent 2 and later open a request on its own page, show the agent's browser, and offer agent levels. */
export function hasAgentCasePage(version: PrototypeVersion): boolean {
  return (
    version === 'Agent 2' || version === 'Agent 3' || version === 'Agent 4' || version === 'Agent 5' || isRedesign(version)
  );
}

/** Agent 3 opens on the agents dashboard, with the authorization table one click away. */
export function hasAgentDashboard(version: PrototypeVersion): boolean {
  return version === 'Agent 3' || version === 'AFD Agent 3';
}

/**
 * Agent 4 opens on the Today page. There the agents also look ahead: they flag visits and approvals
 * at risk, check coverage before asking for a review, and finish steps that need no judgment.
 */
export function hasAgentToday(version: PrototypeVersion): boolean {
  return version === 'Agent 4' || version === 'AFD Agent 4' || version === 'AFD Agent 4.2';
}

/**
 * Agent 5 opens on the agents list. It has Agent 3's two agents and requests, but a request is read
 * and acted on in the list itself, without leaving for its own page.
 */
export function hasAgentsHome(version: PrototypeVersion): boolean {
  return version === 'Agent 5' || version === 'AFD Agent 5';
}

/**
 * Versions whose agents look ahead the way Agent 4's do. Every redesigned version has them, since
 * each critique asked for approvals about to lapse and drafts that are not ready to be caught.
 */
export function agentsLookAhead(version: PrototypeVersion): boolean {
  return hasAgentToday(version) || isRedesign(version);
}

/** The edition the chart package should render for a tracker version. */
function chartEditionFor(version: PrototypeVersion): 'P00' | 'P0' | 'P1' {
  if (version === 'P00' || version === 'P0' || version === 'P1') return version;
  return 'P1';
}

function loadVersion(): PrototypeVersion {
  try {
    const selected = window.localStorage.getItem(SELECTED_KEY);
    if (PROTOTYPE_VERSIONS.includes(selected as PrototypeVersion)) return selected as PrototypeVersion;
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return PROTOTYPE_VERSIONS.includes(stored as PrototypeVersion) ? (stored as PrototypeVersion) : 'Agent 3';
  } catch {
    return 'Agent 3';
  }
}

const PrototypeVersionContext = createContext<{
  version: PrototypeVersion;
  setVersion: (version: PrototypeVersion) => void;
} | null>(null);

export function PrototypeVersionProvider({ children }: { children: ReactNode }) {
  const [version, setVersionState] = useState<PrototypeVersion>(loadVersion);

  const setVersion = (next: PrototypeVersion) => {
    setVersionState(next);
    const chartEdition = chartEditionFor(next);
    try {
      window.localStorage.setItem(SELECTED_KEY, next);
      window.localStorage.setItem(STORAGE_KEY, chartEdition);
    } catch {
      // Storage can be unavailable in private browsing; the choice still holds for this session.
    }
    window.dispatchEvent(new CustomEvent(EDITION_EVENT, { detail: chartEdition }));
  };

  return (
    <PrototypeVersionContext.Provider value={{ version, setVersion }}>
      {children}
    </PrototypeVersionContext.Provider>
  );
}

export function usePrototypeVersion() {
  const context = useContext(PrototypeVersionContext);
  if (!context) {
    throw new Error('usePrototypeVersion must be used within PrototypeVersionProvider');
  }
  return context;
}
