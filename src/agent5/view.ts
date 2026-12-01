import { ListTree } from 'lucide-react';
import type { AgentCase } from '../agent/types';
import { stageInfo, type AgentId } from '../agent3/model';
import { groupOf, placeOf, type GroupId, type Pinned } from './model';

export type CardTab = 'activity' | 'log' | 'settings';

/** The agents list's tab where it sits beside Agent 3's dashboard, which already goes by "Agents". */
export const AGENT_LIST_TAB = { label: 'Agent list', Icon: ListTree };

/** What the agents page has open. The tracker keeps it, so a trip to a request's page or the table comes back to the same place. */
export interface AgentsView {
  /** The agent whose card is open. One at a time, so the page stays one list. */
  openAgent: AgentId | null;
  tabs: Record<AgentId, CardTab>;
  /** Groups that are open, as `groupKey`s. */
  openGroups: string[];
  /** The request open in place. */
  openRow: string | null;
  /** Drafts the authorizer has looked over, as `reviewKey`s. A draft the agent rebuilds asks again. */
  reviewed: string[];
  /** Whether the list of everything waiting on the authorizer is open beside the agents. */
  reviewList: boolean;
}

export function groupKey(agent: AgentId, group: GroupId): string {
  return `${agent}:${group}`;
}

export function reviewKey(agentCase: AgentCase): string {
  return `${agentCase.recordId}:${agentCase.updatedAt}`;
}

/** The page opens on the drafts, since those are what waits on the authorizer most often. */
export const INITIAL_AGENTS_VIEW: AgentsView = {
  openAgent: 'drafting',
  tabs: { drafting: 'activity', response: 'activity' },
  openGroups: [groupKey('drafting', 'needs-you'), groupKey('response', 'needs-you')],
  openRow: null,
  reviewed: [],
  reviewList: false,
};

/** What is on screen once the open request has had its say. */
export interface Shown {
  agent: AgentId | null;
  groups: Set<string>;
  row: AgentCase | null;
}

/**
 * Acting on a request moves it to another group, and submitting one hands it to the other agent.
 * The open request stays open through both: its agent's card and its group are shown wherever it is now.
 */
export function shownFor(view: AgentsView, cases: AgentCase[], agent6 = false, pinned: Pinned | null = null): Shown {
  const groups = new Set(view.openGroups);
  const row = view.openRow ? cases.find((agentCase) => agentCase.recordId === view.openRow) ?? null : null;
  if (!row) return { agent: view.openAgent, groups, row: null };
  const place = placeOf(row, pinned);
  const agent = stageInfo(place).agent;
  groups.add(groupKey(agent, groupOf(place, agent6)));
  return { agent, groups, row };
}

/** The view with what is on screen written into it, so the next change starts from what the authorizer sees. */
export function settled(view: AgentsView, shown: Shown): AgentsView {
  return { ...view, openAgent: shown.agent, openGroups: [...shown.groups], openRow: shown.row?.recordId ?? null };
}
