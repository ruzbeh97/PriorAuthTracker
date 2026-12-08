import { createContext, useContext, useState, type ReactNode } from 'react';
import { delayBrokenConnections } from './agent/connections';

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
// "AFD Agent 6.1" is Agent 6 with the answers to its screen-by-screen review: the agent list and agent page
// become one queue, the request page shows the agent's browser only once there is something in it, a draft
// can be approved where it is read, and the settings say back what the agent understood. It has one agent,
// the Auth Agent, and opens on a short dashboard: what needs the authorizer, and how far the agent has got.
// "AFD Agent 6.2" is a copy of Agent 6.1 with a different dashboard: it splits the day the way an authorizer
// holds it in mind, with the requests already sent on one side and the new requests to send on the other.
// The "Agent 7" versions are copies of Agent 6 with one agent instead of two and a far simpler home. Each is a
// different answer to what that home is, so they can be compared side by side.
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
  'AFD Agent 4.2',
  'AFD Agent 5',
  'AFD Agent 6',
  'AFD Agent 6.1',
  'AFD Agent 6.2',
  'Agent 7',
  'Agent 7.1',
  'Agent 7.2',
  'Agent 7.3',
  'Agent 7.4',
  'Agent 7.5',
  'Agent 7.6',
  'Agent 7.7',
  'Agent 7.8',
] as const;

export type PrototypeVersion = (typeof PROTOTYPE_VERSIONS)[number];

export type RedesignVersion = 'AFD Agent 3' | 'AFD Agent 4' | 'AFD Agent 5' | 'AFD Agent 4.2';

/** What an Agent 7 version opens on. */
export type Agent7Home = 'list' | 'desks' | 'card' | 'brief' | 'tracker' | 'conversation' | 'inbox' | 'dashboard' | 'today';

/** The Agent 7 versions in the order the picker lists them, each with the two words that say what its home is. */
export const AGENT7_VERSIONS: Array<{ id: PrototypeVersion; number: string; words: string; home: Agent7Home; about: string }> = [
  { id: 'Agent 7', number: 'Agent 7', words: 'One List', home: 'list', about: 'Everything in one list: what needs you, what is in progress, and what is done.' },
  { id: 'Agent 7.1', number: '7.1', words: 'Two Desks', home: 'desks', about: 'The same list split in two: requests to send, and answers that came back.' },
  { id: 'Agent 7.2', number: '7.2', words: 'One Card', home: 'card', about: 'One request at a time, most urgent first.' },
  { id: 'Agent 7.3', number: '7.3', words: 'Batch Brief', home: 'brief', about: 'A short brief, with one row for each kind of decision.' },
  { id: 'Agent 7.4', number: '7.4', words: 'Tracker Agent', home: 'tracker', about: 'No agent page. The agent lives in the authorization table.' },
  { id: 'Agent 7.5', number: '7.5', words: 'One Conversation', home: 'conversation', about: 'A single conversation with the agent.' },
  { id: 'Agent 7.6', number: '7.6', words: 'Chat Inbox', home: 'inbox', about: 'An inbox of what needs you, with a thread for each request.' },
  { id: 'Agent 7.7', number: '7.7', words: 'One Dashboard', home: 'dashboard', about: "Agent 6's dashboard, cut down to one agent." },
  { id: 'Agent 7.8', number: '7.8', words: 'Today Chat', home: 'today', about: "Today's list, with the agent to talk to beside it." },
];

/** The version the prototype opens on. */
export const DEFAULT_VERSION: PrototypeVersion = 'AFD Agent 6.2';

/** Versions the picker lists on their own, above the testing variations, with the name each goes by. */
export const UNGROUPED_VERSIONS: Array<{ id: PrototypeVersion; label: string }> = [
  { id: 'AFD Agent 6', label: 'Agent 6' },
  { id: 'AFD Agent 6.1', label: 'Agent 6.1' },
  { id: 'AFD Agent 6.2', label: 'Agent 6.2' },
];

const LABELS: Partial<Record<PrototypeVersion, string>> = {
  'AFD Agent 3': 'Agent 3.1',
  'AFD Agent 4': 'Agent 4.1',
  'AFD Agent 4.2': 'Agent 4.2',
  'AFD Agent 5': 'Agent 5.1',
  ...Object.fromEntries(AGENT7_VERSIONS.map((entry) => [entry.id, entry.number === 'Agent 7' ? `Agent 7 ${entry.words}` : `Agent ${entry.number} ${entry.words}`])),
};

const LISTED = new Set<PrototypeVersion>(UNGROUPED_VERSIONS.map((entry) => entry.id));

/** Versions the picker lists under a heading of their own, with the name each goes by inside it. */
export const VERSION_GROUPS: Array<{ name: string; versions: Array<{ id: PrototypeVersion; label: string }> }> = [
  {
    name: 'Testing Variations',
    versions: PROTOTYPE_VERSIONS.filter((version) => !LISTED.has(version)).map((id) => ({ id, label: LABELS[id] ?? id })),
  },
];

// The patient-chart package reads this key and event, and only knows P00 / P0 / P1.
// It always receives a version it understands. The Agent versions and Shopping Cart are published to it as P1.
const STORAGE_KEY = 'prior-auth:prototype-version';
const EDITION_EVENT = 'prior-auth:prototype-version';
// The version the user actually picked, so it survives a reload. It is kept for the tab only, so a new visit opens on the default.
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

/** What an Agent 7 version opens on, or null for every other version. */
export function agent7Home(version: PrototypeVersion): Agent7Home | null {
  return AGENT7_VERSIONS.find((entry) => entry.id === version)?.home ?? null;
}

/** True for the Agent 7 versions: Agent 6's requests and settings, worked by one agent from a simpler home. */
export function isAgent7(version: PrototypeVersion): boolean {
  return agent7Home(version) !== null;
}

/**
 * True for Agent 6.1 and its copy, Agent 6.2: Agent 6 with the fixes its screen-by-screen review asked for.
 * Wherever they differ from Agent 6, the difference hangs on one of the `has…` helpers below that reads this.
 * Agent 6 stays as it was.
 */
function isAgent61(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6.1' || version === 'AFD Agent 6.2';
}

/**
 * Agent 6.2's dashboard has two sides: the requests already sent, with what stopped or came back first, and
 * the new requests still to send. A request waiting on someone else sits on the side it belongs to.
 */
export function hasSplitDashboard(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6.2';
}

/** Agent 6, and the versions that are copies of it: 6.1 and the Agent 7s. What Agent 6 added to Agent 3 hangs on this. */
function isAgent6Based(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6' || isAgent61(version) || isAgent7(version);
}

/**
 * True where the work is done by one agent: the Agent 7 versions, and Agent 6.1, whose agent is the Auth Agent.
 * The requests and their logs were written for two, so wording and marks that name one of the two hang on this.
 */
export function hasOneAgent(version: PrototypeVersion): boolean {
  return isAgent7(version) || isAgent61(version);
}

/**
 * Agent 6.1 opens on a short dashboard, with one queue behind it instead of an agent list and an agent page.
 * The step counts filter the queue, a request opens beside it, and what Agent 6's Activity panel raised is folded into it.
 */
export function hasQueueHome(version: PrototypeVersion): boolean {
  return isAgent61(version);
}

/**
 * Agent 6.1's request page keeps the agent's browser folded away until the agent has a portal session to show,
 * so the page is the agent and the documents until then.
 */
export function hasBrowserOnDemand(version: PrototypeVersion): boolean {
  return isAgent61(version);
}

/** Agent 6.1 lets the authorizer correct what the agent read from a payer's message, and the request follows. */
export function hasReadingCorrections(version: PrototypeVersion): boolean {
  return isAgent61(version);
}

/**
 * Agent 6.1's Agent settings answer back: each written instruction shows how the agent reads it and where it
 * disagrees with a control, a described document shows what the agent will look for, and timing is suggested
 * from how fast each payer answers.
 */
export function hasSettingsFeedback(version: PrototypeVersion): boolean {
  return isAgent61(version);
}

/** True for the agent prototypes. */
export function isAgentEdition(version: PrototypeVersion): boolean {
  return (
    version === 'Agent' ||
    version === 'Agent 2' ||
    version === 'Agent 3' ||
    version === 'Agent 4' ||
    version === 'Agent 5' ||
    isAgent6Based(version) ||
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
    isAgent6Based(version) ||
    isRedesign(version)
  );
}

/** Agent 3 opens on the agents dashboard, with the authorization table one click away. */
export function hasAgentDashboard(version: PrototypeVersion): boolean {
  return version === 'Agent 3' || version === 'AFD Agent 3' || version === 'AFD Agent 6' || isAgent61(version);
}

/** Agent 6 draws each agent with Agent 5's mark, in the agent's colour, wherever Agent 3 draws its water or flame. */
export function hasAgentEmblems(version: PrototypeVersion): boolean {
  return isAgent6Based(version);
}

/**
 * Agent 6 always runs a full day: Agent 4.2's busy day plus stopped submissions, approvals to confirm,
 * and peer-to-peer reviews, so twenty-five requests wait on the authorizer.
 */
export function hasFullDay(version: PrototypeVersion): boolean {
  return isAgent6Based(version);
}

/** Agent 6 has Agent 5's agents list as a second home tab, beside Agent 3's dashboard. */
export function hasAgentList(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6';
}

/** Agent 6 says who approved a request and how ("Aetna approved it by fax"), where Agent 3 says "Read from fax". */
export function hasPlainWording(version: PrototypeVersion): boolean {
  return isAgent6Based(version);
}

/** Agent 6 leaves the level and settings chips off the top of each agent's page, where Agent 3 lists them. */
export function hasBareAgentHeader(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6' || isAgent61(version);
}

/** Agent 6 opens Agent settings as a page in the tracker, with room to set things per payer. First-run setup stays a dialog. */
export function hasSettingsPage(version: PrototypeVersion): boolean {
  return isAgent6Based(version);
}

/** Agent 6's portal setup keeps each portal's web address and lets the clinic add portals of its own. */
export function hasPortalList(version: PrototypeVersion): boolean {
  return isAgent6Based(version);
}

/**
 * Agent 6 shows a request's documents and the agent's browser side by side, with the browser resting on the
 * payer portal's home page until the agent opens a session. Earlier versions toggle between the two.
 */
export function hasSplitWorkspace(version: PrototypeVersion): boolean {
  return isAgent6Based(version);
}

/** Agent 6 works a request from the agent's page: the request page's agent conversation and decision sit beside the list. */
export function hasInlineDecisions(version: PrototypeVersion): boolean {
  return isAgent6Based(version);
}

/**
 * Agent 6's dashboard and agent page group the agents' requests by whose move it is, as its agent list does, and
 * call a task out to anyone "Waiting on others" instead of naming peer-to-peer.
 */
export function hasDraftingGroups(version: PrototypeVersion): boolean {
  return isAgent6Based(version);
}

/**
 * Agent 6's pipeline strip joins "Ready for you" and the stopped submissions into one tile owned by the
 * authorizer, and counts the sends the drafting agent is still entering on "Being prepared" instead of a "Being sent" tile.
 * The payer response agent's steps become what it handles on its own and what it needs from the authorizer,
 * and the strip leaves out Agent 3's "Active approvals" tile.
 */
export function hasJoinedYourStep(version: PrototypeVersion): boolean {
  return version === 'AFD Agent 6' || isAgent61(version);
}

/**
 * Agent 6 hands a watched approval that is running out to the drafting agent as "Extension due",
 * where it waits for the authorizer to ask for the extension. Agent 3 leaves it with the payer response agent.
 */
export function hasExtensionsDue(version: PrototypeVersion): boolean {
  return isAgent6Based(version);
}

/**
 * Agent 6's dashboard Activity shows only what went off script and what changes the day, each with a fix,
 * beside a "Coming up" view of dates at risk. Agent 3 lists every step the agents logged.
 */
export function hasAttentionActivity(version: PrototypeVersion): boolean {
  return isAgent6Based(version);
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

/**
 * The dashboards Agent 6.2 can open on. Everything else about 6.2 is the same whichever is chosen, so the
 * dashboards can be compared with the same requests behind them. The picker lists them in this order.
 */
export const DASHBOARD_VERSIONS = [
  { id: 'V1', label: 'Dashboard V1', about: 'Two sides: requests already sent, and new requests to send.' },
  { id: 'V2', label: 'Dashboard V2', about: 'Each side in its own colour with a summary, and each part as its own card.' },
] as const;

export type DashboardVersion = (typeof DASHBOARD_VERSIONS)[number]['id'];

const DEFAULT_DASHBOARD: DashboardVersion = 'V2';
// Kept for the tab only, like the version itself, so a new visit opens on the default.
const DASHBOARD_KEY = 'prior-auth:dashboard-version-selected';

function loadDashboard(): DashboardVersion {
  try {
    const stored = window.sessionStorage.getItem(DASHBOARD_KEY);
    const found = DASHBOARD_VERSIONS.find((entry) => entry.id === stored);
    if (found) return found.id;
  } catch {
    // Storage can be unavailable in private browsing; then the default is all there is.
  }
  return DEFAULT_DASHBOARD;
}

/** How long Agent 6.1 and 6.2 are open before their two demo connections fail and the warnings about them appear. */
const CONNECTIONS_BREAK_AFTER = 5 * 60 * 1000;

/** Agent 6.1 and 6.2 open with every connection working. Agent 6 and the Agent 7s keep theirs broken from the start. */
function setConnectionDelay(version: PrototypeVersion): void {
  delayBrokenConnections(isAgent61(version) ? CONNECTIONS_BREAK_AFTER : 0);
}

/** The edition the chart package should render for a tracker version. */
function chartEditionFor(version: PrototypeVersion): 'P00' | 'P0' | 'P1' {
  if (version === 'P00' || version === 'P0' || version === 'P1') return version;
  return 'P1';
}

function loadVersion(): PrototypeVersion {
  const version = storedVersion();
  setConnectionDelay(version);
  return version;
}

function storedVersion(): PrototypeVersion {
  try {
    const selected = window.sessionStorage.getItem(SELECTED_KEY);
    if (PROTOTYPE_VERSIONS.includes(selected as PrototypeVersion)) return selected as PrototypeVersion;
    window.localStorage.setItem(STORAGE_KEY, chartEditionFor(DEFAULT_VERSION));
  } catch {
    // Storage can be unavailable in private browsing; then the default is all there is.
  }
  return DEFAULT_VERSION;
}

const PrototypeVersionContext = createContext<{
  version: PrototypeVersion;
  setVersion: (version: PrototypeVersion) => void;
  /** Which of Agent 6.2's dashboards is showing. Other versions ignore it. */
  dashboard: DashboardVersion;
  setDashboard: (dashboard: DashboardVersion) => void;
} | null>(null);

export function PrototypeVersionProvider({ children }: { children: ReactNode }) {
  const [version, setVersionState] = useState<PrototypeVersion>(loadVersion);
  const [dashboard, setDashboardState] = useState<DashboardVersion>(loadDashboard);

  const setDashboard = (next: DashboardVersion) => {
    setDashboardState(next);
    try {
      window.sessionStorage.setItem(DASHBOARD_KEY, next);
    } catch {
      // Storage can be unavailable in private browsing; the choice still holds for this session.
    }
  };

  const setVersion = (next: PrototypeVersion) => {
    setConnectionDelay(next);
    setVersionState(next);
    const chartEdition = chartEditionFor(next);
    try {
      window.sessionStorage.setItem(SELECTED_KEY, next);
      window.localStorage.setItem(STORAGE_KEY, chartEdition);
    } catch {
      // Storage can be unavailable in private browsing; the choice still holds for this session.
    }
    window.dispatchEvent(new CustomEvent(EDITION_EVENT, { detail: chartEdition }));
  };

  return (
    <PrototypeVersionContext.Provider value={{ version, setVersion, dashboard, setDashboard }}>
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
