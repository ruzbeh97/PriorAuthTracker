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
// "AFD Agent 6" sits in the same group but is a copy of "Agent 3": it takes every path Agent 3 takes, and
// adds Agent 5's agents list as a tab beside the dashboard.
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
  'AFD Agent 6',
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
    name: 'Testing Variations',
    short: 'AFD',
    versions: [
      { id: 'AFD Agent 3', label: 'Agent 3.1' },
      { id: 'AFD Agent 4', label: 'Agent 4.1' },
      { id: 'AFD Agent 4.2', label: 'Agent 4.2' },
      { id: 'AFD Agent 5', label: 'Agent 5.1' },
      { id: 'AFD Agent 6', label: 'Agent 6' },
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
 * True for Agent 4.2: Agent 4.1 with the fixes from the design review. Wherever the two differ, the
 * difference hangs on this. Agent 3.1, 4.1, and 5.1 stay as they were.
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
    version === 'AFD Agent 6' ||
    isRedesign(version)
  );
}

/** Agent 2 and later open a request on its own page, show the agent's browser, and offer agent levels. */
export function hasAgentCasePage(version: PrototypeVersion): boolean {
  return (
    version === 'Agent 2' ||
    version === 'Agent 3' ||
    version === 'Agent 4' ||
    version === 'Agent 5' ||
    version === 'AFD Agent 6' ||
    isRedesign(version)
  );
}

/** Agent 3 opens on the agents dashboard, with the authorization table one click away. */
export function hasAgentDashboard(version: PrototypeVersion): boolean {
  return version === 'Agent 3' || version === 'AFD Agent 3' || version === 'AFD Agent 6';
}

/** Agent 6 draws each agent with Agent 5's mark, in the agent's colour, wherever Agent 3 draws its water or flame. */
export function hasAgentEmblems(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/**
 * Agent 6 always runs a full day: Agent 4.2's busy day plus stopped submissions, approvals to confirm,
 * and peer-to-peer reviews, so twenty-five requests wait on the authorizer.
 */
export function hasFullDay(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/** Agent 6 has Agent 5's agents list as a second home tab, beside Agent 3's dashboard. */
export function hasAgentList(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/** Agent 6 says who approved a request and how ("Aetna approved it by fax"), where Agent 3 says "Read from fax". */
export function hasPlainWording(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/** Agent 6 leaves the level and settings chips off the top of each agent's page, where Agent 3 lists them. */
export function hasBareAgentHeader(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/** Agent 6 opens Agent settings as a page in the tracker, with room to set things per payer. First-run setup stays a dialog. */
export function hasSettingsPage(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/** Agent 6's portal setup keeps each portal's web address and lets the clinic add portals of its own. */
export function hasPortalList(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/**
 * Agent 6 shows a request's documents and the agent's browser side by side, with the browser resting on the
 * payer portal's home page until the agent opens a session. Earlier versions toggle between the two.
 */
export function hasSplitWorkspace(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/** Agent 6 works a request from the agent's page: the request page's agent conversation and decision sit beside the list. */
export function hasInlineDecisions(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/**
 * Agent 6's dashboard and agent page group the agents' requests by whose move it is, as its agent list does, and
 * call a task out to anyone "Waiting on others" instead of naming peer-to-peer.
 */
export function hasDraftingGroups(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/**
 * Agent 6's pipeline strip joins "Ready for you" and the stopped submissions into one tile owned by the
 * authorizer, and counts the sends the drafting agent is still entering on "Being prepared" instead of a "Being sent" tile.
 * The payer response agent's steps become what it handles on its own and what it needs from the authorizer,
 * and the strip leaves out Agent 3's "Active approvals" tile.
 */
export function hasJoinedYourStep(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/**
 * Agent 6 hands a watched approval that is running out to the drafting agent as "Extension due",
 * where it waits for the authorizer to ask for the extension. Agent 3 leaves it with the payer response agent.
 */
export function hasExtensionsDue(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/**
 * Agent 6's dashboard Activity shows only what went off script and what changes the day, each with a fix,
 * beside a "Coming up" view of dates at risk. Agent 3 lists every step the agents logged.
 */
export function hasAttentionActivity(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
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
    return PROTOTYPE_VERSIONS.includes(stored as PrototypeVersion) ? (stored as PrototypeVersion) : 'AFD Agent 6';
  } catch {
    return 'AFD Agent 6';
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
